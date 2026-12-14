import path from 'path';
import { execFile } from 'child_process';

export interface ActiveInfo { app: string; title: string; path: string; pid: number; bounds: { x: number; y: number; width: number; height: number } | null }

// get-windows is ESM-only; load it with a real dynamic import so tsc (CommonJS) does not rewrite it.
let mod: any = null; let modFailed = false;
async function load() {
  if (mod || modFailed) return mod;
  try { mod = await (new Function('s', 'return import(s)'))('get-windows'); } catch { modFailed = true; }
  return mod;
}

const PS = `Add-Type @"
using System;using System.Runtime.InteropServices;using System.Text;
public class FG{[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")]public static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
[DllImport("user32.dll")]public static extern int GetWindowThreadProcessId(IntPtr h,out int p);}
"@
$h=[FG]::GetForegroundWindow();$sb=New-Object Text.StringBuilder 512;[void][FG]::GetWindowText($h,$sb,512);$p=0;[void][FG]::GetWindowThreadProcessId($h,[ref]$p)
$pr=Get-Process -Id $p -ErrorAction SilentlyContinue
@{title=$sb.ToString();pid=$p;path=$pr.Path}|ConvertTo-Json -Compress`;

function psFallback(): Promise<ActiveInfo | null> {
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PS], { timeout: 4000, windowsHide: true }, (err, out) => {
      if (err) return resolve(null);
      try { const j = JSON.parse(out); resolve({ app: j.path ? path.basename(j.path) : 'unknown', title: j.title || '', path: j.path || '', pid: j.pid, bounds: null }); } catch { resolve(null); }
    });
  });
}

let cache: { at: number; v: ActiveInfo | null } = { at: 0, v: null };
export async function getActive(maxAgeMs = 1200): Promise<ActiveInfo | null> {
  if (Date.now() - cache.at < maxAgeMs) return cache.v;
  let v: ActiveInfo | null = null;
  const m = await load();
  if (m?.activeWindow) {
    try {
      const w = await m.activeWindow();
      if (w) v = { app: w.owner?.path ? path.basename(w.owner.path) : w.owner?.name || 'unknown', title: w.title || '', path: w.owner?.path || '', pid: w.owner?.processId, bounds: w.bounds || null };
    } catch { /* fall through */ }
  }
  if (!v && process.platform === 'win32') v = await psFallback();
  cache = { at: Date.now(), v };
  return v;
}
