// Sucht fuer jede Geste mit angelegtem Daumen und fuer jeden Griff einen sauberen, kurzen Weg (Daumen-Ruhe -> Ziel, Finger schon in Stellung).
// node suche_wege.mjs <geste oder griff>  -> eine Zeile JSON;   node suche_wege.mjs alle <datei...>  -> web/wege.js (was nicht dabei ist, bleibt wie es war)
import fs from 'node:fs';
import { Hand, GESTEN, GRIFFE, zahl } from './web/kern.js';
import { FERTIGE_WEGE } from './web/wege.js';
const K = ['D_sw', 'D_ro', 'D_s', 'D_g', 'D_v'], W = [-11.6, -19.8, 0, 0, 0], [, , was, ...rest] = process.argv;
if (was === 'alle') {
  const neu = rest.map(f => JSON.parse(fs.readFileSync(f, 'utf8'))), L = [...FERTIGE_WEGE.map(w => neu.find(n => n.id === w.id) ?? w), ...neu.filter(n => !FERTIGE_WEGE.some(w => w.id === n.id))];
  fs.writeFileSync('web/wege.js', '// Erzeugt von suche_wege.mjs: Daumen-Wege (schwenken, rollen, seitlich, unten beugen, Spitze beugen in Grad)\nexport const FERTIGE_WEGE = [\n' + L.map(w => '  ' + JSON.stringify(w)).join(',\n') + ',\n];\n');
  console.log(L.map(w => w.id + ' ' + w.sek + ' s, ' + w.p.length + ' Punkte, Luft ' + w.luft).join('\n'));
} else {
  const d = JSON.parse(fs.readFileSync('web/hand_daten.json', 'utf8')), b = fs.readFileSync('web/hand_netze.bin');
  const h = new Hand(d, b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), z = was.startsWith('zahl') ? zahl(+was[4]) : GESTEN[was]?.ziel ?? GRIFFE[was].vor;
  h.setzeStellung({ ...z, danach: undefined }, true); const ziel = K.map(k => h.q[k]); K.forEach((k, i) => { h.q[k] = W[i]; });
  const v = K.map(k => 300 / Math.max(.25, h.grad_je[k])), T = w => w.slice(1).reduce((t, x, i) => t + Math.max(...x.map((y, j) => Math.abs(y - w[i][j]) / v[j])), 0);
  // 1 Flutung auf dem Raster vom Ziel zur Ruhe, 2 viele Male zufaellig kuerzen, den schnellsten Weg behalten
  const N = [11, 21, 5, 6, 6], gr = K.map(k => [h.bew[k].von, h.bew[k].bis]), D = new Set(['D']), LUFT = Math.min(0.3, (() => { const q = { ...h.q }; K.forEach((k, j) => { q[k] = ziel[j]; }); return h.engste(q, D).d - 0.02; })());
  const x = c => c.map((n, j) => gr[j][0] + (gr[j][1] - gr[j][0]) * n / (N[j] - 1)), nah = p => p.map((w, j) => Math.round((w - gr[j][0]) / (gr[j][1] - gr[j][0]) * (N[j] - 1)));
  const ende = nah(W), weit = c => c.reduce((s, n, j) => s + Math.abs(n - ende[j]) * [1, 1, .5, .5, .5][j], 0), da = new Set(), Q = [];
  for (let m = 0; m < 243; m++) {                                                    // Rasterpunkte rund ums Ziel, die sauber erreichbar sind
    const c = nah(ziel).map((n, j) => n + Math.floor(m / 3 ** j) % 3 - 1);
    if (c.every((n, j) => n >= 0 && n < N[j]) && h._strecke(ziel, x(c), LUFT)) { da.add(c.join()); Q.push([weit(c), c, null]); }
  }
  let roh = null; const t0 = Date.now(), anfang = Q.length;
  while (Q.length && Date.now() - t0 < 25000 && !roh) {
    let m = 0; for (let i = 1; i < Q.length; i++) if (Q[i][0] < Q[m][0]) m = i;
    const c = Q.splice(m, 1)[0];
    if (c[0] <= 1.5 && h._strecke(x(c[1]), W, LUFT)) { roh = [W]; for (let k = c; k; k = k[2]) roh.push(x(k[1])); roh.push(ziel); break; }
    for (let j = 0; j < 5; j++) for (const s of [-1, 1]) { const e = [...c[1]]; e[j] += s; if (e[j] < 0 || e[j] >= N[j] || da.has(e.join())) continue; if (h._strecke(x(c[1]), x(e), LUFT)) { da.add(e.join()); Q.push([weit(e), e, c]); } }
  }
  if (!roh) { console.error(was + ': kein Weg, Anfang ' + anfang + ', Knoten ' + da.size + ', Luft ' + LUFT); process.exit(1); }
  let best = roh; const t1 = Date.now(); let r = 5; const zufall = () => { r = (r + 0x6D2B79F5) | 0; let t = Math.imul(r ^ (r >>> 15), 1 | r); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  while (Date.now() - t1 < 22000) { const w = h.kuerze([...roh], LUFT, zufall, 150); for (let i = 1; i < w.length; i++) if (Math.max(...w[i].map((y, j) => Math.abs(y - w[i - 1][j]))) > 30) w.splice(i, 0, w[i].map((y, j) => (y + w[i - 1][j]) / 2)); h.kuerze(w, LUFT, zufall, 150); if (T(w) < T(best)) best = w; }
  let luft = 99;
  for (let i = 1; i < best.length; i++) for (let u = 0; u <= 20; u++) { const q = { ...h.q }; K.forEach((k, j) => { q[k] = best[i - 1][j] + (best[i][j] - best[i - 1][j]) * u / 20; }); luft = Math.min(luft, h.engste(q, new Set(['D'])).d); }
  console.log(JSON.stringify({ id: was, sek: +T(best).toFixed(2), luft: +luft.toFixed(2), p: best.map((x, i) => i ? x.map(y => +y.toFixed(1)) : W) }));
}
