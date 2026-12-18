import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
export const dateAfter = days => {const d=new Date();d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
export function openDatabase(path='data/arqflow.sqlite',{seed=true}={}) {
  if(path!==':memory:')mkdirSync(dirname(path),{recursive:true});
  const db=new DatabaseSync(path);
  db.exec(`PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS projects(
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, client TEXT NOT NULL, location TEXT NOT NULL,
    type TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('Planificación','En obra','Finalizado')),
    budget REAL NOT NULL CHECK(budget>=0), due TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL, stage TEXT NOT NULL CHECK(stage IN ('Pendiente','En curso','Completada')),
    priority TEXT NOT NULL CHECK(priority IN ('Alta','Media','Baja')), due TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS expenses(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    description TEXT NOT NULL, amount REAL NOT NULL CHECK(amount>0), category TEXT NOT NULL, date TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
  if(seed&&!db.prepare("SELECT value FROM settings WHERE key='seeded'").get()){
    db.exec('BEGIN');
    try{
      const p=db.prepare('INSERT INTO projects(name,client,location,type,status,budget,due) VALUES(?,?,?,?,?,?,?)');
      p.run('Casa Oliva','Cliente de ejemplo','Buenos Aires','Vivienda unifamiliar','En obra',48000000,dateAfter(42));
      p.run('Estudio Norte','Cliente de ejemplo','Buenos Aires','Reforma interior','Planificación',18500000,dateAfter(68));
      p.run('Refugio Modular','Cliente de ejemplo','Buenos Aires','Vivienda modular','En obra',26000000,dateAfter(25));
      const t=db.prepare('INSERT INTO tasks(project_id,title,stage,priority,due) VALUES(?,?,?,?,?)');
      [[1,'Replanteo y nivelación','Completada','Alta',-12],[1,'Cierre de instalaciones','En curso','Alta',3],[1,'Definir revestimientos','Pendiente','Media',8],[1,'Entrega de planos ejecutivos','Completada','Alta',-3],[2,'Relevamiento del espacio','Completada','Media',-1],[2,'Presentar anteproyecto','En curso','Alta',5],[2,'Definir mobiliario','Pendiente','Baja',14],[3,'Montaje de estructura','Completada','Alta',-6],[3,'Control de aislación','En curso','Alta',2],[3,'Recepción de aberturas','Pendiente','Media',7],[3,'Inspección final','Pendiente','Media',19]].forEach(([id,title,stage,priority,day])=>t.run(id,title,stage,priority,dateAfter(day)));
      const e=db.prepare('INSERT INTO expenses(project_id,description,amount,category,date) VALUES(?,?,?,?,?)');
      [[1,'Materiales de fundación',8400000,'Materiales',-12],[1,'Mano de obra inicial',6200000,'Mano de obra',-7],[2,'Relevamiento técnico',950000,'Honorarios',-4],[3,'Estructura modular',9100000,'Materiales',-10],[3,'Traslado a obra',1300000,'Logística',-2]].forEach(([id,name,amount,cat,day])=>e.run(id,name,amount,cat,dateAfter(day)));
      db.prepare("INSERT INTO settings VALUES('seeded','1')").run();db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  return db;
}
