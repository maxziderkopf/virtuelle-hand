// Zeichnet die App-Symbole (web/bilder/symbol-*.png) aus der 3D-Hand.   Aufruf: node symbol.mjs [geste]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const HIER = path.dirname(fileURLToPath(import.meta.url)), geste = process.argv[2] || 'offen';
const CHROME = process.env.CHROME || path.join(HIER, '../../../Remotion/mein-video/node_modules/.remotion/chrome-headless-shell/win64/chrome-headless-shell-win64/chrome-headless-shell.exe');
const ART = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((q, a) => { const u = q.url.split('?')[0], p = path.join(HIER, 'web', u === '/' ? 'index.html' : u); if (!fs.existsSync(p)) { a.writeHead(404); return a.end(); } a.writeHead(200, { 'content-type': ART[path.extname(p)] || 'application/octet-stream' }); a.end(fs.readFileSync(p)); });
await new Promise(r => server.listen(0, '127.0.0.1', r)); const profil = fs.mkdtempSync(path.join(os.tmpdir(), 'handsymbol-'));
const c = spawn(CHROME, ['--remote-debugging-port=0', '--user-data-dir=' + profil, '--ignore-gpu-blocklist', '--enable-gpu', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
try {
  const ws = new WebSocket(await new Promise((r, x) => { let t = ''; c.stderr.on('data', d => { t += d; const m = t.match(/ws:\/\/\S+/); if (m) r(m[0]); }); setTimeout(() => x(new Error(t)), 15000); })); await new Promise(r => { ws.onopen = r; });
  let nr = 0, sitz; const offen = new Map(); ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { const [r, x] = offen.get(d.id); d.error ? x(new Error(d.error.message)) : r(d.result); } };
  const cdp = (method, params = {}) => new Promise((r, x) => { offen.set(++nr, [r, x]); ws.send(JSON.stringify({ id: nr, method, params, ...(sitz && { sessionId: sitz }) })); });
  const js = async t => { const r = await cdp('Runtime.evaluate', { expression: `(async()=>{${t}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  sitz = (await cdp('Target.attachToTarget', { targetId: (await cdp('Target.createTarget', { url: `http://localhost:${server.address().port}/?still` })).targetId, flatten: true })).sessionId;
  for (let i = 0; i < 100 && !await js("return !!self.HandApp && !document.getElementById('laden')"); i++) await new Promise(r => setTimeout(r, 200));
  const bilder = await js(`const { hand, bild, schritt } = HandApp; document.querySelector('[data-g=${geste}]').click(); let t = 0; for (let i = 0; i < 400; i++) schritt(t += 16);
    const b = new Image(); b.src = bild.miniatur(hand.lagen(), 1024); await b.decode();
    const p = document.createElement('canvas'); p.width = p.height = 1024; const g = p.getContext('2d'); g.drawImage(b, 0, 0); const d = g.getImageData(0, 0, 1024, 1024).data; let l = 1024, r = 0, o = 1024, u = 0; for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) if (d[(y * 1024 + x) * 4 + 3] > 40) { l = Math.min(l, x); r = Math.max(r, x); o = Math.min(o, y); u = Math.max(u, y); }
    const zeichne = (px, hoehe, ecke) => { const c = document.createElement('canvas'); c.width = c.height = px; const k = c.getContext('2d'); k.imageSmoothingQuality = 'high'; k.beginPath(); k.roundRect(0, 0, px, px, px * ecke); k.clip();
      const v = k.createRadialGradient(px * .5, px * .42, 0, px * .5, px * .42, px * .75); v.addColorStop(0, '#3aa0b4'); v.addColorStop(.55, '#176477'); v.addColorStop(1, '#0b3c49'); k.fillStyle = v; k.fillRect(0, 0, px, px);
      const w = r - l, h = u - o - 62, f = px * hoehe / h; k.shadowColor = '#04202899'; k.shadowBlur = px * .04; k.shadowOffsetY = px * .015; k.drawImage(b, l, o, w, h, (px - w * f) / 2, px - h * f, w * f, h * f); return c.toDataURL('image/png').split(',')[1]; };
    return { 'symbol-192': zeichne(192, .92, .22), 'symbol-512': zeichne(512, .92, .22), 'symbol-rund-512': zeichne(512, .84, 0), ausschnitt: [l, o, r, u].join() }`);
  console.log(bilder.ausschnitt); delete bilder.ausschnitt; for (const n in bilder) fs.writeFileSync(path.join(HIER, 'web/bilder', n + '.png'), Buffer.from(bilder[n], 'base64'));
} finally { c.kill(); server.close(); setTimeout(() => { try { fs.rmSync(profil, { recursive: true, force: true }); } catch { /* egal */ } process.exit(); }, 500); }
