import { esc, icon } from './utils.js';
import { statusOptions } from './options.js';
import { btn, projectCard, empty } from './components.js';

export function selectedProjects(state, filter, search) {
  return state.projects.filter(
    (p) =>
      (!filter || p.status === filter) &&
      [p.name, p.client, p.location, p.type].join(' ').toLowerCase().includes(search.toLowerCase()),
  );
}
export function projects(state, filter, search) {
  return /* HTML */ `
    <div class="page-heading">
      <div>
        <h1>Proyectos</h1>
        <p>Administrá los datos, el presupuesto y las fechas de tus obras.</p>
      </div>
      ${btn('Nuevo proyecto', 'project')}
    </div>
    <div class="toolbar">
      <label class="search-box">
        ${icon('search')}
        <input id="search" placeholder="Buscar proyecto..." value="${esc(search)}" />
      </label>
      <label class="filter-label">
        Estado
        <select id="filter">
          <option value="">Todos</option>
          ${statusOptions
            .map(
              (s) => /* HTML */ `
                <option ${filter === s ? 'selected' : ''}>${s}</option>
              `,
            )
            .join('')}
        </select>
      </label>
    </div>
    <div id="project-results" class="project-grid">
      ${selectedProjects(state, filter, search).map(projectCard).join('') || empty('No se encontraron proyectos.')}
    </div>
  `;
}
