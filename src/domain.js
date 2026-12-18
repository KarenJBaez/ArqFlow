export const statuses = ['Planificación', 'En obra', 'Finalizado'];
export const stages = ['Pendiente', 'En curso', 'Completada'];
export const priorities = ['Alta', 'Media', 'Baja'];
export const types = [
  'Vivienda unifamiliar',
  'Reforma interior',
  'Vivienda modular',
  'Edificio',
  'Otro',
];
export const categories = ['Materiales', 'Mano de obra', 'Honorarios', 'Logística', 'Otros'];
export class ValidationError extends Error {}
function str(value, label, max = 120) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max)
    throw new ValidationError(label + ' no válido.');
  return value.trim();
}
function opt(value, allowed, label) {
  if (!allowed.includes(value)) throw new ValidationError(label + ' no válido.');
  return value;
}
function number(value, label, min = 0) {
  if (
    value === '' ||
    value === null ||
    typeof value === 'boolean' ||
    !['string', 'number'].includes(typeof value)
  )
    throw new ValidationError(label + ' no válido.');
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > 1e12) throw new ValidationError(label + ' no válido.');
  return Math.round(n * 100) / 100;
}
function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new ValidationError('Fecha no válida.');
  const d = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(d.valueOf()) || d.toISOString().slice(0, 10) !== value)
    throw new ValidationError('Fecha no válida.');
  return value;
}
function projectId(v) {
  const id = Number(v);
  if (!Number.isSafeInteger(id) || id < 1) throw new ValidationError('Proyecto no válido.');
  return id;
}
export function projectInput(b) {
  return [
    str(b.name, 'Nombre'),
    str(b.client, 'Cliente'),
    str(b.location, 'Ubicación'),
    opt(b.type, types, 'Tipo'),
    opt(b.status, statuses, 'Estado'),
    number(b.budget, 'Presupuesto'),
    date(b.due),
  ];
}
export function taskInput(b) {
  return [
    projectId(b.project_id),
    str(b.title, 'Tarea'),
    opt(b.stage, stages, 'Estado'),
    opt(b.priority, priorities, 'Prioridad'),
    date(b.due),
  ];
}
export function expenseInput(b) {
  return [
    projectId(b.project_id),
    str(b.description, 'Concepto'),
    number(b.amount, 'Importe', 0.01),
    opt(b.category, categories, 'Categoría'),
    date(b.date),
  ];
}
export function summarize(projects, tasks, expenses) {
  const list = projects.map((p) => {
    const own = tasks.filter((t) => t.project_id === p.id),
      done = own.filter((t) => t.stage === 'Completada').length,
      spent = expenses.filter((e) => e.project_id === p.id).reduce((s, e) => s + e.amount, 0);
    return {
      ...p,
      task_count: own.length,
      completed_tasks: done,
      progress: own.length ? Math.round((done / own.length) * 100) : 0,
      spent: Math.round(spent * 100) / 100,
    };
  });
  return {
    projects: list,
    totalProjects: list.length,
    activeProjects: list.filter((p) => p.status === 'En obra').length,
    budget: list.reduce((s, p) => s + p.budget, 0),
    spent: Math.round(list.reduce((s, p) => s + p.spent, 0) * 100) / 100,
    pending: tasks.filter((t) => t.stage !== 'Completada').length,
    completed: tasks.filter((t) => t.stage === 'Completada').length,
  };
}
