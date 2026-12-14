import fs from 'fs';
import path from 'path';
import { db, dayKey, dayRange, fmtTime, kvGet, kvSet } from './db';
import { getSettings } from './settings';
import { complete } from './ai';
import { reportsDir } from './paths';
import { bus } from './bus';

const GAP_CAP = 10 * 60_000;
export function daysWithEvents(month: string): string[] {
  const [y, m] = month.split('-').map(Number);
  const from = new Date(y, m - 1, 1).getTime(), to = new Date(y, m, 1).getTime();
  const rows = db.prepare("SELECT DISTINCT date(ts/1000,'unixepoch','localtime') d FROM understandings WHERE ts>=? AND ts<?").all(from, to) as any[];
  const rep = db.prepare('SELECT day FROM reports WHERE day LIKE ?').all(`${month}%`) as any[];
  return [...new Set([...rows.map((r) => r.d), ...rep.map((r) => r.day)])];
}

export function timeline(day: string) {
  const [a, b] = dayRange(day);
  const ev = db.prepare('SELECT * FROM understandings WHERE ts BETWEEN ? AND ? ORDER BY ts').all(a, b) as any[];
  const apps = new Map<string, number>();
  ev.forEach((e, i) => {
    const next = ev[i + 1]?.ts ?? e.ts + 3 * 60_000;
    apps.set(e.app || 'unknown', (apps.get(e.app || 'unknown') || 0) + Math.min(next - e.ts, GAP_CAP));
  });
  return { events: ev, apps: [...apps.entries()].map(([app, ms]) => ({ app, minutes: Math.round(ms / 60000) })).sort((x, y) => y.minutes - x.minutes) };
}

function fallbackReport(day: string, tl: ReturnType<typeof timeline>, tasks: any[]) {
  const lines = [`# Daily report — ${day}`, '', '_AI summary was unavailable, so this is a plain timeline._', '', '## Apps used', ...tl.apps.map((a) => `- ${a.app}: ~${a.minutes} min`), '', '## Timeline'];
  let last = '';
  for (const e of tl.events) { const l = `- ${fmtTime(e.ts)} ${e.app} — ${e.activity || e.title}`; if (l.slice(7) !== last) lines.push(l); last = l.slice(7); }
  if (tasks.length) lines.push('', '## Tasks', ...tasks.map((t) => `- [${t.status === 'done' ? 'x' : ' '}] ${t.title}`));
  return lines.join('\n');
}

const TEMPLATES: Record<string, (day: string, cats: string[]) => string> = {
  standard: (day, cats) => `Start with a "# Daily report — ${day}" title and a 2-sentence overview, then a "## Apps used" list (use the minutes given), then ONLY these sections, omitting any with no evidence: ${cats.join(', ')}. End with "## Highlights" (3 bullets max).`,
  manager: (day) => `Write a short report for a manager. Title "# Status update — ${day}". Sections: "## Summary" (2 sentences), "## Achievements", "## Blockers / risks", "## Next steps", "## Time breakdown" (hours per project or app). Keep every bullet under 15 words.`,
  standup: (day) => `Write a stand-up note. Title "# Stand-up — ${day}". Sections: "## Yesterday", "## Today (suggested from open tasks)", "## Blockers". 3 bullets max each.`,
  meeting: (day) => `Write meeting notes for ${day}. Only use records from meeting/call apps (Zoom, Teams, Meet, Discord, Skype...). Sections: "## Meetings" (time, topic), "## Decisions", "## Action items". If there is no evidence of any meeting, say so in one sentence.`,
  timesheet: (day) => `Write a timesheet for ${day}. Title "# Timesheet — ${day}". A Markdown table with columns Project / Activity / Hours, using the provided data (group by project when named), then a "Total" line. No extra prose.`,
};
export const TEMPLATE_IDS = ['standard', 'manager', 'standup', 'meeting', 'timesheet', 'custom'];
export async function generateReport(day: string, template?: string): Promise<string> {
  const s = getSettings().rewind; const tpl = template || s.template || 'standard';
  const tl = timeline(day);
  const [a, b] = dayRange(day);
  const tasks = db.prepare('SELECT * FROM tasks WHERE (created BETWEEN ? AND ?) OR (done_ts BETWEEN ? AND ?)').all(a, b, a, b) as any[];
  let md: string;
  if (!tl.events.length) md = `# Daily report — ${day}\n\nNo activity was recorded on this day.`;
  else {
    const cats = [[s.cCompleted, 'Completed work'], [s.cOngoing, 'Ongoing tasks'], [s.cResearch, 'Research'], [s.cCollab, 'Collaboration'], [s.cCommitments, 'Commitments'], [s.cWaiting, 'People waiting on me']].filter((c) => c[0]).map((c) => String(c[1]));
    const lines: string[] = []; let last = '';
    for (const e of tl.events.slice(-220)) { const l = `${fmtTime(e.ts)} ${e.app}: ${e.summary || e.activity || e.title}`; if (l.slice(6) !== last) lines.push(l); last = l.slice(6); }
    const instr = tpl === 'custom' && s.customTemplate.trim() ? s.customTemplate.trim() : (TEMPLATES[tpl] || TEMPLATES.standard)(day, cats);
    const prompt = `Write a work report for ${day} in ${s.language === 'fa' ? 'Persian (Farsi)' : 'English'}, as Markdown.\n${instr}\nUse only the data below, be concise, do not invent facts.

APP MINUTES: ${tl.apps.map((x) => `${x.app} ${x.minutes}m`).join(', ')}
TASKS: ${tasks.map((t) => `${t.status}: ${t.title}`).join('; ') || 'none'}
TIMELINE:\n${lines.join('\n')}`;
    try { md = await complete({ purpose: 'report', messages: [{ role: 'user', content: prompt }], maxTokens: 2500 }); }
    catch { md = fallbackReport(day, tl, tasks); }
  }
  db.prepare('INSERT INTO reports(day,md,ts) VALUES(?,?,?) ON CONFLICT(day) DO UPDATE SET md=excluded.md, ts=excluded.ts').run(day, md, Date.now());
  try { fs.writeFileSync(path.join(reportsDir(), `${day}.md`), md); } catch { /* non-fatal */ }
  kvSet('rewind.last', day);
  return md;
}
export const getReport = (day: string): string | null => (db.prepare('SELECT md FROM reports WHERE day=?').get(day) as any)?.md ?? null;
export const lastReportDay = () => kvGet<string | null>('rewind.last', null);

