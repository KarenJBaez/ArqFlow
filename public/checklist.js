import { esc, date, isoToday } from './utils.js';
import { money } from './report-format.js';
import { progress, pill } from './components.js';

const systems=['Tradicional','Steel framing','Contenedores','Reforma'];
const inferredSystem=p=>p.type==='Vivienda modular'?'Contenedores':p.type==='Reforma interior'?'Reforma':'Tradicional';
const roles={administrador:'Administrador',director:'Director de obra',colaborador:'Colaborador',cliente:'Cliente'};
export function checklist(state,id,settings,user) {
  const p=state.projects.find(p=>p.id===id);
  if(!p) return '<div class="empty">Seleccioná una obra desde Proyectos.</div>';
  const tasks=state.tasks.filter(t=>t.project_id===id);
  const owner=p.role==='administrador';
  const manage=owner||p.role==='director';
  const update=p.role!=='cliente';
  return `<div class="page-heading"><div><a class="text-link" href="#projects">← Proyectos</a><h1>${esc(p.name)}</h1><p>${esc(p.type)} · ${esc(p.system||'Sistema sin definir')} · ${roles[p.role]||''}</p></div>
    <a class="button secondary" href="/api/projects/${id}/report.pdf" download>Descargar PDF</a></div>
    <div class="checklist-summary">
      <article class="panel"><small>Avance ponderado estimado</small><h2>${p.progress}%</h2>${progress(p)}<p>${p.completed_tasks} de ${p.task_count} tareas completas</p></article>
      <article class="panel"><small>Presupuesto consumido</small><h2>${p.budget?Math.round(p.spent/p.budget*100):0}%</h2><p>${money(p.spent)} de ${money(p.budget)}</p></article>
      <article class="panel"><small>Tareas atrasadas</small><h2>${tasks.filter(t=>t.stage!=='Completada'&&t.due<isoToday()).length}</h2><p>Según vencimientos registrados</p></article>
    </div>
    <section class="panel checklist-panel"><div class="section-heading"><div><h2>Checklist de obra</h2><p>Incidencias relativas editables; el avance no es una certificación técnica.</p></div>${manage?`<button class="button primary" data-checknew="${id}">+ Tarea</button>`:''}</div>
    ${!tasks.length&&manage?`<form id="template-form"><label>Sistema constructivo<select name="system">${systems.map(s=>`<option ${s===(p.system||inferredSystem(p))?'selected':''}>${s}</option>`).join('')}</select></label><button class="button secondary" type="submit">Generar checklist inicial</button></form>`:''}
    ${tasks.length?tasks.map(t=>`<article class="check-row"><label class="check-title"><input type="checkbox" data-tick="${t.id}" ${t.stage==='Completada'?'checked':''} ${update?'':'disabled'}><span><strong>${esc(t.title)}</strong><small>${esc(t.assignee||'Sin responsable')} · ${date(t.due)} · Incidencia ${t.weight??1}</small></span></label><div class="check-actions">${pill(t.stage)}<span>${t.stage==='Completada'?100:t.progress??0}%</span>${update?`<button class="small-button" data-edit="task" data-id="${t.id}">Editar</button>`:''}</div>${t.notes?`<p class="check-note">${esc(t.notes)}</p>`:''}${t.has_photo?`<button class="text-link" data-photo="${t.id}">Ver fotografía</button><div id="photo-${t.id}"></div>`:''}</article>`).join(''):'<p>Sin tareas registradas.</p>'}</section>
    ${owner?`<section class="panel checklist-panel"><h2>Informes semanales y acceso</h2><p>Viernes a partir de las 17 h (Argentina). Se envían a miembros que aceptaron la invitación y a tu correo si lo habilitás.</p>
      ${user.demo?'<p>La demo no envía correos ni invita usuarios reales.</p>':settings?`<form id="weekly-settings"><label class="check-title"><input type="checkbox" name="weekly" ${settings.weekly?'checked':''}>Activar envío semanal</label><label>Mi correo de cuenta<input type="email" name="recipient" value="${esc(settings.recipient)}" placeholder="Opcional"></label><button class="button secondary" type="submit">Guardar configuración</button></form><p>${settings.configured?'Servicio de correo configurado.':'Envío pendiente de configuración del servicio de correo.'}</p><button class="button secondary" data-sendweekly ${settings.configured?'':'disabled'}>Enviar informe de esta semana</button>
      <h3>Usuarios de esta obra</h3><form id="invite-form"><label>Correo<input required name="email" type="email"></label><label>Rol<select name="role"><option value="cliente">Cliente</option><option value="colaborador">Colaborador</option><option value="director">Director de obra</option></select></label><button type="submit" class="button primary">Crear invitación</button></form><div id="invite-result"></div>
      ${settings.members.map(m=>`<div class="check-row"><span>${esc(m.email)} · ${roles[m.role]} · ${m.accepted?'Aceptada':'Pendiente'}</span><button class="small-button" data-remove-member="${esc(m.email)}">Quitar</button></div>`).join('')}
      <h3>Historial de envíos</h3>${settings.history.length?settings.history.slice().reverse().map(h=>`<p>${esc(h.end)} · ${h.progress}% de avance · ${h.sent.length} envíos aceptados</p>`).join(''):'<p>Todavía no se enviaron informes.</p>'}`:'<p>Cargando configuración…</p>'}</section>`:''}`;
}
