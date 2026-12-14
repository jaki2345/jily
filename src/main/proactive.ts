import { db, dayKey, kvGet, kvSet } from './db';
import { getSettings } from './settings';
import { bus } from './bus';
import { Card } from '../shared/types';
import { showCard, flashGlow, showMain } from './windows';
import { complete, recentlyRateLimited } from './ai';
import { extractJson } from './understanding';
import { addReminder } from './scheduler';
import { addPoints } from './growth';
import { formatEvent } from './memory';
import { isFocusMuting } from './focus';
import { powerMonitor } from 'electron';
import { isLite } from './perf';
import { morningBrief, detectHabit, habitAction } from './extras';

let timer: NodeJS.Timeout | null = null;
let lastModel = 0; let lastHabit = 0;

function inQuiet(): boolean {
  const p = getSettings().proactive;
  if (!p.quietEnabled) return false;
  const m = (t: string) => { const [h, mi] = t.split(':').map(Number); return h * 60 + mi; };
  const now = new Date(), n = now.getHours() * 60 + now.getMinutes(), a = m(p.quietStart), b = m(p.quietEnd);
  return a <= b ? n >= a && n < b : n >= a || n < b;
}

export function pushCard(card: Card, force = false) {
  const p = getSettings().proactive;
  if (!p.enabled && !force) return false;
  if (isFocusMuting() && card.kind !== 'reminder_soon') return false;   // focus mode: stay quiet
  const st = kvGet<{ day: string; count: number; keys: string[] }>('proactive.day', { day: dayKey(), count: 0, keys: [] });
  if (st.day !== dayKey()) { st.day = dayKey(); st.count = 0; st.keys = []; }
  if (!force) {
    if (inQuiet() || st.count >= p.maxPerDay || st.keys.includes(card.id)) return false;
    st.count++; st.keys.push(card.id); kvSet('proactive.day', st);
  }
  showCard(card);
  flashGlow({ glow: p.screenGlow, sound: p.cardSound ? p.soundName : null });
  bus.emit('jelly-alert');
  return true;
}

const ACT = (run: string) => [{ id: 'run', label: run }, { id: 'later', label: 'Remind me later' }, { id: 'dismiss', label: 'Dismiss' }];

export function handleCardAction(card: Card, action: string) {
  if (action === 'later') { setTimeout(() => showCard(card), 10 * 60_000); return; }
  if (action === 'never' && card.kind === 'habit') { habitAction('never', card.payload); return; }
  if (action !== 'run') return;
  addPoints(2);
  switch (card.kind) {
    case 'habit': habitAction('accept', card.payload); bus.emit('say', 'Reminder created', 3000); break;
    case 'long_focus': addReminder('Break is over — back to it', Date.now() + 5 * 60_000); break;
    case 'overdue_task': case 'reminder_soon': showMain({ route: 'tasks' }); break;
    case 'report': showMain({ route: 'rewind' }); break;
    default: showMain({ route: 'chat', prefill: card.payload?.prompt || card.title, autoSend: true });
  }
}

