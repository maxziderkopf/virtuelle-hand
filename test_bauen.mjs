// Prueft web/bauen.html in einem unsichtbaren Chrome.
//   node test_bauen.mjs blicke                 sucht je Schritt den besten Blick -> zusammenbau/blicke.json (danach python zusammenbau/daten.py)
//   node test_bauen.mjs bilder <ordner> 1,2,5 [breite] [hoehe] [anteil]   Bilder der Schritte (anteil 0..1 = Stand der Bewegung)
//   node test_bauen.mjs offline                Seite einmal laden, Netz abschalten, Bau-Seite muss trotzdem starten (braucht ADRESSE)
//   node test_bauen.mjs test                   Bedienung durchspielen      ADRESSE=https://... davor: die echte Webseite
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawn } from 'node:child_process';
const HIER = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(?=[A-Z]:)/i, '')).replaceAll('%20', ' ');
const CHROME = process.env.CHROME || path.join(HIER, '../../../Remotion/mein-video/node_modules/.remotion/chrome-headless-shell/win64/chrome-headless-shell-win64/chrome-headless-shell.exe');
const ART = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' }, [, , was, ordner, nummern, breite = 390, hoehe = 844, anteil = 1] = process.argv;
const server = http.createServer((q, a) => { const p = path.join(HIER, 'web', q.url.split('?')[0].replace(/\/$/, '/index.html')); fs.readFile(p, (e, d) => { a.writeHead(e ? 404 : 200, { 'content-type': ART[path.extname(p)] || 'application/octet-stream' }); a.end(e ? '' : d); }); });
await new Promise(r => server.listen(0, '127.0.0.1', r)); const URL0 = process.env.ADRESSE || `http://localhost:${server.address().port}/`;
const profil = fs.mkdtempSync(path.join(os.tmpdir(), 'bautest-'));
const c = spawn(CHROME, ['--remote-debugging-port=0', '--user-data-dir=' + profil, '--no-first-run', '--hide-scrollbars', '--ignore-gpu-blocklist', '--enable-gpu', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const ws0 = await new Promise((r, x) => { let t = ''; c.stderr.on('data', d => { t += d; const m = t.match(/ws:\/\/\S+/); if (m) r(m[0]); }); setTimeout(() => x(new Error('Chrome startet nicht ' + t)), 15000); });
const ws = new WebSocket(ws0); await new Promise(r => { ws.onopen = r; }); let nr = 0, sitz; const offen = new Map(), konsole = [];
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { const [r, x] = offen.get(d.id); offen.delete(d.id); d.error ? x(new Error(d.error.message)) : r(d.result); } else if (d.method === 'Runtime.exceptionThrown') konsole.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text); else if (d.method === 'Runtime.consoleAPICalled' && /error|warn/.test(d.params.type)) konsole.push(d.params.args.map(a => a.value ?? a.description).join(' ')); };
const cdp = (method, params = {}) => new Promise((r, x) => { offen.set(++nr, [r, x]); ws.send(JSON.stringify({ id: nr, method, params, ...(sitz && { sessionId: sitz }) })); });
const js = async t => { const r = await cdp('Runtime.evaluate', { expression: `(async()=>{${t}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
const warte = s => new Promise(r => setTimeout(r, s * 1000)), bis = async (t, s) => { for (let i = 0; i < s * 5; i++) { if (await js('return ' + t)) return true; await warte(.2); } return false; };
const foto = async f => fs.writeFileSync(f, Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
const masse = (w, h) => cdp('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: +w < 800 });
let schlecht = 0; const soll = (t, ok, mehr = '') => { console.log(ok ? '  ok     ' : '  FEHLER ', t, mehr); if (!ok) schlecht++; };
const auf = async frage => { await cdp('Page.navigate', { url: URL0 + 'bauen.html' + (frage ?? '') }); await warte(.4); if (!await bis("!!self.bau && !document.getElementById('laden')", process.env.ADRESSE ? 60 : 20)) throw new Error('Seite wird nicht fertig: ' + await js('return document.body.innerText.slice(0,300)') + konsole.join('\n')); };
try {
  const t = await cdp('Target.createTarget', { url: 'about:blank' }); sitz = (await cdp('Target.attachToTarget', { targetId: t.targetId, flatten: true })).sessionId;
  await cdp('Page.enable'); await cdp('Runtime.enable'); await masse(breite, hoehe); if (process.env.DUNKEL) await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await auf('?schritt=1');
  if (was === 'blicke') {
    await masse(400, 800);
    const teil = async (von, bisN) => js(`const { D, buehne: B, zeige, T } = bau, W = 150, ziel = new T.WebGLRenderTarget(W, W), px = new Uint8Array(W * W * 4), aus = {}; B.bild = () => {};
      const b = f => new T.MeshBasicMaterial({ color: f, side: T.DoubleSide }), rot = b(0xff0000), gruen = b(0x00ff00), schwarz = b(0), k = new T.PerspectiveCamera(26, 1, 5, 6000);
      const zaehl = () => { B.r.setRenderTarget(ziel); B.r.setClearColor(0, 1); B.r.clear(); B.r.render(B.szene, k); B.r.readRenderTargetPixels(ziel, 0, 0, W, W, px); let r = 0, g = 0; for (let i = 0; i < px.length; i += 4) { if (px[i] > 100) r++; if (px[i + 1] > 100) g++; } return [r, g]; };
      const R = []; for (const h of [-55, -25, 0, 20, 45, 70]) for (let a = 0; a < 360; a += 30) { const y = h * Math.PI / 180, x = a * Math.PI / 180; R.push([Math.cos(y) * Math.sin(x), Math.sin(y), Math.cos(y) * Math.cos(x)]); }
      const lieb = new T.Vector3(.45, .35, 1).normalize();
      for (let n = ${von}; n < Math.min(${bisN}, D.schritte.length); n++) {
        zeige(n, true); B.lauf = null; B.mitGlas(false); const neuIds = new Set(B.neue.keys()); B.linien.visible = B.ringe.visible = false;
        const kontext = []; for (const [i, o] of B.teile) if (o.visible) { const da = neuIds.has(i); o.material = da ? rot : schwarz; if (!da) kontext.push(o); }
        for (const [a, c] of B.eisen) { a.material = schwarz; c.material = gruen; if (a.count) kontext.push(a); } for (const o of B.seil.values()) if (o.visible) { const da = B.zug.includes(o); o.m0 = o.material; o.material = da ? rot : schwarz; if (!da) kontext.push(o); }
        const kugel = B.kugel(true), weit = Math.max(48, kugel.radius * 1.12) / Math.sin(13 * Math.PI / 180), werte = [];
        for (const r of R) { const d = new T.Vector3(...r); k.position.copy(kugel.center).addScaledVector(d, weit); k.up.set(0, 1, 0); k.lookAt(kugel.center); const w = []; for (const z of [.12, .5, 1]) { B.setze(Math.max(1, B.anz) * z); w.push(zaehl()); } werte.push([r, w, d.dot(lieb)]); }
        const mx = [0, 1, 2].map(z => [0, 1].map(c => Math.max(1, ...werte.map(v => v[1][z][c])))); let best = null;
        for (const [r, w, l] of werte) { let p = 0, q = 0; [.5, .8, 1].forEach((g, z) => [0, 1].forEach(c => { if (mx[z][c] > 8) { p += g * w[z][c] / mx[z][c]; q += g; } })); const s = p / Math.max(.1, q) + .16 * l; if (!best || s > best[0]) best = [s, r]; }
        k.position.copy(kugel.center).addScaledVector(new T.Vector3(...best[1]), weit); k.lookAt(kugel.center); B.setze(Math.max(1, B.anz)); const mit = zaehl(); for (const o of kontext) o.visible = false; const ohne = zaehl(); for (const o of kontext) o.visible = true;
        for (const o of B.seil.values()) if (o.m0) { o.material = o.m0; delete o.m0; } const teil = ohne[1] > 8 && mit[1] / ohne[1] < .3 || ohne[0] > 8 && mit[0] / ohne[0] < .3;
        for (const [a, c] of B.eisen) { a.material = B.ea ??= new T.MeshStandardMaterial({ vertexColors: true }); c.material = a.material; }
        aus[D.schritte[n].titel] = { r: best[1].map(x => +x.toFixed(2)), ...(teil && { x: 1 }) };
      } B.r.setRenderTarget(null); return aus;`);
    const [von, bisN] = (ordner ?? '0-999').split('-').map(Number), a = await teil(von, bisN); fs.writeFileSync(path.join(HIER, 'zusammenbau', `blicke_${von}.json`), JSON.stringify(a)); console.log(Object.keys(a).length, 'Blicke, durchsichtig:', Object.values(a).filter(x => x.x).length);
  } else if (was === 'bilder') {
    fs.mkdirSync(ordner, { recursive: true });
    for (const n of nummern.split(',')) { await js(`bau.zeige(${n - 1}, true); bau.buehne.lauf = null; bau.buehne.setze(Math.max(1, bau.buehne.anz) * ${anteil})`); await warte(.25); await foto(path.join(ordner, `s${String(n).padStart(2, '0')}_${breite}.png`)); }
  } else if (was === 'knopf') {                                                        // Bild vom Verbinden-Knopf und von der Übersicht:  knopf <ordner> x <breite> <hoehe>
    fs.mkdirSync(ordner, { recursive: true }); await js("bau.zeige(bau.D.schritte.findIndex(s => s.app === 'verbinden'), true); document.querySelector('main').scrollTop = 1e4"); await warte(.4); await foto(path.join(ordner, `knopf_${breite}.png`));
    await js("document.getElementById('uebersicht')?.click(); document.getElementById('plan')?.click()"); await warte(.5); await foto(path.join(ordner, `uebersicht_${breite}.png`));
  } else if (was === 'offline') {
    await cdp('Network.enable'); await cdp('Page.navigate', { url: URL0 }); await warte(1); await bis("!!self.HandApp && !!navigator.serviceWorker.controller", 40); await warte(1);
    soll('Vorrat enthält die Bau-Seite', await js("const k = (await caches.keys()).find(x => /^hand-\\d+$/.test(x)), c = await caches.open(k); return k + ' ' + ['bauen.html', 'bauen.js', 'bau_daten.json', 'bau_netze.bin'].filter(x => true).length + ' ' + !!(await c.match('bau_netze.bin'))").then(x => (console.log('         ', x), x.endsWith('true'))));
    await cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 }); await auf('?schritt=59'); soll('startet ohne Internet', (await js("return document.getElementById('titel').textContent")) === 'Motor 06');
    await js("bau.zeige(bau.D.schritte.findIndex(s => s.app === 'verbinden'), true); document.getElementById('inapp').click()"); await warte(1); await bis("!!self.HandApp && !document.getElementById('laden')", 30);
    soll('„Hand verbinden“ geht auch ohne Internet', await js("return !!self.HandApp && !document.getElementById('verbinden').hidden"));
  } else if (was === 'test') {
    const nr_ = t => js(`return bau.D.schritte.findIndex(s => s.titel === '${t}')`), text = id => js(`return document.getElementById('${id}').textContent`), klick = id => js(`document.getElementById('${id}').click()`);
    await js('localStorage.clear()'); await auf();
    soll('Start mit Schritt 1', await text('titel') === 'Muttern in die Bodenplatte', await text('wo'));
    const nz = await js("const u = []; for (let n = 0; n < bau.D.schritte.length; n++) { bau.zeige(n, true); const b = bau.buehne; b.lauf = null; b.setze(99); b.bild(performance.now()); const m = document.querySelector('main'); if (m.scrollWidth > m.clientWidth + 1) u.push(n + 1 + ' zu breit'); if (!document.querySelector('#text li')) u.push(n + 1 + ' ohne Text'); if (!b.r.info.render.triangles) u.push(n + 1 + ' leer'); } return u");
    soll('alle Schritte lassen sich zeigen', !nz.length, nz.join(', '));
    // Am Ende muss jedes Teil genau an seinem Platz sein und jedes Teil einmal neu gewesen sein
    const voll = await js("const D = bau.D, g = new Set(); for (const s of D.schritte) for (const v of s.varianten ?? [s]) for (const z of v.z) for (const i of z.n) g.add(i); return [g.size, D.teile.length, D.gruppen.arm.length]");
    soll('jedes Teil kommt vor', voll[0] === voll[1] && voll[1] === voll[2], voll.join('/'));
    const da = await js("const D = bau.D, f = []; D.schritte.forEach((s, n) => { for (const v of s.varianten ?? [s]) { const da = new Set(D.gruppen[v.bg].slice(0, v.da)); for (const z of v.z) for (const i of z.n) if (da.has(i) && !z.schon) f.push(n + 1); } }); return [...new Set(f)]"); soll('nichts ist zugleich neu und schon da', !da.length, da.join());
    await js('bau.zeige(0, true)'); await klick('weiter'); soll('Fertig, weiter', (await text('titel')) === 'ESP32 einsetzen'); await klick('zurueck'); soll('Zurück', (await text('titel')) === 'Muttern in die Bodenplatte');
    await js(`bau.zeige(${await nr_('Halter und Spanner')}, true); document.querySelectorAll('#nummern button')[6].click()`); soll('Motor 07 wählen', (await text('motor')).includes('07') && (await text('weiter')) === 'Motor 07 fertig', await text('motor')); await klick('weiter'); soll('springt zum ersten offenen Motor', (await text('weiter')) === 'Motor 01 fertig');
    await js(`bau.zeige(${await nr_('ESP32 mit dem Handy verbinden')}, true)`); soll('Knopf zum Verbinden', await js("const a = document.getElementById('inapp'); return !a.hidden && a.offsetHeight > 40 && a.getAttribute('href') === './?tab=verbinden' && document.getElementById('brauchst').hidden"));
    await js(`bau.zeige(${await nr_('Halter und Spanner')}, true)`); soll('Haken an Motor 07', await js("return document.querySelectorAll('#nummern button')[6].className === 'ok'"));
    await klick('uebersicht'); soll('Übersicht', !(await js("return document.getElementById('plan').hidden")), (await text('planstand'))); await js("document.querySelectorAll('#kapitel details')[10].querySelectorAll('button')[2].click()"); soll('Sprung aus der Übersicht', (await text('titel')).startsWith('Motor'), await text('titel'));
    await auf(); soll('Stand gemerkt', (await text('titel')).startsWith('Motor'), await text('titel'));
    const tipp = await js("const b = bau.buehne; b.lauf = null; b.fahrt = null; bau.zeige(bau.D.schritte.findIndex(s => s.titel === 'Ringfinger: Träger'), true); b.lauf = null; b.setze(99); b.bild(performance.now()); const r = b.canvas.getBoundingClientRect(); const o = new Set(); for (let x = .2; x < .85; x += .05) for (let y = .2; y < .85; y += .05) o.add(b.tippe(r.left + r.width * x, r.top + r.height * y)); return [...o]"); soll('Antippen nennt Teile', tipp.filter(Boolean).length > 1, tipp.join(' | '));
    await js(`bau.zeige(${await nr_('ESP32 mit dem Handy verbinden')}, true); document.getElementById('inapp').click()`); await warte(.5); await bis("!!self.HandApp && !document.getElementById('laden')", 30);
    soll('führt in der App zum Verbinden', await js("return !document.getElementById('verbinden').hidden && !location.search && document.getElementById('funkan').textContent === 'Verbinden'")); await js("document.getElementById('bauen').click()"); await warte(.5); await bis("!!self.bau && !document.getElementById('laden')", 30); soll('und zurück zum selben Schritt', (await text('titel')) === 'ESP32 mit dem Handy verbinden', await text('titel'));
    for (const [w, h] of [[320, 568], [360, 740], [768, 1024], [1440, 900], [740, 360]]) { await masse(w, h); await warte(.3); for (const n of [6, 7, 31, 61, 74]) { const f = await js(`bau.zeige(${n - 1}, true); await new Promise(r => setTimeout(r, 60)); const e = [], q = i => document.getElementById(i).getBoundingClientRect(), k = q('kopf'), u = q('knoepfe'), f = q('weiter'); if (k.right > u.left + 1 && k.bottom > u.top) e.push('Titel unter Knöpfen'); if (k.bottom > q('buehne').bottom) e.push('Titel zu hoch'); if (f.bottom > innerHeight + 1 || f.right > innerWidth + 1) e.push('Knopf ausserhalb'); if (document.documentElement.scrollWidth > innerWidth) e.push('quer'); if (!document.getElementById('nochmal').hidden && u.bottom > q('nochmal').top) e.push('Knöpfe überlappen'); if (q('inhalt').height < 90) e.push('Text zu klein ' + q('inhalt').height); return e.join()`); if (f) soll(`${w}x${h} Schritt ${n}`, false, f); } } soll('Bildschirm-Größen durchprobiert', true);
    const last = await js("let m = [0, 0, 0]; const b = bau.buehne; for (let n = 0; n < bau.D.schritte.length; n++) { bau.zeige(n, true); b.lauf = null; b.setze(99); b.bild(performance.now()); const i = b.r.info.render; if (i.triangles > m[0]) m = [i.triangles, i.calls, n + 1]; } return m"); soll('für das Handy leicht genug', last[0] < 1.2e6 && last[1] < 700, `höchstens ${last[0]} Dreiecke in ${last[1]} Paketen (Schritt ${last[2]})`);
    soll('keine Fehler in der Konsole', !konsole.length, konsole.slice(0, 3).join(' | '));
  }
  if (konsole.length && was !== 'test') console.log('Konsole:', konsole.slice(0, 5).join('\n'));
} catch (e) { console.log('FEHLER', e.message, konsole.slice(0, 3)); schlecht++; } finally { ws.close(); c.kill(); server.close(); await warte(.5); try { fs.rmSync(profil, { recursive: true, force: true }); } catch { /* Windows haelt die Datei manchmal noch */ } }
if (was === 'test') console.log(schlecht ? schlecht + ' FEHLER' : 'ALLES OK'); process.exit(schlecht ? 1 : 0);
