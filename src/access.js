import { randomBytes, createHash } from 'node:crypto';
import { ValidationError } from './domain.js';
const hash = token => createHash('sha256').update(token).digest('hex');
export const roles = ['director','colaborador','cliente'];
export const validEmail = value => typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
export async function accessFor(db,user,projectId) {
  const own = await db.find('projects',projectId,user);
  if (own) return {project:own,actor:user,role:'administrador'};
  if (user.demo) return null;
  const project = await db.getProject(projectId);
  if (!project || project.expiresAt) return null;
  const settings = await db.getSettings(projectId);
  const member = (settings.members || []).find(m=>m.userId===user.id);
  return member ? {project,actor:{id:project.owner_id,demo:0},role:member.role} : null;
}
export async function inviteMember(db,project,settings,body) {
  const email=String(body.email||'').trim().toLowerCase();
  if (!validEmail(email) || !roles.includes(body.role)) throw new ValidationError('Correo o rol no válido.');
  const members=settings.members || [];
  if (members.length>=20 && !members.some(m=>m.email===email)) throw new ValidationError('Máximo 20 miembros por obra.');
  const token=randomBytes(32).toString('hex');
  const member={ email,role:body.role,tokenHash:hash(token), expires:Date.now()+7*86400000 };
  await db.setSettings(project.id,{...settings,members:[...members.filter(m=>m.email!==email),member]});
  return project.id+'.'+token;
}
export async function checkInvite(db, value, email) {
  const match=String(value||'').match(/^(\d+)\.([a-f0-9]{64})$/);
  if (!match) return null;
  const id=Number(match[1]), project=await db.getProject(id);
  if (!project || project.expiresAt) return null;
  const settings=await db.getSettings(id);
  const member=(settings.members||[]).find(m=>m.email===email && m.expires>Date.now() && m.tokenHash===hash(match[2]));
  return member ? {id,settings,member} : null;
}
export async function redeemInvite(db,invite,user) {
  await db.setSettings(invite.id,{...invite.settings,members:invite.settings.members.map(m=>m.email===invite.member.email ? {email:m.email,role:m.role,userId:user.id} : m)});
}
