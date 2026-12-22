// Track analysis for Smart Automix + loudness normalization (runs on decoded 22 kHz audio)
export async function analyze(blob) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const buf = await new OAC(1, 1, 22050).decodeAudioData(await blob.arrayBuffer());
  const a = buf.getChannelData(0), b = buf.numberOfChannels > 1 ? buf.getChannelData(1) : a;
  const sr = buf.sampleRate, n = a.length;
  const w5 = Math.floor(sr * 0.005);
  const e5 = []; let sumsq = 0, peak = 0;
  for (let i = 0; i + w5 <= n; i += w5) {
    let s = 0;
    for (let j = 0; j < w5; j++) { const m = (a[i + j] + b[i + j]) * 0.5; s += m * m; const p = Math.abs(m); if (p > peak) peak = p; }
    e5.push(Math.sqrt(s / w5)); sumsq += s;
  }
  const rms = Math.sqrt(sumsq / (e5.length * w5)) || 1e-6;
  const max = Math.max(...e5) || 1e-6, th = max * 0.04;
  let first = e5.findIndex(v => v > th), last = e5.length - 1;
  while (last > 0 && e5[last] <= th) last--;
  const intro = Math.max(0, first * 0.005 - 0.05), outro = Math.min(n / sr, (last + 1) * 0.005 + 0.05);
  // tempo: autocorrelation of onset envelope (60-180 BPM), parabolic refinement
  const mid = Math.max(0, Math.floor(e5.length / 2) - 9000), seg = e5.slice(mid, mid + 18000);
  const on = seg.map((v, i) => (i ? Math.max(0, v - seg[i - 1]) : 0));
  let best = 0, bestLag = 0; const ac = [];
  for (let lag = 60; lag <= 210; lag++) {
    let s = 0; for (let i = lag; i < on.length; i++) s += on[i] * on[i - lag];
    ac[lag] = s; if (s > best) { best = s; bestLag = lag; }
  }
  let bpm = 0;
  if (bestLag) {
    const y0 = ac[bestLag - 1] || 0, y1 = ac[bestLag], y2 = ac[bestLag + 1] || 0;
    const den = y0 - 2 * y1 + y2, off = den ? 0.5 * (y0 - y2) / den : 0;
    bpm = 60 / ((bestLag + off) * 0.005);
    while (bpm < 80) bpm *= 2; while (bpm > 165) bpm /= 2;
  }
  const gainDb = Math.max(-12, Math.min(9, 20 * Math.log10(0.158 / rms)));
  return { intro, outro, bpm: Math.round(bpm * 10) / 10, gainDb: Math.round(gainDb * 10) / 10, peak, duration: n / sr };
}
