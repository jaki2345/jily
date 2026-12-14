import { Notification } from 'electron';
import { RRule, Weekday } from 'rrule';
import { db } from './db';
import { getSettings } from './settings';
import { bus } from './bus';
import { addTask } from './tasks';

export type Repeat = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly';
let timer: NodeJS.Timeout | null = null;

export function buildRule(due: number, repeat: Repeat): string | null {
  if (repeat === 'none') return null;
  const dtstart = new Date(due);
  const base = { dtstart };
  const r = repeat === 'daily' ? new RRule({ ...base, freq: RRule.DAILY })
    : repeat === 'weekdays' ? new RRule({ ...base, freq: RRule.WEEKLY, byweekday: [RRule.MO, RRule.TU, RRule.WE, RRule.TH, RRule.FR] as Weekday[] })
    : repeat === 'weekly' ? new RRule({ ...base, freq: RRule.WEEKLY })
    : new RRule({ ...base, freq: RRule.MONTHLY });
  return r.toString();
}
export function addReminder(title: string, due: number, repeat: Repeat = 'none', makeTask = false) {
  const r = db.prepare('INSERT INTO reminders(title,due,rrule,make_task) VALUES(?,?,?,?)').run(title.trim(), due, buildRule(due, repeat), makeTask ? 1 : 0);
  bus.emit('data-changed'); return r.lastInsertRowid;
}
export const listReminders = () => db.prepare('SELECT * FROM reminders WHERE done=0 ORDER BY due').all();
export function deleteReminder(id: number) { db.prepare('DELETE FROM reminders WHERE id=?').run(id); bus.emit('data-changed'); }

function tick() {
  const now = Date.now(), lead = getSettings().proactive.leadMin * 60_000;
  for (const r of db.prepare('SELECT * FROM reminders WHERE done=0').all() as any[]) {
    if (!r.lead_notified && r.due > now && r.due - now <= lead && lead > 0) {
      db.prepare('UPDATE reminders SET lead_notified=1 WHERE id=?').run(r.id);
      bus.emit('reminder-soon', r);
    }
    if (r.due <= now && !r.notified) {
      new Notification({ title: 'Reminder', body: r.title, silent: !getSettings().proactive.sound }).show();
      bus.emit('reminder-fire', r);
      if (r.make_task) addTask(r.title, r.due, 'reminder');
      let next: Date | null = null;
      if (r.rrule) { try { next = RRule.fromString(r.rrule).after(new Date(now + 1000), false); } catch { next = null; } }
      if (next) db.prepare('UPDATE reminders SET due=?, notified=0, lead_notified=0 WHERE id=?').run(next.getTime(), r.id);
      else db.prepare('UPDATE reminders SET notified=1, done=1 WHERE id=?').run(r.id);
      bus.emit('data-changed');
    }
  }
}
export function startScheduler() { timer = setInterval(tick, 15_000); setTimeout(tick, 3000); }
export function stopScheduler() { if (timer) clearInterval(timer); }
