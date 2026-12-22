// Dependency-free tag + format readers for FLAC, MP3(ID3), MP4/M4A, OGG/Opus, WAV
const u8 = async (f, a, b) => new Uint8Array(await f.slice(a, b).arrayBuffer());
const dec = (b, enc = 'utf-8') => { try { return new TextDecoder(enc).decode(b); } catch { return ''; } };
const s32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const l32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ascii = (b, o, n) => String.fromCharCode(...b.slice(o, o + n));

function vorbisComments(b, o) {
  const out = {};
  let p = o; const vl = l32(b, p); p += 4 + vl;
  const n = l32(b, p); p += 4;
  for (let i = 0; i < n && p < b.length; i++) {
    const l = l32(b, p); p += 4;
    const s = dec(b.slice(p, p + l)); p += l;
    const k = s.indexOf('=');
    if (k > 0) out[s.slice(0, k).toUpperCase()] = s.slice(k + 1);
  }
  return out;
}
function pictureBlock(b) {
  let p = 4; const ml = s32(b, p); p += 4 + ml;
  const dl = s32(b, p); p += 4 + dl + 16;
  const n = s32(b, p); p += 4;
  const mime = ascii(b, 8, ml);
  return new Blob([b.slice(p, p + n)], { type: mime || 'image/jpeg' });
}
async function flac(f) {
  const r = { format: { codec: 'FLAC', container: 'flac', lossless: true } };
  let pos = 4;
  for (let guard = 0; guard < 64; guard++) {
    const hd = await u8(f, pos, pos + 4); if (hd.length < 4) break;
    const last = hd[0] & 0x80, type = hd[0] & 0x7f, len = (hd[1] << 16) | (hd[2] << 8) | hd[3];
    pos += 4;
    if (type === 0) {
      const d = await u8(f, pos, pos + 34);
      const sr = (d[10] << 12) | (d[11] << 4) | (d[12] >> 4);
      const ch = ((d[12] >> 1) & 7) + 1, bps = (((d[12] & 1) << 4) | (d[13] >> 4)) + 1;
      const total = (d[13] & 15) * 2 ** 32 + d[14] * 2 ** 24 + (d[15] << 16) + (d[16] << 8) + d[17];
      Object.assign(r.format, { sampleRate: sr, channels: ch, bitDepth: bps });
      if (sr && total) { r.duration = total / sr; r.format.bitrate = Math.round((f.size * 8) / r.duration / 1000); }
    } else if (type === 4) {
      r.tags = vorbisComments(await u8(f, pos, pos + len), 0);
    } else if (type === 6 && !r.cover && len < 8e6) {
      try { r.cover = pictureBlock(await u8(f, pos, pos + len)); } catch {}
    }
    pos += len; if (last) break;
  }
  return r;
}
async function ogg(f) {
  const b = await u8(f, 0, 262144);
  const r = { format: { codec: 'Vorbis', container: 'ogg', lossless: false } };
  const txt = ascii(b, 0, Math.min(b.length, 262144));
  let i = txt.indexOf('OpusTags');
  if (i >= 0) { r.format.codec = 'Opus'; r.format.sampleRate = 48000; r.tags = vorbisComments(b, i + 8); }
  else {
    const v = txt.indexOf('\x01vorbis');
    if (v >= 0) { r.format.channels = b[v + 11]; r.format.sampleRate = l32(b, v + 12); }
    i = txt.indexOf('\x03vorbis');
    if (i >= 0) r.tags = vorbisComments(b, i + 7);
  }
  const pic = r.tags?.METADATA_BLOCK_PICTURE;
  if (pic) { try { r.cover = pictureBlock(Uint8Array.from(atob(pic), c => c.charCodeAt(0))); } catch {} }
  return r;
}
async function wav(f) {
  const r = { format: { codec: 'WAV (PCM)', container: 'wav', lossless: true } };
  const b = await u8(f, 0, 65536);
  let p = 12, byteRate = 0, dataLen = 0;
  while (p + 8 < b.length) {
    const id = ascii(b, p, 4), len = l32(b, p + 4);
    if (id === 'fmt ') {
      r.format.channels = b[p + 10] | (b[p + 11] << 8);
      r.format.sampleRate = l32(b, p + 12); byteRate = l32(b, p + 16);
      r.format.bitDepth = b[p + 22] | (b[p + 23] << 8);
    } else if (id === 'data') { dataLen = len || f.size - p - 8; break; }
    p += 8 + len + (len & 1);
  }
  if (byteRate && dataLen) { r.duration = dataLen / byteRate; r.format.bitrate = Math.round(byteRate * 8 / 1000); }
  return r;
}
function id3text(b) {
  if (!b.length) return '';
  const e = b[0], d = b.slice(1);
  let s;
  if (e === 0) s = dec(d, 'iso-8859-1');
  else if (e === 1) s = dec(d, d[0] === 0xff && d[1] === 0xfe ? 'utf-16le' : 'utf-16be');
  else if (e === 2) s = dec(d, 'utf-16be');
  else s = dec(d);
  return s.replace(/\0+$/g, '').replace(/^\uFEFF/, '');
}
async function id3(f) {
  const r = { format: { codec: 'MP3', container: 'mp3', lossless: false } };
  const hd = await u8(f, 0, 10);
  let audioStart = 0;
  if (ascii(hd, 0, 3) === 'ID3') {
    const ver = hd[3], size = (hd[6] << 21) | (hd[7] << 14) | (hd[8] << 7) | hd[9];
    audioStart = 10 + size;
    const b = await u8(f, 10, 10 + size);
    const tags = {}; let p = 0;
    while (p + 10 < b.length && b[p] !== 0) {
      const id = ascii(b, p, 4);
      const fs = ver === 4 ? (b[p + 4] << 21) | (b[p + 5] << 14) | (b[p + 6] << 7) | b[p + 7] : s32(b, p + 4);
      p += 10; if (fs <= 0 || p + fs > b.length) break;
      const body = b.slice(p, p + fs);
      if (id === 'TIT2') tags.TITLE = id3text(body);
      else if (id === 'TPE1') tags.ARTIST = id3text(body);
      else if (id === 'TALB') tags.ALBUM = id3text(body);
      else if (id === 'APIC' && !r.cover) {
        const enc = body[0]; let q = 1; while (body[q] !== 0 && q < body.length) q++;
        const mime = ascii(body, 1, q - 1); q += 2;
        if (enc === 1 || enc === 2) { while (!(body[q] === 0 && body[q + 1] === 0) && q < body.length) q += 2; q += 2; }
        else { while (body[q] !== 0 && q < body.length) q++; q++; }
        r.cover = new Blob([body.slice(q)], { type: mime.includes('/') ? mime : 'image/jpeg' });
      }
      p += fs;
    }
    r.tags = tags;
  }
  const fb = await u8(f, audioStart, audioStart + 8192);
  for (let i = 0; i < fb.length - 4; i++) {
    if (fb[i] === 0xff && (fb[i + 1] & 0xe0) === 0xe0 && ((fb[i + 1] >> 1) & 3) === 1) {
      const ver = (fb[i + 1] >> 3) & 3, bi = fb[i + 2] >> 4, si = (fb[i + 2] >> 2) & 3;
      const t1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
      const t2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
      const rates = ver === 3 ? [44100, 48000, 32000] : ver === 2 ? [22050, 24000, 16000] : [11025, 12000, 8000];
      if (bi && bi < 15 && si < 3) {
        r.format.bitrate = (ver === 3 ? t1 : t2)[bi]; r.format.sampleRate = rates[si];
        r.format.channels = (fb[i + 3] >> 6) === 3 ? 1 : 2;
        break;
      }
    }
  }
  return r;
}
async function mp4(f) {
  const r = { format: { codec: 'AAC', container: 'm4a', lossless: false } };
  let pos = 0;
  while (pos < f.size) {
    const hd = await u8(f, pos, pos + 16); if (hd.length < 8) break;
    let size = s32(hd, 0), hdr = 8; const type = ascii(hd, 4, 4);
    if (size === 1) { size = s32(hd, 8) * 2 ** 32 + s32(hd, 12); hdr = 16; }
    if (size === 0) size = f.size - pos;
    if (type === 'moov' && size < 40e6) {
      const m = await u8(f, pos + hdr, pos + size);
      if (ascii(m, 0, m.length).includes('alac')) { r.format.codec = 'ALAC'; r.format.lossless = true; }
      const walk = (b, a, z, path) => {
        let p = a;
        while (p + 8 <= z) {
          const sz = s32(b, p), ty = ascii(b, p + 4, 4); if (sz < 8) break;
          const inner = p + 8;
          if (['udta', 'ilst', 'trak', 'mdia'].includes(ty)) walk(b, inner, p + sz, path + '/' + ty);
          else if (ty === 'meta') walk(b, inner + 4, p + sz, path + '/meta');
          else if (ty === 'mdhd' && !r.format.sampleRate) {
            const v = b[inner]; const ts = s32(b, inner + (v === 1 ? 20 : 12)); if (ts >= 8000) r.format.sampleRate = ts;
          } else if (path.endsWith('ilst')) {
            const di = inner + 8, dl = s32(b, p + 8) - 16;
            const data = b.slice(di + 8, di + 8 + dl);
            if (ty === '\xa9nam') (r.tags ||= {}).TITLE = dec(data);
            else if (ty === '\xa9ART') (r.tags ||= {}).ARTIST = dec(data);
            else if (ty === '\xa9alb') (r.tags ||= {}).ALBUM = dec(data);
            else if (ty === 'covr') r.cover = new Blob([data], { type: b[di + 7] === 14 ? 'image/png' : 'image/jpeg' });
          }
          p += sz;
        }
      };
      walk(m, 0, m.length, '');
    }
    pos += size;
  }
  return r;
}

