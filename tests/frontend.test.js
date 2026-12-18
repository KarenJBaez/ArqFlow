import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboard } from '../public/dashboard.js';
import { projects, selectedProjects } from '../public/projects.js';
import { tasks } from '../public/tasks.js';
import { expenses } from '../public/expenses.js';
import { editorFields } from '../public/forms.js';
import { money } from '../public/report-format.js';

const obra = {
  id: 1,
  name: 'Casa <Centro>',
  client: 'Cliente',
  type: 'Vivienda unifamiliar',
  status: 'En obra',
  location: 'Moreno',
  budget: 1000,
  spent: 200,
  progress: 50,
  due: '2027-03-01',
};
const state = {
  projects: [obra, { ...obra, id: 2, name: 'Edificio Sur', status: 'Planificación' }],
  tasks: [
    { id: 10, project_id: 1, title: 'Planos', stage: 'Pendiente', priority: 'Alta', due: obra.due },
  ],
  expenses: [
    {
      id: 12,
      project_id: 1,
      description: 'Materiales',
      category: 'Materiales',
      amount: 200,
      date: obra.due,
    },
  ],
  budget: 2000,
  spent: 200,
  activeProjects: 1,
  totalProjects: 2,
  pending: 1,
  completed: 0,
};
const projectName = (id) => state.projects.find((p) => p.id === id)?.name;

test('las vistas muestran los datos y conservan los filtros', () => {
  assert.match(dashboard(state, projectName), /Casa &lt;Centro&gt;/);
  assert.match(dashboard(state, projectName), /\/api\/projects\/1\/report.pdf/);
  assert.deepEqual(selectedProjects(state, 'En obra', 'moreno'), [obra]);
  assert.match(projects(state, 'En obra', 'Moreno'), /Casa &lt;Centro&gt;/);
  assert.doesNotMatch(projects(state, 'En obra', 'Moreno'), /Edificio Sur/);
  assert.match(tasks(state, '1', projectName), /Planos/);
  assert.doesNotMatch(tasks(state, '2', projectName), /Planos/);
  assert.ok(expenses(state, '1', projectName).includes(money(800)));
  assert.doesNotMatch(expenses(state, '2', projectName), /<strong>Materiales<\/strong>/);
});

test('los formularios generan los campos correctos y escapan los datos', () => {
  const options = [
    [1, obra.name],
    [2, 'Edificio Sur'],
  ];
  const project = editorFields('project', obra, options, '');
  assert.match(project, /name="name"/);
  assert.match(project, /value="Casa &lt;Centro&gt;"/);
  assert.match(project, /name="budget"/);
  assert.match(project, /step="0.01"/);
  const task = editorFields('task', state.tasks[0], options, '');
  assert.match(task, /name="title"/);
  assert.match(task, /name="stage"/);
  const expense = editorFields('expense', state.expenses[0], options, '');
  assert.match(expense, /name="amount"/);
  assert.match(expense, /value="200"/);
});
