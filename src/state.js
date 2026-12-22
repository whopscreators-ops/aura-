// Shared app state + the unified player (Aura engine OR Spotify Connect)
import { Engine } from './engine.js';
import { listTracks, updateTrack, removeTrack } from './db.js';
import { settings, set, emit, on, toast } from './util.js';
import { setAccent } from './bg.js';
import * as sp from './spotify.js';

export const engine = new Engine();
export const lib = { tracks: [] };
export const NP = { mode: 'engine', sp: null };
export const nav = { route: 'home', sub: null };

export async function reloadLib() { lib.tracks = await listTracks(); emit('library'); }
export const trackById = id => lib.tracks.find(t => t.id === id);

// ---- unified now-playing accessors ----
export const cur = () => (NP.mode === 'spotify' ? NP.sp?.item : engine.current) || null;
export const isPlaying = () => (NP.mode === 'spotify' ? !!NP.sp?.playing : engine.playing);
export const curDuration = () => (NP.mode === 'spotify' ? NP.sp?.item?.duration || 0 : engine.duration);
export const curTime = () => {
  if (NP.mode !== 'spotify') return engine.time;
  const s = NP.sp; if (!s) return 0;
  return Math.min(s.item?.duration || 1e9, s.pos + (s.playing ? (performance.now() - s.ts) / 1000 : 0));
};

// ---- recents ----
const getRecents = () => { try { return JSON.parse(localStorage.getItem('aura.recent') || '[]'); } catch { return []; } };
export const recents = () => getRecents().map(trackById).filter(Boolean);
on('engine:track', item => {
  NP.mode = 'engine'; setPalette(item); mediaSession(item);
  if (item.id && !item.url) {
    const r = [item.id, ...getRecents().filter(x => x !== item.id)].slice(0, 20);
    localStorage.setItem('aura.recent', JSON.stringify(r));
  }
  emit('np');
});

// ---- play helpers ----
const asItem = t => ({ ...t, source: 'local' });
export async function playTracks(tracks, index = 0) {
  if (NP.mode === 'spotify') { try { await sp.pause(); } catch {} }
  NP.mode = 'engine';
  await engine.start();
  engine.setQueue(tracks.map(asItem), index);
  await engine.playAt(engine.pos);
  emit('np');
}
export async function playStream(file) {
  if (NP.mode === 'spotify') { try { await sp.pause(); } catch {} }
  NP.mode = 'engine';
  await engine.start();
  engine.setQueue([{ id: 'stream:' + file.key, url: file.url, title: file.title, artist: file.artist, album: file.album, cover: file.cover, duration: file.length, format: { codec: file.fmt, lossless: file.lossless }, source: 'stream' }], 0);
  await engine.playAt(0);
}
export function queueTrack(t, next = false) {
  if (NP.mode !== 'engine' || !engine.queue.length) return playTracks([t], 0);
  engine.enqueue(asItem(t), next); toast(next ? 'Playing next' : 'Added to queue');
}
export async function playSpotify(tracks, index = 0, contextUri = null) {
  engine.pause(); sp.activateSDK();
  try {
    if (contextUri) await sp.playContext(contextUri, tracks[index]?.uri); else await sp.playUris(tracks.map(t => t.uri), index);
  } catch (e) { toast(e.status === 403 ? 'Spotify Premium is required to control playback' : e.message, 5000); return; }
  NP.mode = 'spotify'; NP.sp = { item: tracks[index], pos: 0, playing: true, ts: performance.now() };
  setPalette(tracks[index]); emit('np'); setTimeout(pollSpotify, 900);
}
export async function pollSpotify() {
  if (!sp.loggedIn()) return;
  try {
    const s = await sp.playbackState();
    if (!s || !s.item) return;
    const item = sp.norm(s.item), changed = NP.sp?.item?.id !== item.id;
    NP.sp = { item, pos: s.progress_ms / 1000, playing: s.is_playing, ts: performance.now(), shuffle: s.shuffle_state, repeat: s.repeat_state, device: s.device };
    if (NP.mode !== 'spotify' && s.is_playing && !engine.playing) { NP.mode = 'spotify'; changed && setPalette(item); }
    if (changed && NP.mode === 'spotify') { setPalette(item); emit('np'); }
    emit('np:state');
  } catch (e) { if (e.status === 401) emit('spotify:auth'); }
}
setInterval(() => { if (NP.mode === 'spotify' || (sp.loggedIn() && nav.route === 'spotify')) pollSpotify(); }, 3000);

