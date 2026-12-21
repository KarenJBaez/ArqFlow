import { request } from './api.js';
import { expenseCsv } from './report-format.js';
import { $, esc, today, icon } from './utils.js';
import { projectCard, empty } from './components.js';
import { dashboard } from './dashboard.js';
import { projects, selectedProjects } from './projects.js';
import { tasks } from './tasks.js';
import { expenses } from './expenses.js';
import { checklist } from './checklist.js';
import { editorFields } from './forms.js';

// Configuración inicial
document.querySelectorAll('[data-icon]').forEach((e) => (e.innerHTML = icon(e.dataset.icon)));
$('#today').textContent = today.toLocaleDateString('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

// Estado y comunicación con el servidor
let state = null,
  search = '',
  filter = '',
  editing = null,
  noticeTimer,
  activeView = '', currentAccount = null, detailSettings = null, detailId = 0;
const endpoint = { project: 'projects', task: 'tasks', expense: 'expenses' };
function api(path, options = {}) {
  return request(path, options, showLogin);
}
function toast(s) {
  const n = $('#notice');
  n.textContent = s;
  n.classList.add('visible');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => n.classList.remove('visible'), 3000);
}
async function refresh() {
  state = await api('dashboard');
  await renderDetail();
}
async function renderDetail() {
  const match=location.hash.match(/^#checklist\/(\d+)$/);
  detailId=match?Number(match[1]):0;
  detailSettings=null;
  if(detailId && state.projects.find(p=>p.id===detailId)?.role==='administrador' && !currentAccount.demo) {
    try {detailSettings=await api('projects/'+detailId+'/settings');} catch(e){toast(e.message);}
  }
  render();
}
const projectName = (id) => state.projects.find((p) => p.id === id)?.name || 'Proyecto eliminado';

// Navegación entre pantallas
const views = {
  dashboard: ['Resumen', () => dashboard(state, projectName)],
  projects: ['Proyectos', () => projects(state, filter, search)],
  tasks: ['Tareas', () => tasks(state, filter, projectName)],
  expenses: ['Presupuestos', () => expenses(state, filter, projectName)],
};
function render() {
  if (location.hash.startsWith('#checklist/')) { activeView='checklist'; $('#crumb').textContent='Estudio / Obra'; $('#main').innerHTML=checklist(state,detailId,detailSettings,currentAccount); return; }
  const view = Object.hasOwn(views, location.hash.slice(1)) ? location.hash.slice(1) : 'dashboard';
  if (view !== activeView) {
    filter = '';
    search = '';
    activeView = view;
  }
  $('#crumb').textContent = 'Estudio / ' + views[view][0];
  document.querySelectorAll('[data-nav]').forEach((a) => {
    a.classList.toggle('active', a.dataset.nav === view);
    if (a.dataset.nav === view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  $('#main').innerHTML = views[view][1]();
}

// Formularios de alta y edición
function openEditor(kind, id) {
  if (kind !== 'project' && !state.projects.length) {
    toast('Primero creá un proyecto.');
    return;
  }
  const p = id ? state[endpoint[kind]].find((x) => x.id === id) : null;
  editing = { kind, id };
  const projectOptions = state.projects.map((x) => [x.id, x.name]);
  $('#dialog-title').textContent =
    (id ? 'Editar ' : 'Nuevo ') + { project: 'proyecto', task: 'tarea', expense: 'gasto' }[kind];
  const fields = editorFields(kind, p, projectOptions, kind==='task' && detailId?String(detailId):filter);
  const role=state.projects.find(x=>x.id===(kind==='project'?id:p?.project_id||detailId))?.role;
  if (role==='cliente'||(role==='colaborador'&&kind!=='task')) {toast('No tenés permiso para editar.');return;}
  $('#fields').innerHTML =
    fields +
    (id && role!=='colaborador'
      ? /* HTML */ `
          <button class="delete-button" type="button" data-delete>
            Eliminar ${{ project: 'proyecto', task: 'tarea', expense: 'gasto' }[kind]}
          </button>
        `
      : '');
  if(role==='colaborador') for(const field of ['project_id','title','priority','due','start','weight','assignee']) {
    const el=$('#editor').elements[field]; if(el) {el.setAttribute('aria-readonly','true'); el.style.pointerEvents='none';el.tabIndex=-1;}
  }
  $('#form-error').textContent = '';
  $('#modal').showModal();
}
// Eventos de los formularios y las pantallas
$('#editor').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target),
    btn = e.target.querySelector('[type=submit]');
  btn.disabled = true;
  try {
    const values=Object.fromEntries(f);
    const file=f.get('photoFile');
    delete values.photoFile;
    if(file?.size) {
      if(file.size>550000||!['image/jpeg','image/png'].includes(file.type)) throw Error('Seleccioná una imagen JPG o PNG de hasta 550 KB.');
      values.photo=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file);});
    } else if(values.remove_photo==='yes') values.photo='';
    delete values.remove_photo;
    await api(endpoint[editing.kind] + (editing.id ? '/' + editing.id : ''), {
      method: editing.id ? 'PUT' : 'POST',
      body: JSON.stringify(values),
    });
    $('#modal').close();
    await refresh();
    toast('Cambios guardados.');
  } catch (err) {
    $('#form-error').textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});
