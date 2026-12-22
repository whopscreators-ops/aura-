import { h, fmtBytes, fmtTime, on, emit, set, settings, DEFAULTS, toast, isNative, sleep } from './util.js';
import { engine, lib, NP, nav, reloadLib, playTracks, playStream, queueTrack, playSpotify, toggleLike, deleteTrack, cur, setSleep, sleepT } from './state.js';
import { icon, btn, cover, badge, qualityBadge, openMenu, infoDialog } from './ui.js';
import { qualityLabel, isHiRes, isAudioName } from './meta.js';
import { EQ_FREQS, EQ_PRESETS } from './engine.js';
import { storeFile, exportToDevice, archiveSearch, archiveFiles, jamendoSearch, download, downloads } from './sources.js';
import { storageInfo, persistStorage, dbClear } from './db.js';
import { BG_PRESETS } from './bg.js';
import * as sp from './spotify.js';

const add = (p, ...k) => (p.append(...k.flat(9).filter(x => x != null && x !== false)), p);
const rep = (p, ...k) => (p.replaceChildren(...k.flat(9).filter(x => x != null && x !== false)), p);
const head = (title, sub, ...right) => h('div', { class: 'vhead' }, h('div', {}, h('h1', {}, title), sub ? h('p', {}, sub) : null), h('div', { class: 'vright' }, right));
const seg = (opts, val, fn) => h('div', { class: 'seg' }, opts.map(([v, l]) => h('button', { class: v === val ? 'on' : '', onclick: e => { [...e.currentTarget.parentNode.children].forEach(b => b.classList.remove('on')); e.currentTarget.classList.add('on'); fn(v); } }, l)));
const card = (title, ...kids) => h('section', { class: 'card glass' }, title ? h('h3', {}, title) : null, kids);
const hint = t => h('p', { class: 'hint' }, t);
export function slider({ label, min, max, step = 0.1, value, fmt = v => v, onInput, reset }) {
  const out = h('output', {}, fmt(value));
  const i = h('input', { type: 'range', min, max, step, value, oninput: () => { out.textContent = fmt(+i.value); i.style.setProperty('--p', ((i.value - min) / (max - min) * 100) + '%'); onInput(+i.value); } });
  i.style.setProperty('--p', ((value - min) / (max - min) * 100) + '%');
  return h('label', { class: 'slider' }, h('span', {}, label), i, out);
}
const toggle = (label, key, after) => h('label', { class: 'switch row' }, h('span', {}, label), h('input', { type: 'checkbox', checked: settings[key], onchange: e => { set(key, e.target.checked); engine.applyFx(); after?.(); } }));

// ---- file import ----
export async function importFiles(files) {
  const list = [...files].filter(f => isAudioName(f.name) || f.type.startsWith('audio/'));
  if (!list.length) return toast('No audio files found');
  let n = 0;
  for (const f of list) { toast(`Importing ${++n}/${list.length}: ${f.name}`, 60000); try { await storeFile(f); } catch (e) { toast('Failed: ' + f.name); } }
  await reloadLib(); toast(`Added ${list.length} track${list.length > 1 ? 's' : ''} to your offline library`);
}
const picker = (dir) => { const i = h('input', { type: 'file', multiple: true, accept: 'audio/*,.flac,.m4a,.opus,.ogg,.wav,.mp3,.aac' }); if (dir) i.webkitdirectory = true; i.onchange = () => importFiles(i.files); i.click(); };

