import test from 'node:test';
import assert from 'node:assert/strict';
import {projectInput,expenseInput,summarize,ValidationError} from '../src/domain.js';
import {openDatabase} from '../src/db.js';
import {createApp} from '../src/server.js';

const project={name:'Obra de prueba',client:'Cliente demo',location:'Buenos Aires',type:'Vivienda modular',status:'En obra',budget:1000,due:'2027-02-28'};
test('validates dates and budgets',()=>{assert.equal(projectInput(project)[5],1000);assert.throws(()=>projectInput({...project,due:'2027-02-30'}),ValidationError);assert.throws(()=>projectInput({...project,budget:-1}),ValidationError);assert.throws(()=>expenseInput({project_id:1,description:'Prueba',amount:0.001,category:'Otros',date:'2027-01-01'}),ValidationError);});
test('summaries reflect completed tasks and expenses',()=>{const summary=summarize([{...project,id:1}],[{project_id:1,stage:'Completada'},{project_id:1,stage:'Pendiente'}],[{project_id:1,amount:120}]);assert.equal(summary.projects[0].progress,50);assert.equal(summary.spent,120);assert.equal(summary.pending,1);});
test('seed data installed once',()=>{const db=openDatabase(':memory:');assert.equal(db.prepare('SELECT COUNT(*) count FROM projects').get().count,3);db.close();});
test('REST API: create, edit, validate and delete project/task/expense',async()=>{const db=openDatabase(':memory:',{seed:false});const server=createApp(db);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 const call=async(path,method='GET',value)=>{const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json'},...(value?{body:JSON.stringify(value)}:{})});return {status:r.status,data:await r.json()};};
 try{
  const p=await call('/api/projects','POST',project);assert.equal(p.status,201);const id=p.data.id;
  const task={project_id:id,title:'Planos',stage:'Pendiente',priority:'Alta',due:'2027-01-12'};
  const t=await call('/api/tasks','POST',task);assert.equal(t.status,201);
  assert.equal((await call('/api/tasks/'+t.data.id,'PUT',{...task,stage:'Completada'})).status,200);
  assert.equal((await call('/api/expenses','POST',{project_id:id,description:'Material',amount:200,category:'Materiales',date:'2027-01-01'})).status,201);
  assert.equal((await call('/api/tasks','POST',{...task,project_id:999})).status,400);
  const summary=await call('/api/dashboard');assert.equal(summary.data.spent,200);assert.equal(summary.data.projects[0].progress,100);
  assert.equal((await call('/api/projects/'+id,'DELETE')).status,200);
  assert.equal((await call('/api/dashboard')).data.tasks.length,0);
  assert.equal((await call('/api/dashboard')).data.expenses.length,0);
  const html=await fetch(base+'/');assert.equal(html.status,200);assert.match(await html.text(),/ArqFlow/);
 }finally{await new Promise(resolve=>server.close(resolve));db.close();}
});
