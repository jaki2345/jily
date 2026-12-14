# Privacy & transparency

ContextJelly has **no server, no account, no analytics and no telemetry**. Everything it stores stays in `%APPDATA%\ContextJelly` on your PC.

## Stored on your PC
- Window titles and application names
- Reduced-size screenshots (default 14 days, configurable)
- AI summaries and on-screen text (emails, tokens and card numbers masked)
- Tasks, reminders, chat history, reports, project summaries, settings
- API keys, encrypted by Windows (never plain text)

## Sent to the AI provider you choose (NVIDIA NIM, Gemini, Ollama, or your own endpoint)
- Each captured moment: a reduced screenshot (default 1024 px wide) and the window title
- Chat questions together with the relevant memory excerpts
- Report, summary and suggestion requests (text only)
- Voice: microphone audio to Google, only while a Gemini Live session is open
- With **Local only** mode (Ollama) nothing leaves your PC.

## Never
- Screenshots are not uploaded anywhere except as the model request above.
- Excluded apps and windows with your private keywords are never captured.
- The agent never types passwords or card numbers.

## Your controls
Pause hotkey, guest mode, per-app exclusions, private keywords, retention limits, local-only mode, delete-all, export and backup. The same information, with your live settings, is shown inside the app on the **Privacy** page.
