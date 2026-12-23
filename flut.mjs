// Flutung: Welche Daumen-Stellungen sind von der Ruhe-Stellung aus ohne Stoss erreichbar?  node flut.mjs <name> '<json finger>' [sek]
import fs from 'node:fs';
import { Hand, GESTEN } from './web/kern.js';
const d = JSON.parse(fs.readFileSync('web/hand_daten.json', 'utf8')), b = fs.readFileSync('web/hand_netze.bin');
const K = ['D_sw', 'D_ro', 'D_s', 'D_g', 'D_v'], [, , name, js, sek = 50] = process.argv, D = new Set(['D']);
const h = new Hand(d, b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); h.setzeStellung({ ...GESTEN.faust.ziel, ...JSON.parse(js) }, true);
const Z = [46.4, -68.9, -20, 1, 59.2], N = [11, 21, 5, 6, 6], gr = K.map(k => [h.bew[k].von, h.bew[k].bis]);
const x = c => c.map((n, j) => gr[j][0] + (gr[j][1] - gr[j][0]) * n / (N[j] - 1)), idx = c => c.reduce((s, n, j) => s * N[j] + n, 0);
const nah = p => p.map((w, j) => Math.max(0, Math.min(N[j] - 1, Math.round((w - gr[j][0]) / (gr[j][1] - gr[j][0]) * (N[j] - 1)))));
const frei = p => { const q = { ...h.q }; K.forEach((k, j) => { q[k] = p[j]; }); const e = h.engste(q, D, 0); if (e.d < 0) { const n = e.paar.a + '-' + e.paar.b; wer[n] = (wer[n] || 0) + 1; } return e.d >= 0; };
const wer = {}, st = new Int8Array(N.reduce((a, b) => a * b)), t0 = Date.now();
// vom Ziel aus, zuerst Knoten, die der Ruhe naeher sind
const R = [-11.6, -19.8, 0, 0, 0], start = nah(Z), ende = nah(R), weit = c => c.reduce((s, n, j) => s + Math.abs(n - ende[j]) * [1, 1, .5, .5, .5][j], 0);
const Q = [[weit(start), start, null]]; st[idx(start)] = 1; let best = Q[0], n = 0, da = null;
while (Q.length && Date.now() - t0 < sek * 1000) {
  let m = 0; for (let i = 1; i < Q.length; i++) if (Q[i][0] < Q[m][0]) m = i;
  const c = Q.splice(m, 1)[0]; n++; if (c[0] < best[0]) best = c; if (c[0] === 0) { da = c; break; }
  for (let j = 0; j < 5; j++) for (const s of [-1, 1]) {
    const e = [...c[1]]; e[j] += s; if (e[j] < 0 || e[j] >= N[j] || st[idx(e)]) continue;
    const a = x(c[1]), z = x(e); let ok = true;
    for (const u of [1, .5, .25, .75]) if (!frei(a.map((w, i) => w + (z[i] - w) * u))) { ok = false; break; }
    if (ok) { st[idx(e)] = 1; Q.push([weit(e), e, c]); }
  }
}
const kette = []; for (let k = da || best; k; k = k[2]) kette.push(x(k[1]).map(Math.round));
console.log(name, da ? 'WEG GEFUNDEN' : Q.length ? 'Zeit um' : 'KEIN WEG', n + ' Knoten', ((Date.now() - t0) / 1000).toFixed(0) + ' s', da ? JSON.stringify(kette) : 'am naechsten ' + JSON.stringify(kette[0]) + ' ' + JSON.stringify(Object.entries(wer).sort((a, b) => b[1] - a[1]).slice(0, 5)));
