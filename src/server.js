import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db.js';
import { sqliteStore, mongoStore } from './storage.js';
import { projectReport } from './report.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { projectInput, taskInput, expenseInput, summarize, ValidationError } from './domain.js';
import { register, login, createDemo, currentUser, startSession, endSession } from './auth.js';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../public');
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};
const resources = {
  projects: {
    table: 'projects',
    fields: 'name,client,location,type,status,budget,due',
    input: projectInput,
  },
  tasks: { table: 'tasks', fields: 'project_id,title,stage,priority,due', input: taskInput },
  expenses: {
    table: 'expenses',
    fields: 'project_id,description,amount,category,date',
    input: expenseInput,
  },
};
function send(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(data));
}
async function body(req) {
  if (!String(req.headers['content-type'] || '').startsWith('application/json'))
    throw new ValidationError('Se requiere JSON.');
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw) > 32768) throw new ValidationError('Solicitud demasiado grande.');
  }
  try {
    const b = JSON.parse(raw);
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw Error();
    return b;
  } catch {
    throw new ValidationError('JSON no válido.');
  }
}
export function createApp(
  raw,
  {
    secure = false,
    allowRegistration = true,
    publicOrigin = '',
    ownerEmail = '',
    registrationCode = '',
    accountEnabled = true,
  } = {},
) {
  const db = raw.kind ? raw : sqliteStore(raw);
  const inviteRequired = Boolean(registrationCode);
  const limit = new Map();
  function authAllowed(req) {
    const key = req.socket.remoteAddress || 'unknown',
      now = Date.now();
    for (const [k, v] of limit) if (v.until < now) limit.delete(k);
    const previous = limit.get(key);
    if (previous && previous.count >= 20) return false;
    if (limit.size >= 10000 && !previous) return false;
    limit.set(
      key,
      previous ? { ...previous, count: previous.count + 1 } : { count: 1, until: now + 60000 },
    );
    return true;
  }

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      );
      if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
      if (url.pathname === '/api/health') return send(res, 200, { status: 'ok' });
      const mutating = ['POST', 'PUT', 'DELETE'].includes(req.method);
      if (mutating && url.pathname.startsWith('/api/')) {
        const origin = req.headers.origin;
        const expected = publicOrigin || (secure ? 'https:' : 'http:') + '//' + req.headers.host;
        if (req.headers['sec-fetch-site'] === 'cross-site' || (origin && origin !== expected))
          return send(res, 403, { error: 'Origen no autorizado.' });
        if (!String(req.headers['content-type'] || '').startsWith('application/json'))
          return send(res, 415, { error: 'Se requiere JSON.' });
      }
      const user = await currentUser(db, req);
      if (url.pathname === '/api/auth/session' && req.method === 'GET')
        return send(res, 200, {
          user: user ? { name: user.name, demo: Boolean(user.demo) } : null,
          allowRegistration,
          accountEnabled,
          inviteRequired,
        });
      if (url.pathname === '/api/auth/logout' && req.method === 'POST') {
        await endSession(db, req, res, secure);
        return send(res, 200, { ok: true });
      }
      if (
        ['/api/auth/demo', '/api/auth/login', '/api/auth/register'].includes(url.pathname) &&
        req.method === 'POST'
      ) {
        if (!authAllowed(req))
          return send(res, 429, { error: 'Demasiados intentos. Probá en un minuto.' });
        if (url.pathname === '/api/auth/register' && !allowRegistration)
          return send(res, 403, { error: 'Registro deshabilitado en esta demo.' });
        const b = await body(req);
        if (!url.pathname.endsWith('/demo') && !accountEnabled)
          return send(res, 403, { error: 'Las cuentas privadas todavía no están habilitadas.' });
        if (url.pathname.endsWith('/register') && inviteRequired) {
          const digest = (x) => createHash('sha256').update(x).digest();
          if (
            typeof b.invite !== 'string' ||
            !timingSafeEqual(digest(b.invite), digest(registrationCode)) ||
            String(b.email).trim().toLowerCase() !== ownerEmail.toLowerCase()
          )
            return send(res, 403, { error: 'La invitación no es válida.' });
        }
        const u = url.pathname.endsWith('/demo')
          ? await createDemo(db)
          : url.pathname.endsWith('/login')
            ? await login(db, b)
            : await register(db, b);
        return send(res, 200, { user: await startSession(db, req, res, u, secure) });
      }
      if (url.pathname.startsWith('/api/') && !user)
        return send(res, 401, { error: 'Iniciá sesión para continuar.' });
      const dashboard = async () => {
        const [projects, tasks, expenses] = await Promise.all(
          ['projects', 'tasks', 'expenses'].map((x) => db.list(x, user)),
        );
        return { ...summarize(projects, tasks, expenses), tasks, expenses };
      };
      if (url.pathname === '/api/dashboard' && req.method === 'GET')
        return send(res, 200, await dashboard());
      const report = url.pathname.match(/^\/api\/projects\/(\d+)\/report\.pdf$/);
      if (report && req.method === 'GET') {
        const data = await dashboard(),
          project = data.projects.find((p) => p.id === Number(report[1]));
        if (!project) return send(res, 404, { error: 'No encontrado.' });
        return projectReport(
          res,
          project,
          data.tasks.filter((t) => t.project_id === project.id),
          data.expenses.filter((e) => e.project_id === project.id),
        );
      }
      const match = url.pathname.match(/^\/api\/(projects|tasks|expenses)(?:\/(\d+))?$/);
      if (match) {
        const [, key, id] = match,
          { table, input } = resources[key];
        const select = () => db.find(table, Number(id), user);
        if (req.method === 'GET') {
          if (!id) return send(res, 200, await db.list(table, user));
          const record = await select();
          return record ? send(res, 200, record) : send(res, 404, { error: 'No encontrado.' });
        }
        if (req.method === 'POST' && !id) {
          const values = input(await body(req));
          if (key !== 'projects' && !(await db.find('projects', values[0], user)))
            throw new ValidationError('El proyecto no existe.');
          if (user.demo && (await db.list(table, user)).length >= 100)
            return send(res, 400, { error: 'Límite de registros de la demo.' });
          return send(res, 201, { id: await db.create(table, user, values) });
        }
        if (req.method === 'PUT' && id) {
          if (!(await select())) return send(res, 404, { error: 'No encontrado.' });
          const values = input(await body(req));
          if (key !== 'projects' && !(await db.find('projects', values[0], user)))
            throw new ValidationError('El proyecto no existe.');
          return (await db.update(table, Number(id), user, values))
            ? send(res, 200, { ok: true })
            : send(res, 404, { error: 'No encontrado.' });
        }
        if (req.method === 'DELETE' && id)
          return (await db.remove(table, Number(id), user))
            ? send(res, 200, { ok: true })
            : send(res, 404, { error: 'No encontrado.' });
        return send(res, 405, { error: 'Método no permitido.' });
      }
      if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Ruta no encontrada.' });
      if (req.method !== 'GET') return send(res, 405, { error: 'Método no permitido.' });
      const path = url.pathname === '/' ? '/index.html' : url.pathname;
      if (
        ![
          '/index.html',
          '/styles.css',
          '/app.js',
          '/api.js',
          '/report-format.js',
          '/utils.js',
          '/options.js',
          '/components.js',
          '/dashboard.js',
          '/projects.js',
          '/tasks.js',
          '/expenses.js',
          '/forms.js',
        ].includes(path)
      )
        return send(res, 404, { error: 'No encontrado.' });
      const contents = await readFile(resolve(root, '.' + path));
      res.writeHead(200, {
        'Content-Type': mime[extname(path)],
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(contents);
    } catch (error) {
      if (error instanceof ValidationError) return send(res, 400, { error: error.message });
      console.error('Request failed:', error.name);
      if (res.headersSent) {
        res.end();
        return;
      }
      return send(res, 500, { error: 'No pudimos completar la operación.' });
    }
  });
}
export function mongoUri(env = process.env) {
  const uri = env.MONGODB_URI || '';
  if (uri.includes('<db_password>')) {
    if (!env.MONGODB_PASSWORD) throw new Error('MongoDB password not configured');
    return uri.replace('<db_password>', () => encodeURIComponent(env.MONGODB_PASSWORD));
  }
  return uri;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const secure = process.env.NODE_ENV === 'production';
  let db;
  if (process.env.MONGODB_URI) {
    try {
      db = await mongoStore(mongoUri(), process.env.MONGODB_DB || 'arqflow');
    } catch (error) {
      if (!secure) throw error;
      const reason = /bad auth|authentication failed/i.test(error.message)
        ? 'authentication'
        : /not authorized|not allowed|unauthorized/i.test(error.message)
          ? 'permissions'
          : /index/i.test(error.message)
            ? 'index setup'
            : 'other';
      console.error(
        'MongoDB unavailable; starting demo only. Error type:',
        error.name,
        'code:',
        Number.isInteger(error.code) ? error.code : 'unknown',
        'reason:',
        reason,
      );
    }
  }
  const hasMongo = db?.kind === 'mongo';
  db ??= sqliteStore(
    openDatabase(
      process.env.DB_PATH || (secure ? 'data/arqflow-demo.sqlite' : 'data/arqflow-v2.sqlite'),
    ),
  );
  const ownerEmail = process.env.OWNER_EMAIL || '',
    registrationCode = process.env.REGISTRATION_CODE || '';
  const accountEnabled = !secure || hasMongo,
    allowRegistration =
      process.env.ALLOW_REGISTRATION !== 'false' &&
      (!secure || (hasMongo && ownerEmail && registrationCode.length >= 16));
  const server = createApp(db, {
    secure,
    accountEnabled,
    allowRegistration: Boolean(allowRegistration),
    ownerEmail,
    registrationCode,
    publicOrigin: process.env.PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL || '',
  });
  server.listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1', () =>
    console.log('ArqFlow iniciado; almacenamiento ' + db.kind),
  );
}
