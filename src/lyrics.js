// Synced lyrics from LRCLIB + optional 3-tier (original / romanization / translation)
import { kvGet, kvSet } from './db.js';
import { settings } from './util.js';

export function parseLrc(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const tags = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    const body = line.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of tags) out.push({ t: Number(m[1]) * 60 + Number(m[2]), text: body });
  }
  return out.sort((a, b) => a.t - b.t);
}
export async function getLyrics(item) {
  const key = `ly:${item.artist}|${item.title}`.toLowerCase();
  const cached = await kvGet(key); if (cached) return cached;
  let res = null;
  try {
    const p = new URLSearchParams({ track_name: item.title, artist_name: item.artist });
    if (item.album && !/unknown/i.test(item.album)) p.set('album_name', item.album);
    if (item.duration) p.set('duration', Math.round(item.duration));
    let r = await fetch('https://lrclib.net/api/get?' + p);
    let d = r.ok ? await r.json() : null;
    if (!d) {
      r = await fetch('https://lrclib.net/api/search?' + new URLSearchParams({ track_name: item.title, artist_name: item.artist }));
      const arr = r.ok ? await r.json() : [];
      d = arr.find(x => x.syncedLyrics) || arr[0];
    }
    if (d) res = { synced: d.syncedLyrics ? parseLrc(d.syncedLyrics) : null, plain: d.plainLyrics || null };
  } catch { return null; }
  if (res) await kvSet(key, res);
  return res;
}
// Best-effort per-line translation + romanization via Google's public translate endpoint (unofficial)
export async function translateLines(lines, to = settings.translateTo, onProgress) {
  const out = new Array(lines.length).fill(null);
  let i = 0;
  const worker = async () => {
    while (i < lines.length) {
      const n = i++;
      const text = lines[n]; if (!text) continue;
      try {
        const r = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&dt=rm&sl=auto&tl=' + to + '&q=' + encodeURIComponent(text));
        const d = await r.json();
        const tr = d[0].map(s => s[0]).filter(Boolean).join('');
        const rom = d[0].map(s => s[3]).filter(Boolean).join(' ');
        out[n] = { tr: d[2] === to ? null : tr, rom: rom && rom !== text ? rom : null };
        onProgress?.(n, out[n]);
      } catch {}
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return out;
}
