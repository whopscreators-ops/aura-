// Legitimate download sources (open / Creative Commons / your own links) + download manager + export to device
import { settings, emit, uid, isNative, toast } from './util.js';
import { saveTrack, getBlob } from './db.js';
import { readTrackInfo, isAudioName } from './meta.js';

const j = async (url, opts) => {
  const r = await fetch(url, opts);
  if (!r.ok) throw new Error(`Request failed (${r.status})`);
  return r.json();
};

// ---- Internet Archive (huge library of free/open audio, many with FLAC) ----
export async function archiveSearch(q) {
  const query = `(${q}) AND mediatype:(audio)`;
  const url = 'https://archive.org/advancedsearch.php?' + new URLSearchParams({ q: query, rows: '30', output: 'json', sort: 'downloads desc' }) +
    '&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=year&fl[]=licenseurl';
  const d = await j(url);
  return d.response.docs.map(x => ({
    source: 'archive', id: x.identifier, title: x.title, artist: Array.isArray(x.creator) ? x.creator[0] : x.creator || 'Unknown',
    year: x.year, license: x.licenseurl, cover: `https://archive.org/services/img/${x.identifier}`,
  }));
}
const AUDIO_FMT = { 'flac': 'FLAC', '24bit flac': 'FLAC 24-bit (Hi-Res)', 'vbr mp3': 'MP3 VBR', 'mp3': 'MP3', '128kbps mp3': 'MP3 128k', '64kbps mp3': 'MP3 64k', 'ogg vorbis': 'OGG Vorbis', 'wave': 'WAV', 'apple lossless audio': 'ALAC', 'opus': 'Opus', 'flac (24bit)': 'FLAC 24-bit (Hi-Res)' };
export async function archiveFiles(id) {
  const d = await j(`https://archive.org/metadata/${encodeURIComponent(id)}`);
  const files = (d.files || []).filter(f => AUDIO_FMT[(f.format || '').toLowerCase()] && isAudioName(f.name));
  return files.map(f => {
    const fmt = AUDIO_FMT[f.format.toLowerCase()];
    return {
      key: f.name, title: f.title || f.name.replace(/\.[^.]+$/, ''), artist: f.creator || d.metadata?.creator || 'Unknown',
      album: d.metadata?.title || '', fmt, lossless: /flac|wav|alac/i.test(fmt), hires: /hi-res/i.test(fmt) || /24/.test(f.format || ''),
      size: Number(f.size) || 0, length: Number(String(f.length || '0').split(':').reduceRight((a, v, i, arr) => a + Number(v) * 60 ** (arr.length - 1 - i), 0)) || 0,
      url: `https://archive.org/download/${encodeURIComponent(id)}/${f.name.split('/').map(encodeURIComponent).join('/')}`,
      cover: `https://archive.org/services/img/${id}`, origin: 'archive',
    };
  });
}

// ---- Jamendo (Creative Commons music, FLAC downloads) - needs a free client id ----
export async function jamendoSearch(q) {
  const id = settings.jamendoId;
  if (!id) throw new Error('Add your free Jamendo client ID in Settings first');
  const d = await j('https://api.jamendo.com/v3.0/tracks/?' + new URLSearchParams({ client_id: id, format: 'json', limit: '30', search: q, imagesize: '300', audiodlformat: 'flac', include: 'musicinfo', order: 'popularity_total' }));
  return (d.results || []).map(t => {
    const dl = t.audiodownload;
    const variants = (fmt, label, lossless) => ({ key: t.id + fmt, title: t.name, artist: t.artist_name, album: t.album_name, fmt: label, lossless, hires: false, size: 0, length: t.duration, cover: t.image, origin: 'jamendo', url: dl ? dl.replace(/\/(mp3[12]?|ogg|flac)\/?(\?.*)?$/, `/${fmt}/`) : '' });
    return {
      source: 'jamendo', id: t.id, title: t.name, artist: t.artist_name, album: t.album_name, cover: t.image, length: t.duration,
      allowed: t.audiodownload_allowed !== false, stream: t.audio,
      files: t.audiodownload_allowed === false || !dl ? [] : [variants('flac', 'FLAC', true), variants('mp32', 'MP3 320k', false), variants('ogg', 'OGG Vorbis', false)],
    };
  });
}

