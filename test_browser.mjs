// Test der ganzen Seite in einem unsichtbaren Chrome mit kuenstlicher Kamera.
//   node test_browser.mjs film <ordner>     Bilder rendern: die virtuelle Hand macht hautfarben Gesten vor
//   node test_browser.mjs mensch <ordner> [links]   Film einer weichen Menschenhand (test_menschenhand.html)
//   node test_browser.mjs punkte <ordner> <aus.json>    die 21 Punkte je Bild mit dem echten Paket erkennen (Vorlage fuer test_kamera.mjs)
//   SEITE=<ordner> davor: ausgeliefert wie auf GitHub Pages, ueber die Startseite
//   ADRESSE=https://... davor: die echte Webseite pruefen (muss mit / enden)
//   STRENG=1 davor: mit den strengen Regeln einer Claude-Seite (nur eigene Dateien, kein eval)
//   node test_browser.mjs fehler                 Kamera verboten / keine da / abgebrochen / ohne Grafikchip
//   node test_browser.mjs greifen <ordner>       Dinge antippen, halten, loslassen: Bilder und Pruefung (BREITE=320 HOEHE=640 davor: anderer Bildschirm)
//   node test_browser.mjs kamera <hand.mjpeg> <bild.png>   Seite oeffnen, Kamera starten, mitschreiben
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawn } from 'node:child_process';
const HIER = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(?=[A-Z]:)/i, '')).replaceAll('%20', ' ');
// eigener Pfad: Umgebungsvariable CHROME setzen (chrome-headless-shell)
const CHROME = process.env.CHROME || path.join(HIER, '../../../Remotion/mein-video/node_modules/.remotion/chrome-headless-shell/win64/chrome-headless-shell-win64/chrome-headless-shell.exe');
const ART = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm' }, [, , was, ziel, png] = process.argv;
const server = http.createServer((q, a) => { const p = process.env.SEITE ? path.join(process.env.SEITE, q.url.split('?')[0].replace(/^\/virtuelle-hand/, '').replace(/\/$/, '/index.html')) : q.url.startsWith('/film/') ? path.join(ziel, q.url.slice(6)) : q.url.startsWith('/test_') ? q.url.slice(1) : path.join('web', q.url === '/' || q.url.startsWith('/?') ? 'index.html' : decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(p)) { a.writeHead(404); return a.end(); } a.writeHead(200, { 'Content-Type': ART[path.extname(p)] || 'application/octet-stream', ...(process.env.STRENG && { 'Content-Security-Policy': "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src data: blob:; media-src data: blob:; connect-src 'self'; worker-src 'self' blob:" }) }); fs.createReadStream(p).pipe(a); });
await new Promise(r => server.listen(0, '127.0.0.1', r)); const URL0 = process.env.ADRESSE || `http://localhost:${server.address().port}/` + (process.env.SEITE ? 'virtuelle-hand/' : '');
const profil = fs.mkdtempSync(path.join(os.tmpdir(), 'handtest-'));
const c = spawn(CHROME, ['--remote-debugging-port=0', '--user-data-dir=' + profil, '--no-first-run', '--hide-scrollbars', '--ignore-gpu-blocklist', '--enable-gpu', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(was === 'kamera' ? ['--use-file-for-fake-video-capture=' + ziel] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const ws0 = await new Promise((r, x) => { let t = ''; c.stderr.on('data', d => { t += d; const m = t.match(/ws:\/\/\S+/); if (m) r(m[0]); }); setTimeout(() => x(new Error('Chrome startet nicht ' + t)), 15000); });
const ws = new WebSocket(ws0); await new Promise(r => { ws.onopen = r; }); let nr = 0; const offen = new Map(), netz = [], konsole = [];
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { const [r, x] = offen.get(d.id); offen.delete(d.id); d.error ? x(new Error(d.error.message)) : r(d.result); } else if (d.method === 'Network.requestWillBeSent') netz.push(d.params.request.url); else if (d.method === 'Runtime.consoleAPICalled') konsole.push(d.params.type + ' ' + d.params.args.map(a => a.value ?? a.description).join(' ')); else if (d.method === 'Runtime.exceptionThrown') konsole.push('AUSNAHME ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text)); };
let sitz; const cdp = (method, params = {}) => new Promise((r, x) => { offen.set(++nr, [r, x]); ws.send(JSON.stringify({ id: nr, method, params, ...(sitz && { sessionId: sitz }) })); });
const js = async t => { const r = await cdp('Runtime.evaluate', { expression: `(async()=>{${t}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const warte = s => new Promise(r => setTimeout(r, s * 1000)), bis = async (t, s) => { for (let i = 0; i < s * 5; i++) { if (await js('return ' + t)) return true; await warte(0.2); } return false; };
const foto = async f => fs.writeFileSync(f, Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
try {
  const t = await cdp('Target.createTarget', { url: 'about:blank' }); sitz = (await cdp('Target.attachToTarget', { targetId: t.targetId, flatten: true })).sessionId;
  await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.enable'); await cdp('Emulation.setDeviceMetricsOverride', { width: +process.env.BREITE || 390, height: +process.env.HOEHE || 844, deviceScaleFactor: 1, mobile: !(process.env.BREITE > 800) });
  await cdp('Page.navigate', { url: URL0 + (was === 'film' || was === 'greifen' ? '?still' : was === 'mensch' ? 'test_menschenhand.html' : '') });
  if (was === 'mensch') {
    if (!await bis('!!self.menschenbild', 15)) throw new Error('Shader: ' + konsole.join());
    fs.mkdirSync(ziel, { recursive: true }); let n = 0, von = 'offen'; const marken = [];
    const plan = [['offen', 2.5], ['faust', 2.5], ['offen', 2.5], ['peace', 2.5], ['offen', 2.5], ['ok', 2.5], ['offen', 2.5], ['zeigen', 2.5], ['hoch', 2.5], ['rock', 2.5], ['offen', 2], ['daumenhoch', 2.5]];
    for (const [g, s] of plan) { marken.push([g, +(n / 15).toFixed(2)]); for (let i = 0; i < s * 15; i++, n++) { const u = await js(`return menschenbild('${von}', '${g}', ${Math.min(1, i / 8)}, [${4 * Math.sin(n / 21)}, ${3 * Math.sin(n / 33)}, ${3 * Math.sin(n / 27)}], ${png === 'links'})`); fs.writeFileSync(path.join(ziel, String(n).padStart(4, '0') + '.jpg'), Buffer.from(u.split(',')[1], 'base64')); } von = g; }
    fs.writeFileSync(path.join(ziel, 'marken.json'), JSON.stringify(marken)); console.log(n, 'Bilder', JSON.stringify(marken));
  } else if (!await bis("!!self.HandApp && !document.getElementById('laden')", 40)) throw new Error('Seite wird nicht fertig: ' + await js("return document.body.innerText.slice(0,200)"));
  if (was === 'punkte') {
    const marken = JSON.parse(fs.readFileSync(path.join(ziel, 'marken.json'))), n = fs.readdirSync(ziel).filter(f => f.endsWith('.jpg')).length;
    const L = await js(`const mp = await import('./mp/vision_bundle.mjs'), e = await mp.HandLandmarker.createFromOptions(await mp.FilesetResolver.forVisionTasks('./mp/wasm'), { baseOptions: { modelAssetPath: './mp/hand_landmarker.task', delegate: 'GPU' }, runningMode: 'VIDEO', numHands: 1 }), o = [];
      for (let i = 0; i < ${n}; i++) { const b = new Image(); b.src = '/film/' + String(i).padStart(4, '0') + '.jpg'; await b.decode(); const r = e.detectForVideo(b, 1000 + i * 1000 / 15); o.push(r.worldLandmarks[0] ? r.worldLandmarks[0].map(p => [p.x, p.y, p.z].map(x => +x.toFixed(4))) : null); } return o`);
    fs.writeFileSync(png, JSON.stringify({ fps: 15, marken, bilder: L })); console.log(n, 'Bilder, ohne Hand:', L.filter(x => !x).length);
  } else if (was === 'mensch') { /* fertig */ } else if (was === 'film') {
    fs.mkdirSync(ziel, { recursive: true });
    console.log(await js(`const T = await import('./three.module.js'), A = HandApp, B = A.bild; B.szene.background = new T.Color(0xb9c4c9); B.fein = 1;
      for (const k in B.gruppe) B.gruppe[k].traverse(o => { if (o.material && o.material.vertexColors) { o.material.vertexColors = false; o.material.color = new T.Color(0xd9a07c); o.material.roughness = .75; o.material.needsUpdate = true; } });
      const k = new T.PerspectiveCamera(30, 640 / 480, 20, 6000); k.position.set(18, 560, 900); k.lookAt(18, 560, 0); B.r.setPixelRatio(1); B.r.setSize(640, 480, false);
      B.zeichne = () => {}; self.bildchen = () => { B.r.render(B.szene, k); return B.canvas.toDataURL('image/jpeg', .9); }; self.uhr = 0; return B.r.getContext().getParameter(B.r.getContext().VERSION)`));
    let n = 0; const plan = [['offen', 1.6], ['faust', 2.6], ['offen', 2.4], ['peace', 2.6], ['offen', 2.4], ['ok', 2.6], ['offen', 2.4], ['zeigen', 2.6], ['hoch', 2.6], ['rock', 2.8]], marken = [];
    for (const [g, s] of plan) { marken.push([g, +(n / 15).toFixed(2)]); await js(`document.querySelector('[data-g=${g}]').click()`); for (let i = 0; i < s * 15; i++) { const u = await js('uhr += 1000/15; HandApp.schritt(uhr); return bildchen()'); fs.writeFileSync(path.join(ziel, String(n++).padStart(4, '0') + '.jpg'), Buffer.from(u.split(',')[1], 'base64')); } }
    fs.writeFileSync(path.join(ziel, 'marken.json'), JSON.stringify(marken)); console.log(n, 'Bilder', JSON.stringify(marken));
  } else if (was === 'greifen') {
    fs.mkdirSync(ziel, { recursive: true }); let schlecht = 0; const ok = (n, c, x = '') => { if (!c) schlecht++; console.log((c ? 'ok      ' : 'FEHLER  ') + n + '  ' + x); }, tipp = id => js(`document.querySelector('[data-g="ding-${id}"]').click()`), bild = n => foto(path.join(ziel, n + '.png'));
    await js(`self.uhr = performance.now(); self.A = HandApp; self.art = () => A.hand.griff?.art || ''; self.lauf = (bed, s) => { let n = 0; while (n < s * 60 && !bed()) { uhr += 1000 / 60; A.schritt(uhr); n++; } return n / 60; };
      self.text = () => document.getElementById('titel').textContent + ' | ' + document.getElementById('sagt').textContent; self.knopf = id => document.querySelector('[data-g="ding-' + id + '"]').innerText.trim(); self.hell = () => [...document.querySelectorAll('.an[data-g]')].map(b => b.dataset.g).join();
      self.passt = () => { const r = id => document.getElementById(id).getBoundingClientRect(), a = r('sagt'); return ['titel', 'seite', 'ganz', 'technik', 'bauen', 'stopp', 'funk'].every(id => { const b = r(id); return a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top; }); };`);                  // passt: der Text deckt keinen Knopf zu
    await bis(`[...document.querySelectorAll('#feste img, #dinge img')].length === 14 && [...document.querySelectorAll('#feste img, #dinge img')].every(i => i.src.length > 3000)`, 20); await js("A.zeige('gesten'); lauf(() => false, 0.1)"); await bild('0_start');
    for (const id of ['ball', 'flasche', 'becher', 'stift', 'ei', 'apfel']) {
      await tipp(id); if (id === 'ball') { await js("lauf(() => A.hand.griff?.da > 0.45, 9)"); await bild('1_ball_kommt'); } const s = await js("return lauf(() => art() === 'haelt', 12)"); await js('lauf(() => false, 0.05)'); await bild('2_' + id);
      const [t, k, h] = await js(`return [text(), knopf('${id}'), hell()]`); ok(id + ' gehalten nach ' + s.toFixed(1) + ' s', k === 'Loslassen' && h === 'ding-' + id && /Hält/.test(t) && await js('return passt()'), t);
    }
    await tipp('apfel'); await js("lauf(() => A.hand.griff?.art === 'geht' && A.hand.griff.da < 0.6, 5)"); await bild('3_apfel_geht'); await js('lauf(() => !A.hand.phasen.length && !A.hand.bahn, 5)'); ok('noch einmal tippen laesst los', await js("return !A.hand.griff && knopf('apfel') === 'Apfel' && hell() === ''"), await js('return text()'));
    await js("A.versteh('Nimm den Ball'); lauf(() => art() === 'haelt', 12)"); ok('Sprache: nimm den Ball', await js("return A.hand.griff?.id === 'ball'")); await js("A.versteh('Hand drehen'); lauf(() => Math.abs(A.hand.v.dreh) > 1, 1); lauf(() => Math.abs(A.hand.v.dreh) < 0.01, 5)"); ok('Arm dreht, Ball bleibt', await js("return art() === 'haelt' && Math.abs(A.hand.q.dreh) > 20"), await js("return A.hand.q.dreh.toFixed(0) + '° ' + text()")); await bild('4_gedreht');
    await js("document.getElementById('stopp').click(); lauf(() => false, 0.2)"); ok('Stopp haelt den Ball fest', await js("return art() === 'haelt' && knopf('ball') === 'Loslassen' && hell() === 'ding-ball'"), await js('return text()'));
    await js("A.zeige('regler'); const e = document.getElementById('r_Zeige_g'); e.value = 10; e.oninput(); lauf(() => art() === 'faellt' && A.hand.griff.da < 0.5, 2)"); await bild('5_faellt'); await js('lauf(() => false, 1)'); ok('Finger-Regler: Ball faellt', await js("return !A.hand.griff && Math.abs(A.hand.q.Zeige_g - 10) < 0.5 && knopf('ball') === 'Ball'"), await js('return text()'));
    await js("A.versteh('Loslassen')"); ok('nichts in der Hand', /nichts/.test(await js('return text()')), await js('return text()'));
    // echte Hand (nur die Bedienung, den Funk prueft test_funk.mjs)
    await js("A.zeige('gesten'); const f = A.funk; f.zustand = 'an'; f.info = { motoren: 24 }; f.takt = f.los = f.stopp = () => {}; document.querySelector('[data-g=\"ding-flasche\"]').click(); lauf(() => art() === 'bereit', 12); lauf(() => false, 3)"); await bild('6_bereit'); ok('echte Hand wartet', await js("return art() === 'bereit' && knopf('flasche') === 'Zugreifen' && passt()"), await js('return text()'));
    await tipp('flasche'); await js("lauf(() => art() === 'haelt', 5); lauf(() => false, 46)"); ok('nach 45 s Warnung', /gleich los/.test(await js('return text()')) && await js('return passt()'), await js('return text()')); await bild('7_warnung'); await js("lauf(() => !A.hand.griff, 12)"); ok('nach 55 s losgelassen', await js("return !A.hand.griff && knopf('flasche') === 'Flasche'"), await js('return text()'));
    console.log(schlecht ? schlecht + ' FEHLER' : 'ALLES OK');
  } else if (was === 'fehler') {
    const stand = "return document.getElementById('kamstart').textContent + ' | ' + document.getElementById('kamtext').textContent + ' | Bild ' + (document.getElementById('video').hidden ? 'zu' : 'offen')", an = "document.getElementById('kamstart').click()";
    await js("HandApp.zeige('kamera'); self.echt = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)");
    for (const n of ['NotAllowedError', 'NotFoundError', 'NotReadableError']) { await js(`navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('x', '${n}'); }; ${an}`); await warte(0.3); console.log(n, '->', await js(stand)); }
    await js(`navigator.mediaDevices.getUserMedia = echt; ${an}`); await warte(0.25); console.log('laedt ->', await js(stand)); await js(an); await warte(4); console.log('abgebrochen ->', await js(stand), await js("return 'Kamera an: ' + !!HandApp.kamera()"));
    await js(`${an}`); console.log('danach neu:', await bis('!!HandApp.kamera()', 20), await js(stand)); await js("HandApp.zeige('gesten'); document.querySelector('[data-g=faust]').click()"); await warte(0.5); console.log('Geste gedrueckt ->', await js(stand), await js("return 'Kamera an: ' + !!HandApp.kamera()"));
    const neu = async () => { await cdp('Page.reload'); await warte(1); await bis("!!self.HandApp && !document.getElementById('laden')", 40); };
    await neu(); await js("let zu = true; const e0 = console.error; console.error = (...a) => { if (/StartGraph|kGpuService/.test(a.join())) zu = false; }; for (const K of [HTMLCanvasElement, OffscreenCanvas]) { const g = K.prototype.getContext; K.prototype.getContext = function (a, ...b) { return zu && /webgl/.test(a) ? null : g.call(this, a, ...b); }; } HandApp.zeige('kamera'); document.getElementById('kamstart').click()");
    console.log('Grafikchip will nicht, dann ohne:', await bis('!!HandApp.kamera()', 25)); await warte(4); console.log(await js(stand), await js("return 'Bilder ' + HandApp.kamera()?.bilder"));
    await neu(); await js("const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (a, ...b) { return /webgl/.test(a) ? null : g.call(this, a, ...b); }; if (self.OffscreenCanvas) { const h = OffscreenCanvas.prototype.getContext; OffscreenCanvas.prototype.getContext = function (a, ...b) { return /webgl/.test(a) ? null : h.call(this, a, ...b); }; } HandApp.zeige('kamera'); document.getElementById('kamstart').click()");
    const ok = await bis('!!HandApp.kamera()', 25); await warte(3); console.log('ohne Grafikchip:', ok, await js(stand), await js("return 'Bilder ' + HandApp.kamera()?.bilder"));
  } else {
    await js("const g = self.fetch; self.versuche = 0; self.fetch = (u, o) => { if (/googleapis/.test(String(u?.url ?? u))) versuche++; return g(u, o); }");
    await js(`HandApp.zeige('kamera'); document.getElementById('links').checked = ${process.argv[5] === 'links'}; document.getElementById('kamstart').click()`); const t0 = Date.now();
    const an = await bis('!!HandApp.kamera()', 40); console.log('Kamera an:', an, ((Date.now() - t0) / 1000).toFixed(1) + ' s', await js("return document.getElementById('kamtext').textContent"));
    if (an) {
      const spur = await js(`const o = [], a = performance.now(); let n0 = HandApp.kamera().bilder; while (performance.now() - a < 29000) { await new Promise(r => setTimeout(r, 300)); const h = HandApp.hand, k = HandApp.kamera(); if (!k) break; o.push([+document.getElementById('film').currentTime.toFixed(1), k.da ? k.ruhig.art : '-', ['Zeige','Mittel','Ring','Klein'].map(f => Math.round(h.q[f + '_g']) + '/' + Math.round(h.q[f + '_v'])).join(' '), Math.round(h.q.D_sw)].join(' ')); } o.push('Bilder je s ' + ((HandApp.kamera()?.bilder - n0) / 29).toFixed(1)); return o`);
      console.log(spur.join('\n')); await foto(png); fs.writeFileSync(png + '.json', JSON.stringify(spur));
      if (process.env.LANGE) { await warte(40); console.log('Meldeversuche des Pakets nach', Math.round((Date.now() - t0) / 1000), 's:', await js('return versuche')); }
      await js("document.getElementById('stopp').click()"); console.log('nach Stopp:', await js("return JSON.stringify([!!HandApp.kamera(), document.getElementById('film').srcObject === null, document.getElementById('kamstart').textContent, document.getElementById('titel').textContent])"));
      await warte(1);
      console.log('Google-Sperre:', await js("const r = await fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST', body: 'x' }); return r.status + ' ' + (await r.text()).length"));
    } else await foto(png);
  }
  console.log('fremde Adressen:', [...new Set(netz.filter(u => /^https?:/.test(u) && !u.startsWith(URL0)).map(u => new URL(u).host))].join(', ') || 'keine'); console.log('Konsole:', konsole.slice(0, 8).join(' || ') || 'leer');
} finally { ws.close(); c.kill(); server.close(); }
process.exit(0);
