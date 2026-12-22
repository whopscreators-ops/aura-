// Animated background presets drawn on a canvas behind the UI
import { settings, on } from './util.js';
export const BG_PRESETS = { aurora: 'Aurora', pixelSnow: 'Pixel snow', dotGrid: 'Dot grid', stars: 'Starfield', waves: 'Waves', orbs: 'Glow orbs', rain: 'Neon rain', plain: 'Plain dark' };
let cv, g, W, H, raf, accent = [124, 92, 255], accent2 = [0, 214, 200], state = {};
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
export function setAccent(a, b) { accent = a; accent2 = b || a; }
export function initBg(canvas) {
  cv = canvas; g = cv.getContext('2d');
  const size = () => { const d = Math.min(devicePixelRatio || 1, 1.5); W = cv.width = innerWidth * d * 0.6; H = cv.height = innerHeight * d * 0.6; state = {}; };
  addEventListener('resize', size); size();
  on('setting', e => { if (e.k === 'bg') state = {}; });
  let last = 0;
  const loop = t => { raf = requestAnimationFrame(loop); if (t - last < 33 || document.hidden) return; last = t; draw(t / 1000); };
  loop(0);
}
function draw(t) {
  const m = settings.bg; g.clearRect(0, 0, W, H);
  g.fillStyle = '#07070c'; g.fillRect(0, 0, W, H);
  if (m === 'plain') return;
  if (m === 'aurora') {
    for (let i = 0; i < 4; i++) {
      const x = W * (0.5 + 0.42 * Math.sin(t * 0.13 + i * 1.7)), y = H * (0.25 + 0.2 * Math.cos(t * 0.17 + i * 2.1)), r = Math.max(W, H) * (0.45 + 0.1 * Math.sin(t * 0.2 + i));
      const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgb(i % 2 ? accent2 : accent, 0.38)); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
    }
  } else if (m === 'orbs') {
    const o = state.orbs ||= Array.from({ length: 7 }, (_, i) => ({ x: Math.random() * W, y: Math.random() * H, r: 60 + Math.random() * 120, vx: (Math.random() - 0.5) * 0.4, vy: (Math.random() - 0.5) * 0.4, c: i % 2 }));
    for (const b of o) { b.x = (b.x + b.vx + W) % W; b.y = (b.y + b.vy + H) % H; const gr = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r); gr.addColorStop(0, rgb(b.c ? accent2 : accent, 0.4)); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2); }
  } else if (m === 'pixelSnow') {
    const s = state.snow ||= Array.from({ length: 140 }, () => ({ x: Math.random() * W, y: Math.random() * H, v: 0.3 + Math.random() * 1.1, z: 2 + Math.floor(Math.random() * 3) }));
    for (const p of s) { p.y += p.v; p.x += Math.sin(t + p.y * 0.02) * 0.3; if (p.y > H) { p.y = -4; p.x = Math.random() * W; } g.fillStyle = `rgba(255,255,255,${0.15 + p.v * 0.3})`; g.fillRect(Math.round(p.x / p.z) * p.z, Math.round(p.y / p.z) * p.z, p.z, p.z); }
  } else if (m === 'dotGrid') {
    const gap = 26;
    for (let x = gap / 2; x < W; x += gap) for (let y = gap / 2; y < H; y += gap) {
      const d = Math.hypot(x - W / 2, y - H / 2), k = 0.5 + 0.5 * Math.sin(d * 0.03 - t * 1.4);
      g.fillStyle = rgb(k > 0.7 ? accent2 : accent, 0.08 + k * 0.4); g.beginPath(); g.arc(x, y, 1 + k * 1.8, 0, 6.3); g.fill();
    }
  } else if (m === 'stars') {
    const s = state.stars ||= Array.from({ length: 160 }, () => ({ x: (Math.random() - 0.5) * W, y: (Math.random() - 0.5) * H, z: Math.random() * W }));
    for (const p of s) { p.z -= 1.4; if (p.z <= 1) p.z = W; const k = 160 / p.z, x = W / 2 + p.x * k, y = H / 2 + p.y * k; if (x < 0 || y < 0 || x > W || y > H) continue; g.fillStyle = `rgba(255,255,255,${1 - p.z / W})`; g.fillRect(x, y, 1 + k * 1.5, 1 + k * 1.5); }
  } else if (m === 'waves') {
    for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 8) g.lineTo(x, H * (0.55 + i * 0.09) + Math.sin(x * 0.012 + t * (0.5 + i * 0.2) + i) * 22); g.lineTo(W, H); g.fillStyle = rgb(i % 2 ? accent2 : accent, 0.12); g.fill(); }
  } else if (m === 'rain') {
    const s = state.rain ||= Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: Math.random() * H, v: 3 + Math.random() * 6, l: 12 + Math.random() * 30, c: Math.random() > 0.5 }));
    for (const p of s) { p.y += p.v; if (p.y > H + p.l) { p.y = -p.l; p.x = Math.random() * W; } g.strokeStyle = rgb(p.c ? accent : accent2, 0.4); g.lineWidth = 1.5; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x, p.y - p.l); g.stroke(); }
  }
  const v = g.createLinearGradient(0, 0, 0, H); v.addColorStop(0, 'rgba(7,7,12,0)'); v.addColorStop(1, 'rgba(7,7,12,0.85)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
}
