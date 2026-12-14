import { db } from './db';
import { bus } from './bus';

// Sample data so a new user can see every feature immediately. Everything is tagged and removable.
export function loadDemo() {
  clearDemo();
  const now = Date.now(), H = 3600e3, D = 24 * H;
  const ev = db.prepare("INSERT INTO understandings(ts,app,title,activity,summary,tags,ocr,status) VALUES(?,?,?,?,?,'demo',?,'done')");
  const rows: [number, string, string, string, string, string][] = [   // [hour, app, title, activity, summary, on-screen text]
    [10, 'Code.exe', 'invoice-service.ts', 'Editing the invoice export', 'Writing the CSV export for the invoice service and fixing a rounding bug.', 'Error ERR_9921 invoice INV-2026-0417 failed'],
    [10, 'chrome.exe', 'Stripe API reference', 'Reading payment API docs', 'Reading the payment gateway documentation about webhook retries.', 'Payment gateway timeout code 504'],
    [11, 'WINWORD.EXE', 'Proposal draft.docx', 'Writing a client proposal', 'Drafting the pricing section of the client proposal.', 'Pricing — Phase 1'],
    [12, 'Slack.exe', 'Team chat', 'Chatting with the team', 'Replying to Sara about the release date and asking for design feedback.', 'Release Friday?'],
    [14, 'Figma.exe', 'Landing page', 'Designing the landing page', 'Adjusting spacing and colors on the landing page hero.', ''],
  ];
  const local = (n: number) => { const d = new Date(now - n * D); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  for (let d = 0; d < 3; d++) for (const r of rows) { const t0 = new Date(now - d * D); t0.setHours(r[0], 12 + (r[1].length % 20), 0, 0); if (t0.getTime() < now) ev.run(t0.getTime(), r[1], r[2], r[3], r[4], r[5]); }
  const t = db.prepare("INSERT INTO tasks(title,status,created,origin,priority,note) VALUES(?, 'open', ?, 'demo', ?, ?)");
  t.run('Reply to Sara about the release date', now - H, 1, 'before noon'); t.run('Send invoice INV-2026-0417', now - 2 * H, 2, ''); t.run('Review the proposal pricing', now - 3 * H, 3, 'tomorrow');
  const day = local;
  const hr = db.prepare('INSERT OR REPLACE INTO hourly(hour,summary,project,ts) VALUES(?,?,?,-1)');
  for (let d = 0; d < 3; d++) { hr.run(`${day(d)} 10`, 'Built and debugged the invoice export.', 'Invoice Service'); hr.run(`${day(d)} 11`, 'Wrote the client proposal.', 'Client Proposal'); hr.run(`${day(d)} 14`, 'Landing page design pass.', 'Website'); }
  db.prepare('INSERT OR REPLACE INTO daily(day,summary,ts) VALUES(?,?,-1)').run(day(40), 'Worked on the billing migration and reviewed contracts.');
  bus.emit('data-changed');
}
export function clearDemo() {
  db.prepare("DELETE FROM understandings WHERE tags='demo'").run(); db.prepare("DELETE FROM tasks WHERE origin='demo'").run();
  db.prepare('DELETE FROM hourly WHERE ts=-1').run(); db.prepare('DELETE FROM daily WHERE ts=-1').run(); bus.emit('data-changed');
}
