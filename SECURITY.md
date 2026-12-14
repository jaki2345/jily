# Security

ContextJelly captures your screen, so security reports are taken seriously.

## Reporting a vulnerability
Please open a **private security advisory** on GitHub (Security → Report a vulnerability) instead of a public issue. Include steps to reproduce and the version (Health page → version). There is no bug bounty; fixes are made on a best-effort basis.

## Design rules
- No server, account, analytics or telemetry. The only network traffic is the request to the AI provider **you** configured.
- API keys are encrypted with Windows (Electron `safeStorage`) and never written in plain text.
- The agent is **off by default**; reading files, writing files and shell commands each ask for confirmation, delete/overwrite/install-type actions require an explicit checkbox, and the agent refuses to write passwords, keys or card numbers.
- Stored text has emails, tokens and card numbers masked.
- Windows are sandboxed from Node (context isolation, whitelisted IPC channels).

## Before publishing your own fork
Run `npm run scan` to check the repository for accidentally committed keys.
