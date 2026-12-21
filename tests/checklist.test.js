import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { openDatabase } from '../src/db.js';
import { templateTasks, systems } from '../src/checklists.js';
import { weekWindow, makeWeekly } from '../src/weekly.js';
const p={name:'Obra',client:'Cliente',location:'Moreno',type:'Vivienda modular',system:'Contenedores',status:'En obra',budget:1000,due:'2027-02-01',template:'yes'};
test('plantillas y período semanal argentino',()=>{
  for(const system of systems) {
    const tasks=templateTasks({id:1,due:p.due},system);
    assert.ok(tasks.length>=5);
    assert.equal(tasks.reduce((s,t)=>s+t[6],0),100);
  }
  assert.deepEqual(weekWindow(new Date('2026-12-25T20:05:00Z')),{start:'2026-12-19',end:'2026-12-25'});
  assert.equal(weekWindow(new Date('2026-12-25T19:59:00Z')).end,'2026-12-18');
  assert.equal(makeWeekly({...p,id:1},[],[],{},new Date('2026-12-25T20:05:00Z')).delta,null);
});
test('checklist, invitaciones, acceso por obra, envío de prueba e historial',async()=>{
  const db=openDatabase(':memory:');
  const deliveries=[];
  const server=createApp(db,{env:{RESEND_API_KEY:'test',REPORT_FROM:'test@example.com',WEEKLY_JOB_SECRET:'a'.repeat(32)},mailer:async x=>{deliveries.push(x);assert.equal(x.pdf.subarray(0,4).toString(),'%PDF');}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  async function call(path,method='GET',data,cookie){
    const res=await fetch(base+'/api/'+path,{method,headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},...(data?{body:JSON.stringify(data)}:{})});
    return {status:res.status,data:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]};
  }
  try {
    const owner=await call('auth/register','POST',{name:'Propietaria',email:'owner@example.com',password:'test-password-123'});
    const created=await call('projects','POST',p,owner.cookie);
    const id=created.data.id;
    const secret=await call('projects','POST',{...p,name:'Privada',template:'no'},owner.cookie);
    let d=await call('dashboard','GET',null,owner.cookie);
    const tasks=d.data.tasks.filter(t=>t.project_id===id);
    assert.equal(tasks.length,11);
    const task=tasks.find(t=>t.weight===17);
    assert.equal((await call('tasks/'+task.id,'PUT',{...task,stage:'En curso',progress:50},owner.cookie)).status,200);
    d=await call('dashboard','GET',null,owner.cookie);
    assert.equal(d.data.projects.find(p=>p.id===id).progress,9);
    assert.equal((await call('projects/'+id+'/checklist','POST',{system:'Contenedores'},owner.cookie)).status,409);
    const invite=await call('projects/'+id+'/invite','POST',{email:'client@example.com',role:'cliente'},owner.cookie);
    assert.equal(invite.status,201);
    const guest=await call('auth/accept-invite','POST',{name:'Cliente',email:'client@example.com',password:'test-password-123',invite:invite.data.invite});
    assert.equal(guest.status,200);
    assert.equal((await call('auth/accept-invite','POST',{email:'client@example.com',password:'test-password-123',invite:invite.data.invite})).status,403);
    const view=await call('dashboard','GET',null,guest.cookie);
    assert.equal(view.data.projects.length,1);
    assert.equal(view.data.projects[0].role,'cliente');
    assert.equal((await call('projects/'+secret.data.id,'GET',null,guest.cookie)).status,404);
    assert.equal((await call('tasks/'+task.id,'PUT',{...task,stage:'Completada'},guest.cookie)).status,403);
    assert.equal((await call('projects/'+id+'/settings','GET',null,guest.cookie)).status,403);
    const invite2=await call('projects/'+id+'/invite','POST',{email:'worker@example.com',role:'colaborador'},owner.cookie);
    const worker=await call('auth/accept-invite','POST',{name:'Obrero',email:'worker@example.com',password:'test-password-123',invite:invite2.data.invite});
    assert.equal(worker.status,200);
    assert.equal((await call('tasks/'+task.id,'PUT',{...task,title:'Nombre alterado',stage:'Completada'},worker.cookie)).status,200);
    const changed=await call('tasks/'+task.id,'GET',null,owner.cookie);
    assert.equal(changed.data.title,task.title);
    assert.equal(changed.data.progress,100);
    assert.equal((await call('projects/'+id+'/settings','PUT',{weekly:true,recipient:'owner@example.com'},owner.cookie)).status,200);
    assert.equal((await call('projects/'+id+'/weekly','POST',{},owner.cookie)).status,200);
    assert.equal(deliveries.length,3);
    assert.equal((await call('projects/'+id+'/weekly','POST',{},owner.cookie)).status,200);
    assert.equal(deliveries.length,3);
    const demo=await call('auth/demo','POST',{});
    assert.equal((await call('projects/'+id+'/weekly','POST',{},demo.cookie)).status,404);
    assert.equal((await call('projects/'+id+'/settings','PUT',{weekly:true,recipient:'owner@example.com',remove:'client@example.com'},owner.cookie)).status,200);
    assert.equal((await call('projects/'+id,'GET',null,guest.cookie)).status,404);
  } finally {await new Promise(r=>server.close(r));db.close();}
});