// ---- track rows ----
function trackMenu(t) {
  openMenu(t.title, [['Play', () => playTracks(lib.tracks, lib.tracks.indexOf(t))], ['Play next', () => queueTrack(t, true)], ['Add to queue', () => queueTrack(t)],
    [t.liked ? 'Remove from Liked' : 'Add to Liked', () => toggleLike(t)],
    ['Save a copy to ' + (isNative() ? 'phone storage (Documents/AuraPlayer)' : 'this device…'), async () => { const p = await exportToDevice(t); toast('Saved: ' + p, 5000); }],
    ['Details', () => infoDialog(t)], ['Delete from library', async () => { await deleteTrack(t); toast('Deleted'); }, true]]);
}
export function trackRow(t, list, i) {
  const playing = cur()?.id === t.id;
  return h('div', { class: 'trow' + (playing ? ' cur' : ''), onclick: () => playTracks(list, i) }, cover(t, 'sm'), h('div', { class: 'tt' }, h('b', {}, t.title), h('small', {}, t.artist + (t.duration ? ' · ' + fmtTime(t.duration) : ''))), qualityBadge(t), t.liked ? h('span', { class: 'liked' }, icon('heart', 16)) : null, btn('more', e => { e.stopPropagation(); trackMenu(t); }, 'sm', 'More', 20));
}

// ================= HOME =================
export function Home() {
  const v = h('div', { class: 'view' });
  const hi = lib.tracks.filter(t => isHiRes(t.format));
  add(v, head('Aura Player', 'Hi-res audio, offline downloads and your Spotify'),
    h('div', { class: 'tiles' },
      tile('lib', 'Add your music', 'FLAC, MP3, AAC, OGG, WAV', () => picker(false)), tile('get', 'Get music', 'Download FLAC / Hi-Res', () => emit('goto', 'get')),
      tile('spotify', sp.loggedIn() ? 'Spotify' : 'Connect Spotify', 'Playlists, likes, top tracks', () => emit('goto', 'spotify')), tile('lab', 'Audio Lab', '20-band EQ, hi-res output', () => emit('goto', 'lab'))),
    lib.tracks.length ? [shelf('Recently added', lib.tracks.slice(0, 12), lib.tracks), hi.length ? shelf('Your Hi-Res collection', hi.slice(0, 12), hi) : null] : card('Your library is empty', hint('Add music from your phone or computer, or download open and Creative-Commons tracks in FLAC from the Get tab. Everything you add works offline.'), h('div', { class: 'row' }, h('button', { class: 'btn pri', onclick: () => picker(false) }, 'Add files'), !isNative() ? h('button', { class: 'btn', onclick: () => picker(true) }, 'Add a folder') : null)));
  storageInfo().then(s => add(v, h('p', { class: 'foot' }, `${lib.tracks.length} tracks offline · ${fmtBytes(s.usage)} used of ${fmtBytes(s.quota)} available`)));
  return v;
}
const tile = (ic, t, s, fn) => h('button', { class: 'tile glass', onclick: fn }, icon(ic, 28), h('b', {}, t), h('small', {}, s));
const shelf = (title, items, list) => h('section', { class: 'shelf' }, h('h3', {}, title), h('div', { class: 'hscroll' }, items.map(t => h('button', { class: 'gcard', onclick: () => playTracks(list, list.indexOf(t)) }, cover(t, 'md'), h('b', {}, t.title), h('small', {}, t.artist)))));

