// Spotify: PKCE login (no secret), Web API, and Connect playback control (+ Web Playback SDK on desktop).
// Note: audio is played by Spotify itself; Spotify audio cannot be downloaded or run through the EQ.
import { settings, isNative, emit, toast } from './util.js';

const SCOPES = ['user-read-private', 'user-read-email', 'playlist-read-private', 'playlist-read-collaborative', 'user-library-read', 'user-library-modify',
  'user-top-read', 'user-read-recently-played', 'user-read-playback-state', 'user-modify-playback-state', 'user-read-currently-playing', 'streaming'].join(' ');
export const NATIVE_REDIRECT = 'auraplayer://callback';
export const redirectUri = () => isNative() ? NATIVE_REDIRECT : location.origin + location.pathname.replace(/index\.html$/, '');

const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rand = n => b64u(crypto.getRandomValues(new Uint8Array(n)));
const load = () => { try { return JSON.parse(localStorage.getItem('aura.sp') || 'null'); } catch { return null; } };
const save = t => localStorage.setItem('aura.sp', JSON.stringify(t));
export const loggedIn = () => !!load()?.refresh;
export const logout = () => { localStorage.removeItem('aura.sp'); emit('spotify:auth'); };

export async function login() {
  const cid = settings.spotifyClientId.trim();
  if (!cid) throw new Error('Paste your Spotify Client ID in Settings first');
  const verifier = rand(64), state = rand(12);
  const challenge = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  sessionStorage.setItem('aura.pkce', JSON.stringify({ verifier, state }));
  localStorage.setItem('aura.pkce', JSON.stringify({ verifier, state }));
  const url = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
    client_id: cid, response_type: 'code', redirect_uri: redirectUri(), code_challenge_method: 'S256', code_challenge: challenge, scope: SCOPES, state,
  });
  if (isNative()) { const { Browser } = await import('@capacitor/browser'); await Browser.open({ url }); }
  else location.href = url;
}
export async function handleRedirect(params) {
  const err = params.get('error'); if (err) throw new Error('Spotify: ' + err);
  const code = params.get('code'); if (!code) return false;
  const p = JSON.parse(localStorage.getItem('aura.pkce') || 'null');
  if (!p || p.state !== params.get('state')) throw new Error('Login state mismatch, please try again');
  const t = await tokenReq({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(), code_verifier: p.verifier });
  save(t); localStorage.removeItem('aura.pkce'); emit('spotify:auth');
  return true;
}
async function tokenReq(body) {
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: settings.spotifyClientId.trim(), ...body }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error_description || d.error || 'Token error');
  return { access: d.access_token, refresh: d.refresh_token || load()?.refresh, exp: Date.now() + (d.expires_in - 60) * 1000 };
}
export async function token() {
  const t = load(); if (!t) throw new Error('Not logged in to Spotify');
  if (Date.now() < t.exp) return t.access;
  try { const n = await tokenReq({ grant_type: 'refresh_token', refresh_token: t.refresh }); save(n); return n.access; }
  catch (e) { logout(); throw e; }
}
export async function api(path, { method = 'GET', body, query, retry = true } = {}) {
  const url = new URL(path.startsWith('http') ? path : 'https://api.spotify.com/v1' + path);
  if (query) for (const [k, v] of Object.entries(query)) if (v != null) url.searchParams.set(k, v);
  const r = await fetch(url, { method, headers: { Authorization: 'Bearer ' + await token(), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429 && retry) { await new Promise(s => setTimeout(s, (Number(r.headers.get('Retry-After')) || 2) * 1000)); return api(path, { method, body, query, retry: false }); }
  if (r.status === 204 || r.status === 202) return null;
  let d = null; try { d = await r.json(); } catch {}
  if (!r.ok) { const e = new Error(d?.error?.message || `Spotify error ${r.status}`); e.status = r.status; throw e; }
  return d;
}

// ---- normalized track shape ----
export const norm = t => t && ({
  source: 'spotify', id: t.id, uri: t.uri, title: t.name, artist: (t.artists || []).map(a => a.name).join(', '),
  album: t.album?.name || '', cover: t.album?.images?.[1]?.url || t.album?.images?.[0]?.url || null, duration: (t.duration_ms || 0) / 1000,
});
const page = async (path, query, key) => (await api(path, { query }))[key || 'items'] || [];
export const me = () => api('/me');
export const myPlaylists = () => api('/me/playlists', { query: { limit: 50 } }).then(d => d.items.filter(Boolean));
export const playlistTracks = async id => {
  const d = await api(`/playlists/${id}/items`, { query: { limit: 100 } });
  return d.items.map(x => norm(x.item || x.track)).filter(t => t && t.id);
};
export const likedTracks = () => api('/me/tracks', { query: { limit: 50 } }).then(d => d.items.map(x => norm(x.track)));
export const topTracks = range => api('/me/top/tracks', { query: { limit: 50, time_range: range } }).then(d => d.items.map(norm));
export const topArtists = range => api('/me/top/artists', { query: { limit: 20, time_range: range } }).then(d => d.items);
export const recent = () => api('/me/player/recently-played', { query: { limit: 50 } }).then(d => {
  const seen = new Set(); return d.items.map(x => norm(x.track)).filter(t => !seen.has(t.id) && seen.add(t.id));
});
export const search = (q, type = 'track') => api('/search', { query: { q, type, limit: 10 } });
export const albumTracks = async album => {
  const d = await api(`/albums/${album.id}`);
  return (d.tracks?.items || []).map(t => norm({ ...t, album: d }));
};

// ---- playback (Spotify Connect) ----
let sdkDevice = null, sdkPlayer = null;
export const devices = () => api('/me/player/devices').then(d => d.devices || []);
export async function ensureDevice() {
  const list = await devices();
  const active = list.find(d => d.is_active) || (sdkDevice && list.find(d => d.id === sdkDevice)) || list[0];
  if (!active) throw new Error('No Spotify device found. Open the Spotify app on this phone once, then try again.');
  if (!active.is_active) await api('/me/player', { method: 'PUT', body: { device_ids: [active.id], play: false } });
  return active;
}
export async function playUris(uris, offset = 0) {
  const dev = await ensureDevice();
  await api('/me/player/play', { method: 'PUT', query: { device_id: dev.id }, body: { uris: uris.slice(0, 100), offset: { position: offset } } });
}
export async function playContext(uri, offsetUri) {
  const dev = await ensureDevice();
  await api('/me/player/play', { method: 'PUT', query: { device_id: dev.id }, body: { context_uri: uri, ...(offsetUri ? { offset: { uri: offsetUri } } : {}) } });
}
export const pause = () => api('/me/player/pause', { method: 'PUT' });
export const resume = () => api('/me/player/play', { method: 'PUT' });
export const next = () => api('/me/player/next', { method: 'POST' });
export const previous = () => api('/me/player/previous', { method: 'POST' });
export const seek = ms => api('/me/player/seek', { method: 'PUT', query: { position_ms: Math.round(ms) } });
export const setShuffle = on => api('/me/player/shuffle', { method: 'PUT', query: { state: on } });
export const setRepeat = s => api('/me/player/repeat', { method: 'PUT', query: { state: s } });
export const setVolume = v => api('/me/player/volume', { method: 'PUT', query: { volume_percent: Math.round(v * 100) } });
export const transfer = id => api('/me/player', { method: 'PUT', body: { device_ids: [id], play: true } });
export const playbackState = () => api('/me/player');

export function initSDK() {
  if (isNative() || sdkPlayer || !loggedIn() || /Android|iPhone|iPad/i.test(navigator.userAgent)) return;
  window.onSpotifyWebPlaybackSDKReady = () => {
    sdkPlayer = new window.Spotify.Player({ name: 'Aura Player (this browser)', getOAuthToken: cb => token().then(cb), volume: 0.8 });
    sdkPlayer.addListener('ready', ({ device_id }) => { sdkDevice = device_id; emit('spotify:device', device_id); });
    sdkPlayer.addListener('account_error', () => toast('Spotify Premium is required for playback'));
    sdkPlayer.addListener('authentication_error', () => toast('Spotify login expired, please reconnect'));
    sdkPlayer.connect();
  };
  const s = document.createElement('script'); s.src = 'https://sdk.scdn.co/spotify-player.js'; s.async = true; document.head.append(s);
}
export const sdkDeviceId = () => sdkDevice;
export const activateSDK = () => sdkPlayer?.activateElement?.();
