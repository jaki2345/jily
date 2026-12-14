// Tiny WebAudio sounds so no audio assets are needed.
const NOTES: Record<string, number[]> = { chime: [880, 1175, 1568], ping: [1320], soft: [440, 554] };
export function playSound(name: string) {
  try {
    const ctx = new AudioContext(); let t = ctx.currentTime;
    for (const f of NOTES[name] || NOTES.chime) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.4); t += 0.16;
    }
    setTimeout(() => void ctx.close(), 1500);
  } catch { /* audio unavailable */ }
}
