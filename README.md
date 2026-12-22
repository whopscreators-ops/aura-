# Aura Player

Hi-res music player for **Android and PC** with a studio-style Audio Lab, offline downloads and Spotify integration.

## Get the app

**Phone (APK):** push this folder to a new GitHub repository (branch `main`). The included workflow builds the APK in the cloud.
Open the repo's **Releases** page, download `AuraPlayer.apk` on your phone, open it, and allow "install from this source".
Direct link pattern: `https://github.com/<you>/<repo>/releases/latest/download/AuraPlayer.apk`

**PC / any browser:** the same workflow publishes the web app to GitHub Pages (Settings → Pages → Source: GitHub Actions).
Open the Pages URL in Chrome or Edge and press **Install app**. It then works offline like a desktop app.

**Run locally:** `npm install && npm run dev` then open the printed address.

## Features
- Dual-deck engine: true gapless, Crossfade, Crossmix (bass swap) and Smart Automix (intro/outro detection, BPM matching).
- 20-band parametric EQ, preamp, bass/air shelves, stereo width, reverb, limiter, loudness normalization, speed with pitch lock, sleep timer.
- Hi-res: FLAC/WAV/ALAC up to 24-bit and 192 kHz. "Match file" switches the output rate to the track's own rate.
- Offline library (stored on-device): add your own files, or download FLAC / hi-res / MP3 from the Internet Archive, Jamendo, or a direct link you have rights to. Export copies to phone storage (Documents/AuraPlayer) or PC.
- Spotify (Premium): playlists, liked songs, top tracks, recents, search, device switching. Playback runs in Spotify itself.
- Synced lyrics (LRCLIB) with optional romanization + translation, 8 animated backgrounds, album-art colors, media-key and lock-screen controls.

## Spotify setup
1. Create an app at https://developer.spotify.com/dashboard
2. Add the Redirect URIs: `auraplayer://callback` (Android app) and your web address (shown in the app's Spotify tab).
3. Paste the Client ID in the app (Spotify tab or Settings).

## Notes
- Spotify audio cannot be downloaded or passed through the EQ; that is Spotify's DRM and terms.
- Output sample rate is requested from the OS audio stack. Android may still resample system-wide; bit-perfect USB DAC output needs a native player.
- License: GPL-3.0.