// ================= LIBRARY =================
let libTab = 'songs', libQ = '';
export function Library() {
  const v = h('div', { class: 'view' }), body = h('div', {});
  const draw = () => {
    let items = lib.tracks;
    if (libQ) { const q = libQ.toLowerCase(); items = items.filter(t => (t.title + t.artist + t.album).toLowerCase().includes(q)); }
    if (libTab === 'hires') items = items.filter(t => isHiRes(t.format)); if (libTab === 'liked') items = items.filter(t => t.liked); if (libTab === 'lossless') items = items.filter(t => t.format?.lossless);
    rep(body, );
    if (!items.length) return add(body, hint(lib.tracks.length ? 'Nothing matches.' : 'No music yet. Use “Add files” or the Get tab.'));
    if (libTab === 'albums') {
      const g = new Map(); items.forEach(t => { const k = t.album + '|' + t.artist; (g.get(k) || g.set(k, []).get(k)).push(t); });
      add(body, h('div', { class: 'grid' }, [...g.values()].map(a => h('button', { class: 'gcard', onclick: () => playTracks(a, 0) }, cover(a[0], 'md'), h('b', {}, a[0].album), h('small', {}, `${a[0].artist} · ${a.length} tracks`)))));
    } else add(body, h('div', { class: 'tlist' }, items.map((t, i) => trackRow(t, items, i))));
  };
  add(v, head('Library', `${lib.tracks.length} tracks, all playable offline`, h('button', { class: 'btn pri', onclick: () => picker(false) }, '+ Add files'), !isNative() ? h('button', { class: 'btn', onclick: () => picker(true) }, 'Folder') : null),
    h('div', { class: 'bar' }, h('input', { class: 'search', placeholder: 'Search your library', value: libQ, oninput: e => { libQ = e.target.value; draw(); } }),
      h('button', { class: 'btn', onclick: () => lib.tracks.length && (engine.shuffle = true, playTracks(lib.tracks, Math.floor(Math.random() * lib.tracks.length))) }, 'Shuffle all')),
    seg([['songs', 'Songs'], ['albums', 'Albums'], ['hires', 'Hi-Res'], ['lossless', 'Lossless'], ['liked', 'Liked']], libTab, x => { libTab = x; draw(); }), body);
  draw(); return v;
}

// ================= GET MUSIC =================
let getQ = '', getRes = [], getErr = '', loading = false;
export function Get() {
  const v = h('div', { class: 'view' }), dlBox = h('div', {}), results = h('div', {});
  const drawDl = () => { rep(dlBox, ...[...downloads.entries()].slice(-6).map(([k, d]) => h('div', { class: 'dl ' + d.state }, h('span', {}, d.name), h('div', { class: 'pbar' }, h('i', { style: { width: (d.total ? d.got / d.total * 100 : d.state === 'done' ? 100 : 5) + '%' } })), h('small', {}, d.state === 'error' ? d.error : d.state === 'done' ? 'Saved offline ✓' : `${fmtBytes(d.got)}${d.total ? ' / ' + fmtBytes(d.total) : ''}`)))); };
  const fileRow = f => h('div', { class: 'frow' }, h('div', { class: 'tt' }, h('b', {}, f.title), h('small', {}, `${f.artist}${f.size ? ' · ' + fmtBytes(f.size) : ''}${f.length ? ' · ' + fmtTime(f.length) : ''}`)), badge(f.fmt, f.hires ? 'hires' : f.lossless ? 'lossless' : ''), btn('play', () => playStream(f), 'sm', 'Stream', 20), btn('get', () => download(f), 'sm acc', 'Download offline', 20));
  const drawRes = () => {
    rep(results, );
    if (loading) return add(results, hint('Searching…')); if (getErr) return add(results, hint(getErr)); if (!getRes.length) return add(results, hint('Search for music. Try “jazz”, “classical piano”, “ambient”, or an artist.'));
    for (const r of getRes) {
      if (r.source === 'jamendo') {
        add(results, h('div', { class: 'rcard glass' }, h('div', { class: 'rhead' }, cover(r, 'sm'), h('div', { class: 'tt' }, h('b', {}, r.title), h('small', {}, r.artist + (r.album ? ' · ' + r.album : '')))),
          r.files.length ? h('div', { class: 'files' }, r.files.map(f => fileRow({ ...f, album: r.album }))) : hint('The artist has not allowed downloads for this track.')));
      } else {
        const box = h('div', { class: 'files' });
        const card_ = h('div', { class: 'rcard glass' }, h('button', { class: 'rhead', onclick: async () => { if (box.children.length) return rep(box, ); rep(box, hint('Loading files…')); try { const fs = (await archiveFiles(r.id)).sort((a, b) => (b.hires - a.hires) || (b.lossless - a.lossless) || a.title.localeCompare(b.title)); rep(box, ...(fs.length ? fs.slice(0, 80).map(fileRow) : [hint('No audio files in this item.')])); } catch (e) { rep(box, hint(e.message)); } } }, cover(r, 'sm'), h('div', { class: 'tt' }, h('b', {}, r.title), h('small', {}, r.artist + (r.year ? ' · ' + r.year : ''))), icon('down', 18)), box);
        add(results, card_);
      }
    }
  };
  const run = async () => {
    if (!getQ.trim() && settings.source !== 'url') return; loading = true; getErr = ''; drawRes();
    try { getRes = settings.source === 'jamendo' ? await jamendoSearch(getQ) : await archiveSearch(getQ); } catch (e) { getErr = e.message === 'Failed to fetch' ? 'Could not reach the service. Check your connection.' : e.message; getRes = []; }
    loading = false; drawRes();
  };
  const urlBox = () => { const u = h('input', { class: 'search', placeholder: 'https://…/song.flac (a file you have the right to download)' }), t = h('input', { class: 'search', placeholder: 'Title (optional)' }), a = h('input', { class: 'search', placeholder: 'Artist (optional)' }); return card('Download from a direct link', hint('Paste a link to an audio file you own or that is licensed for download. The server must allow browser downloads (CORS).'), u, h('div', { class: 'row' }, t, a), h('button', { class: 'btn pri', onclick: () => { if (!u.value) return; const name = u.value.split('?')[0].split('/').pop(); download({ key: u.value, url: u.value, title: t.value || decodeURIComponent(name).replace(/\.[^.]+$/, ''), artist: a.value || 'Unknown artist', album: '', fmt: /flac|wav/i.test(name) ? 'FLAC' : 'Audio', origin: 'url' }); } }, 'Download to library')); };
  const inputRow = h('div', { class: 'bar' });
  const drawInput = () => { rep(inputRow, ); if (settings.source === 'url') add(inputRow, urlBox()); else add(inputRow, h('input', { class: 'search', placeholder: settings.source === 'jamendo' ? 'Search Jamendo (Creative Commons)' : 'Search the Internet Archive', value: getQ, onkeydown: e => { if (e.key === 'Enter') { getQ = e.target.value; run(); } }, oninput: e => getQ = e.target.value }), h('button', { class: 'btn pri', onclick: run }, 'Search')); };
  add(v, head('Get music', 'Download in FLAC, hi-res or MP3 and keep it offline'), seg([['archive', 'Internet Archive'], ['jamendo', 'Jamendo'], ['url', 'Direct link']], settings.source, x => { set('source', x); getRes = []; getErr = ''; drawInput(); drawRes(); }),
    h('p', { class: 'legal' }, 'Only download music you have the right to: free, open and Creative-Commons releases, or your own files. Spotify tracks cannot be downloaded here.'), inputRow, dlBox, results);
  drawInput(); drawRes(); drawDl();
  const off = on('downloads', () => { if (v.isConnected) drawDl(); });
  return v;
}

