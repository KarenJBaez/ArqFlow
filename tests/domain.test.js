import test from 'node:test';
import assert from 'node:assert/strict';
import { projectInput, expenseInput, summarize, ValidationError } from '../src/domain.js';
import { openDatabase } from '../src/db.js';
import { createApp } from '../src/server.js';
const project = {
  name: 'Obra de prueba',
  client: 'Cliente demo',
  location: 'Buenos Aires',
  type: 'Vivienda modular',
  status: 'En obra',
  budget: 1000,
  due: '2027-02-28',
};
test('validates dates and budgets', () => {
  assert.equal(projectInput(project)[5], 1000);
  assert.throws(() => projectInput({ ...project, due: '2027-02-30' }), ValidationError);
  assert.throws(() => projectInput({ ...project, budget: -1 }), ValidationError);
  assert.throws(
    () =>
      expenseInput({
        project_id: 1,
        description: 'Prueba',
        amount: 0.001,
        category: 'Otros',
        date: '2027-01-01',
      }),
    ValidationError,
  );
});
test('summaries reflect completed tasks and expenses', () => {
  const summary = summarize(
    [{ ...project, id: 1 }],
    [
      { project_id: 1, stage: 'Completada' },
      { project_id: 1, stage: 'Pendiente' },
    ],
    [{ project_id: 1, amount: 120 }],
  );
  assert.equal(summary.projects[0].progress, 50);
  assert.equal(summary.spent, 120);
  assert.equal(summary.pending, 1);
});
async function fixture(options, fn) {
  const db = openDatabase(':memory:');
  const server = createApp(db, options);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = async (path, method = 'GET', value, cookie, headers = {}) => {
    const r = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}), ...headers },
      ...(value ? { body: JSON.stringify(value) } : {}),
    });
    return {
      status: r.status,
      data: await r.json(),
      cookie: r.headers.get('set-cookie')?.split(';')[0],
      headers: r.headers,
    };
  };
  try {
    await fn(call, base, db);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
}
test('demo sessions isolate data and protect API', async () =>
  fixture({}, async (call, base) => {
    assert.equal((await call('/api/dashboard')).status, 401);
    const a = await call('/api/auth/demo', 'POST', {});
    const b = await call('/api/auth/demo', 'POST', {});
    assert.equal(a.status, 200);
    assert.notEqual(a.cookie, b.cookie);
    assert.match(a.headers.get('set-cookie'), /HttpOnly/);
    const aa = await call('/api/dashboard', 'GET', null, a.cookie);
    const bb = await call('/api/dashboard', 'GET', null, b.cookie);
    assert.equal(aa.data.projects.length, 3);
    assert.equal(bb.data.projects.length, 3);
    const id = aa.data.projects[0].id;
    assert.equal((await call('/api/projects/' + id, 'GET', null, b.cookie)).status, 404);
    assert.equal((await call('/api/projects/' + id, 'DELETE', {}, b.cookie)).status, 404);
    const task = {
      project_id: id,
      title: 'Cross account',
      stage: 'Pendiente',
      priority: 'Alta',
      due: '2027-01-12',
    };
    assert.equal((await call('/api/tasks', 'POST', task, b.cookie)).status, 400);
    assert.equal(
      (await call('/api/projects', 'POST', project, a.cookie, { Origin: 'https://example.org' }))
        .status,
      403,
    );
    assert.equal((await call('/api/auth/logout', 'POST', {}, a.cookie)).status, 200);
    assert.equal((await call('/api/dashboard', 'GET', null, a.cookie)).status, 401);
    const html = await fetch(base + '/');
    assert.equal(html.status, 200);
    assert.match(await html.text(), /ArqFlow/);
    for (const file of [
      'app.js',
      'api.js',
      'utils.js',
      'components.js',
      'options.js',
      'dashboard.js',
      'projects.js',
      'tasks.js',
      'expenses.js',
      'forms.js',
    ]) {
      const asset = await fetch(base + '/' + file);
      assert.equal(asset.status, 200, file);
      assert.match(asset.headers.get('content-type'), /javascript/);
    }
    assert.equal((await fetch(base + '/package.json')).status, 404);
    const formatter = await fetch(base + '/report-format.js');
    assert.equal(formatter.status, 200);
    assert.match(formatter.headers.get('content-type'), /javascript/);
    assert.match(await formatter.text(), /export function expenseCsv/);
  }));
