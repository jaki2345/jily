// Single source of truth for every setting + defaults. Shared by main and renderer.
export type DeepPartial<T> = { [K in keyof T]?: T[K] extends any[] ? T[K] : T[K] extends object ? DeepPartial<T[K]> : T[K] };

export const SHAPES: Record<string, { label: string; bellWidth: number; bellHeight: number; tentacleLength: number; tentacleCount: number; tentacleCurl: number }> = {
  classic: { label: 'Classic dome', bellWidth: 1, bellHeight: 1, tentacleLength: 1, tentacleCount: 10, tentacleCurl: 0.4 },
  blob: { label: 'Round blob', bellWidth: 1.15, bellHeight: 1.1, tentacleLength: 0.6, tentacleCount: 8, tentacleCurl: 0.3 },
  long: { label: 'Long bell', bellWidth: 0.8, bellHeight: 1.4, tentacleLength: 1.3, tentacleCount: 12, tentacleCurl: 0.5 },
  wide: { label: 'Wide bell', bellWidth: 1.5, bellHeight: 0.7, tentacleLength: 0.9, tentacleCount: 14, tentacleCurl: 0.35 },
  mini: { label: 'Mini (compact dot)', bellWidth: 0.7, bellHeight: 0.7, tentacleLength: 0.4, tentacleCount: 5, tentacleCurl: 0.2 },
};
export const THEMES: Record<string, { label: string; bellColor: string; glowColor: string; eyeColor: string; tentacleColor: string }> = {
  teal: { label: 'Teal', bellColor: '#2dd4bf', glowColor: '#5eead4', eyeColor: '#5eead4', tentacleColor: '#14b8a6' },
  ocean: { label: 'Ocean blue', bellColor: '#3b82f6', glowColor: '#93c5fd', eyeColor: '#93c5fd', tentacleColor: '#2563eb' },
  violet: { label: 'Violet', bellColor: '#8b5cf6', glowColor: '#c4b5fd', eyeColor: '#c4b5fd', tentacleColor: '#7c3aed' },
  pink: { label: 'Pink', bellColor: '#ec4899', glowColor: '#f9a8d4', eyeColor: '#f9a8d4', tentacleColor: '#db2777' },
  amber: { label: 'Amber', bellColor: '#f59e0b', glowColor: '#fcd34d', eyeColor: '#fcd34d', tentacleColor: '#d97706' },
};

export const DEFAULT_UNDERSTANDING_PROMPT = `You look at one screenshot of the user's desktop together with the title of the active window.
Reply with ONLY a JSON object, no markdown, in this exact shape:
{"app": string, "title": string, "activity": string, "summary": string, "tags": string[], "possible_tasks": string[]}
- activity: at most 12 words describing what the user is doing right now.
- summary: 1-2 concrete sentences (file names, page names, people, topics that are actually visible).
- tags: up to 5 short lowercase keywords.
- possible_tasks: 0-2 explicit to-dos or commitments the user seems to have; empty array if none.
Never copy passwords, card numbers, tokens or other secrets; write "sensitive content" instead. Do not guess what you cannot see.`;

export const DEFAULT_CHAT_PROMPT = `You are ContextJelly, a calm personal assistant that knows what the user worked on, based on activity records captured on this computer.
Answer using the provided ACTIVITY CONTEXT. Quote times in local time. If the context does not contain the answer, say so plainly instead of inventing details. Keep answers short and concrete.`;

