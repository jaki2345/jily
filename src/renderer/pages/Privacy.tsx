import { useEffect, useState } from 'react';
import { inv } from '../api';
import { I } from '../components/ui';
import type { Settings } from '../../shared/settings';

const PROV: Record<string, string> = { nvidia: 'NVIDIA NIM', gemini: 'Google Gemini', ollama: 'Ollama (this PC)', custom: 'your custom endpoint' };
export default function Privacy({ s, lang }: { s: Settings; lang: string }) {
  const fa = lang === 'fa'; const [u, setU] = useState<any>(null);
  useEffect(() => { void inv('data:usage').then(setU); }, []);
  const local = s.ai.localOnly || s.ai.provider === 'ollama';
  const prov = s.ai.localOnly ? PROV.ollama : PROV[s.ai.provider] || s.ai.provider;
  const L = (en: string, faT: string) => (fa ? faT : en);
  return (<div className="today page"><h1>{L('Privacy & transparency', 'حریم خصوصی و شفافیت')}</h1>
    <div className="muted">{L('Exactly what is stored, and exactly what leaves your PC.', 'دقیقاً چه چیزی ذخیره می‌شود و دقیقاً چه چیزی از کامپیوترت بیرون می‌رود.')}</div>
    <div className="card-box" style={{ borderColor: local ? '#34d399' : 'var(--accent)' }}><h3><I.shield size={18} /> {L('Right now', 'همین الان')}</h3>
      <div className="kv"><b>{L('AI provider', 'ارائه‌دهنده')}</b><span>{prov}{!s.ai.localOnly && s.ai.provider !== 'ollama' ? ` · ${s.ai.model}` : ''}</span></div>
      <div className="kv"><b>{L('Leaves this PC', 'خارج از کامپیوتر')}</b><span>{local ? L('Nothing. Everything is processed locally.', 'هیچ‌چیز. همه‌چیز محلی پردازش می‌شود.') : L('Only requests to the provider above (see below).', 'فقط درخواست‌ها به ارائه‌دهنده‌ی بالا (پایین را ببین).')}</span></div>
      <div className="kv"><b>{L('Data folder', 'پوشه‌ی داده')}</b><span className="mono">{u?.dir}</span></div>
      <div className="kv"><b>{L('Stored', 'ذخیره‌شده')}</b><span>{u ? `${u.events} ${L('records', 'رکورد')} · ${u.shots} ${L('screenshots', 'تصویر')}` : ''}</span></div>
      <div className="row wrap"><button className="ghost sm" onClick={() => inv('data:openFolder')}>{L('Open folder', 'باز کردن پوشه')}</button><button className="ghost sm" onClick={() => inv('capture:toggle')}>{L('Pause / resume capture', 'توقف/ادامه‌ی ثبت')}</button><button className="ghost sm" onClick={() => inv('capture:guest', 30)}>{L('Guest mode 30 min', 'حالت مهمان ۳۰ دقیقه')}</button></div></div>
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))' }}>
      <div className="card-box"><h3>{L('Stored on this PC', 'ذخیره روی این کامپیوتر')}</h3><ul>
        <li>{L('Window titles and app names', 'عنوان پنجره و نام برنامه‌ها')}</li><li>{L(`Reduced-size screenshots, kept ${s.capture.keepShotDays} days`, `تصاویر کوچک‌شده، ${s.capture.keepShotDays} روز نگهداری`)}</li>
        <li>{L('AI summaries and on-screen text (secrets, emails, card numbers masked)', 'خلاصه‌ی هوش مصنوعی و متن صفحه (رمز، ایمیل و شماره کارت پنهان)')}</li><li>{L('Tasks, reminders, chat, reports, settings', 'کارها، یادآورها، چت، گزارش‌ها، تنظیمات')}</li><li>{L('API keys, encrypted by Windows (never plain text)', 'کلیدهای API، رمزگذاری‌شده با ویندوز (هرگز متن ساده)')}</li></ul></div>
      <div className="card-box"><h3>{L('Sent to the AI provider you chose', 'ارسال به ارائه‌دهنده‌ای که انتخاب کرده‌ای')}</h3><ul>
        <li>{L(`Each captured moment: a reduced screenshot (${s.capture.sendWidth}px wide) + window title`, `هر لحظه‌ی ثبت‌شده: یک تصویر کوچک‌شده (${s.capture.sendWidth} پیکسل) + عنوان پنجره`)}</li><li>{L('Chat questions with the relevant memory excerpts', 'سؤال‌های چت همراه گزیده‌ی حافظه‌ی مرتبط')}</li>
        <li>{L('Report, summary and suggestion requests (text only)', 'درخواست گزارش، خلاصه و پیشنهاد (فقط متن)')}</li><li>{L('Voice: your microphone audio to Google while a Gemini Live session is open', 'صدا: صدای میکروفون به گوگل، تنها وقتی جلسه‌ی Gemini Live باز است')}</li></ul></div>
      <div className="card-box"><h3>{L('Never', 'هرگز')}</h3><ul>
        <li>{L('No ContextJelly server, account, analytics or telemetry exists', 'هیچ سرور، حساب، آمار یا تله‌متری برای ContextJelly وجود ندارد')}</li><li>{L('Screenshots are never uploaded anywhere except as the model request above', 'تصاویر هرگز جایی بارگذاری نمی‌شوند، جز همان درخواست مدل')}</li>
        <li>{L('Apps in your exclusion list and windows with private keywords are never captured', 'برنامه‌های فهرست استثنا و پنجره‌های با کلمات خصوصی هرگز ثبت نمی‌شوند')}</li><li>{L('The agent never types passwords or card numbers', 'ایجنت هرگز رمز یا شماره کارت تایپ نمی‌کند')}</li></ul></div>
      <div className="card-box"><h3>{L('Your controls', 'کنترل‌های تو')}</h3><ul>
        <li>{L('Pause hotkey, guest mode, per-app exclusions, private keywords', 'میانبر توقف، حالت مهمان، استثنای برنامه، کلمات خصوصی')}</li><li>{L('Local-only mode with Ollama (nothing leaves the PC)', 'حالت فقط-محلی با Ollama (هیچ‌چیز بیرون نمی‌رود)')}</li>
        <li>{L('Retention limits, one-click delete, export, backup', 'محدودیت نگهداری، حذف با یک کلیک، خروجی، پشتیبان')}</li><li>{L('Open source and public domain: read every line', 'متن‌باز و دامنه‌ی عمومی: هر خط را می‌توانی بخوانی')}</li></ul></div>
    </div></div>);
}