// ================= SPOTIFY =================
let spTab = 'playlists', spData = {}, spOpen = null, spQ = '';
export function Spotify() {
  const v = h('div', { class: 'view' });
  if (!sp.loggedIn()) {
    const ru = sp.redirectUri(), cid = h('input', { class: 'search', placeholder: 'Paste your Spotify Client ID', value: settings.spotifyClientId, oninput: e => set('spotifyClientId', e.target.value.trim()) });
    add(v, head('Spotify', 'Browse your Spotify and play it through Aura'), card('Connect your Spotify account',
      h('ol', { class: 'steps' }, h('li', {}, 'Open ', h('b', {}, 'developer.spotify.com/dashboard'), ' and create an app (it is free).'), h('li', {}, 'Add this Redirect URI to the app:'), h('code', { class: 'copy', onclick: () => { navigator.clipboard?.writeText(ru); toast('Copied'); } }, ru), /localhost/.test(ru) ? hint('Spotify does not accept “localhost”. For local testing open this app at http://127.0.0.1:PORT instead and use that address.') : null, h('li', {}, 'Paste the app’s Client ID below, then press Connect.')),
      cid, h('button', { class: 'btn pri wide', onclick: () => sp.login().catch(e => toast(e.message)) }, 'Connect Spotify'),
      hint('Spotify requires a Premium account to control playback, and apps in its personal tier are limited to a handful of approved users. Your login stays on this device.')));
    return v;
  }
  sp.initSDK();
  const body = h('div', {}), devs = h('div', { class: 'devs' });
  const draw = async () => {
    rep(body, hint('Loading…'));
    try {
      if (spOpen) {
        const tracks = spOpen.tracks ||= await (spOpen.kind === 'album' ? sp.albumTracks(spOpen) : sp.playlistTracks(spOpen.id));
        rep(body, h('div', { class: 'bar' }, h('button', { class: 'btn', onclick: () => { spOpen = null; draw(); } }, '← Back'), h('button', { class: 'btn pri', onclick: () => playSpotify(tracks, 0, spOpen.kind === 'album' ? spOpen.uri : null) }, 'Play'), h('b', {}, spOpen.name)), spList(tracks));
      } else if (spTab === 'playlists') {
        const pl = spData.pl ||= await sp.myPlaylists();
        rep(body, h('div', { class: 'grid' }, pl.map(p => h('button', { class: 'gcard', onclick: () => { spOpen = { id: p.id, name: p.name, uri: p.uri }; draw(); } }, cover({ cover: p.images?.[0]?.url, title: p.name }, 'md'), h('b', {}, p.name), h('small', {}, p.owner?.display_name || '')))));
      } else if (spTab === 'liked') rep(body, spList(spData.liked ||= await sp.likedTracks()));
      else if (spTab === 'recent') rep(body, spList(spData.recent ||= await sp.recent()));
      else if (spTab === 'top') {
        const r = spData.range || 'medium_term', k = 'top' + r;
        rep(body, seg([['short_term', '4 weeks'], ['medium_term', '6 months'], ['long_term', 'All time']], r, x => { spData.range = x; draw(); }), spList(spData[k] ||= await sp.topTracks(r)));
      } else if (spTab === 'search') {
        const box = h('div', {}), q = h('input', { class: 'search', placeholder: 'Search Spotify', value: spQ, onkeydown: async e => { if (e.key !== 'Enter') return; spQ = e.target.value; rep(box, hint('Searching…')); try { const d = await sp.search(spQ, 'track,album'); const tr = (d.tracks?.items || []).map(sp.norm), al = d.albums?.items || []; rep(box, h('h3', {}, 'Tracks'), spList(tr), al.length ? h('h3', {}, 'Albums') : null, h('div', { class: 'grid' }, al.map(a => h('button', { class: 'gcard', onclick: () => { spOpen = { id: a.id, name: a.name, uri: a.uri, kind: 'album' }; draw(); } }, cover({ cover: a.images?.[1]?.url || a.images?.[0]?.url, title: a.name }, 'md'), h('b', {}, a.name), h('small', {}, a.artists?.[0]?.name || ''))))); } catch (er) { rep(box, hint(er.message)); } } });
        rep(body, q, box); if (spQ) q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      }
    } catch (e) { rep(body, hint(e.status === 403 ? 'Spotify refused this request. Your account may need to be added to the app’s user list in the Spotify dashboard, or the endpoint is not available to apps in the personal tier.' : e.message)); }
  };
  const drawDevs = async () => { try { const d = await sp.devices(); rep(devs, ...(d.length ? d.map(x => h('button', { class: 'chip' + (x.is_active ? ' on' : ''), onclick: async () => { await sp.transfer(x.id).catch(e => toast(e.message)); setTimeout(drawDevs, 800); } }, x.name)) : [hint('No Spotify device is open. Start the Spotify app once and it will appear here.')])); } catch { } };
  add(v, head('Spotify', 'Plays through Spotify — controls sync with Aura', h('button', { class: 'btn', onclick: () => { sp.logout(); } }, 'Disconnect')), devs,
    seg([['playlists', 'Playlists'], ['liked', 'Liked'], ['top', 'Top'], ['recent', 'Recent'], ['search', 'Search']], spTab, x => { spTab = x; spOpen = null; draw(); }), body);
  draw(); drawDevs();
  return v;
}
const spList = tracks => h('div', { class: 'tlist' }, tracks.map((t, i) => h('div', { class: 'trow' + (cur()?.id === t.id ? ' cur' : ''), onclick: () => playSpotify(tracks, i) }, cover(t, 'sm'), h('div', { class: 'tt' }, h('b', {}, t.title), h('small', {}, t.artist)), badge('Spotify', 'sp'))));

