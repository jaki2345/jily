import { db } from './db';
import { bus } from './bus';
import { addPoints } from './growth';

export const listTasks = (includeDone = false) =>
  db.prepare(`SELECT * FROM tasks ${includeDone ? '' : "WHERE status='open'"} ORDER BY status DESC, created DESC LIMIT 200`).all();
export function addTask(title: string, due: number | null = null, origin = 'manual') {
  const r = db.prepare('INSERT INTO tasks(title,status,created,due,origin) VALUES(?,?,?,?,?)').run(title.trim(), 'open', Date.now(), due, origin);
  bus.emit('data-changed'); return r.lastInsertRowid;
}
export function setTaskDone(id: number, done: boolean) {
  db.prepare('UPDATE tasks SET status=?, done_ts=? WHERE id=?').run(done ? 'done' : 'open', done ? Date.now() : null, id);
  bus.emit('data-changed');
  if (done) { addPoints(3); bus.emit('task-done', id); }
}
export function deleteTask(id: number) { db.prepare('DELETE FROM tasks WHERE id=?').run(id); bus.emit('data-changed'); }
export function getTask(id: number) {
  const t: any = db.prepare('SELECT * FROM tasks WHERE id=?').get(id);
  if (!t) return null;
  const ids: number[] = JSON.parse(t.source_ids || '[]');
  const sources = ids.length ? db.prepare(`SELECT id, ts, app, title, activity, summary, shot FROM understandings WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY ts`).all(...ids) : [];
  return { ...t, sources };
}
