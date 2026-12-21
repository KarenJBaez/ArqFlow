import { esc, isoToday } from './utils.js';
import { statusOptions, stages, priorities, types, categories } from './options.js';

const input = (label, name, value = '', type = 'text', extra = '') => /* HTML */ `
  <label>
    ${label}
    <input name="${name}" type="${type}" value="${esc(value)}" required ${extra} />
  </label>
`;
const select = (label, name, options, value) => /* HTML */ `
  <label>
    ${label}
    <select name="${name}" ${name==='system'?'':'required'}>
      ${options
        .map((o) => {
          const [v, t] = Array.isArray(o) ? o : [o, o];
          return /* HTML */ `
            <option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>
              ${esc(t)}
            </option>
          `;
        })
        .join('')}
    </select>
  </label>
`;
export function editorFields(kind, p, projectOptions, filter) {
  if (kind === 'project') {
    return (
      input('Nombre del proyecto', 'name', p?.name) +
      input('Cliente', 'client', p?.client) +
      input('Ubicación', 'location', p?.location) +
      select('Tipo', 'type', types, p?.type) +
      select('Sistema constructivo', 'system', [['','Sin definir (según tipo de obra)'],'Tradicional','Steel framing','Contenedores','Reforma'], p?.system || '') +
      (!p ? '<label>Checklist inicial<select name="template"><option value="yes">Generar automáticamente</option><option value="no">Empezar sin tareas</option></select></label>' : '') +
      select('Estado', 'status', statusOptions, p?.status) +
      input(
        'Presupuesto (ARS)',
        'budget',
        p?.budget ?? 0,
        'number',
        'min="0" max="1000000000000" step="0.01"',
      ) +
      input('Fecha de entrega', 'due', p?.due || isoToday(), 'date')
    );
  }
  if (kind === 'task') {
    return (
      select('Proyecto', 'project_id', projectOptions, p?.project_id || filter) +
      input('Nombre de la tarea', 'title', p?.title) +
      select('Estado', 'stage', stages, p?.stage) +
      select('Prioridad', 'priority', priorities, p?.priority || 'Media') +
      input('Vencimiento', 'due', p?.due || isoToday(), 'date') +
      '<label>Inicio previsto<input name="start" type="date" value="'+esc(p?.start||'')+'"></label>' +
      input('Avance parcial (%)','progress',p?.stage==='Completada'?100:p?.progress??0,'number','min="0" max="100" step="1"') +
      input('Incidencia relativa','weight',p?.weight??1,'number','min="0.01" max="100" step="0.01"') +
      '<label>Responsable<input name="assignee" maxlength="120" value="'+esc(p?.assignee||'')+'"></label>' +
      '<label>Observaciones<textarea name="notes" maxlength="1500">'+esc(p?.notes||'')+'</textarea></label>' +
      '<label>Fotografía (JPG/PNG, máx. 550 KB)<input name="photoFile" type="file" accept="image/jpeg,image/png"></label>' +
      (p?.has_photo?'<label>Foto guardada<select name="remove_photo"><option value="no">Conservar</option><option value="yes">Eliminar</option></select></label>':'')
    );
  }
  return (
    select('Proyecto', 'project_id', projectOptions, p?.project_id || filter) +
    input('Concepto', 'description', p?.description) +
    input(
      'Importe (ARS)',
      'amount',
      p?.amount ?? '',
      'number',
      'min="0.01" max="1000000000000" step="0.01"',
    ) +
    select('Categoría', 'category', categories, p?.category) +
    input('Fecha', 'date', p?.date || isoToday(), 'date')
  );
}
