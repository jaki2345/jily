# Contributing

This project is public domain (see LICENSE). Do whatever you like with it; contributions are welcome but never required.

## Setup
```
npm ci
npm run dev        # Electron + Vite with hot reload
npm run typecheck
npm test
npm run scan       # secret scan
```
## Pull requests
Keep changes focused, run `typecheck` and `test`, and mention what you verified on Windows. Privacy-affecting changes (anything that stores or sends more data) must update `PRIVACY.md` and the in-app Privacy page.

## Structure
`src/main` services · `src/preload` secure bridge · `src/renderer` UI (main window, jellyfish, overlays) · `src/shared` settings and types.