export function startRewind() {
  setInterval(async () => {
    const s = getSettings().rewind;
    if (!s.auto) return;
    const [hh, mm] = s.time.split(':').map(Number);
    const n = new Date();
    if (n.getHours() * 60 + n.getMinutes() < hh * 60 + mm) return;
    if (kvGet<string>('rewind.autoDay', '') === dayKey()) return;
    kvSet('rewind.autoDay', dayKey());
    const y = dayKey(Date.now() - 86400000);
    if (getReport(y) || !timeline(y).events.length) return;
    await generateReport(y);
    bus.emit('report-ready', y);
  }, 60_000);
}

export async function generateRange(kind: 'week' | 'month', endDay: string): Promise<{ key: string; md: string }> {
  const n = kind === 'week' ? 7 : 30; const end = dayRange(endDay)[0];
  const key = kind === 'week' ? `W:${endDay}` : `M:${endDay.slice(0, 7)}`;
  const apps = new Map<string, number>(); const parts: string[] = []; let events = 0;
  for (let i = n - 1; i >= 0; i--) {
    const d = dayKey(end - i * 86400000); const tl = timeline(d); events += tl.events.length;
    tl.apps.forEach((a) => apps.set(a.app, (apps.get(a.app) || 0) + a.minutes));
    const rep = getReport(d); if (rep || tl.events.length) parts.push(`${d}: ${tl.events.length} records. ${(rep || '').replace(/\s+/g, ' ').slice(0, 380)}`);
  }
  const appLine = [...apps.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([a, m]) => `${a} ${Math.round(m / 60 * 10) / 10}h`).join(', ');
  let md: string;
  if (!events) md = `# ${kind === 'week' ? 'Weekly' : 'Monthly'} report\n\nNo activity recorded in this period.`;
  else {
    try { md = await complete({ purpose: 'report', maxTokens: 2500, messages: [{ role: 'user', content: `Write a ${kind}ly work report ending ${endDay} in ${getSettings().rewind.language === 'fa' ? 'Persian' : 'English'} Markdown: title, overview, "Time by app", main themes/projects, notable progress, open threads. Use only this data.\nTOP APPS: ${appLine}\nDAYS:\n${parts.join('\n')}` }] }); }
    catch { md = `# ${kind === 'week' ? 'Weekly' : 'Monthly'} report — ${endDay}\n\n_AI summary unavailable._\n\n## Time by app\n${appLine}\n\n## Days\n${parts.map((p) => '- ' + p.slice(0, 120)).join('\n')}`; }
  }
  db.prepare('INSERT INTO reports(day,md,ts) VALUES(?,?,?) ON CONFLICT(day) DO UPDATE SET md=excluded.md, ts=excluded.ts').run(key, md, Date.now());
  return { key, md };
}