export interface Settings {
  jelly: {
    enabled: boolean; shape: string; bellWidth: number; bellHeight: number; tentacleLength: number; tentacleCount: number; tentacleCurl: number;
    theme: string; bellColor: string; glowColor: string; tentacleColor: string; gradient: boolean;
    glowIntensity: number; windowOpacity: number; windowBlur: number; glass: boolean;
    size: number; position: string; snapToEdge: boolean; rememberPosition: boolean; x: number | null; y: number | null;
    animSpeed: number; swim: boolean; bounceOnClick: boolean; hideOnFullscreen: boolean; fadeMs: number;
    alwaysOnTop: boolean; clickAction: string; doubleClickAction: string; clickThrough: boolean;
    reactPulse: boolean; reactThinking: boolean; reactSleep: boolean;
    fps: number; timeTint: boolean; lookAtCursor: boolean; accessory: string; evolution: boolean;
    eyeColor: string; blushColor: string; face: boolean; sparkles: number; tentacleStyle: string; oralArms: boolean;
    follow: string; followDistance: number; followSpeed: number; smartMoods: boolean; bubbles: boolean; recIndicator: boolean; lowPower: boolean;
  };
  widget: { show: boolean; side: string; width: number; maxTasks: number; showSource: boolean; doneAnimation: boolean; emptyText: string };
  capture: {
    enabled: boolean; intervalMin: number; onWindowSwitch: boolean; quality: number; width: number; idleSec: number;
    excludeApps: string[]; privateKeywords: string[]; redact: boolean; waitForStill: boolean; extractText: boolean; sendWidth: number; similarity: number;
    keepShotDays: number; keepUnderstandDays: number; autoCleanup: boolean;
  };
  ai: {
    provider: string; baseUrl: string; ollamaUrl: string; model: string; localModel: string; localEmbedModel: string; embedModel: string; embeddingsEnabled: boolean;
    temperature: number; maxTokens: number; chatMaxTokens: number; reasoningEffort: string; chatReasoningEffort: string; timeoutSec: number; streaming: boolean;
    fallbackEnabled: boolean; fallbackProvider: string; fallbackModel: string; localOnly: boolean;
    understandingPrompt: string;
  };
  chat: { systemPrompt: string; historyDays: number; popupWidth: number; popupHeight: number; popupOpacity: number; bubbleStyle: string; showSources: boolean };
  voice: { enabled: boolean; liveModel: string; voiceName: string; languageCode: string; tools: boolean; autoCloseSec: number };
  privacy: { lockEnabled: boolean; lockAfterMin: number };
  features: { projects: boolean };
  perf: { lite: boolean; batterySaver: boolean };
  memory: { longTerm: boolean };
  focus: { enabled: boolean; workMin: number; breakMin: number; longBreakMin: number; cycles: number; muteCards: boolean; pauseCapture: boolean; sound: boolean };
  bar: { enabled: boolean; position: string; opacity: number; scale: number; showTask: boolean; showApp: boolean; showTime: boolean; showFocus: boolean };
  updates: { auto: boolean; checkOnStart: boolean };
  agent: {
    readFiles: boolean; writeFiles: boolean; runShell: boolean; openTargets: boolean;
    confirmL1: string; confirmL2: string; confirmL3: string;
    voiceEnabled: boolean; voiceProvider: string; pushToTalk: string;
  };
  rewind: {
    auto: boolean; time: string; language: string; format: string; template: string; customTemplate: string;
    cCompleted: boolean; cOngoing: boolean; cResearch: boolean; cCollab: boolean; cCommitments: boolean; cWaiting: boolean;
  };
  proactive: {
    enabled: boolean; tReminder: boolean; tLongFocus: boolean; tOverdue: boolean; tModel: boolean; tNext: boolean;
    intervalSec: number; quietEnabled: boolean; quietStart: string; quietEnd: string; maxPerDay: number;
    cardPosition: string; autoDismissSec: number; screenGlow: boolean;
    leadMin: number; sound: boolean; soundName: string; tMorning: boolean; tHabits: boolean; cardSound: boolean;
  };
  appearance: {
    settingsMode: string; theme: string; palette: string; density: string; radius: string; animations: boolean; accent: string; fontSize: string; language: string;
    startMinimized: boolean; minimizeToTray: boolean; mainBounds: { x?: number; y?: number; width: number; height: number };
  };
  startup: { autoLaunch: boolean; tray: boolean };
  shortcuts: {
    palette: string; toggleCapture: string; pauseCapture: string; resumeCapture: string;
    focus: string; toggleJelly: string; openMain: string; emergencyStop: string; cardAccept: string; cardDismiss: string; voice: string; chat: string;
  };
}

