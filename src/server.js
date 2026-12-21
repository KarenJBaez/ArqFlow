import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db.js';
import { sqliteStore, mongoStore } from './storage.js';
import { templateTasks, defaultSystem } from './checklists.js';
import { accessFor, inviteMember, checkInvite, redeemInvite, validEmail } from './access.js';
import { makeWeekly, emailConfigured, pdfBuffer, sendMail } from './weekly.js';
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
    if (Buffer.byteLength(raw) > 800000) throw new ValidationError('Solicitud demasiado grande.');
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
    env = process.env,
    mailer = sendMail,
  } = {},
) {
  const db = raw.kind ? raw : sqliteStore(raw);
  let weeklyRunning = false;
  const generating = new Set();
  async function deliverWeekly(id, actor, manual = false) {
    if (!emailConfigured(env)) throw new ValidationError('El envío de correo todavía no está configurado.');
    const project = await db.find('projects',id,actor);
    if (!project || actor.demo) throw new ValidationError('Obra no disponible.');
    const settings = await db.getSettings(id);
    if (!settings.weekly && !manual) return;
    const tasks=(await db.list('tasks',actor)).filter(t=>t.project_id===id);
    const expenses=(await db.list('expenses',actor)).filter(e=>e.project_id===id);
    const weekly=makeWeekly(project,tasks,expenses,settings);
    const previous=(settings.history||[]).find(h=>h.end===weekly.end);
    const recipients=[...new Set([...(settings.members||[]).filter(m=>m.userId).map(m=>m.email), ...(settings.recipient ? [settings.recipient] : [])])];
    if (!recipients.length) throw new ValidationError('No hay destinatarios autorizados.');
    const pdf=await pdfBuffer(summarize([project],tasks,expenses).projects[0],tasks,expenses,weekly);
    const sent=[...(previous?.sent||[])];
    for(const recipient of recipients) {
      if (sent.includes(recipient)) continue;
      const latestAccess=await db.getSettings(id);
      if (latestAccess.recipient!==recipient && !(latestAccess.members||[]).some(m=>m.userId&&m.email===recipient)) continue;
      await mailer({recipient,project,pdf,key:id+':'+weekly.end+':'+recipient},env);
      sent.push(recipient);
      const latest=await db.getSettings(id);
      await db.setSettings(id,{...latest,history:[...(latest.history||[]).filter(h=>h.end!==weekly.end),{...weekly,sent}].slice(-52)});
    }
    return {sent:sent.length};
  }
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
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      );
      if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
      if (url.pathname === '/api/health') return send(res, 200, { status: 'ok', version: '0.4.0' });
      if (url.pathname === '/api/jobs/weekly' && req.method === 'POST') {
        const secret=env.WEEKLY_JOB_SECRET || '';
        const digest = x => createHash('sha256').update(x).digest();
        if (secret.length<32 || !timingSafeEqual(digest(req.headers.authorization||''),digest('Bearer '+secret))) return send(res,403,{error:'No autorizado.'});
        if (!emailConfigured(env) || db.kind!=='mongo') return send(res,503,{error:'Envío no configurado.'});
        if (weeklyRunning) return send(res,409,{error:'Envío en curso.'});
        weeklyRunning=true;
        let processed=0, failed=0;
        try {
          for(const setting of await db.settingsList()) {
            if (!setting.weekly) continue;
            try { await deliverWeekly(setting.id,{id:setting.owner_id,demo:0}); processed++; }
            catch {failed++;}
          }
        } finally {weeklyRunning=false;}
        return send(res,failed ? 502:200,{processed,failed});
      }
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
      if (url.pathname === '/api/auth/accept-invite' && req.method === 'POST') {
        if (!accountEnabled || !authAllowed(req)) return send(res,403,{error:'Acceso no disponible.'});
        const b=await body(req), email=String(b.email||'').trim().toLowerCase();
        const invitation=await checkInvite(db,b.invite,email);
        if (!invitation) return send(res,403,{error:'Invitación no válida o vencida.'});
        const u=await db.findUser(email) ? await login(db,b) : await register(db,b);
        const fresh=await checkInvite(db,b.invite,email);
        if (!fresh) return send(res,403,{error:'Invitación ya utilizada.'});
        await redeemInvite(db,fresh,u);
        return send(res,200,{user:await startSession(db,req,res,u,secure)});
      }
      if (url.pathname.startsWith('/api/') && !user)
        return send(res, 401, { error: 'Iniciá sesión para continuar.' });
      const dashboard = async () => {
        const [projects, tasks, expenses] = await Promise.all(
          ['projects','tasks','expenses'].map(x=>db.list(x,user))
        );
        for (const p of projects) p.role='administrador';
        if (!user.demo) for(const setting of await db.settingsList()) {
          const member=(setting.members||[]).find(m=>m.userId===user.id);
          if (!member || setting.owner_id===user.id) continue;
          const access=await accessFor(db,user,setting.id);
          if (!access) continue;
          projects.push({...access.project,role:access.role});
          tasks.push(...(await db.list('tasks',access.actor)).filter(t=>t.project_id===setting.id));
          expenses.push(...(await db.list('expenses',access.actor)).filter(e=>e.project_id===setting.id));
        }
        // Keep large photos out of the general dashboard; fetch them in the checklist.
        return {...summarize(projects,tasks,expenses), tasks:tasks.map(({photo,...t})=>({...t,has_photo:Boolean(photo)})),expenses};
      };
      const detail=url.pathname.match(/^\/api\/projects\/(\d+)\/(checklist|settings|invite|weekly|photo)(?:\/(\d+))?$/);
      if(detail) {
        const id=Number(detail[1]), action=detail[2], access=await accessFor(db,user,id);
        if(!access) return send(res,404,{error:'No encontrado.'});
        const {project,actor,role}=access;
        const owner=role==='administrador';
        if(action==='checklist' && req.method==='GET') {
          const all=(await db.list('tasks',actor)).filter(t=>t.project_id===id).map(({photo,...t})=>({...t,has_photo:Boolean(photo)}));
          return send(res,200,{tasks:all});
        }
        if(action==='photo' && req.method==='GET') {
          const t=await db.find('tasks',Number(detail[3]),actor);
          if(!t || t.project_id!==id) return send(res,404,{error:'No encontrado.'});
          return send(res,200,{photo:t.photo||''});
        }
        if(action==='checklist' && req.method==='POST' && (owner||role==='director')) {
          const b=await body(req);
          if(generating.has(id)) return send(res,409,{error:'Checklist en creación.'});
          generating.add(id);
          try {
            if((await db.list('tasks',actor)).some(t=>t.project_id===id)) return send(res,409,{error:'La obra ya tiene tareas. No se sobrescribirán.'});
            const system=b.system||project.system||defaultSystem(project.type);
            for(const values of templateTasks(project,system)) await db.create('tasks',actor,values);
            await db.update('projects',id,actor,projectInput({...project,system}));
            return send(res,201,{ok:true});
          } finally { generating.delete(id); }
        }
        if(action==='settings' && owner && req.method==='GET') {
          const s=await db.getSettings(id);
          return send(res,200,{weekly:Boolean(s.weekly),recipient:s.recipient||'',members:(s.members||[]).map(({email,role,userId})=>({email,role,accepted:Boolean(userId)})),history:s.history||[],configured:emailConfigured(env)});
        }
        if(action==='settings' && owner && req.method==='PUT' && !user.demo) {
          const b=await body(req), s=await db.getSettings(id);
          const recipient=String(b.recipient||'').trim().toLowerCase();
          if(recipient && recipient!==user.email) throw new ValidationError('Usá tu propio correo de cuenta o una invitación aceptada.');
          const members=(s.members||[]).filter(m=>m.email!==b.remove);
          await db.setSettings(id,{...s,weekly:b.weekly===true,recipient,members});
          return send(res,200,{ok:true});
        }
        if(action==='invite' && owner && req.method==='POST' && !user.demo) {
          return send(res,201,{invite:await inviteMember(db,project,await db.getSettings(id),await body(req))});
        }
        if(action==='weekly' && owner && req.method==='POST' && !user.demo) {
          if (weeklyRunning) return send(res,409,{error:'Envío en curso.'});
          weeklyRunning=true;
          try {return send(res,200,await deliverWeekly(id,actor,true));} finally {weeklyRunning=false;}
        }
        return send(res,403,{error:'Acción no autorizada.'});
      }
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
          (await db.list('tasks',(await accessFor(db,user,project.id)).actor)).filter((t) => t.project_id === project.id),
          data.expenses.filter((e) => e.project_id === project.id),
        );
      }
      const match = url.pathname.match(/^\/api\/(projects|tasks|expenses)(?:\/(\d+))?$/);
      if (match) {
        const [, key, id] = match,
          { table, input } = resources[key];
        if (req.method === 'GET' && !id) {
          const data=await dashboard();
          return send(res,200,data[key]);
        }
        const b=['POST','PUT'].includes(req.method) ? await body(req) : null;
        if(key==='projects' && req.method==='POST' && !id) {
          if(b.template==='yes' && !b.system) b.system=defaultSystem(b.type);
          const values=input(b);
          if(user.demo && (await db.list(table,user)).length>=100) return send(res,400,{error:'Límite de la demo.'});
          const projectId=await db.create(table,user,values);
          if(b.template==='yes') {
            const p=await db.find('projects',projectId,user);
            const system=p.system||defaultSystem(p.type);
            if(system) for(const task of templateTasks(p,system)) await db.create('tasks',user,task);
          }
          return send(res,201,{id:projectId});
        }
        let record=id ? await db.find(table,Number(id),user) : null;
        let access=key==='projects' && id ? await accessFor(db,user,Number(id)) : null;
        if(key!=='projects') {
          if(record) access=await accessFor(db,user,record.project_id);
          else if(id && !user.demo) {
            for(const s of await db.settingsList()) {
              if(!(s.members||[]).some(m=>m.userId===user.id)) continue;
              const a=await accessFor(db,user,s.id);
              if(!a) continue;
              const candidate=await db.find(table,Number(id),a.actor);
              if(candidate?.project_id===s.id) {record=candidate;access=a;break;}
            }
          } else if(!id && b) access=await accessFor(db,user,Number(b.project_id));
        } else if(access) record=access.project;
        if(!access || (id && !record)) return send(res,id?404:400,{error:'No encontrado.'});
        if(req.method==='GET') return send(res,200,record);
        const {actor,role}=access;
        if(role==='cliente'||(role==='colaborador'&&(key!=='tasks'||req.method!=='PUT'))||(role!=='administrador'&&key==='projects'&&req.method==='DELETE')) return send(res,403,{error:'No tenés permiso.'});
        if(req.method==='DELETE' && id) return (await db.remove(table,Number(id),actor))?send(res,200,{ok:true}):send(res,404,{error:'No encontrado.'});
        if(req.method==='POST' || req.method==='PUT') {
          if(key!=='projects' && Number(b.project_id)!==access.project.id) throw new ValidationError('No se puede mover una tarea o gasto a otra obra.');
          if(role==='colaborador') {
            for(const field of ['title','priority','due','start','weight','assignee']) b[field]=record[field];
          }
          if(key==='tasks' && record && !Object.hasOwn(b,'photo')) b.photo=record.photo||'';
          const values=input(b);
          if(req.method==='POST' && !id) {
            if(user.demo && (await db.list(table,actor)).length>=100) return send(res,400,{error:'Límite de registros de la demo.'});
            return send(res,201,{id:await db.create(table,actor,values)});
          }
          if(req.method==='PUT' && id) return (await db.update(table,Number(id),actor,values))?send(res,200,{ok:true}):send(res,404,{error:'No encontrado.'});
        }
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
          '/checklist.js',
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
