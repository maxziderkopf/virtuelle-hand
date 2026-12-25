// Test des Rechenkerns:  node test_kern.mjs
import fs from 'node:fs';
import { Hand, GESTEN, FOLGEN, befehl, FINGER } from './web/kern.js';
const d = JSON.parse(fs.readFileSync('web/hand_daten.json', 'utf8')), b = fs.readFileSync('web/hand_netze.bin');
const puffer = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
let fehler = 0;
const ok = (n, c, t = '') => { if (!c) fehler++; console.log((c ? 'ok      ' : 'FEHLER  ') + n + (t ? '  ' + t : '')); };
const h = new Hand(d, puffer);
// 1 Gelenke gegen die echte Konstruktion
let max = 0;
for (const p of JSON.parse(fs.readFileSync('pruef_posen.json', 'utf8'))) {
  const G = h.lagen(p.q);
  for (const [g, M] of Object.entries(p.G)) for (let i = 0; i < 12; i++) {
    const e = Math.abs(G[g][i] - M[Math.floor(i / 4)][i % 4]); if (e > max) max = e;
  }
}
ok('Gelenke wie in der Konstruktion (40 Zufalls-Stellungen)', max < 0.01, 'groesste Abweichung ' + max.toFixed(5));
// 2 Abstaende in bekannten Stellungen
const eng = z => { const x = new Hand(d, puffer); x.setzeStellung(z, true); return x.engste(x.q, null); };
for (const [n, g] of Object.entries(GESTEN)) { const e = eng(g.ziel); console.log('        ' + n.padEnd(8), 'engste Stelle', (e.d).toFixed(2), 'mm', e.paar.a, e.paar.b); }
// 3 Gesten laufen durch
const spur = [];
const lauf = (x, sek = 12) => { let t = 0, m = 1e9, i = 0; while (t < sek) { const vor = x.schritt(0.02); t += 0.02; if (i++ % 5 === 0) spur.push({ ...x.q }); const e = x.engste(x.q, null).d; if (e < m) m = e; if (!vor && !x.phasen.length) break; } return [t, m]; };
const flach = z => { const { danach, ...r } = z; return { ...r, ...danach }; };
const fern = (x, z0, z = flach(z0)) => Math.max(...Object.entries(z).map(([k, w]) => Math.abs(x.q[k] - x.begrenzt(k, w)) / (x.bew[k].bis - x.bew[k].von)));
const suche = [], nur = process.argv[2];
for (const [a, ga] of Object.entries(GESTEN)) {
  if (nur && a !== nur) continue;
  const zeilen = [];
  for (const [c, gc] of Object.entries(GESTEN)) {
    if (a === c) continue;
    const x = new Hand(d, puffer); x.setzeStellung(ga.ziel, true); x.geste(gc.ziel);
    const t0 = performance.now(), sw = x.sucheWeg.bind(x); x.sucheWeg = (u, w) => { const z = performance.now(), r = sw(u, w); suche.push([Math.round(performance.now() - z), a, c, r && r.length]); return r; };
    const [t, m] = lauf(x), f = fern(x, gc.ziel);
    if (f > 0.05 || m < -0.1) zeilen.push(`${c}: fehlt ${(f * 100).toFixed(0)} %, eng ${m.toFixed(2)}, ${t.toFixed(1)} s ${JSON.stringify(x.gesperrt)}`);
  }
  ok('von ' + a + ' zu allen anderen Gesten', !zeilen.length, zeilen.join(' | '));
}
if (nur) fs.writeFileSync(process.env.TEMP + '/spur_' + nur + '.json', JSON.stringify(spur));
suche.sort((x, y) => y[0] - x[0]); console.log('        laengste Weg-Suchen (ms, von, nach, Punkte):', JSON.stringify(suche.slice(0, 8)));
// 4 Motoren im Bereich
let lo = 999, hi = -999;
for (let i = 0; i < 3000; i++) { const q = {}; for (const m of d.bewegungen) q[m.id] = m.von + Math.random() * (m.bis - m.von); for (const w of h.motorWinkel(q)) { lo = Math.min(lo, w); hi = Math.max(hi, w); } }
ok('Motor-Winkel 0..180', lo >= 0 && hi <= 180, lo.toFixed(1) + '..' + hi.toFixed(1));
const roh = d.motoren.map((m, i) => [m.motor, h.motorWinkel(Object.fromEntries(d.bewegungen.map(b => [b.id, 0])))[i], m.einbau_grad]);
ok('gerade Hand = Einbau-Winkel', roh.every(([, a, b]) => Math.abs(a - b) < 0.11));
// 5 Sprache
for (const [s, z] of [['Faust!', 'faust'], ['mach mal eine Faust', 'faust'], ['Daumen hoch bitte', 'hoch'], ['Schere Stein Papier', 'ssp'], ['Okay', 'ok'], ['drei', 'zahl3'], ['Hand auf', 'offen'], ['aufhören', null], ['Hallo', 'winken'], ['zähle bis fünf', 'zaehlen']])
  ok('Satz "' + s + '"', (befehl(s)?.id ?? null) === z, befehl(s)?.id);
ok('Satz "Stopp"', befehl('Stopp!')?.art === 'stopp');
console.log(fehler ? fehler + ' FEHLER' : 'ALLES OK'); process.exitCode = fehler ? 1 : 0;
