# Build log

## Built (all 6 phases)
- **0 Scaffold**: Electron + React + Vite + TS, tray, auto-launch (setting), global shortcuts, full schema-driven Settings panel (10 sections, persistence in SQLite, hot-reload), safeStorage keys, NSIS config, GitHub Actions workflow.
- **1 Capture + Chat**: active-window polling, desktopCapturer screenshots (switch + interval), perceptual-hash dedupe, idle pause, exclusions/private keywords, retry queue with backoff, vision call, chat with streaming + time-aware retrieval.
- **2 Memory + Rewind**: embeddings stored in SQLite with cosine search, semantic + keyword + time recall, daily report (AI with plain-timeline fallback), calendar, Markdown export, auto-generation.
- **3 Widget + Jellyfish**: Three.js jellyfish from primitives (shape/color/size/glow/motion/behavior/reactions all live), draggable with snapping, click-through, fullscreen hiding, task widget with source details.
- **4 Proactive**: rule-based + model-based cards (dismiss / remind later / run now), quiet hours, daily cap, screen glow, reminders with rrule, next-action offer.
- **5 Agent + polish**: tools (read/write/shell/open/skills) with 3-level confirmation, secret-blocking, action log, emergency stop, Markdown skills, local-only mode, local growth levels.

## Verified here (Linux sandbox)
`tsc` clean, `vite build` OK, `npm test` passes, and the real Electron app was launched under Xvfb: the main window renders the UI without console errors (WebGL jellyfish could not be checked without a GPU).

## NOT verified (needs your Windows test)
Running Electron itself (screen capture, tray, transparent windows, global shortcuts, auto-launch, NSIS installer), real NVIDIA/Gemini/Ollama calls, the get-windows native binding (a PowerShell fallback exists), jellyfish look. Expect small fixes after first run.

## Deliberate deviations
- **No LanceDB / uiohook-napi**: embeddings live in SQLite (cosine in JS, fine for tens of thousands of records) and idle uses Electron `powerMonitor`, to avoid fragile native builds in CI.
- `get-windows` replaces the deprecated `active-win`.
- One preload file with channel validation instead of one per surface.
- Voice (Gemini Live) is settings-only, not implemented. Settings field labels are English; section names, nav and main screens have Persian + RTL.
- Model name `minimaxai/minimax-m3.1-flash` comes from your prompt and was not re-verified; Gemini has no hardcoded model (use the model-list button).

## Round 2 (this update)
Built: logging + error boundary + onboarding + health page + auto-update (electron-updater) + release workflow + CI smoke test; design system (tokens, 8 palettes, Vazirmatn, Lucide icons, skeletons, empty states, page transitions); Today dashboard, visual timeline, week/month reports, task prioritization, hourly summaries + project detection, chat sources, global search; companion movement (cursor/window/roam), moods, speech bubbles, REC dot, low-power mode, skins export/import, achievements; floating animated chat popup; Gemini Live voice (mic -> 16 kHz PCM, 24 kHz playback, tool calls into local memory); secret masking, PIN lock, guest mode, backup/restore; Persian labels for settings.

Verified here: typecheck, tests, build; real Electron run under Xvfb renders the UI and the new 2D-canvas jellyfish (no WebGL needed).

NOT verified (needs your PC): the jellyfish 3D look and movement, Gemini Live audio (needs your key, mic and a real session), auto-update (needs a published release), tray, global shortcuts, installer.

Not done (deliberately): SQLCipher database encryption, Windows Hello, blurring of screenshot pixels (only stored text is masked), fully translated dropdown option texts.

## Round 3
Added: on-screen text capture + search, full-screenshot viewer + jump-to-app, morning card, report templates, projects page + CSV, daily/monthly memory, habit detection, focus mode, desktop bar, cursor-following eyes, accessories, visible evolution; every feature has a toggle.
Verified here: typecheck, tests, build; real Electron run with seeded data: text search (with snippet), projects, resume card, focus timer, bar data and window, long-term tables, santa-hat render.
Not verified: jump-to-app (Windows PowerShell + user32), habit/morning cards over several real days, long-term summaries with a real model.
Not built: reacting to music (needs system-audio capture, unreliable on Windows); text is read by the vision model (no separate OCR engine), so it costs a few tokens per screenshot and is only as accurate as the model.
