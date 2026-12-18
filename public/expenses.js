import { money } from './report-format.js';
import { icon, esc, date } from './utils.js';
import { btn, projectFilter, stats, sectionHead, empty } from './components.js';

export function expenses(state, filter, projectName) {
  const items = state.expenses.filter((e) => !filter || String(e.project_id) === filter),
    ps = state.projects.filter((p) => !filter || String(p.id) === filter),
    budget = ps.reduce((a, p) => a + p.budget, 0),
    spent = items.reduce((a, p) => a + p.amount, 0);
  return /* HTML */ `
    <div class="page-heading">
      <div>
        <h1>Presupuestos</h1>
        <p>Registrá los gastos de obra y comparalos con el presupuesto previsto.</p>
      </div>
      ${btn('Registrar gasto', 'expense')}
    </div>
    <div class="toolbar">
      ${projectFilter(state, filter)}
      <button class="button secondary" data-export>${icon('download')}Exportar CSV</button>
    </div>
    <div class="metrics three">
      ${stats('Presupuesto', money(budget), 'Total seleccionado', 'expenses')}
      ${stats('Gastado', money(spent), 'Gastos registrados', 'expenses')}
      ${stats('Saldo', money(budget - spent), spent > budget ? 'Presupuesto excedido' : 'Disponible según registros', 'expenses')}
    </div>
    <section class="panel expense-panel">
      ${sectionHead('Registro de gastos', `${items.length} movimientos`)}
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Concepto</th>
              <th>Proyecto</th>
              <th>Categoría</th>
              <th>Fecha</th>
              <th>Importe (ARS)</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${items
              .map(
                (e) => /* HTML */ `
                  <tr>
                    <td><strong>${esc(e.description)}</strong></td>
                    <td>${esc(projectName(e.project_id))}</td>
                    <td>${esc(e.category)}</td>
                    <td>${date(e.date)}</td>
                    <td>${money(e.amount)}</td>
                    <td>
                      <button
                        class="small-button"
                        data-edit="expense"
                        data-id="${e.id}"
                        aria-label="Editar gasto"
                      >
                        ${icon('edit')}
                      </button>
                    </td>
                  </tr>
                `,
              )
              .join('')}
          </tbody>
        </table>
      </div>
      ${items.length ? '' : empty('Todavía no hay gastos registrados.')}
    </section>
  `;
}