export const DEFAULT_SETTINGS: Settings = {
  jelly: {
    enabled: true, shape: 'classic', ...(({ label, ...r }) => r)(SHAPES.classic), theme: 'teal', ...(({ label, ...r }) => r)(THEMES.teal), gradient: true,
    glowIntensity: 60, windowOpacity: 100, windowBlur: 14, glass: true,
    size: 160, position: 'bottom-right', snapToEdge: true, rememberPosition: true, x: null, y: null,
    animSpeed: 1, swim: true, bounceOnClick: true, hideOnFullscreen: true, fadeMs: 250,
    alwaysOnTop: true, clickAction: 'chat', doubleClickAction: 'voice', clickThrough: false,
    reactPulse: true, reactThinking: true, reactSleep: true,
    fps: 30, timeTint: true, lookAtCursor: true, accessory: 'auto', evolution: true, blushColor: '#ff9f7a', face: true, sparkles: 16, tentacleStyle: 'ribbon', oralArms: true,
    follow: 'fixed', followDistance: 280, followSpeed: 0.08, smartMoods: true, bubbles: true, recIndicator: false, lowPower: false,
  },
  widget: { show: true, side: 'left', width: 280, maxTasks: 5, showSource: true, doneAnimation: true, emptyText: "No tasks yet. I'll pick them up as you work." },
  capture: {
    enabled: true, intervalMin: 3, onWindowSwitch: true, quality: 75, width: 1280, idleSec: 120,
    excludeApps: ['KeePass.exe', 'KeePassXC.exe', '1Password.exe', 'Bitwarden.exe'],
    privateKeywords: ['password', 'incognito', 'inprivate', 'private browsing'], redact: true, waitForStill: true, extractText: true, sendWidth: 1024, similarity: 4,
    keepShotDays: 14, keepUnderstandDays: 90, autoCleanup: true,
  },
  ai: {
    provider: 'nvidia', baseUrl: '', ollamaUrl: 'http://localhost:11434/v1', model: 'minimaxai/minimax-m3.1-flash',
    localModel: 'llama3.2-vision', localEmbedModel: 'nomic-embed-text', embedModel: 'nvidia/nv-embedqa-e5-v5', embeddingsEnabled: true,
    temperature: 0.2, maxTokens: 1500, chatMaxTokens: 3000, reasoningEffort: 'low', chatReasoningEffort: 'medium', timeoutSec: 120, streaming: true,
    fallbackEnabled: false, fallbackProvider: 'gemini', fallbackModel: '', localOnly: false,
    understandingPrompt: DEFAULT_UNDERSTANDING_PROMPT,
  },
  chat: { systemPrompt: DEFAULT_CHAT_PROMPT, historyDays: 30, popupWidth: 400, popupHeight: 560, popupOpacity: 96, bubbleStyle: 'soft', showSources: true },
  voice: { enabled: true, liveModel: 'gemini-4-live', voiceName: 'Aoede', languageCode: '', tools: true, autoCloseSec: 120 },
  privacy: { lockEnabled: false, lockAfterMin: 10 },
  features: { projects: true },
  perf: { lite: false, batterySaver: true },
  memory: { longTerm: true },
  focus: { enabled: true, workMin: 25, breakMin: 5, longBreakMin: 15, cycles: 4, muteCards: true, pauseCapture: false, sound: true },
  bar: { enabled: false, position: 'top-center', opacity: 92, scale: 1, showTask: true, showApp: true, showTime: true, showFocus: true },
  updates: { auto: true, checkOnStart: true },
  agent: {
    readFiles: true, writeFiles: true, runShell: true, openTargets: true,
    confirmL1: 'quick', confirmL2: 'quick', confirmL3: 'panel',
    voiceEnabled: true, voiceProvider: 'gemini-live', pushToTalk: 'F9',
  },
  rewind: { auto: true, time: '08:00', language: 'en', format: 'markdown', template: 'standard', customTemplate: '', cCompleted: true, cOngoing: true, cResearch: true, cCollab: true, cCommitments: true, cWaiting: true },
  proactive: {
    enabled: true, tReminder: true, tLongFocus: true, tOverdue: true, tModel: true, tNext: true,
    intervalSec: 60, quietEnabled: true, quietStart: '23:00', quietEnd: '07:00', maxPerDay: 8,
    cardPosition: 'top-right', autoDismissSec: 20, screenGlow: true, leadMin: 10, sound: true, soundName: 'chime', tMorning: true, tHabits: true, cardSound: false,
  },
  appearance: { settingsMode: 'simple', theme: 'dark', palette: 'auto', density: 'comfortable', radius: 'rounded', animations: true, accent: '#2dd4bf', fontSize: 'M', language: 'en', startMinimized: false, minimizeToTray: true, mainBounds: { width: 1260, height: 840 } },
  startup: { autoLaunch: false, tray: true },
  shortcuts: {
    palette: 'Ctrl+Alt+Space', toggleCapture: 'Ctrl+Alt+P', pauseCapture: 'Ctrl+Alt+Shift+P', resumeCapture: 'Ctrl+Alt+Shift+R',
    toggleJelly: 'Ctrl+Alt+J', openMain: 'Ctrl+Alt+M', emergencyStop: 'Ctrl+Alt+Shift+X', cardAccept: 'Ctrl+Alt+Y', cardDismiss: 'Ctrl+Alt+N', voice: 'Ctrl+Alt+V', chat: 'Ctrl+Alt+C', focus: 'Ctrl+Alt+F',
  },
};

export function deepMerge<T>(base: T, patch: any): T {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return patch;
  const out: any = Array.isArray(base) ? [...(base as any)] : { ...(base as any) };
  for (const k of Object.keys(patch)) {
    const pv = patch[k];
    out[k] = pv && typeof pv === 'object' && !Array.isArray(pv) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k]) ? deepMerge(out[k], pv) : pv;
  }
  return out;
}