// ---- download manager ----
export const downloads = new Map(); // key -> {name, got, total, state, error}
export async function download(file, { name } = {}) {
  const key = file.key;
  if (downloads.get(key)?.state === 'active') return;
  const st = { name: file.title, got: 0, total: file.size || 0, state: 'active' };
  downloads.set(key, st); emit('downloads');
  try {
    const r = await fetch(file.url);
    if (!r.ok) throw new Error(`Server said ${r.status}`);
    st.total = Number(r.headers.get('content-length')) || st.total;
    const chunks = [], reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      chunks.push(value); st.got += value.length; emit('downloads');
    }
    const ct = r.headers.get('content-type') || 'audio/mpeg';
    const ext = (file.url.split('?')[0].match(/\.(\w{2,5})$/) || [, file.fmt?.toLowerCase().includes('flac') ? 'flac' : 'mp3'])[1];
    const blob = new Blob(chunks, { type: ct.startsWith('audio') ? ct : '' });
    const fname = (name || `${file.artist} - ${file.title}`).replace(/[\\/:*?"<>|]+/g, '_') + '.' + ext;
    await storeFile(new File([blob], fname, { type: blob.type }), { title: file.title, artist: file.artist, album: file.album, origin: file.origin, cover: file.cover });
    st.state = 'done'; toast(`Saved offline: ${file.title}`);
  } catch (e) {
    st.state = 'error'; st.error = e.message === 'Failed to fetch' ? 'Blocked by the server (CORS) or offline' : e.message;
    toast('Download failed: ' + st.error, 5000);
  }
  emit('downloads'); emit('library');
}

// Save a File (picked from disk or downloaded) into the offline library
export async function storeFile(file, over = {}) {
  const info = await readTrackInfo(file);
  const meta = {
    id: uid(), addedAt: Date.now(), size: file.size, fileName: file.name, origin: over.origin || 'file',
    title: info.title === file.name.replace(/\.[^.]+$/, '') && over.title ? over.title : info.title,
    artist: info.artist === 'Unknown artist' && over.artist ? over.artist : info.artist,
    album: info.album === 'Unknown album' && over.album ? over.album : info.album,
    duration: info.duration, format: info.format, cover: info.cover || null, liked: false,
  };
  if (!meta.cover && over.cover && /^https?:/.test(over.cover)) {
    try { const b = await (await fetch(over.cover)).blob(); const { toThumb } = await import('./meta.js'); meta.cover = await toThumb(b); } catch {}
  }
  await saveTrack(meta, file);
  return meta;
}

// ---- export a stored track to phone / PC storage ----
export async function exportToDevice(track) {
  const blob = await getBlob(track.id);
  if (!blob) throw new Error('File missing');
  const ext = (track.fileName || '').split('.').pop() || 'audio';
  const name = `${track.artist} - ${track.title}`.replace(/[\\/:*?"<>|]+/g, '_') + '.' + ext;
  if (isNative()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const path = `AuraPlayer/${name}`;
    const CH = 3 * 1024 * 1024; // chunked base64 append keeps memory low for big FLACs
    for (let o = 0, first = true; o < blob.size; o += CH, first = false) {
      const b64 = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(blob.slice(o, o + CH)); });
      if (first) await Filesystem.writeFile({ path, data: b64, directory: Directory.Documents, recursive: true });
      else await Filesystem.appendFile({ path, data: b64, directory: Directory.Documents });
    }
    return `Documents/${path}`;
  }
  if (window.showSaveFilePicker) {
    const h = await window.showSaveFilePicker({ suggestedName: name });
    const w = await h.createWritable(); await w.write(blob); await w.close(); return name;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000); return name;
}
