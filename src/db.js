import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
export const dateAfter = (days) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
export function openDatabase(path = 'data/arqflow-v2.sqlite') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE, name TEXT NOT NULL, password_hash TEXT, demo INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS projects(
    id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, client TEXT NOT NULL, location TEXT NOT NULL,
    type TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('Planificación','En obra','Finalizado')),
    budget REAL NOT NULL CHECK(budget>=0), due TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL, stage TEXT NOT NULL CHECK(stage IN ('Pendiente','En curso','Completada')),
    priority TEXT NOT NULL CHECK(priority IN ('Alta','Media','Baja')), due TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS expenses(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    description TEXT NOT NULL, amount REAL NOT NULL CHECK(amount>0), category TEXT NOT NULL, date TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS project_owner ON projects(owner_id);`);
  // Migración aditiva: conserva los registros de versiones anteriores.
  const additions = {
    projects: { system: "TEXT NOT NULL DEFAULT ''" },
    tasks: { progress: 'REAL NOT NULL DEFAULT 0', weight: 'REAL NOT NULL DEFAULT 1',
      start: "TEXT NOT NULL DEFAULT ''", assignee: "TEXT NOT NULL DEFAULT ''",
      updated_at: "TEXT NOT NULL DEFAULT ''", notes: "TEXT NOT NULL DEFAULT ''", photo: "TEXT NOT NULL DEFAULT ''" },
  };
  for (const [table, fields] of Object.entries(additions)) {
    const existing = db.prepare('PRAGMA table_info(' + table + ')').all().map(c => c.name);
    for (const [field, definition] of Object.entries(fields))
      if (!existing.includes(field)) db.exec('ALTER TABLE ' + table + ' ADD COLUMN ' + field + ' ' + definition);
  }
  db.exec(`CREATE TABLE IF NOT EXISTS project_settings (
    project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    data TEXT NOT NULL DEFAULT '{}'
  );`);
  return db;
}
export function seedProjects(db, ownerId) {
  db.exec('BEGIN');
  try {
    const p = db.prepare(
      'INSERT INTO projects(owner_id,name,client,location,type,status,budget,due) VALUES(?,?,?,?,?,?,?,?)',
    );
    const first = Number(
      p.run(
        ownerId,
        'Casa Oliva',
        'Cliente de ejemplo',
        'Buenos Aires',
        'Vivienda unifamiliar',
        'En obra',
        48000000,
        dateAfter(42),
      ).lastInsertRowid,
    );
    const second = Number(
      p.run(
        ownerId,
        'Estudio Norte',
        'Cliente de ejemplo',
        'Buenos Aires',
        'Reforma interior',
        'Planificación',
        18500000,
        dateAfter(68),
      ).lastInsertRowid,
    );
    const third = Number(
      p.run(
        ownerId,
        'Refugio Modular',
        'Cliente de ejemplo',
        'Buenos Aires',
        'Vivienda modular',
        'En obra',
        26000000,
        dateAfter(25),
      ).lastInsertRowid,
    );
    const t = db.prepare(
      'INSERT INTO tasks(project_id,title,stage,priority,due) VALUES(?,?,?,?,?)',
    );
    [
      [1, 'Replanteo y nivelación', 'Completada', 'Alta', -12],
      [1, 'Cierre de instalaciones', 'En curso', 'Alta', 3],
      [1, 'Definir revestimientos', 'Pendiente', 'Media', 8],
      [1, 'Entrega de planos ejecutivos', 'Completada', 'Alta', -3],
      [2, 'Relevamiento del espacio', 'Completada', 'Media', -1],
      [2, 'Presentar anteproyecto', 'En curso', 'Alta', 5],
      [2, 'Definir mobiliario', 'Pendiente', 'Baja', 14],
      [3, 'Montaje de estructura', 'Completada', 'Alta', -6],
      [3, 'Control de aislación', 'En curso', 'Alta', 2],
      [3, 'Recepción de aberturas', 'Pendiente', 'Media', 7],
      [3, 'Inspección final', 'Pendiente', 'Media', 19],
    ].forEach(([id, title, stage, priority, day]) =>
      t.run([first, second, third][id - 1], title, stage, priority, dateAfter(day)),
    );
    const e = db.prepare(
      'INSERT INTO expenses(project_id,description,amount,category,date) VALUES(?,?,?,?,?)',
    );
    [
      [1, 'Materiales de fundación', 8400000, 'Materiales', -12],
      [1, 'Mano de obra inicial', 6200000, 'Mano de obra', -7],
      [2, 'Relevamiento técnico', 950000, 'Honorarios', -4],
      [3, 'Estructura modular', 9100000, 'Materiales', -10],
      [3, 'Traslado a obra', 1300000, 'Logística', -2],
    ].forEach(([id, name, amount, cat, day]) =>
      e.run([first, second, third][id - 1], name, amount, cat, dateAfter(day)),
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
