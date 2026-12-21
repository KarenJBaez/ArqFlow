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
    b.system ? opt(b.system, ['Tradicional', 'Steel framing', 'Contenedores', 'Reforma'], 'Sistema') : '',
  ];
}
export function taskInput(b) {
  const stage = opt(b.stage, stages, 'Estado');
  const progress = stage === 'Completada' ? 100 : stage === 'Pendiente' ? 0 : number(b.progress ?? 0, 'Avance');
  const weight = number(b.weight ?? 1, 'Incidencia', 0.01);
  if (progress > 100 || weight > 100) throw new ValidationError('Avance o incidencia fuera de rango.');
  const start = b.start ? date(b.start) : '';
  if (start && start > date(b.due)) throw new ValidationError('El inicio debe ser anterior al vencimiento.');
  if (b.photo && (typeof b.photo !== 'string' || b.photo.length > 750000 || !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(b.photo)))
    throw new ValidationError('La foto debe ser JPG o PNG de hasta 550 KB.');
  if (b.photo) {
    const bytes=Buffer.from(b.photo.split(',')[1],'base64');
    const png=b.photo.startsWith('data:image/png');
    if (bytes.length>550000 || (png && (bytes.length<24 || !bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) || bytes.readUInt32BE(16)>2400 || bytes.readUInt32BE(20)>2400)) || (!png && (bytes[0]!==255 || bytes[1]!==216)))
      throw new ValidationError('Foto inválida o demasiado grande. Máximo 2400 px para PNG.');
  }
  const extra = (value, max) => value ? str(value, 'Detalle', max) : '';
  return [
    projectId(b.project_id),
    str(b.title, 'Tarea'),
    opt(b.stage, stages, 'Estado'),
    opt(b.priority, priorities, 'Prioridad'),
    date(b.due),
    progress,
    weight,
    start,
    extra(b.assignee, 120),
    extra(b.notes, 1500),
    extra(b.photo, 750000),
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
      progress: own.length ? Math.round(own.reduce((sum,t) => sum + (t.weight ?? 1) * (t.stage === 'Completada' ? 100 : t.progress ?? 0), 0) / (own.reduce((sum,t) => sum + (t.weight ?? 1), 0) || 1)) : 0,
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
