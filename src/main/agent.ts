import { dialog, shell, WebContents } from 'electron';
import { spawn, ChildProcess } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { db } from './db';
import { getSettings } from './settings';
import { complete, Msg, AIError } from './ai';
import { buildContext } from './memory';
import { skillsDir } from './paths';
import { addPoints } from './growth';
import { getMain } from './windows';

const controllers = new Map<string, AbortController>();
const children = new Set<ChildProcess>();

export function logAction(tool: string, args: unknown, level: number, decision: string, result = '') {
  db.prepare('INSERT INTO actionlog(ts,tool,args,level,decision,result) VALUES(?,?,?,?,?,?)').run(Date.now(), tool, JSON.stringify(args).slice(0, 800), level, decision, result.slice(0, 400));
}
export const getActionLog = () => db.prepare('SELECT * FROM actionlog ORDER BY id DESC LIMIT 200').all();

export function emergencyStop() {
  controllers.forEach((c) => c.abort()); controllers.clear();
  children.forEach((c) => { try { c.kill(); } catch { /* gone */ } }); children.clear();
  logAction('EMERGENCY_STOP', {}, 3, 'stopped');
}

// ---- skills (markdown files the agent may load) ----
export function listSkills() {
  try {
    return fs.readdirSync(skillsDir()).filter((f) => f.endsWith('.md')).map((f) => {
      const t = fs.readFileSync(path.join(skillsDir(), f), 'utf8');
      return { name: f.replace(/\.md$/, ''), description: (t.split('\n').find((l) => l.trim() && !l.startsWith('#')) || '').slice(0, 140) };
    });
  } catch { return []; }
}

// ---- safety: 3 levels ----
const L3 = /\b(rm|del|erase|rmdir|rd|remove-item|format|diskpart|shutdown|restart-computer|reg\s+(add|delete)|set-itemproperty|netsh|sc\s+(delete|config)|install|msiexec|winget|choco|npm\s+i(nstall)?|pip\s+install|curl|wget|invoke-webrequest|iwr|iex|start-process|git\s+push|send-mailmessage|pay)\b/i;
const SECRET = /(password|passwd|pwd|secret|cvv|api[_-]?key)\s*[:=]\s*\S+|\b(?:\d[ -]?){13,19}\b/i;

async function confirm(level: 1 | 2 | 3, title: string, detail: string): Promise<boolean> {
  const a = getSettings().agent;
  let style = level === 1 ? a.confirmL1 : level === 2 ? a.confirmL2 : a.confirmL3;
  if (level === 3 && style === 'none') style = 'quick';   // level 3 can never be silent
  if (style === 'none') return true;
  const opts: Electron.MessageBoxOptions = {
    type: level === 3 ? 'warning' : 'question', title: `ContextJelly agent — level ${level}`, message: title, detail,
    buttons: ['Deny', 'Allow once'], defaultId: 0, cancelId: 0, noLink: true,
    ...(style === 'panel' ? { checkboxLabel: 'I reviewed this and understand it may be irreversible', checkboxChecked: false } : {}),
  };
  const win = getMain();
  const r = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts);
  return r.response === 1 && (style !== 'panel' || r.checkboxChecked === true);
}

const clip = (t: string, n = 8000) => (t.length > n ? t.slice(0, n) + `\n…[truncated ${t.length - n} chars]` : t);

async function runTool(tool: string, args: any): Promise<string> {
  const a = getSettings().agent;
  const log = (lv: number, d: string, r = '') => logAction(tool, args, lv, d, r);
  try {
    switch (tool) {
      case 'list_dir': case 'read_file': {
        if (!a.readFiles) return 'DENIED: reading files is disabled in Settings.';
        const p = path.resolve(String(args.path || ''));
        if (!(await confirm(1, `${tool}: ${p}`, 'Read-only access.'))) { log(1, 'denied'); return 'DENIED by user.'; }
        const out = tool === 'list_dir'
          ? fs.readdirSync(p, { withFileTypes: true }).slice(0, 300).map((e) => (e.isDirectory() ? e.name + '/' : e.name)).join('\n')
          : clip(fs.readFileSync(p, 'utf8'), 40000);
        log(1, 'auto', `${out.length} chars`); return out;
      }
      case 'write_file': {
        if (!a.writeFiles) return 'DENIED: writing files is disabled in Settings.';
        const p = path.resolve(String(args.path || '')), content = String(args.content ?? '');
        if (SECRET.test(content)) { log(2, 'blocked', 'secret-like content'); return 'BLOCKED: refusing to write passwords, keys or card numbers.'; }
        const exists = fs.existsSync(p);
        const level: 2 | 3 = exists ? 3 : 2;
        if (!(await confirm(level, `${exists ? 'OVERWRITE' : 'Create'} file: ${p}`, clip(content, 600)))) { log(level, 'denied'); return 'DENIED by user.'; }
        fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, content);
        log(level, 'allowed', `${content.length} chars`); return `Wrote ${content.length} chars to ${p}`;
      }
      case 'run_shell': {
        if (!a.runShell) return 'DENIED: running shell commands is disabled in Settings.';
        const cmd = String(args.command || '');
        if (SECRET.test(cmd)) { log(2, 'blocked', 'secret-like content'); return 'BLOCKED: refusing commands that contain passwords, keys or card numbers.'; }
        const level: 2 | 3 = L3.test(cmd) ? 3 : 2;
        if (!(await confirm(level, 'Run PowerShell command', cmd))) { log(level, 'denied'); return 'DENIED by user.'; }
        const out = await new Promise<string>((resolve) => {
          const ch = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { cwd: os.homedir(), windowsHide: true });
          children.add(ch); let buf = '';
          const t = setTimeout(() => { try { ch.kill(); } catch { /* gone */ } buf += '\n[timed out after 60s]'; }, 60_000);
          ch.stdout.on('data', (d) => (buf += d)); ch.stderr.on('data', (d) => (buf += d));
          ch.on('close', (code) => { clearTimeout(t); children.delete(ch); resolve(clip(buf, 8000) + `\n[exit ${code}]`); });
          ch.on('error', (e) => { clearTimeout(t); children.delete(ch); resolve('ERROR: ' + e.message); });
        });
        log(level, 'allowed', out); return out;
      }
      case 'open_target': {
        if (!a.openTargets) return 'DENIED: opening apps/URLs is disabled in Settings.';
        const t = String(args.target || '');
        if (!(await confirm(1, `Open: ${t}`, 'Opens with the default Windows handler.'))) { log(1, 'denied'); return 'DENIED by user.'; }
        if (/^https?:\/\//i.test(t)) await shell.openExternal(t); else { const e = await shell.openPath(t); if (e) return 'ERROR: ' + e; }
        log(1, 'auto'); return 'Opened.';
      }
      case 'list_skills': return JSON.stringify(listSkills());
      case 'load_skill': {
        const n = String(args.name || '').replace(/[^\w-]/g, '');
        const f = path.join(skillsDir(), `${n}.md`);
        if (!fs.existsSync(f)) return 'No such skill.';
        log(1, 'auto'); return clip(fs.readFileSync(f, 'utf8'), 12000);
      }
      default: return `Unknown tool "${tool}".`;
    }
  } catch (e: any) { log(1, 'error', String(e.message)); return `ERROR: ${e.message}`; }
}