export const ctl = {
  async toggle() {
    if (NP.mode === 'spotify') {
      try { NP.sp.playing ? await sp.pause() : await sp.resume(); NP.sp.pos = curTime(); NP.sp.ts = performance.now(); NP.sp.playing = !NP.sp.playing; emit('np:state'); } catch (e) { toast(e.message); }
    } else engine.toggle();
  },
  async next() { if (NP.mode === 'spotify') { await sp.next().catch(e => toast(e.message)); setTimeout(pollSpotify, 500); } else engine.next(); },
  async prev() { if (NP.mode === 'spotify') { await sp.previous().catch(e => toast(e.message)); setTimeout(pollSpotify, 500); } else engine.prev(); },
  seek(t) {
    if (NP.mode === 'spotify') { sp.seek(t * 1000).catch(() => {}); NP.sp.pos = t; NP.sp.ts = performance.now(); } else engine.seek(t);
  },
  shuffle() {
    if (NP.mode === 'spotify') { const on_ = !NP.sp?.shuffle; sp.setShuffle(on_).catch(() => {}); if (NP.sp) NP.sp.shuffle = on_; }
    else engine.setShuffle(!engine.shuffle);
    emit('np:state');
  },
  repeat() {
    if (NP.mode === 'spotify') { const n = { off: 'context', context: 'track', track: 'off' }[NP.sp?.repeat || 'off']; sp.setRepeat(n).catch(() => {}); if (NP.sp) NP.sp.repeat = n; }
    else engine.setRepeat({ off: 'all', all: 'one', one: 'off' }[engine.repeat]);
    emit('np:state');
  },
};
export const shuffleOn = () => NP.mode === 'spotify' ? !!NP.sp?.shuffle : engine.shuffle;
export const repeatMode = () => NP.mode === 'spotify' ? ({ off: 'off', context: 'all', track: 'one' }[NP.sp?.repeat || 'off']) : engine.repeat;

// ---- library mutations ----
export async function toggleLike(t) {
  await updateTrack(t.id, { liked: !t.liked }); t.liked = !t.liked; emit('library'); emit('np:state');
}
export async function deleteTrack(t) {
  if (engine.current?.id === t.id) { engine.pause(); }
  await removeTrack(t.id); await reloadLib();
}

// ---- sleep timer ----
export const sleepT = { until: 0, eot: false, timer: null };
export function setSleep(min, endOfTrack = false) {
  clearInterval(sleepT.timer); engine.setSleepGain(1);
  sleepT.until = 0; sleepT.eot = false;
  if (endOfTrack) { sleepT.eot = true; toast('Will stop after this track'); }
  else if (min) {
    sleepT.until = Date.now() + min * 60000; toast(`Sleep timer: ${min} min`);
    sleepT.timer = setInterval(() => {
      const left = sleepT.until - Date.now();
      if (left <= 0) { clearInterval(sleepT.timer); sleepT.until = 0; ctl.toggle && (NP.mode === 'spotify' ? sp.pause().catch(() => {}) : engine.pause()); setTimeout(() => engine.setSleepGain(1), 600); }
      else if (left < 20000) engine.setSleepGain(left / 20000);
    }, 500);
  }
  emit('np:state');
}
on('engine:ended', () => { if (sleepT.eot) { sleepT.eot = false; emit('np:state'); } });
on('engine:track', () => { if (sleepT.eot && engine._seenTrack) { engine.pause(); sleepT.eot = false; emit('np:state'); } engine._seenTrack = true; });

// ---- palette from album art ----
export async function setPalette(item) {
  const def = [124, 92, 255], def2 = [0, 214, 200];
  const apply = (a, b) => {
    document.documentElement.style.setProperty('--a', `rgb(${a})`); document.documentElement.style.setProperty('--a-rgb', a.join(','));
    document.documentElement.style.setProperty('--b', `rgb(${b})`); setAccent(a, b);
  };
  if (!settings.dynamicColor || !item?.cover) return apply(def, def2);
  try {
    const img = new Image(); img.crossOrigin = 'anonymous'; img.src = item.cover; await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 24, 24);
    const d = x.getImageData(0, 0, 24, 24).data; let best = null, second = null;
    const bins = {};
    for (let i = 0; i < d.length; i += 4) {
      const [r, g, b] = [d[i], d[i + 1], d[i + 2]]; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn) / mx : 0;
      if (mx < 50 || sat < 0.25) continue; const k = (r >> 5) + ',' + (g >> 5) + ',' + (b >> 5);
      const e = bins[k] ||= { n: 0, r: 0, g: 0, b: 0, s: 0 }; e.n++; e.r += r; e.g += g; e.b += b; e.s += sat;
    }
    const list = Object.values(bins).sort((p, q) => q.n * q.s - p.n * p.s);
    const col = e => e && [Math.round(e.r / e.n), Math.round(e.g / e.n), Math.round(e.b / e.n)];
    best = col(list[0]); second = col(list[1]);
    if (!best) return apply(def, def2);
    const lift = c => c.map(v => Math.min(255, Math.round(v * 1.15 + 18)));
    apply(lift(best), lift(second || best));
  } catch { apply(def, def2); }
}

// ---- OS media controls (lock screen / notification / keyboard keys) ----
function mediaSession(item) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: item.title, artist: item.artist, album: item.album || '', artwork: item.cover ? [{ src: item.cover, sizes: '360x360' }] : [] });
}
if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  ms.setActionHandler('play', () => engine.play()); ms.setActionHandler('pause', () => engine.pause());
  ms.setActionHandler('nexttrack', () => ctl.next()); ms.setActionHandler('previoustrack', () => ctl.prev());
  ms.setActionHandler('seekto', e => ctl.seek(e.seekTime));
  setInterval(() => { try { if (NP.mode === 'engine' && engine.current && isFinite(engine.duration)) ms.setPositionState({ duration: engine.duration, position: Math.min(engine.time, engine.duration), playbackRate: engine.active.el.playbackRate }); ms.playbackState = engine.playing ? 'playing' : 'paused'; } catch {} }, 1000);
}
