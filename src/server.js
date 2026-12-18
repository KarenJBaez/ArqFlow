import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve,dirname,extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db.js';
import { projectInput,taskInput,expenseInput,summarize,ValidationError } from './domain.js';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../public');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml'};
const resources={
 projects:{table:'projects',fields:'name,client,location,type,status,budget,due',input:projectInput},
 tasks:{table:'tasks',fields:'project_id,title,stage,priority,due',input:taskInput},
 expenses:{table:'expenses',fields:'project_id,description,amount,category,date',input:expenseInput}
};
function send(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
async function body(req){let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>32768)throw new ValidationError('Solicitud demasiado grande.');}try{const b=JSON.parse(raw);if(!b||typeof b!=='object'||Array.isArray(b))throw Error();return b;}catch{throw new ValidationError('JSON no válido.');}}
export function createApp(db){return createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/api/health')return send(res,200,{status:'ok'});
 if(url.pathname==='/api/dashboard'&&req.method==='GET'){const projects=db.prepare('SELECT * FROM projects ORDER BY id DESC').all(),tasks=db.prepare('SELECT * FROM tasks ORDER BY due,id').all(),expenses=db.prepare('SELECT * FROM expenses ORDER BY date DESC,id DESC').all();return send(res,200,{...summarize(projects,tasks,expenses),tasks,expenses});}
 const match=url.pathname.match(/^\/api\/(projects|tasks|expenses)(?:\/(\d+))?$/);
 if(match){const [,key,id]=match,{table,fields,input}=resources[key];const select=()=>db.prepare('SELECT * FROM '+table+' WHERE id=?').get(Number(id));
  if(req.method==='GET')return id?(select()?send(res,200,select()):send(res,404,{error:'No encontrado.'})):send(res,200,db.prepare('SELECT * FROM '+table+' ORDER BY id DESC').all());
  if(req.method==='POST'&&!id){const values=input(await body(req));if(key!=='projects'&&!db.prepare('SELECT id FROM projects WHERE id=?').get(values[0]))throw new ValidationError('El proyecto no existe.');const result=db.prepare('INSERT INTO '+table+' ('+fields+') VALUES ('+values.map(()=>'?').join(',')+')').run(...values);return send(res,201,{id:Number(result.lastInsertRowid)});}
  if(req.method==='PUT'&&id){if(!select())return send(res,404,{error:'No encontrado.'});const values=input(await body(req));if(key!=='projects'&&!db.prepare('SELECT id FROM projects WHERE id=?').get(values[0]))throw new ValidationError('El proyecto no existe.');db.prepare('UPDATE '+table+' SET '+fields.split(',').map(f=>f+'=?').join(',')+' WHERE id=?').run(...values,Number(id));return send(res,200,{ok:true});}
  if(req.method==='DELETE'&&id){if(!select())return send(res,404,{error:'No encontrado.'});db.prepare('DELETE FROM '+table+' WHERE id=?').run(Number(id));return send(res,200,{ok:true});}return send(res,405,{error:'Método no permitido.'});
 }
 if(url.pathname.startsWith('/api/'))return send(res,404,{error:'Ruta no encontrada.'});
 if(req.method!=='GET')return send(res,405,{error:'Método no permitido.'});
 const path=url.pathname==='/'?'/index.html':url.pathname;
 if(!['/index.html','/styles.css','/app.js'].includes(path))return send(res,404,{error:'No encontrado.'});
 const file=resolve(root,'.'+path);const contents=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)],'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});res.end(contents);
 }catch(error){if(error instanceof ValidationError)return send(res,400,{error:error.message});console.error(error.message);return send(res,500,{error:'No pudimos completar la operación.'});}});}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){const db=openDatabase(process.env.DB_PATH||'data/arqflow.sqlite');const server=createApp(db);server.listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1',()=>console.log('ArqFlow en http://localhost:'+server.address().port));}
