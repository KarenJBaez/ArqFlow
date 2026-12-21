import { createHash } from 'node:crypto';
import { Writable } from 'node:stream';
import { projectReport } from './report.js';
import { summarize } from './domain.js';

export function weekWindow(now = new Date()) {
  const local = new Date(now.getTime() - 3 * 3600000);
  const days = (local.getUTCDay() + 2) % 7;
  const friday = new Date(local);
  friday.setUTCDate(friday.getUTCDate() - days);
  friday.setUTCHours(17,0,0,0);
  if (friday > local) friday.setUTCDate(friday.getUTCDate() - 7);
  const end = friday.toISOString().slice(0,10);
  friday.setUTCDate(friday.getUTCDate()-6);
  return { start: friday.toISOString().slice(0,10), end };
}
export const emailConfigured = (env = process.env) => Boolean(env.RESEND_API_KEY && env.REPORT_FROM && env.WEEKLY_JOB_SECRET?.length >= 32);
export async function pdfBuffer(project,tasks,expenses,weekly) {
  const chunks = [];
  const sink = new Writable({write(chunk,_,cb){chunks.push(chunk);cb();}});
  sink.writeHead = () => {};
  const result = new Promise((resolve,reject) => {sink.on('finish',()=>resolve(Buffer.concat(chunks)));sink.on('error',reject);});
  projectReport(sink,project,tasks,expenses,weekly);
  return result;
}
export async function sendMail({recipient, project, pdf, key},env=process.env) {
  const response = await fetch('https://api.resend.com/emails',{
    method:'POST', headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':createHash('sha256').update(key).digest('hex')},
    body:JSON.stringify({from: env.REPORT_FROM,to:[recipient],subject:'ArqFlow | Informe de obra: '+project.name,text:'Adjuntamos el informe de avance de '+project.name+'. Podés consultar los registros actualizados desde ArqFlow.',attachments:[{filename:'arqflow-informe.pdf',content:pdf.toString('base64')}]}),
    signal:AbortSignal.timeout(15000)
  });
  if (!response.ok) throw Error('El proveedor no aceptó el correo.');
}
export function makeWeekly(project,tasks,expenses,settings,now=new Date()) {
  const window=weekWindow(now), previous=(settings.history || []).filter(h=>h.end<window.end).at(-1);
  const current = summarize([project],tasks,expenses).projects[0];
  return { ...window, progress:current.progress, spent:current.spent, delta:previous ? current.progress-previous.progress : null,
    changes:tasks.filter(t=>t.updated_at && t.updated_at.slice(0,10)>=window.start && t.updated_at.slice(0,10)<=window.end).map(t=>t.title+' — '+t.stage),
    overdue:tasks.filter(t=>t.stage!=='Completada' && t.due<window.end).length };
}
