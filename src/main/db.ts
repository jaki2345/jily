import Database from 'better-sqlite3';
import { dbFile } from './paths';

export let db: Database.Database;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS understandings(
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, app TEXT DEFAULT '', title TEXT DEFAULT '',
  activity TEXT DEFAULT '', summary TEXT DEFAULT '', tags TEXT DEFAULT '', shot TEXT, hash TEXT,
  status TEXT DEFAULT 'pending', tries INTEGER DEFAULT 0, next_try INTEGER DEFAULT 0, error TEXT);
CREATE INDEX IF NOT EXISTS idx_u_ts ON understandings(ts);
CREATE INDEX IF NOT EXISTS idx_u_status ON understandings(status, next_try);
CREATE TABLE IF NOT EXISTS tasks(
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, status TEXT DEFAULT 'open', created INTEGER, due INTEGER,
  source_ids TEXT DEFAULT '[]', origin TEXT DEFAULT 'manual', done_ts INTEGER);
CREATE TABLE IF NOT EXISTS reminders(
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, due INTEGER NOT NULL, rrule TEXT, make_task INTEGER DEFAULT 0,
  notified INTEGER DEFAULT 0, lead_notified INTEGER DEFAULT 0, done INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, role TEXT, content TEXT);
CREATE TABLE IF NOT EXISTS usage(day TEXT PRIMARY KEY, calls INTEGER DEFAULT 0, tokens INTEGER DEFAULT 0, rate_limits INTEGER DEFAULT 0, errors INTEGER DEFAULT 0, last_error TEXT, last_error_ts INTEGER);
CREATE TABLE IF NOT EXISTS reports(day TEXT PRIMARY KEY, md TEXT, ts INTEGER);
CREATE TABLE IF NOT EXISTS embeddings(uid INTEGER PRIMARY KEY, model TEXT, vec BLOB);
CREATE TABLE IF NOT EXISTS actionlog(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, tool TEXT, args TEXT, level INTEGER, decision TEXT, result TEXT);
CREATE TABLE IF NOT EXISTS hourly(hour TEXT PRIMARY KEY, summary TEXT, project TEXT, ts INTEGER);
CREATE TABLE IF NOT EXISTS daily(day TEXT PRIMARY KEY, summary TEXT, ts INTEGER);
CREATE TABLE IF NOT EXISTS monthly(month TEXT PRIMARY KEY, summary TEXT, ts INTEGER);
CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT);
`;

export function initDb() {
  db = new Database(dbFile());
  db.pragma('journal_mode = WAL');
  db.exec(SCHEMA);
  for (const q of ['ALTER TABLE chat ADD COLUMN meta TEXT', 'ALTER TABLE tasks ADD COLUMN priority INTEGER DEFAULT 2', 'ALTER TABLE tasks ADD COLUMN note TEXT', 'ALTER TABLE understandings ADD COLUMN ocr TEXT']) { try { db.exec(q); } catch { /* column exists */ } }
}
export function closeDb() { try { db?.close(); } catch { /* ignore */ } }

export function kvGet<T>(k: string, def: T): T {
  const r = db.prepare('SELECT value FROM kv WHERE key=?').get(k) as { value: string } | undefined;
  if (!r) return def;
  try { return JSON.parse(r.value) as T; } catch { return def; }
}
export function kvSet(k: string, v: unknown) {
  db.prepare('INSERT INTO kv(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, JSON.stringify(v));
}

const p2 = (n: number) => String(n).padStart(2, '0');
export function dayKey(ts: number | Date = Date.now()): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}
export function dayRange(key: string): [number, number] {
  const [y, m, d] = key.split('-').map(Number);
  return [new Date(y, m - 1, d, 0, 0, 0, 0).getTime(), new Date(y, m - 1, d, 23, 59, 59, 999).getTime()];
}
export function fmtTime(ts: number) { const d = new Date(ts); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; }
export function fmtDT(ts: number) { return `${dayKey(ts)} ${fmtTime(ts)}`; }
