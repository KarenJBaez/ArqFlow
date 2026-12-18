import { request } from './api.js';
import { expenseCsv } from './report-format.js';
import { $, esc, today, icon } from './utils.js';
import { projectCard, empty } from './components.js';
import { dashboard } from './dashboard.js';
import { projects, selectedProjects } from './projects.js';
import { tasks } from './tasks.js';
import { expenses } from './expenses.js';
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
  activeView = '';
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
  const fields = editorFields(kind, p, projectOptions, filter);
  $('#fields').innerHTML =
    fields +
    (id
      ? /* HTML */ `
          <button class="delete-button" type="button" data-delete>
            Eliminar ${{ project: 'proyecto', task: 'tarea', expense: 'gasto' }[kind]}
          </button>
        `
      : '');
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
    await api(endpoint[editing.kind] + (editing.id ? '/' + editing.id : ''), {
      method: editing.id ? 'PUT' : 'POST',
      body: JSON.stringify(Object.fromEntries(f)),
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
window.addEventListener('hashchange', () => {
  if (state) {
    render();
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
  enter(registering ? 'register' : 'login', Object.fromEntries(new FormData(e.target)));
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
  if (session.user) await showApp(session.user);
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
