<p align="center"><img src="docs/logo.png" width="120" alt="ContextJelly logo"><br><img src="docs/jelly.gif" width="160" alt="ContextJelly jellyfish"></p>

<h1 align="center">ContextJelly</h1>
<p align="center"><b>A jellyfish companion for your desktop that remembers what you worked on.</b><br>Ask “What was I doing at 11:00?” · find an error code you saw last week · get daily reports · talk to it by voice.<br>No server. No account. Bring your own AI key (free options available), or run fully offline.</p>

<p align="center"><img src="docs/screens/today.png" width="760" alt="Today dashboard"></p>

## What it does
- **Remembers your work**: captures the active window and a reduced screenshot every few minutes, understands it with AI, and keeps a searchable local memory (including on-screen text).
- **Answers questions**: chat, quick command (`Ctrl+Alt+Space`) or voice with **Gemini Live**. Every answer shows its sources, with the full screenshot and a button to jump back to that app.
- **Rewind**: daily, weekly and monthly reports from templates (standard, manager, stand-up, meeting notes, timesheet, your own), a calendar and a visual timeline.
- **Projects, tasks, reminders**: projects are detected automatically; tasks are picked up from your work; reminders can repeat.
- **Focus mode** (pomodoro) that silences everything and calms the jellyfish. Optional desktop “now” bar.
- **A companion with personality**: a fully customizable jellyfish that follows you, looks at your cursor, yawns when you are idle and wears seasonal hats.
- **Private by design**: see [PRIVACY.md](PRIVACY.md) or the in-app **Privacy** page.

| Rewind | Projects |
|---|---|
| <img src="docs/screens/rewind.png"> | <img src="docs/screens/projects.png"> |
| **Privacy page** | **Settings (Simple / Advanced + search)** |
| <img src="docs/screens/privacy.png"> | <img src="docs/screens/settings.png"> |

## Install
1. Open **Releases** and download `ContextJelly-Setup-x.y.z.exe`.
2. Run it. Windows SmartScreen may warn because the installer is not code-signed: click **More info → Run anyway**.
3. Follow the 3-step first-run wizard: pick a language, paste a free key, choose the jellyfish look.

Updates install themselves (Settings → Startup → updates). On uninstall you are asked whether to delete your data.

## Get a free AI key
- **NVIDIA NIM** (default): sign in at https://build.nvidia.com, open the model page and press **Get API Key**. The wizard has a button for it.
- **Google Gemini** (fallback and voice): free key at https://aistudio.google.com.
- **Ollama**: install it and turn on **Local only** to keep everything on your PC.

## What is stored, what is sent
Short version (full details in [PRIVACY.md](PRIVACY.md)): everything is stored in `%APPDATA%\ContextJelly`; API keys are encrypted by Windows; the only network traffic is the request to the AI provider **you** chose; there is no telemetry. Pause with `Ctrl+Alt+P`, use guest mode (`/guest 30`), exclude apps, or switch to local-only.

## Light on resources
Light mode and battery saver lower capture frequency, animation rate and background AI work. Similar screenshots are skipped, images are downscaled before being sent, and idle helper windows are closed. The Health page shows live CPU and memory.

## Build it yourself
```
npm ci
npm run dev          # develop
npm run dist         # Windows installer in release/
```
**Releases are automatic.** Every push to `main` builds the installer and publishes a GitHub Release (`v<major>.<minor>.<build number>`, with generated notes). Push a tag such as `v2.0.0` to release an exact version. Pull requests build and test only. Set `repository.url` in `package.json` to your repo.

## License
Public domain ([Unlicense](LICENSE)): copy, change, sell or ignore it, no strings attached. Third-party libraries keep their own licenses (React, Electron, Lucide, Vazirmatn font and others).
