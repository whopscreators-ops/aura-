import { build, context } from 'esbuild';
import { cpSync, mkdirSync, rmSync, writeFileSync, readdirSync, statSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const serve = process.argv.includes('--serve');
rmSync('dist', { recursive: true, force: true }); mkdirSync('dist', { recursive: true });
const opts = { entryPoints: ['src/app.js'], bundle: true, format: 'esm', splitting: true, outdir: 'dist', minify: !serve, sourcemap: serve, target: ['chrome100', 'safari15'], logLevel: 'info' };
cpSync('src/index.html', 'dist/index.html'); cpSync('src/style.css', 'dist/style.css'); cpSync('public', 'dist', { recursive: true });

const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
function writeSw() {
  const files = walk('dist').map(p => p.replace(/^dist\//, '')).filter(f => f !== 'sw.js' && !f.endsWith('.map'));
  const hash = createHash('md5').update(files.map(f => readFileSync('dist/' + f)).join('')).digest('hex').slice(0, 10);
  writeFileSync('dist/sw.js', `const V='aura-${hash}';const FILES=${JSON.stringify(['./', ...files])};
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);if(u.origin!==location.origin)return;
e.respondWith(caches.match(r,{ignoreSearch:true}).then(m=>m||fetch(r).catch(()=>r.mode==='navigate'?caches.match('./'):Response.error())))});
`);
}
if (serve) {
  const ctx = await context({ ...opts, plugins: [{ name: 'sw', setup(b) { b.onEnd(writeSw); } }] });
  await ctx.watch(); const { port } = await ctx.serve({ servedir: 'dist', port: 8080 }); console.log('http://localhost:' + port);
} else { await build(opts); writeSw(); console.log('built dist/'); }