test('account registration, hashed login and CRUD', async () =>
  fixture({}, async (call, base, db) => {
    const credentials = {
      name: 'Cuenta prueba',
      email: 'test@example.com',
      password: 'long-test-password',
    };
    const a = await call('/api/auth/register', 'POST', credentials);
    assert.equal(a.status, 200);
    assert.notEqual(
      db.prepare('SELECT password_hash FROM users').get().password_hash,
      credentials.password,
    );
    assert.equal(
      (await call('/api/auth/login', 'POST', { ...credentials, password: 'wrong-password' }))
        .status,
      400,
    );
    const login = await call('/api/auth/login', 'POST', credentials);
    assert.equal(login.status, 200);
    const cookie = login.cookie;
    const p = await call('/api/projects', 'POST', project, cookie);
    assert.equal(p.status, 201);
    const id = p.data.id;
    const task = {
      project_id: id,
      title: 'Planos',
      stage: 'Pendiente',
      priority: 'Alta',
      due: '2027-01-12',
    };
    const t = await call('/api/tasks', 'POST', task, cookie);
    assert.equal(t.status, 201);
    assert.equal(
      (await call('/api/tasks/' + t.data.id, 'PUT', { ...task, stage: 'Completada' }, cookie))
        .status,
      200,
    );
    assert.equal(
      (
        await call(
          '/api/expenses',
          'POST',
          {
            project_id: id,
            description: 'Material',
            amount: 200,
            category: 'Materiales',
            date: '2027-01-01',
          },
          cookie,
        )
      ).status,
      201,
    );
    const summary = await call('/api/dashboard', 'GET', null, cookie);
    assert.equal(summary.data.spent, 200);
    assert.equal(summary.data.projects[0].progress, 100);
    assert.equal((await call('/api/projects/' + id, 'DELETE', {}, cookie)).status, 200);
    assert.equal((await call('/api/dashboard', 'GET', null, cookie)).data.tasks.length, 0);
  }));
test('public demo disables registration and uses secure cookies', async () =>
  fixture({ secure: true, allowRegistration: false }, async (call) => {
    const d = await call('/api/auth/demo', 'POST', {});
    assert.match(d.headers.get('set-cookie'), /Secure/);
    assert.equal(
      (
        await call('/api/auth/register', 'POST', {
          name: 'Test',
          email: 'test@example.com',
          password: 'long-pwd-example',
        })
      ).status,
      403,
    );
  }));

test('PDF reports are scoped to the owner and private setup requires invitation', async () =>
  fixture(
    { ownerEmail: 'owner@example.com', registrationCode: 'very-long-test-invite' },
    async (call, base) => {
      const b = { name: 'Propietaria', email: 'owner@example.com', password: 'long-test-password' };
      assert.equal((await call('/api/auth/register', 'POST', b)).status, 403);
      assert.equal(
        (
          await call('/api/auth/register', 'POST', {
            ...b,
            email: 'other@example.com',
            invite: 'very-long-test-invite',
          })
        ).status,
        403,
      );
      const a = await call('/api/auth/register', 'POST', { ...b, invite: 'very-long-test-invite' });
      assert.equal(a.status, 200);
      const created = await call('/api/projects', 'POST', project, a.cookie);
      const id = created.data.id;
      const response = await fetch(base + '/api/projects/' + id + '/report.pdf', {
        headers: { cookie: a.cookie },
      });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'application/pdf');
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.equal(bytes.subarray(0, 4).toString(), '%PDF');
      const stranger = await call('/api/auth/demo', 'POST', {});
      assert.equal(
        (
          await fetch(base + '/api/projects/' + id + '/report.pdf', {
            headers: { cookie: stranger.cookie },
          })
        ).status,
        404,
      );
    },
  ));