async function tick() {
  const p = getSettings().proactive;
  if (!p.enabled || inQuiet()) return;
  if (powerMonitor.getSystemIdleTime() > 600) return;   // nobody is there: do nothing
  const now = Date.now();
  if (p.tLongFocus) {
    const rows = db.prepare('SELECT ts, title FROM understandings WHERE ts > ? ORDER BY ts').all(now - 2.2 * 3600_000) as any[];
    if (rows.length >= 4 && rows[0].title && rows.every((r) => r.title === rows[0].title) && rows[rows.length - 1].ts - rows[0].ts >= 110 * 60_000)
      pushCard({ id: `focus:${rows[0].title}:${dayKey()}:${new Date().getHours()}`, kind: 'long_focus', title: 'Long focus session', body: `"${String(rows[0].title).slice(0, 80)}" has been open for about 2 hours. Stretch for 5 minutes?`, actions: ACT('Start 5-min break') });
  }
  if (p.tHabits && now - lastHabit > 6 * 3600_000) {
    lastHabit = now; const h = detectHabit();
    if (h) { const app = h.app.replace(/\.exe$/i, ''); pushCard({ id: `habit:${h.app}:${h.hr}`, kind: 'habit', title: 'A daily habit?', body: `You open ${app} around ${String(h.hr).padStart(2, '0')}:00 almost every day. Want a daily reminder?`, payload: h, actions: [{ id: 'run', label: 'Yes, remind me' }, { id: 'never', label: 'Never for this' }, { id: 'dismiss', label: 'Dismiss' }] }); }
  }
  if (p.tOverdue) {
    const t = db.prepare("SELECT * FROM tasks WHERE status='open' AND due IS NOT NULL AND due < ? ORDER BY due LIMIT 1").get(now) as any;
    if (t) pushCard({ id: `overdue:${t.id}:${dayKey()}`, kind: 'overdue_task', title: 'Task is overdue', body: t.title, actions: ACT('Open tasks') });
  }
  if (p.tModel && !isLite() && !getSettings().ai.localOnly && now - lastModel > 30 * 60_000 && !recentlyRateLimited()) {
    lastModel = now;
    const ev = db.prepare("SELECT * FROM understandings WHERE status='done' AND ts > ? ORDER BY ts DESC LIMIT 15").all(now - 2 * 3600_000) as any[];
    if (ev.length >= 3) {
      try {
        const tasks = (db.prepare("SELECT title FROM tasks WHERE status='open' LIMIT 8").all() as any[]).map((t) => t.title).join('; ');
        const out = await complete({ purpose: 'suggest', maxTokens: 400, messages: [{ role: 'user', content: `Recent activity:\n${ev.reverse().map(formatEvent).join('\n')}\nOpen tasks: ${tasks || 'none'}\n\nSuggest at most ONE genuinely useful next step or reminder for the user. Reply ONLY JSON: {"title": string (<=7 words), "body": string (<=25 words), "prompt": string (what the user could ask an assistant)} or {"none": true} if nothing is clearly useful.` }] });
        const j = extractJson(out);
        if (j && !j.none && j.title) pushCard({ id: `model:${now}`, kind: 'model_suggestion', title: String(j.title), body: String(j.body || ''), actions: ACT('Ask now'), payload: { prompt: String(j.prompt || j.title) } });
      } catch { /* suggestions are optional */ }
    }
  }
}

function morning() {
  const p = getSettings().proactive; if (!p.tMorning || kvGet<string>('morning.day', '') === dayKey()) return;
  const b = morningBrief(); kvSet('morning.day', dayKey()); if (!b) return;
  pushCard({ id: `morning:${dayKey()}`, kind: 'morning', title: getSettings().appearance.language === 'fa' ? 'ادامه‌ی کار' : 'Pick up where you left off', body: b.text, payload: { prompt: b.prompt }, actions: [{ id: 'run', label: getSettings().appearance.language === 'fa' ? 'بپرس' : 'Ask me' }, { id: 'dismiss', label: 'Dismiss' }] }, true);
}
export function startProactive() {
  setTimeout(morning, 45_000);
  const arm = () => { if (timer) clearInterval(timer); timer = setInterval(() => void tick(), getSettings().proactive.intervalSec * 1000); };
  arm();
  bus.on('settings', (n: any, o: any) => { if (n.proactive.intervalSec !== o.proactive.intervalSec) arm(); });
  bus.on('reminder-soon', (r: any) => { if (getSettings().proactive.tReminder) pushCard({ id: `rem:${r.id}:${r.due}`, kind: 'reminder_soon', title: `Coming up: ${r.title}`, body: `Starts at ${new Date(r.due).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`, actions: ACT('Open tasks') }, true); });
  bus.on('reminder-fire', (r: any) => { const p = getSettings().proactive; flashGlow({ glow: p.screenGlow, sound: p.sound ? p.soundName : null }); bus.emit('jelly-alert'); });
  bus.on('report-ready', (d: string) => pushCard({ id: `report:${d}`, kind: 'report', title: 'Your daily report is ready', body: `Rewind for ${d} has been generated.`, actions: ACT('Open Rewind') }));
  // Next-action prediction: after a task is completed, offer the likely next one as a one-key overlay.
  bus.on('task-done', () => {
    if (!getSettings().proactive.tNext) return;
    const t = db.prepare("SELECT * FROM tasks WHERE status='open' ORDER BY COALESCE(due, 9e15), created LIMIT 1").get() as any;
    if (t) pushCard({ id: `next:${t.id}:${Date.now()}`, kind: 'next_action', title: 'Next up', body: t.title, actions: [{ id: 'run', label: 'Start it' }, { id: 'dismiss', label: 'Not now' }], payload: { prompt: `Help me start this task: ${t.title}` } }, true);
  });
}
