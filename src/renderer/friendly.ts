// Turns raw provider errors into something a normal person can act on.
export function friendly(msg: string): string {
  const m = (msg || '').toLowerCase();
  if (m.includes('no api key')) return 'No API key yet. Open Settings → AI provider and paste your free key.';
  if (m.includes('401') || m.includes('403') || m.includes('authentication')) return 'The provider rejected your key. Check that it is copied completely, and that it belongs to the selected provider.';
  if (m.includes('429') || m.includes('rate limit')) return 'The free tier is busy. ContextJelly will retry on its own; you can also enable a fallback provider in Settings.';
  if (m.includes('timed out') || m.includes('timeout')) return 'The model took too long to answer. Try again, or raise the timeout in Settings → AI.';
  if (m.includes('network') || m.includes('fetch failed') || m.includes('econn')) return 'Cannot reach the provider. Check your internet connection (or that Ollama is running for local models).';
  if (m.includes('404') || m.includes('model')) return 'The provider does not know this model name. Use “Load model list” in Settings → AI to pick a valid one.';
  return msg;
}
