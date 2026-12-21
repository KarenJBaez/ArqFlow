import { money } from './report-format.js';
import { esc, icon, date } from './utils.js';

export const pill = (s) => /* HTML */ `
  <span
    class="pill ${{ 'En obra': 'green', 'En curso': 'green', Completada: 'green', Finalizado: 'green', Planificación: 'neutral', Pendiente: 'neutral', Alta: 'red', Media: 'amber', Baja: 'neutral' }[s] || 'neutral'}"
  >
    ${esc(s)}
  </span>
`;
export const progress = (p) => /* HTML */ `
  <div
    class="track"
    role="progressbar"
    aria-label="Avance ponderado estimado"
    aria-valuenow="${p.progress}"
    aria-valuemin="0"
    aria-valuemax="100"
  >
    <span style="width:${p.progress}%"></span>
  </div>
`;
export const btn = (label, kind, css = 'primary') => /* HTML */ `
  <button class="button ${css}" data-new="${kind}">${icon('plus')}${label}</button>
`;
export const projectCard = (p) => /* HTML */ `
  <article class="project-card">
    <div class="project-heading">
      <div class="project-icon">${icon('building')}</div>
      ${pill(p.status)}
    </div>
    <h3>${esc(p.name)}</h3>
    <p>${esc(p.type)} · ${esc(p.location)}</p>
    <div class="progress-label">
      <span>Avance estimado</span>
      <strong>${p.progress}%</strong>
    </div>
    ${progress(p)}
    <div class="project-foot">
      <div>
        <small>Presupuesto</small>
        <strong>${money(p.budget)}</strong>
      </div>
      <button ${['cliente','colaborador'].includes(p.role)?'hidden':''} class="small-button" data-edit="project" data-id="${p.id}">
        Editar ${icon('edit')}
      </button>
    </div>
    <div class="project-date">${icon('calendar')} Entrega: ${date(p.due)}</div>
    <a class="button secondary checklist-link" href="#checklist/${p.id}">Ver obra y checklist</a>
    <a class="report-link" href="/api/projects/${p.id}/report.pdf" download>
      ${icon('download')} Descargar informe PDF
    </a>
  </article>
`;
export const sectionHead = (title, caption, action = '') => /* HTML */ `
  <div class="section-heading">
    <div>
      <h2>${title}</h2>
      ${
        caption
          ? /* HTML */ `
              <p>${caption}</p>
            `
          : ''
      }
    </div>
    ${action}
  </div>
`;
export const stats = (label, value, sub, i) => /* HTML */ `
  <article class="metric">
    <div class="metric-top">
      <span>${label}</span>
      <div class="metric-icon">${icon(i)}</div>
    </div>
    <strong>${value}</strong>
    <p>${sub}</p>
  </article>
`;
export const empty = (s) => /* HTML */ `
  <div class="empty">${esc(s)}</div>
`;
export function projectFilter(state, filter) {
  return /* HTML */ `
    <label class="filter-label">
      Proyecto
      <select id="filter">
        <option value="">Todos los proyectos</option>
        ${state.projects
          .map(
            (p) => /* HTML */ `
              <option value="${p.id}" ${String(p.id) === filter ? 'selected' : ''}>
                ${esc(p.name)}
              </option>
            `,
          )
          .join('')}
      </select>
    </label>
  `;
}
