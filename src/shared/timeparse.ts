// Parses time hints in questions like "What was I doing at 11:00?" (English + a few Persian words).
const FA = '۰۱۲۳۴۵۶۷۸۹', AR = '٠١٢٣٤٥٦٧٨٩';
export function normalizeDigits(s: string): string {
  return s.replace(/[۰-۹]/g, (d) => String(FA.indexOf(d))).replace(/[٠-٩]/g, (d) => String(AR.indexOf(d)));
}
export interface TimeRange { from: number; to: number; label: string }

export function parseTimeQuery(q: string, now = new Date()): TimeRange | null {
  const s = normalizeDigits(q.toLowerCase());
  const day = new Date(now); day.setHours(0, 0, 0, 0);
  let dayHint = false;
  if (/day before yesterday|پریروز/.test(s)) { day.setDate(day.getDate() - 2); dayHint = true; }
  else if (/yesterday|دیروز/.test(s)) { day.setDate(day.getDate() - 1); dayHint = true; }
  else if (/today|امروز/.test(s)) dayHint = true;
  const at = (h: number, m = 0) => { const d = new Date(day); d.setHours(h, m, 0, 0); return d.getTime(); };
  const MIN = 60000;

  const DAY = 864e5;
  let lm = s.match(/(\d+)\s*(months?|ماه)\s*(ago|پیش)/);
  if (lm) { const c = now.getTime() - Number(lm[1]) * 30 * DAY; return { from: c - 15 * DAY, to: c + 15 * DAY, label: `${lm[1]} months ago` }; }
  lm = s.match(/(\d+)\s*(weeks?|هفته)\s*(ago|پیش)/);
  if (lm) { const c = now.getTime() - Number(lm[1]) * 7 * DAY; return { from: c - 4 * DAY, to: c + 4 * DAY, label: `${lm[1]} weeks ago` }; }
  if (/last month|ماه گذشته|ماه پیش/.test(s)) return { from: now.getTime() - 30 * DAY, to: now.getTime(), label: 'last month' };
  if (/last week|هفته گذشته|هفته پیش/.test(s)) return { from: now.getTime() - 7 * DAY, to: now.getTime(), label: 'last week' };
  const ago = s.match(/(\d+)\s*(hours?|hrs?|h|minutes?|mins?|ساعت|دقیقه)\s*(ago|پیش)/);
  if (ago) {
    const n = parseInt(ago[1], 10); const unit = /^h|ساعت/.test(ago[2]) ? 60 * MIN : MIN;
    const c = now.getTime() - n * unit;
    return { from: c - 15 * MIN, to: c + 15 * MIN, label: `${n} ${ago[2]} ago` };
  }
  const m = s.match(/(?:\bat\b|\baround\b|ساعت)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|صبح|عصر|شب|ظهر)?|\b(\d{1,2}):(\d{2})\s*(am|pm|صبح|عصر|شب)?|\b(\d{1,2})\s*(am|pm)\b/);
  if (m) {
    let h = parseInt(m[1] ?? m[4] ?? m[7], 10); const mi = parseInt(m[2] ?? m[5] ?? '0', 10);
    const mer = m[3] ?? m[6] ?? m[8];
    if (mer && /pm|عصر|شب/.test(mer) && h < 12) h += 12;
    if (mer && /am|صبح/.test(mer) && h === 12) h = 0;
    if (h <= 23 && mi <= 59) {
      const c = at(h, mi);
      return { from: c - 20 * MIN, to: c + 20 * MIN, label: `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}` };
    }
  }
  if (/this morning|امروز صبح|morning|صبح/.test(s)) return { from: at(5), to: at(12), label: 'morning' };
  if (/afternoon|بعدازظهر|بعد از ظهر/.test(s)) return { from: at(12), to: at(18), label: 'afternoon' };
  if (/last night|دیشب/.test(s)) { const d = new Date(day); d.setDate(d.getDate() - 1); d.setHours(20, 0, 0, 0); return { from: d.getTime(), to: at(4), label: 'last night' }; }
  if (/evening|عصر/.test(s)) return { from: at(18), to: at(23, 59), label: 'evening' };
  if (dayHint) return { from: at(0), to: at(23, 59), label: 'day' };
  return null;
}
