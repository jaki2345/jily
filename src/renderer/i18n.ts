const D: Record<string, Record<string, string>> = {
  en: {
    chat: 'Chat', rewind: 'Rewind', tasks: 'Tasks', settings: 'Settings',
    askShort: 'Ask me anything…', ask: 'Ask about your day… e.g. "What was I doing at 11:00?"', send: 'Send', stop: 'Stop', agent: 'Agent mode', clear: 'Clear history',
    emptyChat: 'Ask what you were doing at a given time, or what you worked on today.', noKey: 'No API key yet. Open Settings → AI provider and paste your NVIDIA key.',
    capturing: 'Capturing', paused: 'Paused', idle: 'Idle', pause: 'Pause', resume: 'Resume',
    generate: 'Generate report', regenerate: 'Regenerate', export: 'Export .md', noReport: 'No report for this day yet.',
    addTask: 'Add a task…', add: 'Add', reminders: 'Reminders', due: 'Due', repeat: 'Repeat', sources: 'Sources', done: 'Done', delete: 'Delete', back: 'Back',
    resetSection: 'Reset this section', yes: 'Yes', no: 'No',
  },
  fa: {
    chat: 'گفتگو', rewind: 'مرور روز', tasks: 'کارها', settings: 'تنظیمات',
    askShort: 'هر چیزی بپرس…', ask: 'از روزت بپرس… مثلاً «ساعت ۱۱ چه‌کار می‌کردم؟»', send: 'ارسال', stop: 'توقف', agent: 'حالت عامل', clear: 'پاک‌کردن تاریخچه',
    emptyChat: 'بپرس در یک ساعت مشخص چه‌کار می‌کردی یا امروز روی چه چیزی کار کردی.', noKey: 'هنوز کلید API ثبت نشده. تنظیمات ← ارائه‌دهنده هوش مصنوعی را باز کن و کلید NVIDIA را بگذار.',
    capturing: 'در حال ثبت', paused: 'متوقف', idle: 'بیکار', pause: 'توقف', resume: 'ادامه',
    generate: 'ساخت گزارش', regenerate: 'ساخت دوباره', export: 'خروجی .md', noReport: 'برای این روز هنوز گزارشی نیست.',
    addTask: 'یک کار اضافه کن…', add: 'افزودن', reminders: 'یادآورها', due: 'موعد', repeat: 'تکرار', sources: 'منابع', done: 'انجام شد', delete: 'حذف', back: 'بازگشت',
    resetSection: 'بازنشانی این بخش', yes: 'بله', no: 'خیر',
  },
};
export const tr = (lang: string, k: string) => D[lang]?.[k] ?? D.en[k] ?? k;
