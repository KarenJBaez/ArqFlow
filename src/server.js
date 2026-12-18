import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve,dirname,extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db.js';
import { projectInput,taskInput,expenseInput,summarize,ValidationError } from './domain.js';
import { register,login,createDemo,currentUser,startSession,endSession } from './auth.js';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../public');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};
const resources={projects:{table:'projects',fields:'name,client,location,type,status,budget,due',input:projectInput},tasks:{table:'tasks',fields:'project_id,title,stage,priority,due',input:taskInput},expenses:{table:'expenses',fields:'project_id,description,amount,category,date',input:expenseInput}};
function send(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
async function body(req){if(!String(req.headers['content-type']||'').startsWith('application/json'))throw new ValidationError('Se requiere JSON.');let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>32768)throw new ValidationError('Solicitud demasiado grande.');}try{const b=JSON.parse(raw);if(!b||typeof b!=='object'||Array.isArray(b))throw Error();return b;}catch{throw new ValidationError('JSON no válido.');}}
export function createApp(db,{secure=false,allowRegistration=true,publicOrigin=''}={}){
 const limit=new Map();
 function authAllowed(req){const key=req.socket.remoteAddress||'unknown',now=Date.now();for(const [k,v] of limit)if(v.until<now)limit.delete(k);const previous=limit.get(key);if(previous&&previous.count>=20)return false;if(limit.size>=10000&&!previous)return false;limit.set(key,previous?{...previous,count:previous.count+1}:{count:1,until:now+60000});return true;}
 const ownership=(table)=>table==='projects'?'owner_id=?':'project_id IN (SELECT id FROM projects WHERE owner_id=?)';
 return createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://localhost');
 res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
 if(secure)res.setHeader('Strict-Transport-Security','max-age=31536000');
 if(url.pathname==='/api/health')return send(res,200,{status:'ok'});
 const mutating=['POST','PUT','DELETE'].includes(req.method);
 if(mutating&&url.pathname.startsWith('/api/')){const origin=req.headers.origin;const expected=publicOrigin||((secure?'https:':'http:')+'//'+req.headers.host);if(req.headers['sec-fetch-site']==='cross-site'||(origin&&origin!==expected))return send(res,403,{error:'Origen no autorizado.'});if(!String(req.headers['content-type']||'').startsWith('application/json'))return send(res,415,{error:'Se requiere JSON.'});}
 const user=currentUser(db,req);
 if(url.pathname==='/api/auth/session'&&req.method==='GET')return send(res,200,{user:user?{name:user.name,demo:Boolean(user.demo)}:null,allowRegistration});
 if(url.pathname==='/api/auth/logout'&&req.method==='POST'){endSession(db,req,res,secure);return send(res,200,{ok:true});}
 if(['/api/auth/demo','/api/auth/login','/api/auth/register'].includes(url.pathname)&&req.method==='POST'){
  if(!authAllowed(req))return send(res,429,{error:'Demasiados intentos. Probá en un minuto.'});
  if(url.pathname==='/api/auth/register'&&!allowRegistration)return send(res,403,{error:'Registro deshabilitado en esta demo.'});
  const b=await body(req);const u=url.pathname.endsWith('/demo')?createDemo(db):url.pathname.endsWith('/login')?await login(db,b):await register(db,b);return send(res,200,{user:startSession(db,req,res,u,secure)});
 }
 if(url.pathname.startsWith('/api/')&&!user)return send(res,401,{error:'Iniciá sesión para continuar.'});
 if(url.pathname==='/api/dashboard'&&req.method==='GET'){const projects=db.prepare('SELECT * FROM projects WHERE owner_id=? ORDER BY id DESC').all(user.id),tasks=db.prepare('SELECT * FROM tasks WHERE '+ownership('tasks')+' ORDER BY due,id').all(user.id),expenses=db.prepare('SELECT * FROM expenses WHERE '+ownership('expenses')+' ORDER BY date DESC,id DESC').all(user.id);return send(res,200,{...summarize(projects,tasks,expenses),tasks,expenses});}
 const match=url.pathname.match(/^\/api\/(projects|tasks|expenses)(?:\/(\d+))?$/);
 if(match){const [,key,id]=match,{table,fields,input}=resources[key],scope=ownership(table),select=()=>db.prepare('SELECT * FROM '+table+' WHERE id=? AND '+scope).get(Number(id),user.id);
  if(req.method==='GET')return id?(select()?send(res,200,select()):send(res,404,{error:'No encontrado.'})):send(res,200,db.prepare('SELECT * FROM '+table+' WHERE '+scope+' ORDER BY id DESC').all(user.id));
  if(req.method==='POST'&&!id){const values=input(await body(req));if(key!=='projects'&&!db.prepare('SELECT id FROM projects WHERE id=? AND owner_id=?').get(values[0],user.id))throw new ValidationError('El proyecto no existe.');if(user.demo&&db.prepare('SELECT COUNT(*) n FROM '+table+' WHERE '+scope).get(user.id).n>=100)return send(res,400,{error:'Límite de registros de la demo.'});const cols=key==='projects'?'owner_id,'+fields:fields,vals=key==='projects'?[user.id,...values]:values;const result=db.prepare('INSERT INTO '+table+' ('+cols+') VALUES ('+vals.map(()=>'?').join(',')+')').run(...vals);return send(res,201,{id:Number(result.lastInsertRowid)});}
  if(req.method==='PUT'&&id){if(!select())return send(res,404,{error:'No encontrado.'});const values=input(await body(req));if(key!=='projects'&&!db.prepare('SELECT id FROM projects WHERE id=? AND owner_id=?').get(values[0],user.id))throw new ValidationError('El proyecto no existe.');db.prepare('UPDATE '+table+' SET '+fields.split(',').map(f=>f+'=?').join(',')+' WHERE id=? AND '+scope).run(...values,Number(id),user.id);return send(res,200,{ok:true});}
  if(req.method==='DELETE'&&id){if(!select())return send(res,404,{error:'No encontrado.'});db.prepare('DELETE FROM '+table+' WHERE id=? AND '+scope).run(Number(id),user.id);return send(res,200,{ok:true});}return send(res,405,{error:'Método no permitido.'});
 }
 if(url.pathname.startsWith('/api/'))return send(res,404,{error:'Ruta no encontrada.'});
 if(req.method!=='GET')return send(res,405,{error:'Método no permitido.'});
 const path=url.pathname==='/'?'/index.html':url.pathname;
 if(!['/index.html','/styles.css','/app.js'].includes(path))return send(res,404,{error:'No encontrado.'});
 const contents=await readFile(resolve(root,'.'+path));res.writeHead(200,{'Content-Type':mime[extname(path)],'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});res.end(contents);
 }catch(error){if(error instanceof ValidationError)return send(res,400,{error:error.message});console.error(error.message);return send(res,500,{error:'No pudimos completar la operación.'});}});}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){const db=openDatabase(process.env.DB_PATH||'data/arqflow-v2.sqlite');const secure=process.env.NODE_ENV==='production';const server=createApp(db,{secure,allowRegistration:process.env.ALLOW_REGISTRATION!=='false',publicOrigin:process.env.PUBLIC_ORIGIN||process.env.RENDER_EXTERNAL_URL||''});server.listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1',()=>console.log('ArqFlow en http://localhost:'+server.address().port));}
