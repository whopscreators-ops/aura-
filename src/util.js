// Tiny helpers: event bus, DOM builder, formatting, persisted settings
const bus = new EventTarget();
export const on = (e, f) => bus.addEventListener(e, ev => f(ev.detail));
export const emit = (e, d) => bus.dispatchEvent(new CustomEvent(e, { detail: d }));
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  const add = k => {
    if (k == null || k === false) return;
    if (Array.isArray(k)) return k.forEach(add);
    el.append(k.nodeType ? k : document.createTextNode(String(k)));
  };
  kids.forEach(add);
  return el;
}

export const fmtTime = s => {
  if (!isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60), x = Math.floor(s % 60);
  return m + ':' + String(x).padStart(2, '0');
};
export const fmtBytes = b => {
  if (!b) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(4, Math.floor(Math.log(b) / Math.log(1024)));
  return (b / 1024 ** i).toFixed(i ? 1 : 0) + ' ' + u[i];
};
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const sleep = ms => new Promise(r => setTimeout(r, ms));

let toastTimer;
export function toast(msg, ms = 3200) {
  let t = $('#toast');
  if (!t) { t = h('div', { id: 'toast' }); document.body.append(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

export const DEFAULTS = {
  sampleRate: 0, bg: 'aurora', transition: 'crossfade', fade: 6,
  eq: Array(20).fill(0), eqQ: 2.7, preamp: 0, bass: 0, air: 0, width: 1, reverb: 0,
  limiter: true, normalize: true, tempo: 1, keepPitch: true, volume: 1,
  spotifyClientId: '', jamendoId: '', dynamicColor: true, glow: true,
  dlFormat: 'flac', source: 'archive', translateTo: 'en', showTranslation: false,
};
let cfg;
try { cfg = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('aura.settings') || '{}') }; } catch { cfg = { ...DEFAULTS }; }
export const settings = cfg;
export function set(k, v) {
  cfg[k] = v;
  try { localStorage.setItem('aura.settings', JSON.stringify(cfg)); } catch {}
  emit('setting', { k, v });
}
export const isNative = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
