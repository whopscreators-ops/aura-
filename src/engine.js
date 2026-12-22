// Aura audio engine: dual-deck playback, gapless / crossfade / crossmix / smart automix,
// 20-band parametric EQ, hi-res output context, loudness, stereo width, reverb, limiter.
import { settings, emit, toast } from './util.js';
import { analyze } from './analysis.js';
import { getBlob, kvGet, kvSet } from './db.js';

export const EQ_FREQS = [20, 31, 50, 80, 125, 200, 315, 500, 800, 1250, 2000, 3150, 5000, 8000, 10000, 12500, 14000, 16000, 18000, 20000];
const P10 = [31, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const expand10 = a => EQ_FREQS.map(f => {
  const x = Math.log(f);
  if (f <= P10[0]) return a[0];
  if (f >= P10[9]) return a[9];
  let i = 0; while (f > P10[i + 1]) i++;
  const t = (x - Math.log(P10[i])) / (Math.log(P10[i + 1]) - Math.log(P10[i]));
  return Math.round((a[i] + (a[i + 1] - a[i]) * t) * 10) / 10;
});
export const EQ_PRESETS = {
  Flat: Array(20).fill(0),
  'Bass boost': expand10([6, 5, 4, 2, 0, 0, 0, 0, 0, 0]),
  'Vocal clarity': expand10([-2, -2, -1, 0, 2, 3, 3, 1, 0, -1]),
  'Treble lift': expand10([0, 0, 0, 0, 0, 1, 2, 4, 5, 6]),
  'Hi-Fi smile': expand10([4, 3, 1, 0, -1, -1, 0, 2, 4, 5]),
  Acoustic: expand10([3, 3, 2, 1, 1, 1, 2, 3, 3, 2]),
  Electronic: expand10([5, 4, 1, 0, -2, 2, 1, 2, 4, 5]),
  Rock: expand10([5, 3, 2, 0, -1, -1, 1, 3, 4, 5]),
  Classical: expand10([4, 3, 2, 2, 0, 0, 0, 1, 3, 3]),
  'Late night': expand10([2, 1, 0, 0, 0, 0, -1, -2, -3, -3]),
};

const curve = (fn, n = 128) => Float32Array.from({ length: n }, (_, i) => fn(i / (n - 1)));
const IN = curve(x => Math.sin(x * Math.PI / 2)), OUT = curve(x => Math.cos(x * Math.PI / 2));
const SMART_FADE_DEFAULT = 8;

class Deck {
  constructor(ctx, dest) {
    const el = this.el = new Audio();
    el.preload = 'auto'; el.crossOrigin = 'anonymous'; el.setAttribute('playsinline', '');
    this.src = ctx.createMediaElementSource(el);
    this.bass = ctx.createBiquadFilter(); this.bass.type = 'lowshelf'; this.bass.frequency.value = 200;
    this.norm = ctx.createGain(); this.gain = ctx.createGain();
    this.src.connect(this.bass).connect(this.norm).connect(this.gain).connect(dest);
    this.item = null; this.idx = -1; this.objUrl = null;
  }
  async load(item, idx, url) {
    if (this.objUrl) URL.revokeObjectURL(this.objUrl);
    this.objUrl = url.startsWith('blob:') ? url : null;
    this.item = item; this.idx = idx;
    const el = this.el;
    el.src = url; el.load();
    await new Promise((res, rej) => {
      const ok = () => { off(); res(); }, bad = () => { off(); rej(new Error('Could not load audio')); };
      const off = () => { el.removeEventListener('loadedmetadata', ok); el.removeEventListener('error', bad); };
      el.addEventListener('loadedmetadata', ok); el.addEventListener('error', bad);
    });
  }
  reset(gain) {
    const t = this.gain.context.currentTime;
    for (const p of [this.gain.gain, this.bass.gain]) p.cancelScheduledValues(t);
    this.gain.gain.setValueAtTime(gain, t); this.bass.gain.setValueAtTime(0, t);
  }
  clear() {
    this.el.pause(); this.item = null; this.idx = -1;
    if (this.objUrl) { URL.revokeObjectURL(this.objUrl); this.objUrl = null; }
    this.el.removeAttribute('src'); this.el.load();
  }
}

export class Engine {
  constructor() {
    this.queue = []; this.order = []; this.pos = -1;
    this.shuffle = false; this.repeat = 'off';
    this.ctx = null; this.decks = []; this.ai = 0; this.fading = false;
    this.timers = []; this.analyses = new Map(); this.failures = 0;
    setInterval(() => this._tick(), 100);
  }
  get active() { return this.decks[this.ai]; }
  get idle() { return this.decks[1 - this.ai]; }
  get current() { return this.queue[this.order[this.pos]] || null; }
  get playing() { return !!this.ctx && this.active && !!this.active.item && !this.active.el.paused; }
  get time() { return this.active?.el.currentTime || 0; }
  get duration() { const d = this.active?.el.duration; return isFinite(d) ? d : (this.current?.duration || 0); }
  get sampleRate() { return this.ctx?.sampleRate || 0; }

  // ---------- graph ----------
  _build(sr) {
    let ctx;
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(sr ? { sampleRate: sr, latencyHint: 'playback' } : { latencyHint: 'playback' }); }
    catch { ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' }); if (sr) toast('This device does not support that output rate; using the default.'); }
    this.ctx = ctx;
    const bus = this.bus = ctx.createGain();
    const pre = this.pre = ctx.createGain();
    bus.connect(pre);
    let node = pre;
    this.eq = EQ_FREQS.map(f => {
      const b = ctx.createBiquadFilter(); b.type = 'peaking'; b.frequency.value = f; b.gain.value = 0; b.Q.value = settings.eqQ;
      node.connect(b); node = b; return b;
    });
    this.bassB = ctx.createBiquadFilter(); this.bassB.type = 'lowshelf'; this.bassB.frequency.value = 90;
    this.airB = ctx.createBiquadFilter(); this.airB.type = 'highshelf'; this.airB.frequency.value = 10000;
    node.connect(this.bassB); this.bassB.connect(this.airB);
    // mid/side stereo width
    const sp = ctx.createChannelSplitter(2), mg = ctx.createChannelMerger(2);
    sp.channelCount = 2; sp.channelCountMode = 'explicit';
    const mid = ctx.createGain(), side = ctx.createGain(), sideInv = ctx.createGain();
    const gL = ctx.createGain(), gR = ctx.createGain(), sL = ctx.createGain(), sR = ctx.createGain();
    gL.gain.value = gR.gain.value = 0.5; sL.gain.value = 0.5; sR.gain.value = -0.5; sideInv.gain.value = -1;
    this.airB.connect(sp);
    sp.connect(gL, 0); sp.connect(gR, 1); sp.connect(sL, 0); sp.connect(sR, 1);
    gL.connect(mid); gR.connect(mid); sL.connect(side); sR.connect(side); side.connect(sideInv);
    mid.connect(mg, 0, 0); side.connect(mg, 0, 0); mid.connect(mg, 0, 1); sideInv.connect(mg, 0, 1);
    this.side = side;
    // reverb send
    const fxOut = ctx.createGain();
    this.dry = ctx.createGain(); this.wet = ctx.createGain();
    const conv = ctx.createConvolver(); conv.buffer = this._impulse(ctx, 2.2);
    mg.connect(this.dry).connect(fxOut); mg.connect(conv).connect(this.wet).connect(fxOut);
    // limiter / compressor, master, analyser
    this.comp = ctx.createDynamicsCompressor();
    this.master = ctx.createGain();
    this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 4096; this.analyser.smoothingTimeConstant = 0.82;
    fxOut.connect(this.comp).connect(this.master).connect(this.analyser).connect(ctx.destination);
    this.decks = [new Deck(ctx, bus), new Deck(ctx, bus)];
    this.decks[1].gain.gain.value = 0;
    for (const [i, d] of this.decks.entries()) {
      d.el.addEventListener('ended', () => { if (i === this.ai) this._ended(); });
      d.el.addEventListener('error', () => { if (i === this.ai && d.item) this._fail(new Error('Playback error')); });
      d.el.addEventListener('play', () => emit('engine:state'));
      d.el.addEventListener('pause', () => emit('engine:state'));
    }
    this.ai = 0;
    this.applyFx(true);
    emit('engine:context', { sampleRate: ctx.sampleRate });
  }
  _impulse(ctx, secs) {
    const n = Math.floor(ctx.sampleRate * secs), buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2);
    }
    return buf;
  }
  applyFx(instant) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, tc = instant ? 0 : 0.03;
    const set = (p, v) => (instant ? (p.cancelScheduledValues(t), p.setValueAtTime(v, t)) : p.setTargetAtTime(v, t, tc));
    const db = x => Math.pow(10, x / 20);
    set(this.pre.gain, db(settings.preamp));
    this.eq.forEach((b, i) => { set(b.gain, settings.eq[i] || 0); b.Q.value = settings.eqQ; });
    set(this.bassB.gain, settings.bass); set(this.airB.gain, settings.air);
    set(this.side.gain, settings.width);
    set(this.wet.gain, settings.reverb * 0.6); set(this.dry.gain, 1 - settings.reverb * 0.25);
    set(this.master.gain, settings.volume * (this._sleepGain ?? 1));
    const c = this.comp;
    if (settings.limiter) { c.threshold.value = -4; c.knee.value = 3; c.ratio.value = 14; c.attack.value = 0.003; c.release.value = 0.12; }
    else { c.threshold.value = 0; c.knee.value = 0; c.ratio.value = 1; }
    for (const d of this.decks) this._applyTempo(d);
    for (const d of this.decks) this._applyNorm(d);
  }
  _applyTempo(d, rate = settings.tempo) {
    d.el.preservesPitch = settings.keepPitch; d.el.mozPreservesPitch = settings.keepPitch; d.el.webkitPreservesPitch = settings.keepPitch;
    d.el.playbackRate = rate;
  }
  _applyNorm(d) {
    const g = settings.normalize && d.item?.analysis ? d.item.analysis.gainDb : 0;
    d.norm.gain.setTargetAtTime(Math.pow(10, g / 20), this.ctx.currentTime, 0.02);
  }
  setVolume(v) { settings.volume = v; this.applyFx(); }
  setSleepGain(g) { this._sleepGain = g; if (this.ctx) this.master.gain.setTargetAtTime(settings.volume * g, this.ctx.currentTime, 0.05); }

  async rebuild(sr) {
    const keep = { queue: this.queue, order: this.order, pos: this.pos, time: this.time, was: this.playing };
    if (this.ctx) { this._cancelFade(); this.decks.forEach(d => d.clear()); await this.ctx.close(); this.ctx = null; }
    this._build(sr);
    Object.assign(this, { queue: keep.queue, order: keep.order, pos: keep.pos });
    if (keep.pos >= 0 && this.current) await this.playAt(keep.pos, { offset: keep.time, paused: !keep.was });
  }
  async start() {
    if (!this.ctx) this._build(settings.sampleRate);
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  // ---------- queue ----------
  setQueue(items, startIdx = 0) {
    this.queue = items.slice();
    this._makeOrder(startIdx);
    emit('engine:queue');
  }
  _makeOrder(first) {
    const idx = this.queue.map((_, i) => i);
    if (this.shuffle) {
      for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
      if (first != null) { idx.splice(idx.indexOf(first), 1); idx.unshift(first); }
    }
    this.order = idx; this.pos = first == null ? -1 : this.shuffle ? 0 : first;
  }
  setShuffle(on) {
    const cur = this.order[this.pos]; this.shuffle = on;
    this._makeOrder(cur >= 0 ? cur : null); emit('engine:queue'); this._preload();
  }
  setRepeat(m) { this.repeat = m; this._preload(); emit('engine:state'); }
  enqueue(item, next) {
    this.queue.push(item);
    const qi = this.queue.length - 1;
    if (next && this.pos >= 0) this.order.splice(this.pos + 1, 0, qi); else this.order.push(qi);
    emit('engine:queue'); this._preload();
  }
  removeAt(pos) {
    if (pos === this.pos) return;
    this.order.splice(pos, 1); if (pos < this.pos) this.pos--;
    emit('engine:queue'); this._preload();
  }
  jump(pos) { return this.playAt(pos); }
  _nextPos() {
    if (this.repeat === 'one') return null;
    if (this.pos + 1 < this.order.length) return this.pos + 1;
    if (this.repeat === 'all' && this.order.length > 1) return 0;
    return null;
  }
  async _url(item) {
    if (item.url) return item.url;
    const blob = await getBlob(item.id);
    if (!blob) throw new Error('File missing from storage');
    return URL.createObjectURL(blob);
  }

  // ---------- playback ----------
  async playAt(pos, { offset = 0, paused = false, noMatch = false } = {}) {
    await this.start();
    this._cancelFade();
    const qi = this.order[pos], item = this.queue[qi];
    if (!item) return;
    const want = item.format?.sampleRate;
    if (!noMatch && settings.sampleRate === 0 && want && want !== this.ctx.sampleRate && want >= 44100 && want <= 192000) {
      this._cancelFade(); this.decks.forEach(d => d.clear()); await this.ctx.close();
      const keep = { queue: this.queue, order: this.order }; this._build(want); Object.assign(this, keep);
      return this.playAt(pos, { offset, paused, noMatch: true });
    }
    this.pos = pos;
    const d = this.active;
    this.idle.clear();
    try {
      if (d.item?.id !== item.id || d.idx !== qi) await d.load(item, qi, await this._url(item));
    } catch (e) { return this._fail(e); }
    d.reset(1); this._applyNorm(d); this._applyTempo(d);
    if (offset) d.el.currentTime = offset;
    if (!paused) { try { await d.el.play(); } catch (e) { return this._fail(e); } }
    this.failures = 0;
    emit('engine:track', item); emit('engine:state');
    this._analyzeCurrent(); this._preload();
  }
  _fail(e) {
    toast(e.message || 'Playback failed');
    if (++this.failures > 3) { this.failures = 0; return; }
    const n = this._nextPos();
    if (n != null) this.playAt(n);
  }
  async play() { await this.start(); if (this.active.item) { this.decks.forEach(d => d.item && d.el.currentTime > 0 && this.fading && d.el.play()); await this.active.el.play(); } }
  pause() { this.decks.forEach(d => d.el.pause()); }
  toggle() { return this.playing ? this.pause() : this.play(); }
  seek(t) { this._cancelFade(); if (this.active.item) this.active.el.currentTime = Math.max(0, Math.min(t, this.duration || t)); emit('engine:time'); }
  async next() {
    const n = this._nextPos() ?? (this.order.length ? 0 : null);
    if (n != null) await this.playAt(n);
  }
  async prev() {
    if (this.time > 3 || this.pos <= 0) return this.seek(0);
    await this.playAt(this.pos - 1);
  }
  _ended() {
    if (this.fading) return;
    if (this.repeat === 'one') { this.active.el.currentTime = 0; this.active.el.play(); return; }
    const n = this._nextPos();
    if (n != null) this.playAt(n); else { emit('engine:state'); emit('engine:ended'); }
  }

  // ---------- preload / analysis ----------
  async _preload() {
    const n = this._nextPos(); if (n == null || this.fading || !this.ctx) return;
    const qi = this.order[n], item = this.queue[qi], d = this.idle;
    if (d.idx === qi && d.item?.id === item.id) return;
    const token = this._pt = (this._pt || 0) + 1;
    try {
      const url = await this._url(item);
      if (token !== this._pt) { if (url.startsWith('blob:')) URL.revokeObjectURL(url); return; }
      await d.load(item, qi, url);
      if (token !== this._pt) return;
      this._applyTempo(d, settings.tempo); this._applyNorm(d);
      if (settings.transition === 'smart' || settings.normalize) this._analyzeItem(item).then(() => this._applyNorm(d));
    } catch { /* will hard-cut instead */ }
  }
  async _analyzeItem(item) {
    if (item.analysis) return item.analysis;
    if (item.url || !item.id) return null;
    let a = await kvGet('an:' + item.id);
    if (!a) {
      try { const b = await getBlob(item.id); if (!b || b.size > 160e6) return null; a = await analyze(b); await kvSet('an:' + item.id, a); }
      catch (e) { console.warn('analysis failed', e); return null; }
    }
    item.analysis = a; return a;
  }
  async _analyzeCurrent() {
    const item = this.current; if (!item) return;
    if (await this._analyzeItem(item)) { this._applyNorm(this.active); emit('engine:analysis', item); }
  }

  // ---------- transitions ----------
  _fadeLen() {
    const m = settings.transition;
    if (m === 'gapless') return 0.06;
    if (m === 'smart') return SMART_FADE_DEFAULT;
    return settings.fade;
  }
  _tick() {
    if (!this.ctx || !this.active?.item) return;
    emit('engine:time');
    if (this.fading || this.active.el.paused || this.repeat === 'one') return;
    const n = this._nextPos(); if (n == null) return;
    const el = this.active.el, dur = el.duration; if (!isFinite(dur)) return;
    const an = this.active.item.analysis;
    const end = settings.transition === 'smart' && an ? Math.min(dur, an.outro) : dur;
    const fl = this._fadeLen(), remain = (end - el.currentTime) / (el.playbackRate || 1);
    if (remain <= fl + 0.05 && el.currentTime > 1) this._transition(n, fl);
  }
  async _transition(nextPos, fl) {
    this.fading = true;
    const qi = this.order[nextPos], item = this.queue[qi];
    let inn = this.idle;
    if (inn.idx !== qi || inn.item?.id !== item.id) {
      try { await inn.load(item, qi, await this._url(item)); } catch (e) { this.fading = false; return this.playAt(nextPos); }
    }
    const out = this.active, mode = settings.transition;
    const aIn = await this._analyzeItem(item), aOut = out.item.analysis;
    this._applyNorm(inn);
    let start = 0, rate = settings.tempo, d = fl;
    if (mode === 'smart' && aIn) {
      start = aIn.intro;
      const outLeft = Math.max(2, (Math.min(out.el.duration, aOut?.outro ?? out.el.duration) - out.el.currentTime));
      d = Math.max(3, Math.min(14, outLeft));
      if (aOut?.bpm && aIn.bpm) {
        const r = aOut.bpm / aIn.bpm;
        if (r > 0.92 && r < 1.08) rate = settings.tempo * r; // beat-match within ±8%
      }
    }
    inn.reset(0); this._applyTempo(inn, rate);
    inn.el.currentTime = start;
    try { await inn.el.play(); } catch (e) { this.fading = false; return this.playAt(nextPos); }
    const t = this.ctx.currentTime;
    out.gain.gain.cancelScheduledValues(t); inn.gain.gain.cancelScheduledValues(t);
    if (d <= 0.1) { out.gain.gain.setValueCurveAtTime(OUT, t, d); inn.gain.gain.setValueCurveAtTime(IN, t, d); }
    else { out.gain.gain.setValueCurveAtTime(OUT, t, d); inn.gain.gain.setValueCurveAtTime(IN, t, d); }
    if (mode === 'crossmix' || mode === 'smart') { // bass swap: low end hands over mid-transition
      out.bass.gain.cancelScheduledValues(t); inn.bass.gain.cancelScheduledValues(t);
      out.bass.gain.setValueAtTime(0, t); out.bass.gain.linearRampToValueAtTime(-28, t + d * 0.5);
      inn.bass.gain.setValueAtTime(-28, t); inn.bass.gain.setValueAtTime(-28, t + d * 0.5); inn.bass.gain.linearRampToValueAtTime(0, t + d * 0.6);
    }
    if (rate !== settings.tempo) { // ease tempo back to normal after the blend
      const t0 = performance.now(), from = rate, to = settings.tempo, L = Math.max(2000, d * 1000);
      const ease = () => { const k = Math.min(1, (performance.now() - t0 - d * 1000) / L); if (k > 0) inn.el.playbackRate = from + (to - from) * k; if (k < 1 && this.active === inn) requestAnimationFrame(ease); };
      requestAnimationFrame(ease);
    }
    this.pos = nextPos; this.ai = 1 - this.ai;
    emit('engine:track', item); emit('engine:state');
    this._fadeTimer = setTimeout(() => {
      out.el.pause(); out.reset(0); out.item = null; out.idx = -1;
      inn.reset(1); this.fading = false; this._analyzeCurrent(); this._preload();
    }, d * 1000 + 60);
  }
  _cancelFade() {
    clearTimeout(this._fadeTimer);
    if (!this.fading) return;
    this.fading = false;
    this.idle.el.pause(); this.idle.reset(0); this.idle.item = null; this.idle.idx = -1;
    this.active.reset(1);
  }

  // ---------- info ----------
  analyserData(bins) { const a = new Uint8Array(bins || this.analyser.frequencyBinCount); this.analyser.getByteFrequencyData(a); return a; }
  waveData() { const a = new Uint8Array(this.analyser.fftSize); this.analyser.getByteTimeDomainData(a); return a; }
}
