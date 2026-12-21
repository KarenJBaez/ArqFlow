import { MongoClient } from 'mongodb';
import { ValidationError } from './domain.js';
import { seedProjects } from './db.js';
const columns = {
  projects: ['name', 'client', 'location', 'type', 'status', 'budget', 'due', 'system'],
  tasks: ['project_id', 'title', 'stage', 'priority', 'due', 'progress', 'weight', 'start', 'assignee', 'notes', 'photo', 'updated_at'],
  expenses: ['project_id', 'description', 'amount', 'category', 'date'],
};
const defaults = { system: '', progress: 0, weight: 1, start: '', assignee: '', notes: '', photo: '' };
const normalized = (table, vals) => columns[table].map((key,i) => key === 'updated_at' ? new Date().toISOString() : vals[i] ?? defaults[key]);
const scope = (t) =>
  t === 'projects' ? 'owner_id=?' : 'project_id IN (SELECT id FROM projects WHERE owner_id=?)';
export function sqliteStore(db) {
  return {
    kind: 'sqlite',
    getSettings(id) {
      const row = db.prepare('SELECT data FROM project_settings WHERE project_id=?').get(id);
      return row ? JSON.parse(row.data) : {};
    },
    setSettings(id, data) {
      const current = this.getSettings(id);
      if ((current.revision||0)!==(data.revision||0)) throw new ValidationError('La configuración cambió. Volvé a intentar.');
      db.prepare('INSERT INTO project_settings(project_id,data) VALUES(?,?) ON CONFLICT(project_id) DO UPDATE SET data=excluded.data').run(id, JSON.stringify({...data,revision:(data.revision||0)+1}));
    },
    settingsList() {
      return db.prepare('SELECT p.id,p.owner_id,s.data FROM project_settings s JOIN projects p ON p.id=s.project_id JOIN users u ON u.id=p.owner_id WHERE u.demo=0').all().map(r=>({id:r.id,owner_id:r.owner_id,...JSON.parse(r.data)}));
    },
    getProject(id) { return db.prepare('SELECT * FROM projects WHERE id=?').get(id); },
    findUser: (email) => db.prepare('SELECT * FROM users WHERE email=? AND demo=0').get(email),
    newUser(data) {
      const { lastInsertRowid } = db
        .prepare('INSERT INTO users(email,name,password_hash,demo,created_at) VALUES(?,?,?,?,?)')
        .run(data.email ?? null, data.name, data.password_hash ?? null, data.demo, data.created_at);
      return { ...data, id: Number(lastInsertRowid) };
    },
    async cleanup() {
      db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
      db.prepare(
        'DELETE FROM users WHERE demo=1 AND created_at<? AND NOT EXISTS(SELECT 1 FROM sessions WHERE user_id=users.id)',
      ).run(Date.now() - 28800000);
    },
    seed: (user) => seedProjects(db, user.id),
    sessionUser: (hash) =>
      db
        .prepare(
          'SELECT u.id,u.name,u.demo,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>?',
        )
        .get(hash, Date.now()),
    setSession: (hash, id, expires) =>
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash, id, expires),
    deleteSession: (hash) => db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hash),
    list: (table, user) =>
      db
        .prepare(
          'SELECT * FROM ' +
            table +
            ' WHERE ' +
            scope(table) +
            ' ORDER BY ' +
            (table === 'tasks' ? 'due,id' : table === 'expenses' ? 'date DESC,id DESC' : 'id DESC'),
        )
        .all(user.id),
    find: (table, id, user) =>
      db.prepare('SELECT * FROM ' + table + ' WHERE id=? AND ' + scope(table)).get(id, user.id),
    create(table, user, vals) {
      vals = normalized(table, vals);
      const cols = table === 'projects' ? ['owner_id', ...columns[table]] : columns[table],
        v = table === 'projects' ? [user.id, ...vals] : vals;
      return Number(
        db
          .prepare(
            'INSERT INTO ' +
              table +
              ' (' +
              cols.join(',') +
              ') VALUES (' +
              v.map(() => '?').join(',') +
              ')',
          )
          .run(...v).lastInsertRowid,
      );
    },
    update(table, id, user, vals) {
      vals = normalized(table, vals);
      return (
        db
          .prepare(
            'UPDATE ' +
              table +
              ' SET ' +
              columns[table].map((f) => f + '=?').join(',') +
              ' WHERE id=? AND ' +
              scope(table),
          )
          .run(...vals, id, user.id).changes > 0
      );
    },
    remove: (table, id, user) =>
      db.prepare('DELETE FROM ' + table + ' WHERE id=? AND ' + scope(table)).run(id, user.id)
        .changes > 0,
  };
}
const day = (n) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export async function mongoStore(uri, name = 'arqflow') {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000, maxPoolSize: 10 });
  await client.connect();
  const db = client.db(name),
    c = (t) => db.collection(t),
    opts = { projection: { _id: 0, settings: 0 } };
  await db.command({ ping: 1 });
  for (const t of ['users', 'projects', 'tasks', 'expenses']) {
    await c(t).createIndex({ id: 1 }, { unique: true });
    await c(t).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    if (t !== 'users') await c(t).createIndex({ owner_id: 1, project_id: 1 });
  }
  await c('users').createIndex(
    { email: 1 },
    { unique: true, partialFilterExpression: { email: { $type: 'string' } } },
  );
  await c('sessions').createIndex({ token_hash: 1 }, { unique: true });
  await c('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  const next = async (t) =>
    (
      await c('counters').findOneAndUpdate(
        { _id: t },
        { $inc: { value: 1 } },
        { upsert: true, returnDocument: 'after' },
      )
    ).value;
  const owned = (user, id) => ({
    owner_id: user.id,
    ...(id == null ? {} : { id }),
    ...(user.demo ? { expiresAt: { $gt: new Date() } } : {}),
  });
  const doc = (table, vals) => Object.fromEntries(columns[table].map((f, i) => [f, normalized(table, vals)[i]]));
  const s = {
    kind: 'mongo',
    async getSettings(id) { return (await c('projects').findOne({id}, {projection:{settings:1}}))?.settings || {}; },
    async setSettings(id, data) {
      const revision=data.revision||0;
      const filter=revision ? {id,'settings.revision':revision} : {id,'settings.revision':{$exists:false}};
      const result=await c('projects').updateOne(filter, {$set:{settings:{...data,revision:revision+1}}});
      if (!result.matchedCount) throw new ValidationError('La configuración cambió. Volvé a intentar.');
    },
    async settingsList() {
      return (await c('projects').find({settings:{$exists:true}, expiresAt:{$exists:false}}, {projection:{id:1,owner_id:1,settings:1}}).toArray()).map(p=>({id:p.id,owner_id:p.owner_id,...p.settings}));
    },
    getProject: id => c('projects').findOne({id},opts),
    close: () => client.close(),
    findUser: (email) => c('users').findOne({ email, demo: 0 }, opts),
    async newUser(data) {
      const u = {
        ...data,
        id: await next('users'),
        ...(data.demo ? { expiresAt: new Date(data.created_at + 28800000) } : {}),
      };
      await c('users').insertOne(u);
      delete u._id;
      return u;
    },
    cleanup: async () => {}, // TTL indexes clean temporary accounts, sessions and demo records.
    async seed(user) {
      const first = await s.create('projects', user, [
          'Casa Oliva',
          'Cliente de ejemplo',
          'Buenos Aires',
          'Vivienda unifamiliar',
          'En obra',
          48000000,
          day(42),
        ]),
        second = await s.create('projects', user, [
          'Estudio Norte',
          'Cliente de ejemplo',
          'Buenos Aires',
          'Reforma interior',
          'Planificación',
          18500000,
          day(68),
        ]),
        third = await s.create('projects', user, [
          'Refugio Modular',
          'Cliente de ejemplo',
          'Buenos Aires',
          'Vivienda modular',
          'En obra',
          26000000,
          day(25),
        ]);
      for (const task of [
        [first, 'Replanteo', 'Completada', 'Alta', -12],
        [first, 'Instalaciones', 'En curso', 'Alta', 3],
        [first, 'Revestimientos', 'Pendiente', 'Media', 8],
        [second, 'Relevamiento', 'Completada', 'Media', -1],
        [second, 'Anteproyecto', 'En curso', 'Alta', 5],
        [third, 'Montaje', 'Completada', 'Alta', -6],
        [third, 'Control de aislación', 'En curso', 'Alta', 2],
        [third, 'Aberturas', 'Pendiente', 'Media', 7],
      ])
        await s.create('tasks', user, [...task.slice(0, 4), day(task[4])]);
      for (const e of [
        [first, 'Materiales de fundación', 8400000, 'Materiales', -12],
        [first, 'Mano de obra inicial', 6200000, 'Mano de obra', -7],
        [second, 'Relevamiento técnico', 950000, 'Honorarios', -4],
        [third, 'Estructura modular', 9100000, 'Materiales', -10],
        [third, 'Traslado a obra', 1300000, 'Logística', -2],
      ])
        await s.create('expenses', user, [...e.slice(0, 4), day(e[4])]);
    },
    async sessionUser(hash) {
      const session = await c('sessions').findOne(
        { token_hash: hash, expiresAt: { $gt: new Date() } },
        opts,
      );
      if (!session) return null;
      return c('users').findOne(
        { id: session.user_id, $or: [{ demo: 0 }, { expiresAt: { $gt: new Date() } }] },
        opts,
      );
    },
    setSession: (token_hash, user_id, expires) =>
      c('sessions').insertOne({ token_hash, user_id, expiresAt: new Date(expires) }),
    deleteSession: (token_hash) => c('sessions').deleteOne({ token_hash }),
    list: (table, user) =>
      c(table)
        .find(owned(user), opts)
        .sort(
          table === 'tasks'
            ? { due: 1, id: 1 }
            : table === 'expenses'
              ? { date: -1, id: -1 }
              : { id: -1 },
        )
        .limit(10000)
        .toArray(),
    find: (table, id, user) => c(table).findOne(owned(user, id), opts),
    async create(table, user, vals) {
      const id = await next(table);
      const data = {
        id,
        owner_id: user.id,
        ...doc(table, vals),
        ...(user.demo ? { expiresAt: new Date(user.created_at + 28800000) } : {}),
      };
      await c(table).insertOne(data);
      return id;
    },
    async update(table, id, user, vals) {
      return (
        (await c(table).updateOne(owned(user, id), { $set: doc(table, vals) })).matchedCount > 0
      );
    },
    async remove(table, id, user) {
      if (table !== 'projects') return (await c(table).deleteOne(owned(user, id))).deletedCount > 0;
      return client.withSession(async (session) =>
        session.withTransaction(async () => {
          const result = await c('projects').deleteOne(owned(user, id), { session });
          if (!result.deletedCount) return false;
          await c('tasks').deleteMany({ owner_id: user.id, project_id: id }, { session });
          await c('expenses').deleteMany({ owner_id: user.id, project_id: id }, { session });
          return true;
        }),
      );
    },
  };
  return s;
}
