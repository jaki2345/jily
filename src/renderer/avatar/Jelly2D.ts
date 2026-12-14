import type { Settings } from '../../shared/settings';
import type { JellyState } from '../../shared/types';

type J = Settings['jelly'];
const rgb = (hex: string): [number, number, number] => { const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (hex: string, a: number) => { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`; };
const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const SEG = 22;

/** Cute translucent jellyfish drawn with the 2D canvas (no WebGL needed): glowing dome, big sparkly eyes, smile, ruffled oral arms and flowing ribbon tentacles with curled tips. */
export class Jelly2D {
  private ctx: CanvasRenderingContext2D; private cfg!: J; private px = 160; private dpr = 1;
  private mood: JellyState = 'idle'; private moodAt = performance.now(); private level = 0;
  private t = 0; private last = performance.now(); private raf = 0; private acc = 0;
  private eco = false; private look = { x: 0, y: 0 }; private lookS = { x: 0, y: 0 };
  private bounce = 0; private alert = 0; private think = 0; private blinkAt = 2.5; private blink = 0;
  private parts: { x: number; y: number; vx: number; vy: number; ph: number; r: number }[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    const loop = (n: number) => {
      this.raf = requestAnimationFrame(loop); const dt = Math.min(0.1, (n - this.last) / 1000); this.last = n;
      if (document.hidden || !this.cfg) return;
      this.acc += dt; const fps = this.mood === 'sleep' ? 10 : this.eco || this.cfg.lowPower ? 15 : Math.min(60, Math.max(10, this.cfg.fps || 30)); const cap = 1 / fps - 0.002; if (this.acc < cap) return;
      this.frame(Math.min(0.1, this.acc)); this.acc = 0;
    };
    this.raf = requestAnimationFrame(loop);
  }
  dispose() { cancelAnimationFrame(this.raf); }
  setMood(m: JellyState) { if (m === 'alert' && this.cfg?.reactPulse) this.alert = 1; if (m !== this.mood) this.moodAt = performance.now(); this.mood = m; }
  bounceNow() { if (this.cfg?.bounceOnClick) this.bounce = 1; }
  setLevel(l: number) { this.level = l; }
  setEco(b: boolean) { this.eco = b; }
  setLook(x: number, y: number) { this.look = { x, y }; }
  apply(cfg: J) {
    this.cfg = cfg; this.px = cfg.size; this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.px * this.dpr); this.canvas.height = Math.round(this.px * this.dpr);
    this.canvas.style.width = this.px + 'px'; this.canvas.style.height = this.px + 'px';
    const n = cfg.lowPower ? 0 : Math.round(cfg.sparkles); while (this.parts.length < n) this.parts.push({ x: (Math.random() - 0.5) * 2, y: Math.random(), vx: (Math.random() - 0.5) * 0.02, vy: -0.01 - Math.random() * 0.03, ph: Math.random() * 6, r: 0.5 + Math.random() * 1.1 });
    this.parts.length = n;
  }

  private star(x: number, y: number, r: number, col: string) {
    const c = this.ctx; c.fillStyle = col; c.beginPath();
    c.moveTo(x, y - r); c.quadraticCurveTo(x, y, x + r, y); c.quadraticCurveTo(x, y, x, y + r); c.quadraticCurveTo(x, y, x - r, y); c.quadraticCurveTo(x, y, x, y - r); c.fill();
  }

  private frame(dt: number) {
    const c = this.cfg, ctx = this.ctx, m = this.mood, since = (performance.now() - this.moodAt) / 1000;
    const asleep = m === 'sleep' && c.reactSleep;
    this.lookS.x += (this.look.x - this.lookS.x) * Math.min(1, dt * 8); this.lookS.y += (this.look.y - this.lookS.y) * Math.min(1, dt * 8);
    this.t += dt * c.animSpeed * (m === 'focus' ? 0.55 : m === 'thinking' ? 1.8 : asleep ? 0.3 : m === 'happy' ? 1.6 : m === 'speaking' ? 1.4 : 1);
    const t = this.t; this.bounce = Math.max(0, this.bounce - dt * 1.6); this.alert = Math.max(0, this.alert - dt * 0.4);
    this.think += ((m === 'thinking' && c.reactThinking ? 1 : 0) - this.think) * Math.min(1, dt * 4);
    this.blinkAt -= dt; if (this.blinkAt < 0) { this.blink = 0.16; this.blinkAt = Math.random() < 0.25 ? 0.28 : 2.5 + Math.random() * 3; } this.blink = Math.max(0, this.blink - dt);
    const glow = c.glowIntensity / 100, think = '#a78bfa';
    let bc = c.bellColor, gc = c.glowColor, tc = c.tentacleColor;
    if (c.timeTint) { const hr = new Date().getHours(); const [col, k] = hr >= 22 || hr < 5 ? ['#6d5bd0', 0.22] as const : hr >= 18 ? ['#ff9a6b', 0.13] as const : ['#000000', 0] as const; if (k) { bc = mix(bc, col, k); gc = mix(gc, col, k * 0.8); tc = mix(tc, col, k); } }   // gentle color shift by time of day
    const bell = mix(bc, think, this.think), glowC = mix(gc, think, this.think * 0.8), tent = mix(tc, think, this.think);
    // ---- geometry ----
    const rx0 = 31 * c.bellWidth, ry0 = 25 * c.bellHeight, lip = ry0 * 0.2, tentLen = 16 + c.tentacleLength * 46;
    let pulse = c.swim ? 0.045 * Math.sin(t * 2.2) : 0.008;
    if (m === 'speaking') pulse += 0.05 * Math.sin(t * 9) * Math.sin(t * 2.3); if (m === 'listening') pulse += 0.03 * Math.sin(t * 4.5);
    if (m === 'yawn') pulse += 0.14 * Math.sin(Math.PI * Math.min(1, since / 3.4));
    const rx = rx0 * (1 + pulse * 0.45), ry = ry0 * (1 - pulse), bottom = lip + tentLen;
    const fit = Math.min((this.px * 0.88) / (2 * rx0 * 1.12), (this.px * 0.93) / (ry0 + bottom + 4));
    const bob = c.swim ? Math.sin(t * 1.3) * 1.6 : 0;
    const grow = 1 + Math.min(this.level, 10) * 0.015 + Math.sin(this.bounce * Math.PI) * 0.22 + Math.sin(this.alert * Math.PI) * 0.2;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); ctx.clearRect(0, 0, this.px, this.px);
    ctx.save(); ctx.globalAlpha = asleep ? 0.62 : 1;
    ctx.translate(this.px / 2, this.px * 0.05 + ry0 * fit + bob * fit); ctx.scale(fit * grow, fit * grow);
    if (m === 'happy') ctx.rotate(Math.sin(t * 7) * 0.05); else if (m === 'curious') ctx.rotate(Math.sin(t * 2) * 0.09);
    const blur = (k: number) => { ctx.shadowColor = rgba(glowC, 0.9 * glow + 0.05); ctx.shadowBlur = k * (4 + 26 * glow) * fit * this.dpr * 0.5; };
    const noBlur = () => { ctx.shadowBlur = 0; };

    // ---- soft aura ----
    const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, rx0 * 1.9); aura.addColorStop(0, rgba(glowC, 0.28 * glow + 0.04 + this.alert * 0.2 + (m === 'listening' || m === 'speaking' ? 0.12 : 0))); aura.addColorStop(1, rgba(glowC, 0));
    ctx.fillStyle = aura; ctx.beginPath(); ctx.arc(0, 0, rx0 * 1.9, 0, 7); ctx.fill();
    if (m === 'listening' || m === 'speaking') for (let k = 0; k < 2; k++) { const ph = ((t * 0.8 + k * 0.5) % 1); ctx.strokeStyle = rgba(glowC, (1 - ph) * 0.35); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(0, 0, rx * (1.1 + ph * 0.6), ry * (1.2 + ph * 0.6), 0, 0, 7); ctx.stroke(); }

    // ---- oral arms (ruffled ribbons in the middle) ----
    if (c.oralArms) {
      const arms = Math.max(2, Math.min(4, Math.round(c.tentacleCount / 4)));
      for (let a = 0; a < arms; a++) {
        const x0 = (a - (arms - 1) / 2) * rx * 0.3, L = tentLen * 0.62; ctx.beginPath(); const R: number[][] = [];
        for (let j = 0; j <= 18; j++) { const u = j / 18; const x = x0 + Math.sin(t * 1.3 + a * 1.9 + u * 5) * 5 * u + Math.sin(u * 26 + t * 3 + a) * 1.8 * u; R.push([x, lip + u * L, 4.6 * (1 - u * 0.55)]); }
        ctx.moveTo(R[0][0] - R[0][2], R[0][1]); R.forEach((p) => ctx.lineTo(p[0] - p[2], p[1])); for (let j = R.length - 1; j >= 0; j--) ctx.lineTo(R[j][0] + R[j][2], R[j][1]); ctx.closePath();
        const g = ctx.createLinearGradient(0, lip, 0, lip + L); g.addColorStop(0, rgba(glowC, 0.34)); g.addColorStop(1, rgba(glowC, 0.04)); ctx.fillStyle = g; ctx.fill();
        ctx.strokeStyle = rgba(glowC, 0.22); ctx.lineWidth = 0.5; ctx.stroke();
      }
    }

    // ---- tentacles: flowing ribbons that end in a curl ----
    const n = Math.round(c.tentacleCount);
    for (let i = 0; i < n; i++) {
      const f = n === 1 ? 0.5 : i / (n - 1), x0 = (f - 0.5) * 2 * rx * 0.9, seed = Math.sin(i * 12.9898) * 0.5 + 0.5, dir = i % 2 ? 1 : -1;
      const L = tentLen * (0.78 + seed * 0.3) * (asleep ? 0.85 : 1), step = L / SEG, pts: number[][] = []; let x = x0, y = lip + Math.sin(i * 2.1 + t * 3) * 0.5, th = Math.PI / 2 + (f - 0.5) * 1.25;
      for (let j = 0; j <= SEG; j++) {
        const u = j / SEG; pts.push([x, y, u]);
        const sway = Math.sin(t * 1.5 + i * 0.9 + u * 4.2) * (0.07 + 0.1 * c.tentacleCurl) * (asleep ? 0.4 : m === 'curious' || m === 'happy' ? 1.5 : 1);
        const curl = u > 0.55 ? c.tentacleCurl * 6.2 * Math.pow((u - 0.5) / 0.5, 2.0) * dir : 0;
        th += (sway * 0.5 + curl * 0.07) * (1 - u * 0.2) + (Math.PI / 2 - th) * 0.03 * (1 - u); x += Math.cos(th) * step; y += Math.sin(th) * step;
      }
      const w = (u: number) => (c.tentacleStyle === 'thin' ? 0.55 : 2.9 * (1 - 0.78 * u) + 0.5);
      const L2: number[][] = [], R2: number[][] = [];
      pts.forEach((p, j) => { const q = pts[Math.min(j + 1, pts.length - 1)], o = pts[Math.max(j - 1, 0)]; let dx = q[0] - o[0], dy = q[1] - o[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d; const ww = w(p[2]); L2.push([p[0] - dy * ww, p[1] + dx * ww]); R2.push([p[0] + dy * ww, p[1] - dx * ww]); });
      ctx.beginPath(); ctx.moveTo(L2[0][0], L2[0][1]); L2.forEach((p) => ctx.lineTo(p[0], p[1])); for (let j = R2.length - 1; j >= 0; j--) ctx.lineTo(R2[j][0], R2[j][1]); ctx.closePath();
      const g = ctx.createLinearGradient(0, lip, 0, lip + L); g.addColorStop(0, rgba(tent, 0.62)); g.addColorStop(0.6, rgba(tent, 0.3)); g.addColorStop(1, rgba(glowC, 0.14));
      ctx.fillStyle = g; ctx.fill();
      ctx.beginPath(); pts.forEach((p, j) => (j ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.strokeStyle = rgba('#ffffff', 0.22); ctx.lineWidth = 0.4; ctx.stroke();
    }

    // ---- sparkles ----
    this.parts.forEach((p) => {
      p.y += p.vy * dt * c.animSpeed; p.x += p.vx * dt; if (p.y < -0.1) { p.y = 1.05; p.x = (Math.random() - 0.5) * 2; }
      const a = (0.35 + 0.65 * Math.abs(Math.sin(t * 1.4 + p.ph))) * (asleep ? 0.4 : 1);
      ctx.fillStyle = rgba(glowC, a * 0.9); ctx.beginPath(); ctx.arc(p.x * rx * 1.25, -ry * 0.5 + p.y * (bottom + ry * 0.6), p.r, 0, 7); ctx.fill();
    });
    for (let k = 0; k < Math.min(this.level, 8); k++) { const a = t * 0.9 + (k / Math.min(this.level, 8)) * 6.283; this.star(Math.cos(a) * rx * 1.3, -ry * 0.2 + Math.sin(a * 2) * ry * 0.3, 2.4, rgba('#ffffff', 0.85)); }

    // ---- bell (dome) ----
    const lobes = 8, lw = (2 * rx) / lobes;
    const dome = () => {
      ctx.beginPath(); ctx.moveTo(-rx, lip); ctx.bezierCurveTo(-rx * 1.02, -ry * 0.92, -rx * 0.55, -ry, 0, -ry); ctx.bezierCurveTo(rx * 0.55, -ry, rx * 1.02, -ry * 0.92, rx, lip);
      for (let i = 0; i < lobes; i++) { const x1 = rx - lw * (i + 1), mx = x1 + lw / 2, d = 2.6 * (1 + 0.35 * Math.sin(t * 3 + i * 1.3)) * (1 + pulse * 3); ctx.quadraticCurveTo(mx, lip + d, x1, lip); }
      ctx.closePath();
    };
    blur(1); dome();
    const g = ctx.createLinearGradient(0, -ry, 0, lip + 3);
    if (c.gradient) { g.addColorStop(0, rgba(bell, 0.62)); g.addColorStop(0.55, rgba(bell, 0.36)); g.addColorStop(1, rgba(glowC, 0.52)); } else { g.addColorStop(0, rgba(bell, 0.5)); g.addColorStop(1, rgba(bell, 0.4)); }
    ctx.fillStyle = g; ctx.fill(); noBlur();
    ctx.save(); dome(); ctx.clip();
    ctx.strokeStyle = rgba(glowC, 0.2); ctx.lineWidth = 0.5;                                      // ribs
    for (let i = -7; i <= 7; i++) { ctx.beginPath(); ctx.moveTo(i * rx * 0.06, -ry * 0.78); ctx.quadraticCurveTo(i * rx * 0.13, -ry * 0.1, i * rx * 0.135, lip); ctx.stroke(); }
    const inner = ctx.createRadialGradient(0, lip * 0.2, 2, 0, lip * 0.2, rx); inner.addColorStop(0, rgba('#ffffff', 0.18)); inner.addColorStop(0.7, rgba(glowC, 0.1)); inner.addColorStop(1, rgba(glowC, 0));
    ctx.fillStyle = inner; ctx.fillRect(-rx, -ry, 2 * rx, ry * 2);
    ctx.fillStyle = rgba(glowC, 0.2); ctx.beginPath(); ctx.ellipse(0, lip - ry * 0.02, rx * 0.93, ry * 0.46, 0, 0, Math.PI); ctx.fill();   // frilly under-bell
    ctx.restore();
    blur(0.8); dome(); ctx.strokeStyle = rgba(glowC, 0.95); ctx.lineWidth = 1.35; ctx.stroke(); noBlur();
    ctx.strokeStyle = rgba('#ffffff', 0.5); ctx.lineWidth = 1.3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(0, 0, rx * 0.82, Math.PI * 1.12, Math.PI * 1.36); ctx.stroke(); // gloss

    // ---- face ----
    if (c.face) this.face(rx, ry, lip, t, m, since, glowC);
    if (c.evolution) this.evolve(rx, ry, t, glowC);
    this.accessory(rx, ry, glowC);
    ctx.restore();
  }

  // Visible growth: level 3 halo, level 5 floating star, level 8 shimmering rim
  private evolve(rx: number, ry: number, t: number, glowC: string) {
    const ctx = this.ctx, L = this.level; if (L < 3) return;
    ctx.strokeStyle = rgba(glowC, 0.28 + 0.12 * Math.sin(t * 2)); ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(0, -ry * 1.18, rx * 0.5, ry * 0.12, 0, 0, 7); ctx.stroke();
    if (L >= 5) this.star(Math.sin(t * 0.9) * rx * 0.1, -ry * 1.5 + Math.sin(t * 1.7) * 1.5, 3.4 + Math.sin(t * 4) * 0.6, rgba('#fff7c2', 0.95));
    if (L >= 8) { ctx.strokeStyle = `hsla(${(t * 60) % 360},90%,75%,.45)`; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.arc(0, 0, rx * 1.08, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke(); }
  }
  private accessory(rx: number, ry: number, glowC: string) {
    const ctx = this.ctx; let a = this.cfg.accessory; if (a === 'none') return;
    if (a === 'auto') { const d = new Date(), md = (d.getMonth() + 1) * 100 + d.getDate(); a = md >= 1215 || md <= 102 ? 'santa' : md >= 318 && md <= 403 ? 'flower' : md >= 1031 && md <= 1101 ? 'party' : 'none'; if (a === 'none') return; }
    const top = -ry * 0.98; ctx.save(); ctx.translate(rx * 0.12, top); ctx.rotate(0.22);
    if (a === 'santa') { ctx.fillStyle = '#e53935'; ctx.beginPath(); ctx.moveTo(-rx * 0.34, 1); ctx.quadraticCurveTo(-rx * 0.05, -ry * 0.95, rx * 0.42, -ry * 0.28); ctx.quadraticCurveTo(rx * 0.2, 2, rx * 0.3, 3); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(0, 1, rx * 0.4, 3, -0.05, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(rx * 0.42, -ry * 0.28, 3.2, 0, 7); ctx.fill(); }
    else if (a === 'party') { ctx.fillStyle = '#a78bfa'; ctx.beginPath(); ctx.moveTo(-rx * 0.2, 2); ctx.lineTo(0, -ry * 0.9); ctx.lineTo(rx * 0.2, 2); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#fde68a'; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(-rx * 0.08 + i * rx * 0.08, -ry * (0.2 + i * 0.22), 1.6, 0, 7); ctx.fill(); } ctx.fillStyle = '#f472b6'; ctx.beginPath(); ctx.arc(0, -ry * 0.9, 2.6, 0, 7); ctx.fill(); }
    else if (a === 'flower') { for (let i = 0; i < 5; i++) { const an = (i / 5) * 6.283; ctx.fillStyle = '#f9a8d4'; ctx.beginPath(); ctx.arc(Math.cos(an) * 4.4, -3 + Math.sin(an) * 4.4, 3.4, 0, 7); ctx.fill(); } ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(0, -3, 2.6, 0, 7); ctx.fill(); }
    else if (a === 'crown') { ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.moveTo(-rx * 0.28, 2); ctx.lineTo(-rx * 0.28, -ry * 0.45); ctx.lineTo(-rx * 0.14, -ry * 0.22); ctx.lineTo(0, -ry * 0.55); ctx.lineTo(rx * 0.14, -ry * 0.22); ctx.lineTo(rx * 0.28, -ry * 0.45); ctx.lineTo(rx * 0.28, 2); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(0, -ry * 0.12, 1.8, 0, 7); ctx.fill(); }
    else if (a === 'bow') { ctx.fillStyle = '#f472b6'; ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(-rx * 0.26, -ry * 0.3); ctx.lineTo(-rx * 0.26, ry * 0.12); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(rx * 0.26, -ry * 0.3); ctx.lineTo(rx * 0.26, ry * 0.12); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#ec4899'; ctx.beginPath(); ctx.arc(0, -3, 3, 0, 7); ctx.fill(); }
    else if (a === 'glasses') { ctx.restore(); const er = Math.min(rx * 0.2, ry * 0.38) * 1.25; ctx.save(); ctx.strokeStyle = rgba('#e2e8f0', 0.95); ctx.lineWidth = 1.3; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * rx * 0.34, -ry * 0.24, er, 0, 7); ctx.stroke(); } ctx.beginPath(); ctx.moveTo(-rx * 0.34 + er, -ry * 0.24); ctx.lineTo(rx * 0.34 - er, -ry * 0.24); ctx.stroke(); }
    void glowC; ctx.restore();
  }
  private face(rx: number, ry: number, lip: number, t: number, m: JellyState, since: number, glowC: string) {
    const c = this.cfg, ctx = this.ctx; const er = Math.min(rx * 0.2, ry * 0.38) * (m === 'alert' || m === 'listening' || m === 'curious' ? 1.12 : 1);
    const ex = rx * 0.34, ey = -ry * 0.24, eye = c.eyeColor;
    const closed = m === 'sleep' && c.reactSleep, happy = m === 'happy', squint = m === 'yawn';
    const open = this.blink > 0 ? Math.max(0.08, Math.abs(this.blink - 0.08) / 0.08) : 1;
    // blush
    for (const sd of [-1, 1]) { const g = ctx.createRadialGradient(sd * rx * 0.56, ey + er * 0.95, 0, sd * rx * 0.56, ey + er * 0.95, er * 0.85); g.addColorStop(0, rgba(c.blushColor, 0.5)); g.addColorStop(1, rgba(c.blushColor, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sd * rx * 0.56, ey + er * 0.95, er * 0.95, 0, 7); ctx.fill(); }
    for (const sd of [-1, 1]) {
      const x = sd * ex; ctx.save(); ctx.translate(x, ey);
      if (closed || happy) { ctx.strokeStyle = rgba('#052a30', 0.9); ctx.lineWidth = er * 0.26; ctx.lineCap = 'round'; ctx.beginPath(); if (happy) ctx.arc(0, er * 0.35, er * 0.62, Math.PI * 1.1, Math.PI * 1.9); else ctx.arc(0, -er * 0.2, er * 0.62, Math.PI * 0.12, Math.PI * 0.88); ctx.stroke(); ctx.restore(); continue; }
      ctx.scale(1, open * (squint ? 0.55 : m === 'focus' ? 0.72 : 1));
      ctx.fillStyle = '#04232a'; ctx.beginPath(); ctx.arc(0, 0, er, 0, 7); ctx.fill();                           // dark eye
      const lx = (m === 'thinking' ? -er * 0.18 : 0) + this.lookS.x * er * 0.3, ly = (m === 'thinking' ? -er * 0.22 : 0) + this.lookS.y * er * 0.26;
      const ig = ctx.createRadialGradient(lx, er * 0.25 + ly, er * 0.1, lx, ly, er * 0.92); ig.addColorStop(0, rgba(eye, 0.95)); ig.addColorStop(0.6, rgba(mix(eye, '#0b5560', 0.55), 0.85)); ig.addColorStop(1, rgba('#04232a', 0.9));
      ctx.fillStyle = ig; ctx.beginPath(); ctx.arc(lx, ly, er * 0.86, 0, 7); ctx.fill();
      ctx.strokeStyle = rgba(eye, 0.7); ctx.lineWidth = er * 0.1; ctx.beginPath(); ctx.arc(0, 0, er * 0.96, 0, 7); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.96)'; ctx.beginPath(); ctx.arc(lx - er * 0.3, ly - er * 0.32, er * 0.27, 0, 7); ctx.fill();   // highlights
      ctx.beginPath(); ctx.arc(lx + er * 0.34, ly + er * 0.3, er * 0.12, 0, 7); ctx.fill();
      const tw = 0.6 + 0.4 * Math.sin(t * 3 + sd);                                                         // twinkling stars inside the eye
      this.star(lx + er * 0.38, ly - er * 0.18, er * 0.16 * tw, rgba('#ffe9c9', 0.95)); this.star(lx - er * 0.15, ly + er * 0.45, er * 0.11, rgba('#ffffff', 0.9)); this.star(lx + er * 0.05, ly - er * 0.5, er * 0.09, rgba(eye, 1));
      ctx.restore();
    }
    // mouth
    const my = ey + er * 1.12; ctx.strokeStyle = rgba(glowC, 0.95); ctx.fillStyle = rgba('#05303a', 0.9); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(0.7, er * 0.13);
    ctx.shadowColor = rgba(glowC, 0.8); ctx.shadowBlur = 4;
    if (m === 'alert') { ctx.beginPath(); ctx.ellipse(0, my, er * 0.2, er * 0.26, 0, 0, 7); ctx.fill(); ctx.stroke(); }
    else if (m === 'speaking' || m === 'yawn') { const h = m === 'yawn' ? er * 0.5 * Math.sin(Math.PI * Math.min(1, since / 3.4)) + er * 0.1 : er * (0.12 + 0.3 * Math.abs(Math.sin(t * 11))); ctx.beginPath(); ctx.ellipse(0, my, er * 0.32, h, 0, 0, 7); ctx.fill(); ctx.stroke(); }
    else if (m === 'thinking') { ctx.beginPath(); ctx.moveTo(-er * 0.25, my); ctx.lineTo(er * 0.25, my); ctx.stroke(); }
    else { const w = er * (happy || m === 'curious' ? 0.62 : 0.48), dp = er * (happy ? 0.55 : 0.28); ctx.beginPath(); ctx.moveTo(-w, my - dp * 0.3); ctx.quadraticCurveTo(0, my + dp * 1.4, w, my - dp * 0.3); ctx.stroke(); }
    ctx.shadowBlur = 0;
  }
}
