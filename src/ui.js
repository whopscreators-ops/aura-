// Reusable components + player UI (mini bar, full sheet, lyrics, queue)
import { h, $, fmtTime, on, emit, settings, set, toast } from './util.js';
import { engine, NP, cur, isPlaying, curTime, curDuration, ctl, shuffleOn, repeatMode, toggleLike, trackById, sleepT, setSleep } from './state.js';
import { qualityLabel, isHiRes } from './meta.js';
import { getLyrics, translateLines } from './lyrics.js';

export const ICONS = {
  play: 'M8 5v14l11-7z', pause: 'M6 5h4v14H6zM14 5h4v14h-4z', next: 'M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z', prev: 'M6 6h2v12H6zM9.5 12l8.5 6V6z',
  shuffle: 'M10.6 9.2L5.4 4 4 5.4l5.2 5.2 1.4-1.4zM14.5 4l2.05 2.05L4 18.6 5.4 20l12.55-12.55L20 9.5V4h-5.5zM14.8 13.4l-1.4 1.4 3.1 3.1L14.5 20H20v-5.5l-2.05 2.05-3.15-3.15z',
  repeat: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z', heart: 'M12 21l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.18L12 21z',
  home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z', get: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z', lib: 'M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-3 5h-3v5.5c0 1.38-1.12 2.5-2.5 2.5S9 14.88 9 13.5 10.12 11 11.5 11c.28 0 .55.05.8.14V6h4.7v1z',
  spotify: 'M12 2a10 10 0 100 20 10 10 0 000-20zm4.6 14.4a.62.62 0 01-.86.2c-2.35-1.44-5.3-1.76-8.78-.97a.62.62 0 11-.28-1.22c3.8-.87 7.07-.5 9.7 1.1.3.18.4.57.22.89zm1.22-2.7a.78.78 0 01-1.07.26c-2.69-1.65-6.79-2.13-9.97-1.17a.78.78 0 11-.45-1.5c3.63-1.1 8.15-.57 11.23 1.33.37.22.48.7.26 1.08zm.1-2.83C14.7 8.97 9.4 8.8 6.3 9.74a.93.93 0 11-.54-1.78c3.56-1.08 9.43-.87 13.15 1.34a.93.93 0 01-.95 1.6z',
  lab: 'M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z',
  gear: 'M19.14 12.94a7.07 7.07 0 000-1.88l2.03-1.58a.5.5 0 00.12-.64l-1.92-3.32a.5.5 0 00-.6-.22l-2.39.96a7 7 0 00-1.62-.94l-.36-2.54a.5.5 0 00-.5-.42h-3.84a.5.5 0 00-.5.42l-.36 2.54a7 7 0 00-1.62.94l-2.39-.96a.5.5 0 00-.6.22L2.7 8.84a.5.5 0 00.12.64l2.03 1.58a7 7 0 000 1.88L2.82 14.52a.5.5 0 00-.12.64l1.92 3.32c.13.22.39.3.6.22l2.39-.96c.5.38 1.04.7 1.62.94l.36 2.54c.04.24.25.42.5.42h3.84c.25 0 .46-.18.5-.42l.36-2.54a7 7 0 001.62-.94l2.39.96c.22.09.47 0 .6-.22l1.92-3.32a.5.5 0 00-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1112 8.5a3.5 3.5 0 010 7z',
  queue: 'M15 6H3v2h12V6zm0 4H3v2h12v-2zM3 16h8v-2H3v2zM17 6v8.18c-.31-.11-.65-.18-1-.18a3 3 0 103 3V8h3V6h-5z', mic: 'M12 14a3 3 0 003-3V5a3 3 0 00-6 0v6a3 3 0 003 3zm5-3a5 5 0 01-10 0H5a7 7 0 006 6.92V21h2v-3.08A7 7 0 0019 11h-2z',
  down: 'M7 10l5 5 5-5z', more: 'M12 8a2 2 0 100-4 2 2 0 000 4zm0 2a2 2 0 100 4 2 2 0 000-4zm0 6a2 2 0 100 4 2 2 0 000-4z', moon: 'M12 3a9 9 0 109 9c0-.46-.04-.92-.1-1.36a5.5 5.5 0 01-4.7 2.7 5.5 5.5 0 01-5.4-6.6A9 9 0 0012 3z', plus: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z', close: 'M19 6.4L17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z', search: 'M15.5 14h-.8l-.3-.3A6.5 6.5 0 109.5 16c1.6 0 3.1-.6 4.2-1.6l.3.3v.8l5 5 1.5-1.5-5-5z', trash: 'M6 19a2 2 0 002 2h8a2 2 0 002-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z', save: 'M17 3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V7l-4-4zm-5 16a3 3 0 110-6 3 3 0 010 6zm3-10H5V5h10v4z',
};
export const icon = (n, size = 22) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('fill', 'currentColor'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', ICONS[n]); s.append(p); return s; };
export const btn = (n, onclick, cls = '', title = '', size) => h('button', { class: 'ib ' + cls, onclick, title, 'aria-label': title || n }, icon(n, size));

export function cover(t, cls = '') {
  const d = h('div', { class: 'cover ' + cls });
  if (t?.cover) d.style.backgroundImage = `url("${t.cover}")`;
  else { d.classList.add('ph'); d.textContent = (t?.title || '♪').trim()[0]?.toUpperCase() || '♪'; }
  return d;
}
export const badge = (txt, kind = '') => h('span', { class: 'badge ' + kind }, txt);
export function qualityBadge(t) {
  const f = t.format; if (!f) return t.source === 'spotify' ? badge('Spotify', 'sp') : null;
  return badge(isHiRes(f) ? 'Hi-Res' : f.lossless ? 'Lossless' : (f.codec || 'Audio'), isHiRes(f) ? 'hires' : f.lossless ? 'lossless' : '');
}

export function openMenu(title, items) {
  const close = () => m.remove();
  const m = h('div', { class: 'modal', onclick: e => e.target === m && close() },
    h('div', { class: 'msheet glass' }, h('div', { class: 'mtitle' }, title),
      items.filter(Boolean).map(([label, fn, danger]) => h('button', { class: 'mitem' + (danger ? ' danger' : ''), onclick: async () => { close(); try { await fn(); } catch (e) { toast(e.message); } } }, label)),
      h('button', { class: 'mitem', onclick: close }, 'Cancel')));
  document.body.append(m);
}
export function infoDialog(t) {
  const f = t.format || {};
  const rows = [['Title', t.title], ['Artist', t.artist], ['Album', t.album], ['Quality', qualityLabel(f) || '—'], ['Codec', f.codec], ['Sample rate', f.sampleRate ? f.sampleRate + ' Hz' : null], ['Bit depth', f.bitDepth ? f.bitDepth + '-bit' : null], ['Channels', f.channels], ['Bitrate', f.bitrate ? f.bitrate + ' kbps' : null],
    ['BPM', t.analysis?.bpm || null], ['Loudness gain', t.analysis ? t.analysis.gainDb + ' dB' : null], ['Source', t.origin]].filter(r => r[1]);
  const m = h('div', { class: 'modal', onclick: e => e.target === m && m.remove() }, h('div', { class: 'msheet glass' }, h('div', { class: 'mtitle' }, 'Track details'),
    h('div', { class: 'kv' }, rows.map(([k, v]) => [h('span', {}, k), h('b', {}, String(v))])), h('button', { class: 'mitem', onclick: () => m.remove() }, 'Close')));
  document.body.append(m);
}

// ================= mini player =================
export function buildMini() {
  const root = $('#mini');
  const art = h('div', { class: 'mini-art' }), title = h('div', { class: 'mini-t' }), sub = h('div', { class: 'mini-s' });
  const play = h('button', { class: 'ib big', onclick: e => { e.stopPropagation(); ctl.toggle(); } });
  const bar = h('div', { class: 'mini-bar' }, h('i'));
  root.append(h('div', { class: 'mini-in glass', onclick: openSheet }, art, h('div', { class: 'mini-txt' }, title, sub),
    btn('prev', e => { e.stopPropagation(); ctl.prev(); }, 'hide-m', 'Previous'), play, btn('next', e => { e.stopPropagation(); ctl.next(); }, '', 'Next'), bar));
  const render = () => {
    const t = cur(); root.classList.toggle('on', !!t); document.body.classList.toggle('has-np', !!t);
    if (!t) return;
    art.replaceChildren(cover(t)); title.textContent = t.title; sub.textContent = t.artist;
    play.replaceChildren(icon(isPlaying() ? 'pause' : 'play', 26));
  };
  on('np', render); on('np:state', render); on('engine:state', render); render();
  setInterval(() => { const d = curDuration(); bar.firstChild.style.width = d ? Math.min(100, curTime() / d * 100) + '%' : '0'; }, 250);
}

// ================= full player sheet =================
let sheet, lyr = { key: '', lines: null, idx: -1, tier: false };
export function openSheet() { if (!cur()) return; sheet.classList.add('open'); document.body.classList.add('sheet-open'); renderSheet(); }
export function closeSheet() { sheet.classList.remove('open'); document.body.classList.remove('sheet-open'); }
export function buildSheet() {
  sheet = $('#sheet');
  sheet.append(h('div', { class: 'sheet-in' }));
  on('np', () => { lyr = { ...lyr, key: '', lines: null, idx: -1 }; renderSheet(); });
  on('np:state', () => sheet.classList.contains('open') && updateSheetControls());
  on('engine:queue', () => sheet.classList.contains('open') && panel === 'queue' && renderPanel());
  on('setting', e => (e.k === 'showTranslation' || e.k === 'translateTo') && sheet.classList.contains('open') && (lyr.key = '', renderPanel()));
  setInterval(() => { if (sheet.classList.contains('open')) tickSheet(); }, 250);
  addEventListener('keydown', e => {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); ctl.toggle(); }
    else if (e.code === 'ArrowRight' && e.shiftKey) ctl.next(); else if (e.code === 'ArrowLeft' && e.shiftKey) ctl.prev();
    else if (e.code === 'ArrowRight') ctl.seek(curTime() + 5); else if (e.code === 'ArrowLeft') ctl.seek(curTime() - 5);
    else if (e.code === 'Escape') closeSheet();
  });
}
let panel = 'cover', seekEl, tCur, tDur, playBtn, shufBtn, repBtn, likeBtn, sleepBtn, panelEl, dragging = false;
function renderSheet() {
  const t = cur(), inner = sheet.firstChild; if (!t) return closeSheet();
  sheet.style.setProperty('--art', t.cover ? `url("${t.cover}")` : 'none');
  seekEl = h('input', { type: 'range', class: 'seek', min: 0, max: 1000, value: 0, oninput: () => { dragging = true; tCur.textContent = fmtTime(seekEl.value / 1000 * curDuration()); }, onchange: () => { ctl.seek(seekEl.value / 1000 * curDuration()); dragging = false; } });
  tCur = h('span', {}, '0:00'); tDur = h('span', {}, fmtTime(curDuration()));
  playBtn = h('button', { class: 'ib play', onclick: () => ctl.toggle() });
  shufBtn = btn('shuffle', () => ctl.shuffle(), '', 'Shuffle'); repBtn = btn('repeat', () => ctl.repeat(), '', 'Repeat');
  likeBtn = btn('heart', async () => { const l = trackById(t.id); if (l) await toggleLike(l); else toast('Like is available for offline tracks'); updateSheetControls(); }, '', 'Like');
  sleepBtn = btn('moon', sleepMenu, '', 'Sleep timer');
  panelEl = h('div', { class: 'panel' });
  const info = h('div', { class: 'np-info' }, h('div', { class: 'np-t' }, t.title), h('div', { class: 'np-a' }, t.artist + (t.album && !/unknown/i.test(t.album) ? ' · ' + t.album : '')), h('div', { class: 'np-q' }, qualityBadge(t), NP.mode === 'engine' ? badge(`Out ${(engine.sampleRate / 1000).toFixed(1)} kHz`, 'out') : badge('Plays in Spotify', 'sp'), t.format ? h('small', {}, qualityLabel(t.format)) : null));
  inner.replaceChildren(
    h('div', { class: 'sheet-top' }, btn('down', closeSheet, '', 'Close'), h('div', { class: 'sheet-tabs' }, ['cover', 'lyrics', 'queue'].map(p => h('button', { class: 'tab' + (panel === p ? ' on' : ''), 'data-p': p, onclick: () => { panel = p; renderSheet(); } }, p === 'cover' ? 'Player' : p === 'lyrics' ? 'Lyrics' : 'Queue')))),
    panelEl, info, h('div', { class: 'seekrow' }, tCur, seekEl, tDur),
    h('div', { class: 'ctrls' }, shufBtn, btn('prev', () => ctl.prev(), '', 'Previous', 30), playBtn, btn('next', () => ctl.next(), '', 'Next', 30), repBtn),
    h('div', { class: 'ctrls sec' }, likeBtn, sleepBtn, btn('lab', () => { closeSheet(); emit('goto', 'lab'); }, '', 'Audio Lab')));
  renderPanel(); updateSheetControls();
}
function updateSheetControls() {
  if (!playBtn) return; const t = cur();
  playBtn.replaceChildren(icon(isPlaying() ? 'pause' : 'play', 34));
  shufBtn.classList.toggle('on', shuffleOn()); repBtn.classList.toggle('on', repeatMode() !== 'off'); repBtn.title = 'Repeat: ' + repeatMode();
  const l = t && trackById(t.id); likeBtn.classList.toggle('on', !!l?.liked);
  sleepBtn.classList.toggle('on', !!sleepT.until || sleepT.eot);
}
function sleepMenu() {
  openMenu('Sleep timer', [...[15, 30, 45, 60, 90].map(m => [`${m} minutes`, () => setSleep(m)]), ['End of this track', () => setSleep(0, true)], (sleepT.until || sleepT.eot) ? ['Turn off timer', () => setSleep(0)] : null]);
}
function tickSheet() {
  if (!seekEl) return; const d = curDuration(), t = curTime();
  if (!dragging && d) { seekEl.value = t / d * 1000; seekEl.style.setProperty('--p', (t / d * 100) + '%'); tCur.textContent = fmtTime(t); tDur.textContent = fmtTime(d); }
  if (panel === 'lyrics' && lyr.lines?.synced) highlightLyric(t);
  if (panel === 'cover') drawMiniViz();
}
let vizCv;
function drawMiniViz() {
  if (!vizCv || NP.mode !== 'engine' || !engine.ctx) return;
  const g = vizCv.getContext('2d'), W = vizCv.width, H = vizCv.height, d = engine.analyserData(64);
  g.clearRect(0, 0, W, H); const bw = W / 48;
  for (let i = 0; i < 48; i++) { const v = d[i + 1] / 255; g.fillStyle = `rgba(${getComputedStyle(document.documentElement).getPropertyValue('--a-rgb') || '124,92,255'},${0.35 + v * 0.65})`; g.fillRect(i * bw + 1, H - v * H, bw - 2, v * H); }
}
function renderPanel() {
  if (!panelEl) return; const t = cur();
  panelEl.replaceChildren();
  if (panel === 'cover') {
    vizCv = h('canvas', { class: 'miniviz', width: 480, height: 70 });
    panelEl.append(h('div', { class: 'bigcover-wrap' + (settings.glow ? ' glow' : '') }, cover(t, 'big')), NP.mode === 'engine' ? vizCv : h('p', { class: 'hint' }, 'Spotify plays this track in its own player, so Aura’s EQ and offline downloads do not apply. Switch to an offline track to use the Audio Lab.'));
  } else if (panel === 'queue') {
    if (NP.mode === 'spotify') return panelEl.append(h('p', { class: 'hint' }, 'Spotify manages its own queue. Use the Spotify app or tab to change it.'));
    panelEl.append(h('div', { class: 'qlist' }, engine.order.map((qi, pos) => { const q = engine.queue[qi]; return h('div', { class: 'qrow' + (pos === engine.pos ? ' cur' : ''), onclick: () => engine.jump(pos) }, cover(q, 'sm'), h('div', { class: 'qt' }, h('b', {}, q.title), h('small', {}, q.artist)), pos === engine.pos ? null : btn('close', e => { e.stopPropagation(); engine.removeAt(pos); }, 'sm', 'Remove', 18)); })));
  } else renderLyrics(t);
}
async function renderLyrics(t) {
  const key = (t.artist + '|' + t.title + '|' + settings.showTranslation + settings.translateTo).toLowerCase();
  const top = h('div', { class: 'lyr-top' }, h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: settings.showTranslation, onchange: e => set('showTranslation', e.target.checked) }), h('span', {}, 'Romanization + translation')),
    h('select', { value: settings.translateTo, onchange: e => set('translateTo', e.target.value) }, [['en', 'English'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['pt', 'Portuguese'], ['sw', 'Swahili'], ['ar', 'Arabic'], ['hi', 'Hindi'], ['ja', 'Japanese'], ['ko', 'Korean'], ['zh-CN', 'Chinese']].map(([v, n]) => h('option', { value: v, selected: v === settings.translateTo }, n))));
  const body = h('div', { class: 'lyr' }); panelEl.append(top, body);
  if (lyr.key === key && lyr.lines) return fillLyrics(body);
  body.append(h('p', { class: 'hint' }, 'Looking for lyrics…'));
  const r = await getLyrics({ ...t, duration: curDuration() });
  if (!r) return body.replaceChildren(h('p', { class: 'hint' }, 'No lyrics found for this track.'));
  const lines = r.synced ? r.synced.map(l => ({ ...l })) : (r.plain || '').split('\n').map(text => ({ t: null, text }));
  lyr = { key, lines: Object.assign(lines, { synced: !!r.synced }), idx: -1 };
  fillLyrics(body);
  if (settings.showTranslation) translateLines(lines.map(l => l.text), settings.translateTo, (i, v) => { if (lyr.key !== key) return; Object.assign(lines[i], v); const el = body.children[i]; if (el) { el.querySelector('.rom')?.remove(); el.querySelector('.tr')?.remove(); addTiers(el, lines[i]); } });
}
const addTiers = (el, l) => { if (l.rom) el.append(h('div', { class: 'rom' }, l.rom)); if (l.tr) el.append(h('div', { class: 'tr' }, l.tr)); };
function fillLyrics(body) {
  body.replaceChildren(...lyr.lines.map((l, i) => { const el = h('div', { class: 'll', onclick: () => l.t != null && ctl.seek(l.t) }, h('div', { class: 'orig' }, l.text || '♪')); addTiers(el, l); return el; }));
  if (lyr.lines.synced) highlightLyric(curTime(), true);
}
function highlightLyric(t, force) {
  const ls = lyr.lines; if (!ls) return; let i = -1; for (let k = 0; k < ls.length; k++) { if (ls[k].t <= t + 0.15) i = k; else break; }
  if (i === lyr.idx && !force) return; lyr.idx = i;
  const body = panelEl?.querySelector('.lyr'); if (!body) return;
  body.querySelector('.ll.on')?.classList.remove('on'); const el = body.children[i];
  if (el) { el.classList.add('on'); body.scrollTo({ top: el.offsetTop - body.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' }); }
}
