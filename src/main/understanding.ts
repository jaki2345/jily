import fs from 'fs';
import { nativeImage } from 'electron';
import { db } from './db';
import { getSettings } from './settings';
import { complete, AIError, Msg, Part } from './ai';
import { bus } from './bus';
import { redact } from '../shared/redact';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let running = false;
let timer: NodeJS.Timeout | null = null;

export function startUnderstanding() { timer = setInterval(kick, 30_000); setTimeout(kick, 5000); }
export function stopUnderstanding() { if (timer) clearInterval(timer); }

export function extractJson(t: string): any | null {
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; }
}

// Queue worker: nothing is ever dropped. Failures are retried with exponential backoff; after 8 tries a row is parked as 'failed' (retry from Settings).
export function kick() {
  if (running) return;
  running = true;
  void (async () => {
    try {
      for (;;) {
        const row = db.prepare("SELECT * FROM understandings WHERE status='pending' AND next_try<=? ORDER BY ts LIMIT 1").get(Date.now()) as any;
        if (!row) break;
        try { await analyze(row); }
        catch (e: any) {
          const tries = row.tries + (e instanceof AIError && e.kind === 'nokey' ? 0 : 1);
          const wait = e instanceof AIError && e.kind === 'rate' ? Math.max(e.retryAfter || 30, 30) * 1000
            : e instanceof AIError && e.kind === 'nokey' ? 120_000 : Math.min(15 * 60_000, 20_000 * 2 ** tries);
          db.prepare('UPDATE understandings SET tries=?, next_try=?, error=?, status=? WHERE id=?').run(tries, Date.now() + wait, String(e.message).slice(0, 300), tries >= 8 ? 'failed' : 'pending', row.id);
          if (e instanceof AIError && (e.kind === 'nokey' || e.kind === 'rate' || e.kind === 'auth')) break;
        }
        await sleep(1500);
      }
    } finally { running = false; bus.emit('data-changed'); }
  })();
}

export function retryFailed() { db.prepare("UPDATE understandings SET status='pending', tries=0, next_try=0 WHERE status='failed'").run(); kick(); }

async function analyze(row: any) {
  const s = getSettings();
  const parts: Part[] = [{ type: 'text', text: `Active window: app="${row.app}", title="${row.title}". Local time: ${new Date(row.ts).toString()}.` }];
  if (row.shot && fs.existsSync(row.shot)) {
    let buf: Buffer = fs.readFileSync(row.shot);
    const img = nativeImage.createFromBuffer(buf);   // send a smaller copy to the model: fewer tokens, same meaning
    if (img.getSize().width > s.capture.sendWidth) buf = img.resize({ width: s.capture.sendWidth }).toJPEG(72);
    parts.push({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${buf.toString('base64')}` } });
  }
  const extra = s.capture.extractText ? '\nAlso add a field "text": string with up to 700 characters of the most important text visible on screen, copied verbatim (error messages, ids, numbers, names, titles). Empty string if none. Never include passwords, keys or card numbers.' : '';
  const messages: Msg[] = [{ role: 'system', content: s.ai.understandingPrompt + extra }, { role: 'user', content: parts }];
  const out = await complete({ purpose: 'understand', messages });
  const j = extractJson(out);
  const R = s.capture.redact ? redact : (x: string) => x;
  const activity = R(String(j?.activity ?? '')).slice(0, 160);
  const summary = R(String(j?.summary ?? (j ? '' : out))).slice(0, 600);
  const tags = Array.isArray(j?.tags) ? j.tags.slice(0, 5).join(',') : '';
  const ocr = s.capture.extractText ? R(String(j?.text ?? '')).slice(0, 800) : '';
  db.prepare("UPDATE understandings SET activity=?, summary=?, tags=?, ocr=?, status='done', error=NULL, app=COALESCE(NULLIF(app,''),?), title=COALESCE(NULLIF(title,''),?) WHERE id=?")
    .run(activity, summary, tags, ocr, String(j?.app ?? ''), String(j?.title ?? ''), row.id);
  if (Array.isArray(j?.possible_tasks)) for (const t of j.possible_tasks.slice(0, 2)) addAutoTask(String(t), row.id);
  bus.emit('understood', row.id);
}

function addAutoTask(title: string, sourceId: number) {
  title = title.trim().slice(0, 140);
  if (title.length < 4) return;
  const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const open = db.prepare("SELECT id, title, source_ids FROM tasks WHERE status='open'").all() as any[];
  const dup = open.find((t) => norm(t.title) === norm(title) || norm(t.title).includes(norm(title)) || norm(title).includes(norm(t.title)));
  if (dup) {
    const ids: number[] = JSON.parse(dup.source_ids || '[]');
    if (!ids.includes(sourceId)) db.prepare('UPDATE tasks SET source_ids=? WHERE id=?').run(JSON.stringify([...ids, sourceId].slice(-8)), dup.id);
    return;
  }
  db.prepare("INSERT INTO tasks(title,status,created,source_ids,origin) VALUES(?,?,?,?,'ai')").run(title, 'open', Date.now(), JSON.stringify([sourceId]));
  bus.emit('data-changed');
}
