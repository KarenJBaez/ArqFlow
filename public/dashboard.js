import { money } from './report-format.js';
import { esc, icon, date, isoToday } from './utils.js';
import { btn, stats, sectionHead, projectCard, empty } from './components.js';

export function dashboard(state, projectName) {
  const p = state.projects,
    ratio = state.budget ? Math.round((state.spent / state.budget) * 100) : 0,
    upcoming = state.tasks.filter((t) => t.stage !== 'Completada').slice(0, 5);
  return /* HTML */ `
    <div class="page-heading">
      <div>
        <h1>Resumen del estudio</h1>
        <p>Organizá tus obras, controlá los costos y seguí cada etapa.</p>
      </div>
      ${btn('Nuevo proyecto', 'project')}
    </div>
    <div class="metrics">
      ${stats('Proyectos activos', state.activeProjects, `${state.totalProjects} proyectos en total`, 'projects')}
      ${stats('Tareas pendientes', state.pending, `${state.completed} tareas completadas`, 'tasks')}
      ${stats('Presupuesto total', money(state.budget), 'Presupuesto de todos los proyectos', 'expenses')}
      ${stats('Gastos registrados', money(state.spent), `${ratio}% del presupuesto total`, 'expenses')}
    </div>
    <section class="section">
      ${sectionHead('Proyectos', 'Seguimiento de tus obras', '<a class="text-link" href="#projects">Ver proyectos ' + icon('arrow') + '</a>')}
      <div class="project-grid">
        ${p.length ? p.slice(0, 3).map(projectCard).join('') : empty('Creá tu primer proyecto.')}
      </div>
    </section>
    <div class="lower-grid">
      <section class="panel">
        ${sectionHead('Próximas tareas', 'Ordenadas por vencimiento', '<a class="text-link" href="#tasks">Ver tablero ' + icon('arrow') + '</a>')}
        <div class="upcoming">
          ${
            upcoming.length
              ? upcoming
                  .map(
                    (t) => /* HTML */ `
                      <div class="upcoming-item">
                        <button
                          class="task-check"
                          aria-label="Completar ${esc(t.title)}"
                          data-complete="${t.id}"
                        >
                          ${icon('check')}
                        </button>
                        <div>
                          <strong>${esc(t.title)}</strong>
                          <small>${esc(projectName(t.project_id))}</small>
                        </div>
                        <span class="task-date ${t.due < isoToday() ? 'late' : ''}">
                          ${date(t.due)}
                        </span>
                      </div>
                    `,
                  )
                  .join('')
              : empty('No tenés tareas pendientes.')
          }
        </div>
      </section>
      <section class="panel">
        ${sectionHead('Control presupuestario', 'Gasto registrado por proyecto')}
        <div class="budget-bars">
          ${
            p.length
              ? p
                  .map((x) => {
                    const r = x.budget ? Math.round((x.spent / x.budget) * 100) : 0;
                    return /* HTML */ `
                      <div class="budget-row">
                        <div>
                          <strong>${esc(x.name)}</strong>
                          <span>${money(x.spent)} / ${money(x.budget)}</span>
                        </div>
                        <div class="track ${x.spent > x.budget ? 'over' : ''}">
                          <span style="width:${Math.min(100, r)}%"></span>
                        </div>
                        <small>
                          ${x.budget ? r + '% utilizado' : x.spent ? 'Sin presupuesto' : 'Sin movimientos'}
                        </small>
                      </div>
                    `;
                  })
                  .join('')
              : empty('No hay proyectos registrados.')
          }
        </div>
        <a class="text-link" href="#expenses">Ver presupuestos ${icon('arrow')}</a>
      </section>
    </div>
  `;
}
