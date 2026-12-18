import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { ValidationError } from './domain.js';
const derive = promisify(scrypt),
  hash = (token) => createHash('sha256').update(token).digest('hex');
const ttl = 8 * 60 * 60 * 1000;
const params = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
let busy = 0;
async function passwordKey(password, salt) {
  if (busy >= 2) throw new ValidationError('Hay muchos accesos en curso. Intentá nuevamente.');
  busy++;
  try {
    return await derive(password, salt, 64, params);
  } finally {
    busy--;
  }
}
function credentials(body) {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = body.password;
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    typeof password !== 'string' ||
    password.length < 12 ||
    password.length > 128
  )
    throw new ValidationError('Ingresá un email válido y una contraseña de 12 a 128 caracteres.');
  return { email, password };
}
export async function register(db, body) {
  const { email, password } = credentials(body);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 80) throw new ValidationError('Ingresá un nombre válido.');
  if (await db.findUser(email)) throw new ValidationError('No se pudo crear esa cuenta.');
  const salt = randomBytes(16).toString('hex'),
    key = await passwordKey(password, salt);
  try {
    return await db.newUser({
      email,
      name,
      password_hash: salt + ':' + key.toString('hex'),
      demo: 0,
      created_at: Date.now(),
    });
  } catch (e) {
    if (
      e.code === 'ERR_SQLITE_ERROR' ||
      e.code === 'ERR_SQLITE_CONSTRAINT_UNIQUE' ||
      e.code === 11000
    )
      throw new ValidationError('No se pudo crear esa cuenta.');
    throw e;
  }
}
export async function login(db, body) {
  const { email, password } = credentials(body);
  const user = await db.findUser(email);
  const [salt, expected] = (
    user?.password_hash || '00000000000000000000000000000000:' + '00'.repeat(64)
  ).split(':');
  const key = await passwordKey(password, salt);
  if (!user || !timingSafeEqual(key, Buffer.from(expected, 'hex')))
    throw new ValidationError('Email o contraseña incorrectos.');
  return user;
}
export async function createDemo(db) {
  await db.cleanup();
  const user = await db.newUser({ name: 'Estudio demo', demo: 1, created_at: Date.now() });
  await db.seed(user);
  return user;
}
function tokenFrom(req) {
  return (req.headers.cookie || '').match(/(?:^|;\s*)arqflow_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}
export async function currentUser(db, req) {
  const token = tokenFrom(req);
  return token ? await db.sessionUser(hash(token)) : null;
}
function cookie(token, secure, age) {
  return (
    'arqflow_session=' +
    token +
    '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' +
    age +
    (secure ? '; Secure' : '')
  );
}
export async function startSession(db, req, res, user, secure) {
  const old = tokenFrom(req);
  if (old) await db.deleteSession(hash(old));
  const token = randomBytes(32).toString('hex');
  await db.setSession(hash(token), user.id, Date.now() + ttl);
  res.setHeader('Set-Cookie', cookie(token, secure, ttl / 1000));
  return { name: user.name, demo: Boolean(user.demo) };
}
export async function endSession(db, req, res, secure) {
  const token = tokenFrom(req);
  if (token) await db.deleteSession(hash(token));
  res.setHeader('Set-Cookie', cookie('', secure, 0));
}