// ================= AUDIO LAB =================
let vizMode = 'spectrum', labRaf;
export function Lab() {
  const v = h('div', { class: 'view' });
  const chain = h('div', {}), cv = h('canvas', { class: 'viz', width: 900, height: 220 });
  const drawChain = () => {
    const t = engine.current, f = t?.format, out = engine.sampleRate;
    const ok = f?.sampleRate ? (out >= f.sampleRate ? 'Output rate ≥ source: no downsampling' : `Source ${f.sampleRate / 1000} kHz is resampled to ${out / 1000} kHz — raise Output rate below`) : '';
    rep(chain, h('div', { class: 'kv wide' }, h('span', {}, 'Now playing'), h('b', {}, t ? t.title : 'Nothing playing'), h('span', {}, 'Source'), h('b', {}, f ? qualityLabel(f) : '—'), h('span', {}, 'Output'), h('b', {}, out ? `${(out / 1000).toFixed(1)} kHz · 32-bit float` : 'Starts on first play'), h('span', {}, 'BPM / loudness'), h('b', {}, t?.analysis ? `${t.analysis.bpm || '—'} BPM · ${t.analysis.gainDb > 0 ? '+' : ''}${t.analysis.gainDb} dB gain` : 'analysed during playback')),
      ok ? hint(ok) : null, h('div', { class: 'chain' }, ['Decode', 'Normalize', 'Preamp', '20-band EQ', 'Bass · Air', 'Stereo width', 'Space', 'Limiter', 'DAC'].map((s, i) => h('span', {}, i ? '→ ' : '', s))));
  };
  const descT = h('p', { class: 'hint' }, TD[settings.transition]);
  const rates = [[0, 'Match file'], [44100, '44.1'], [48000, '48'], [88200, '88.2'], [96000, '96'], [176400, '176.4'], [192000, '192']];
  const eqBox = h('div', { class: 'eq' });
  const drawEq = () => rep(eqBox, ...EQ_FREQS.map((f, i) => { const s = h('input', { type: 'range', min: -15, max: 15, step: 0.5, value: settings.eq[i], class: 'vs', oninput: () => { settings.eq = settings.eq.slice(); settings.eq[i] = +s.value; lbl.textContent = (+s.value > 0 ? '+' : '') + s.value; engine.applyFx(); }, onchange: () => set('eq', settings.eq) }); const lbl = h('small', {}, (settings.eq[i] > 0 ? '+' : '') + settings.eq[i]); return h('div', { class: 'band' }, lbl, s, h('span', {}, f >= 1000 ? (f / 1000) + 'k' : f)); }));
  const sl = (label, key, min, max, step, fmt) => slider({ label, min, max, step, value: settings[key], fmt, onInput: v_ => { settings[key] = v_; engine.applyFx(); }, });
  add(v, head('Audio Lab', 'Studio-grade controls for everything you play from your library'),
    card('Signal path', chain),
    card('Output quality', hint('“Match file” switches the output to each track’s own sample rate (up to 192 kHz) when you start it, so hi-res files are not resampled. Or lock a rate yourself. Android and some desktop drivers may still resample at the system level; USB DACs on desktop usually pass the rate through.'),
      seg(rates, settings.sampleRate, async x => { set('sampleRate', x); toast('Switching output rate…'); await engine.rebuild(x); drawChain(); toast(`Output: ${(engine.sampleRate / 1000).toFixed(1)} kHz`); }), h('small', { class: 'unit' }, 'Values in kHz')),
    card('Analyzer', seg([['spectrum', 'Spectrum'], ['wave', 'Waveform']], vizMode, x => vizMode = x), cv),
    card('Transitions', seg([['gapless', 'Gapless'], ['crossfade', 'Crossfade'], ['crossmix', 'Crossmix'], ['smart', 'Smart Automix']], settings.transition, x => { set('transition', x); descT.textContent = TD[x]; }),
      slider({ label: 'Fade length', min: 1, max: 12, step: 0.5, value: settings.fade, fmt: v_ => v_ + ' s', onInput: v_ => set('fade', v_) }), descT),
    card('20-band parametric equalizer', h('div', { class: 'bar' }, h('select', { onchange: e => { const p = EQ_PRESETS[e.target.value]; if (p) { set('eq', p.slice()); engine.applyFx(); drawEq(); } } }, h('option', { value: '' }, 'Presets…'), Object.keys(EQ_PRESETS).map(k => h('option', { value: k }, k))), h('button', { class: 'btn', onclick: () => { set('eq', Array(20).fill(0)); set('preamp', 0); engine.applyFx(); drawEq(); } }, 'Reset')),
      eqBox, slider({ label: 'Preamp', min: -12, max: 12, step: 0.5, value: settings.preamp, fmt: v_ => v_ + ' dB', onInput: v_ => { settings.preamp = v_; engine.applyFx(); } }), slider({ label: 'Band width (Q)', min: 0.7, max: 6, step: 0.1, value: settings.eqQ, fmt: v_ => v_.toFixed(1), onInput: v_ => { settings.eqQ = v_; engine.applyFx(); } })),
    card('Sound shaping', sl('Bass', 'bass', -12, 12, 0.5, v_ => v_ + ' dB'), sl('Air (treble shelf)', 'air', -12, 12, 0.5, v_ => v_ + ' dB'), sl('Stereo width', 'width', 0, 2, 0.05, v_ => Math.round(v_ * 100) + '%'), sl('Space (reverb)', 'reverb', 0, 1, 0.05, v_ => Math.round(v_ * 100) + '%'),
      toggle('Peak limiter (prevents clipping)', 'limiter'), toggle('Loudness normalization (even volume between tracks)', 'normalize', () => engine.applyFx())),
    card('Tempo', slider({ label: 'Speed', min: 0.5, max: 2, step: 0.01, value: settings.tempo, fmt: v_ => v_.toFixed(2) + '×', onInput: v_ => { settings.tempo = v_; engine.applyFx(); } }), toggle('Keep pitch when changing speed', 'keepPitch', () => engine.applyFx()), h('button', { class: 'btn', onclick: () => { set('tempo', 1); engine.applyFx(); emit('goto', 'lab'); } }, 'Reset speed')),
    card('Sleep timer', h('div', { class: 'row wrap' }, [15, 30, 45, 60].map(m => h('button', { class: 'btn', onclick: () => setSleep(m) }, m + ' min')), h('button', { class: 'btn', onclick: () => setSleep(0, true) }, 'End of track'), h('button', { class: 'btn', onclick: () => setSleep(0) }, 'Off'))));
  drawEq(); drawChain();
  const offs = [on('engine:track', () => v.isConnected && drawChain()), on('engine:context', () => v.isConnected && drawChain()), on('engine:analysis', () => v.isConnected && drawChain())];
  cancelAnimationFrame(labRaf);
  const g = cv.getContext('2d');
  const loop = () => {
    if (!v.isConnected) return; labRaf = requestAnimationFrame(loop);
    const W = cv.width, H = cv.height; g.clearRect(0, 0, W, H); if (!engine.ctx) return;
    const rgb = getComputedStyle(document.documentElement).getPropertyValue('--a-rgb') || '124,92,255';
    if (vizMode === 'spectrum') { const d = engine.analyserData(), n = 96, bw = W / n; for (let i = 0; i < n; i++) { const idx = Math.floor(Math.pow(i / n, 2.1) * d.length * 0.8) + 1, val = d[idx] / 255; g.fillStyle = `rgba(${rgb},${0.3 + val * 0.7})`; g.fillRect(i * bw + 1, H - val * H, bw - 2, val * H); } }
    else { const d = engine.waveData(); g.strokeStyle = `rgb(${rgb})`; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < d.length; i += 4) { const x = i / d.length * W, y = d[i] / 255 * H; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
  };
  loop();
  return v;
}
const TD = { gapless: 'Tracks play back-to-back with no silence between them.', crossfade: 'The end of one track blends into the start of the next with an equal-power fade.', crossmix: 'Crossfade plus a bass swap: the outgoing low end is filtered out as the incoming bass comes in, like a DJ mix.', smart: 'Analyses each file for intro/outro points and tempo, trims silence, beat-matches within ±8% and bass-swaps. Works on offline library tracks.' };

// ================= SETTINGS =================
export function Settings() {
  const v = h('div', { class: 'view' }), stor = h('p', { class: 'hint' }, 'Checking storage…');
  storageInfo().then(s => stor.textContent = `Using ${fmtBytes(s.usage)} of ${fmtBytes(s.quota)}. Storage is ${s.persisted ? 'protected from automatic clean-up' : 'not yet protected from automatic clean-up'}.`);
  const secret = (label, key, ph) => { const i = h('input', { class: 'search', type: 'password', placeholder: ph, value: settings[key], oninput: e => set(key, e.target.value.trim()) }); return h('label', { class: 'field' }, h('span', {}, label), h('div', { class: 'row' }, i, h('button', { class: 'btn', onclick: e => { i.type = i.type === 'password' ? 'text' : 'password'; e.target.textContent = i.type === 'password' ? 'Show' : 'Hide'; } }, 'Show'))); };
  add(v, head('Settings'),
    card('Background', h('div', { class: 'presets' }, Object.entries(BG_PRESETS).map(([k, n]) => h('button', { class: 'preset' + (settings.bg === k ? ' on' : ''), onclick: e => { set('bg', k); [...e.currentTarget.parentNode.children].forEach(b => b.classList.remove('on')); e.currentTarget.classList.add('on'); } }, n))), toggle('Colors from album art', 'dynamicColor'), toggle('Artwork glow in the player', 'glow')),
    card('Accounts and keys', hint('Kept on this device only. Hidden by default.'), secret('Spotify Client ID', 'spotifyClientId', 'From developer.spotify.com/dashboard'), secret('Jamendo Client ID (optional, for FLAC from Jamendo)', 'jamendoId', 'Free from devportal.jamendo.com')),
    card('Offline storage', stor, h('div', { class: 'row wrap' }, h('button', { class: 'btn', onclick: async () => { const ok = await persistStorage(); toast(ok ? 'Storage protected' : 'The browser declined; install the app to improve this'); } }, 'Protect my downloads'),
      h('button', { class: 'btn', onclick: () => { const b = new Blob([JSON.stringify(settings, null, 1)], { type: 'application/json' }), a = h('a', { href: URL.createObjectURL(b), download: 'aura-settings.json' }); a.click(); } }, 'Export settings'),
      h('button', { class: 'btn', onclick: () => { const i = h('input', { type: 'file', accept: '.json' }); i.onchange = async () => { try { const d = JSON.parse(await i.files[0].text()); Object.entries({ ...DEFAULTS, ...d }).forEach(([k, v_]) => set(k, v_)); toast('Settings restored'); location.reload(); } catch { toast('Not a valid settings file'); } }; i.click(); } }, 'Import settings'),
      h('button', { class: 'btn danger', onclick: async () => { if (confirm('Delete ALL offline tracks from this device?')) { engine.pause(); await dbClear('tracks'); await dbClear('blobs'); await reloadLib(); toast('Library cleared'); } } }, 'Delete all downloads'))),
    card('About', hint('Aura Player is an independent app. It is not affiliated with or endorsed by Spotify AB. Spotify playback uses Spotify’s own player; Spotify content cannot be downloaded, recorded or processed by Aura. Open-source under GPLv3.')));
  return v;
}
