import { icon, esc, isoToday, date } from './utils.js';
import { stages } from './options.js';
import { pill, btn, projectFilter, empty } from './components.js';

function taskCard(t, projectName) {
  return /* HTML */ `
    <article class="task-card">
      <div class="task-top">
        ${pill(t.priority)}
        <button class="small-button" data-edit="task" data-id="${t.id}" aria-label="Editar tarea">
          ${icon('edit')}
        </button>
      </div>
      <h3>${esc(t.title)}</h3>
      <p>${esc(projectName(t.project_id))}</p>
      <div class="task-meta">
        ${icon('calendar')}
        <span class="${t.due < isoToday() && t.stage !== 'Completada' ? 'late' : ''}">
          ${date(t.due)}
        </span>
      </div>
      <label class="task-status">
        Estado
        <select data-stage="${t.id}">
          ${stages
            .map(
              (s) => /* HTML */ `
                <option ${t.stage === s ? 'selected' : ''}>${s}</option>
              `,
            )
            .join('')}
        </select>
      </label>
    </article>
  `;
}
export function tasks(state, filter, projectName) {
  const items = state.tasks.filter((t) => !filter || String(t.project_id) === filter);
  return /* HTML */ `
    <div class="page-heading">
      <div>
        <h1>Tablero de tareas</h1>
        <p>Planificá actividades y actualizá su estado a medida que avanzan.</p>
      </div>
      ${btn('Nueva tarea', 'task')}
    </div>
    <div class="toolbar">${projectFilter(state, filter)}</div>
    <div class="kanban">
      ${stages
        .map((s) => {
          const own = items.filter((t) => t.stage === s);
          return /* HTML */ `
            <section class="kanban-col">
              <div class="kanban-head">
                <h2>
                  <span
                    class="stage-dot ${s === 'Completada' ? 'done' : s === 'En curso' ? 'running' : ''}"
                  ></span>
                  ${s}
                </h2>
                <span>${own.length}</span>
              </div>
              ${own.map((task) => taskCard(task, projectName)).join('') || empty('Sin tareas')}
            </section>
          `;
        })
        .join('')}
    </div>
  `;
}