export async function toThumb(blob, size = 360) {
  try {
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, size / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.82);
  } catch { return null; }
}

export async function readDuration(blob) {
  return new Promise(res => {
    const a = new Audio(); const url = URL.createObjectURL(blob);
    const done = d => { URL.revokeObjectURL(url); res(d); };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(isFinite(a.duration) ? a.duration : 0);
    a.onerror = () => done(0);
    setTimeout(() => done(0), 8000);
    a.src = url;
  });
}

export async function readTrackInfo(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  let r = {};
  try {
    const head = await u8(file, 0, 12), sig = ascii(head, 0, 4);
    if (sig === 'fLaC') r = await flac(file);
    else if (sig === 'OggS') r = await ogg(file);
    else if (sig === 'RIFF') r = await wav(file);
    else if (ascii(head, 4, 4) === 'ftyp') r = await mp4(file);
    else if (sig.startsWith('ID3') || ext === 'mp3' || head[0] === 0xff) r = await id3(file);
  } catch (e) { console.warn('tag read failed', e); }
  const base = file.name.replace(/\.[^.]+$/, '');
  const m = base.match(/^(.+?)\s+-\s+(.+)$/);
  const t = r.tags || {};
  const info = {
    title: t.TITLE || t.title || (m ? m[2] : base),
    artist: t.ARTIST || t.artist || (m ? m[1] : 'Unknown artist'),
    album: t.ALBUM || t.album || 'Unknown album',
    format: r.format || { codec: ext.toUpperCase() || 'Audio', container: ext, lossless: ['flac', 'wav', 'alac', 'aiff'].includes(ext) },
    duration: r.duration || 0,
  };
  info.format.size = file.size;
  if (!info.duration) info.duration = await readDuration(file);
  if (!info.format.bitrate && info.duration) info.format.bitrate = Math.round(file.size * 8 / info.duration / 1000);
  if (r.cover) info.cover = await toThumb(r.cover);
  return info;
}

export const isAudioName = n => /\.(flac|mp3|m4a|aac|ogg|oga|opus|wav|aif|aiff|alac|wma|weba|webm)$/i.test(n);
export const qualityLabel = f => {
  if (!f) return '';
  const hires = f.lossless && ((f.bitDepth || 0) > 16 || (f.sampleRate || 0) > 48000);
  if (hires) return `Hi-Res ${f.bitDepth || '?'}-bit / ${((f.sampleRate || 0) / 1000).toFixed(f.sampleRate % 1000 ? 1 : 0)} kHz`;
  if (f.lossless) return `Lossless ${f.codec}` + (f.bitDepth ? ` ${f.bitDepth}/${(f.sampleRate / 1000).toFixed(1)}` : '');
  return `${f.codec}${f.bitrate ? ' ' + f.bitrate + ' kbps' : ''}`;
};
export const isHiRes = f => !!f && f.lossless && ((f.bitDepth || 0) > 16 || (f.sampleRate || 0) > 48000);