const protocol = () => {
  const a = getSettings().agent;
  const tools = [
    a.readFiles && '- list_dir {"path": string}\n- read_file {"path": string}',
    a.writeFiles && '- write_file {"path": string, "content": string}',
    a.runShell && '- run_shell {"command": string}   (PowerShell, 60s limit)',
    a.openTargets && '- open_target {"target": string}   (URL or file/app path)',
    '- list_skills {}\n- load_skill {"name": string}',
  ].filter(Boolean).join('\n');
  return `AGENT MODE. You can act on the user's computer using tools. To call a tool, reply with a short sentence and then exactly one fenced block:
\`\`\`tool
{"tool": "name", "args": {...}}
\`\`\`
Only one tool call per message; then wait for the TOOL_RESULT message. The user may DENY any action — accept that and propose an alternative. Never type or store passwords or card numbers. When the task is finished, answer normally without a tool block.
Available tools:
${tools}
Skills available: ${listSkills().map((s) => `${s.name} (${s.description})`).join('; ') || 'none'}`;
};

export function sendChat(text: string, agentMode: boolean, wc: WebContents): string {
  const mid = String(Date.now());
  void run(mid, text, agentMode, wc);
  return mid;
}
export function stopChat(mid?: string) { if (mid) controllers.get(mid)?.abort(); else controllers.forEach((c) => c.abort()); }

async function run(mid: string, text: string, agentMode: boolean, wc: WebContents) {
  const s = getSettings();
  const ctrl = new AbortController(); controllers.set(mid, ctrl);
  const send = (ch: string, p: any) => { if (!wc.isDestroyed()) wc.send(ch, { mid, ...p }); };
  try {
    db.prepare('INSERT INTO chat(ts,role,content) VALUES(?,?,?)').run(Date.now(), 'user', text);
    const ctx = await buildContext(text);
    const hist = (db.prepare('SELECT role, content FROM chat ORDER BY id DESC LIMIT 12').all() as any[]).reverse();
    const messages: Msg[] = [{ role: 'system', content: [s.chat.systemPrompt, agentMode ? protocol() : '', ctx.text].filter(Boolean).join('\n\n') }, ...hist.map((h) => ({ role: h.role, content: h.content }))];
    let shown = '';
    for (let step = 0; step < (agentMode ? 6 : 1); step++) {
      const out = await complete({ purpose: 'chat', messages, stream: true, signal: ctrl.signal, onToken: (t) => { shown += t; send('chat:token', { token: t }); } });
      if (!shown && out) { shown = out; send('chat:token', { token: out }); }
      const m = agentMode ? out.match(/```tool\s*([\s\S]*?)```/) : null;
      if (!m) break;
      let call: any; try { call = JSON.parse(m[1]); } catch { messages.push({ role: 'assistant', content: out }, { role: 'user', content: 'TOOL_RESULT: invalid JSON in tool block. Retry.' }); continue; }
      send('chat:tool', { name: call.tool });
      const result = await runTool(String(call.tool), call.args || {});
      shown += `\n\n> tool **${call.tool}** → ${result.slice(0, 160).replace(/\n/g, ' ')}\n\n`;
      send('chat:token', { token: `\n\n> tool **${call.tool}** → ${result.slice(0, 160).replace(/\n/g, ' ')}\n\n` });
      messages.push({ role: 'assistant', content: out }, { role: 'user', content: `TOOL_RESULT (${call.tool}):\n${result}` });
    }
    db.prepare('INSERT INTO chat(ts,role,content,meta) VALUES(?,?,?,?)').run(Date.now(), 'assistant', shown, JSON.stringify({ sources: ctx.used.slice(-8) }));
    if (ctx.used.length) addPoints(1);
    send('chat:done', { content: shown, sources: ctx.used.slice(-8) });
  } catch (e: any) {
    send('chat:error', { error: e instanceof AIError ? e.message : String(e?.message || e), kind: e?.kind });
  } finally { controllers.delete(mid); }
}
