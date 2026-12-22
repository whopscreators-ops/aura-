import { h, $, $$, on, emit, toast, isNative, settings } from './util.js';
import { nav, reloadLib, setPalette, engine } from './state.js';
import { Home, Get, Library, Spotify, Lab, Settings, importFiles } from './views.js';
import { icon, buildMini, buildSheet } from './ui.js';
import { initBg } from './bg.js';
import { persistStorage } from './db.js';
import * as sp from './spotify.js';

const ROUTES = { home: [Home, 'Home', 'home'], get: [Get, 'Get', 'get'], library: [Library, 'Library', 'lib'], spotify: [Spotify, 'Spotify', 'spotify'], lab: [Lab, 'Lab', 'lab'], settings: [Settings, 'Settings', 'gear'] };
let deferredInstall = null;

function render() {
  const view = $('#view');
  view.replaceChildren(ROUTES[nav.route][0]());
  $$('[data-r]').forEach(b => b.classList.toggle('on', b.dataset.r === nav.route));
  view.scrollTop = 0;
}
const go = r => { if (!ROUTES[r]) return; nav.route = r; location.hash = r; render(); };

function buildNav() {
  const mk = (cls) => h('div', { class: cls }, Object.entries(ROUTES).map(([k, [, label, ic]]) => h('button', { 'data-r': k, class: 'nv', onclick: () => go(k) }, icon(ic, 22), h('span', {}, label))));
  const side = $('#side');
  side.append(h('div', { class: 'logo' }, h('i'), h('b', {}, 'Aura'), h('small', {}, 'Player')), mk('navlist'),
    h('button', { id: 'install', class: 'btn pri wide', style: { display: 'none' }, onclick: install }, 'Install app'));
  $('#dock').append(...mk('dockin').children);
}
async function install() { if (!deferredInstall) return; deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; $('#install').style.display = 'none'; }
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; const b = $('#install'); if (b) b.style.display = ''; });

async function boot() {
  buildNav(); buildMini(); buildSheet(); initBg($('#bgc')); setPalette(null);
  on('goto', go);
  let t; on('library', () => { clearTimeout(t); t = setTimeout(() => ['home', 'library'].includes(nav.route) && render(), 80); });
  on('spotify:auth', () => nav.route === 'spotify' && render());
  on('setting', e => { if (e.k === 'dynamicColor') setPalette(null); });

  await reloadLib();
  const r = (location.hash || '').slice(1); if (ROUTES[r]) nav.route = r;

  // Spotify web redirect
  const q = new URLSearchParams(location.search);
  if (q.get('code') || q.get('error')) {
    try { if (await sp.handleRedirect(q)) { nav.route = 'spotify'; toast('Spotify connected'); } } catch (e) { toast(e.message, 6000); }
    history.replaceState({}, '', location.pathname + '#spotify');
  }
  render();

  if (isNative()) {
    const { App } = await import('@capacitor/app'), { Browser } = await import('@capacitor/browser');
    App.addListener('appUrlOpen', async ({ url }) => {
      if (!url.startsWith(sp.NATIVE_REDIRECT)) return;
      try { await Browser.close(); } catch {}
      try { if (await sp.handleRedirect(new URL(url.replace(sp.NATIVE_REDIRECT, 'https://x.invalid/cb')).searchParams)) { nav.route = 'spotify'; render(); toast('Spotify connected'); } } catch (e) { toast(e.message, 6000); }
    });
  } else if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  persistStorage();
  if (sp.loggedIn()) sp.initSDK();

  // drag & drop files anywhere
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer?.files?.length) importFiles(e.dataTransfer.files); });
  // Open audio files handed over by the OS (PWA file handler)
  if ('launchQueue' in window) launchQueue.setConsumer(async p => { const fs = await Promise.all((p.files || []).map(f => f.getFile())); if (fs.length) importFiles(fs); });
  window.__aura = { engine, go };
}
boot();