$('#close-modal').onclick = $('#cancel-modal').onclick = () => $('#modal').close();
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || !state) return;
  const d = b.dataset;
  if(d.checknew) openEditor('task');
  if(d.photo) {
    try {
      const {photo}=await api('projects/'+detailId+'/photo/'+d.photo);
      if(photo) {const img=document.createElement('img');img.src=photo;img.alt='Fotografía de avance';img.className='task-photo';$('#photo-'+d.photo).replaceChildren(img);}
    } catch(err){toast(err.message);}
  }
  if('sendweekly' in d || d.removeMember) {
    b.disabled=true;
    try {
      if(d.removeMember) {
        if(!confirm('¿Quitar este acceso?')) return;
        await api('projects/'+detailId+'/settings',{method:'PUT',body:JSON.stringify({...detailSettings,remove:d.removeMember})});
      } else {await api('projects/'+detailId+'/weekly',{method:'POST',body:'{}'});toast('Informe procesado.');}
      await refresh();
    } catch(err){toast(err.message);} finally {b.disabled=false;}
  }
  if (d.new) openEditor(d.new);
  if (d.edit) openEditor(d.edit, Number(d.id));
  if ('delete' in d) {
    const extra = editing.kind === 'project' ? ' También se eliminarán sus tareas y gastos.' : '';
    if (confirm('¿Eliminar el registro?' + extra)) {
      try {
        await api(endpoint[editing.kind] + '/' + editing.id, { method: 'DELETE', body: '{}' });
        $('#modal').close();
        await refresh();
        toast('Registro eliminado.');
      } catch (err) {
        $('#form-error').textContent = err.message;
      }
    }
  }
  if (d.complete) {
    const task = state.tasks.find((t) => t.id === Number(d.complete));
    try {
      await api('tasks/' + task.id, {
        method: 'PUT',
        body: JSON.stringify({ ...task, stage: 'Completada' }),
      });
      await refresh();
      toast('Tarea completada.');
    } catch (err) {
      toast(err.message);
    }
  }
  if ('export' in d) {
    const csv = expenseCsv(state.expenses, projectName, filter);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'arqflow-gastos.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'search') {
    search = e.target.value;
    $('#project-results').innerHTML =
      selectedProjects(state, filter, search).map(projectCard).join('') ||
      empty('No se encontraron proyectos.');
  }
});
document.addEventListener('change', async (e) => {
  if(e.target.dataset.tick) {
    const t=state.tasks.find(t=>t.id===Number(e.target.dataset.tick));
    e.target.disabled=true;
    try {await api('tasks/'+t.id,{method:'PUT',body:JSON.stringify({...t,stage:e.target.checked?'Completada':'Pendiente',progress:e.target.checked?100:0})}); await refresh();}
    catch(err){toast(err.message);render();}
  }
  if (e.target.id === 'filter') {
    filter = e.target.value;
    render();
  }
  if (e.target.dataset.stage) {
    const task = state.tasks.find((t) => t.id === Number(e.target.dataset.stage));
    try {
      await api('tasks/' + task.id, {
        method: 'PUT',
        body: JSON.stringify({ ...task, stage: e.target.value }),
      });
      await refresh();
      toast('Estado actualizado.');
    } catch (err) {
      toast(err.message);
      render();
    }
  }
});
$('#menu').onclick = () => document.querySelector('.sidebar').classList.toggle('open');
document.addEventListener('submit',async e=>{
  const id=e.target.id;
  if(!['template-form','weekly-settings','invite-form'].includes(id)) return;
  e.preventDefault();
  const b=e.target.querySelector('button[type=submit],button:not([type])');
  if(b)b.disabled=true;
  try {
    const values=Object.fromEntries(new FormData(e.target));
    if(id==='template-form') await api('projects/'+detailId+'/checklist',{method:'POST',body:JSON.stringify(values)});
    if(id==='weekly-settings') await api('projects/'+detailId+'/settings',{method:'PUT',body:JSON.stringify({...values,weekly:values.weekly==='on'})});
    if(id==='invite-form') {
      const r=await api('projects/'+detailId+'/invite',{method:'POST',body:JSON.stringify(values)});
      const link=location.origin+'/#invite='+r.invite;
      await renderDetail();
      const el=$('#invite-result'); const input=document.createElement('input');input.readOnly=true;input.value=link;el.append('Compartí este enlace privado con la persona invitada (vence en 7 días): ',input);input.select();
      return;
    }
    await refresh();toast('Cambios guardados.');
  } catch(err){toast(err.message);} finally {if(b)b.disabled=false;}
});
window.addEventListener('hashchange', async () => {
  if (state) {
    await renderDetail();
    document.querySelector('.sidebar').classList.remove('open');
    $('#main').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
});
// Acceso a la cuenta y demo pública
let registering = false,
  registrationEnabled = false,
  accountEnabled = false,
  inviteRequired = false;
function showLogin() {
  state = null;
  $('#app-shell').hidden = true;
  $('#auth-screen').hidden = false;
  $('#account-section').hidden = !accountEnabled;
  $('#register-toggle').hidden = !registrationEnabled;
  if ($('#modal').open) $('#modal').close();
}
async function showApp(user) {
  currentAccount=user;
  $('#auth-screen').hidden = true;
  $('#app-shell').hidden = false;
  $('#account-name').textContent = user.name;
  $('#account-detail').textContent = user.demo
    ? 'Datos ficticios · sesión temporal'
    : 'Espacio privado · proyectos guardados';
  $('#logout').textContent = 'Salir';
  await refresh();
}
async function enter(kind, body = {}) {
  const error = $('#auth-error');
  error.textContent = '';
  const controls = [$('#demo-login'), $('#auth-submit')];
  controls.forEach((b) => (b.disabled = true));
  try {
    const data = await api('auth/' + kind, { method: 'POST', body: JSON.stringify(body) });
    $('#auth-form').reset();
    if(kind==='accept-invite') history.replaceState(null,'',location.pathname+'#projects');
    await showApp(data.user);
  } catch (e) {
    error.textContent = e.message;
  } finally {
    controls.forEach((b) => (b.disabled = false));
  }
}
$('#demo-login').onclick = () => enter('demo');
$('#auth-form').onsubmit = (e) => {
  e.preventDefault();
  const invite=location.hash.match(/^#invite=(.+)$/)?.[1];
  const body=Object.fromEntries(new FormData(e.target));
  if(invite) {body.invite=invite;enter('accept-invite',body);} else enter(registering ? 'register' : 'login',body);
};
$('#register-toggle').onclick = () => {
  registering = !registering;
  $('#auth-name-label').hidden = !registering;
  $('#auth-name').required = registering;
  $('#invite-label').hidden = !(registering && inviteRequired);
  $('#auth-form').elements.invite.required = registering && inviteRequired;
  $('#auth-submit').textContent = registering ? 'Crear cuenta' : 'Ingresar';
  $('#register-toggle').textContent = registering
    ? 'Ya tengo una cuenta'
    : 'Activar cuenta privada';
  $('#auth-form').elements.password.autocomplete = registering
    ? 'new-password'
    : 'current-password';
};
$('#logout').onclick = async () => {
  try {
    await api('auth/logout', { method: 'POST', body: '{}' });
    showLogin();
  } catch (e) {
    toast(e.message);
  }
};
try {
  const session = await api('auth/session');
  registrationEnabled = session.allowRegistration;
  accountEnabled = session.accountEnabled;
  inviteRequired = session.inviteRequired;
  if(location.hash.startsWith('#invite=')) {
    showLogin();$('#account-section').hidden=false;$('#auth-name-label').hidden=false;$('#auth-name').required=false;$('#auth-submit').textContent='Aceptar invitación';$('#register-toggle').hidden=true;
    $('#auth-note').textContent='Ingresá con tu correo invitado. Si es tu primera vez, completá nombre y elegí una contraseña de al menos 12 caracteres.';
  } else if (session.user) await showApp(session.user);
  else showLogin();
} catch (e) {
  $('#app-shell').hidden = false;
  $('#main').innerHTML = /* HTML */ `
    <div class="empty">
      <h2>No pudimos conectar con ArqFlow</h2>
      <p>${esc(e.message)}</p>
      <button class="button primary" id="retry">Reintentar</button>
    </div>
  `;
  $('#retry').onclick = () => location.reload();
}
