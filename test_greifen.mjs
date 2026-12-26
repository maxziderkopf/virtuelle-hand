// Test Greifen:  node test_greifen.mjs [teil n]     Jedes Ding aus jeder Geste, Finger gegen Ding, Abbrechen, Loslassen, Sprache.
import fs from 'node:fs';
import { Hand, GESTEN, GRIFFE, befehl, punkt, zahl } from './web/kern.js';
const d = JSON.parse(fs.readFileSync('web/hand_daten.json', 'utf8')), b = fs.readFileSync('web/hand_netze.bin'), puffer = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const [teil, von] = process.argv.slice(2).map(Number), nur = i => !von || i % von === teil;
let fehler = 0; const ok = (n, c, t = '') => { if (!c) fehler++; console.log((c ? 'ok      ' : 'FEHLER  ') + n + (t ? '  ' + t : '')); };
const neu = () => new Hand(d, puffer), DT = 1 / 60;
/** Laufen lassen, bis bed() stimmt. Gibt Sekunden und die engste Stelle zurueck. */
function lauf(h, bed, sek = 25, je = () => {}) { let t = 0, eng = 9, i = 0; while (t < sek && !bed()) { h.schritt(DT); t += DT; if (i++ % 3 === 0) { eng = Math.min(eng, h.engste(h.q, null).d); je(t); } } return [t, eng]; }
/** Abstand eines Punkts zum Ding (mm, innen negativ). */
function weg(g, p) {
  const v = p.map((x, i) => x - g.c[i]); if (g.r) return Math.hypot(...v) - g.r;
  const t = v[0] * g.u[0] + v[1] * g.u[1] + v[2] * g.u[2], r = Math.sqrt(Math.max(0, v[0] ** 2 + v[1] ** 2 + v[2] ** 2 - t * t)); let min = 1e9, drin = false;
  for (let i = 0; i + 1 < g.umriss.length; i++) { const [ax, ay] = g.umriss[i], ex = g.umriss[i + 1][0] - ax, ey = g.umriss[i + 1][1] - ay, k = Math.min(1, Math.max(0, ((r - ax) * ex + (t - ay) * ey) / (ex * ex + ey * ey))); min = Math.min(min, Math.hypot(r - ax - ex * k, t - ay - ey * k)); if (ay > t !== g.umriss[i + 1][1] > t && r < ax + ex * (t - ay) / ey) drin = !drin; }
  return drin ? -min : min;
}
/** Kleinster Abstand jedes Glieds zum Ding, wenn die Hand so aussieht wie in q (Arm gerade). */
function nah(h, q, g) { const G = h.lagen({ ...q, dreh: 0, hgb: 0, hgs: 0 }), o = {}; for (const [n, f] of Object.entries(h.feld)) { let m = 1e9; for (let i = 0; i < f.p.length; i += 3) m = Math.min(m, weg(g, punkt(G[n], [f.p[i], f.p[i + 1], f.p[i + 2]]))); o[n] = m; } return o; }
const FINGER = ['Zeige', 'Mittel', 'Ring', 'Klein'], Z = { ...Object.fromEntries(Object.entries(GESTEN).map(([k, g]) => [k, g.ziel])), zahl2: zahl(2), zahl4: zahl(4) };

if (!von || teil === 0) for (const [id, g] of Object.entries(GRIFFE)) {
  const h = neu(), W = Object.keys(g.vor); ok(id + ': Zahlen in den Grenzen', [g.vor, g.zu, g.druck].every(p => W.length === 18 && W.every(k => p[k] === h.begrenzt(k, p[k]))));
  h.greife(id); let tief = 9, wer = ''; const [t, eng] = lauf(h, () => h.griff?.art === 'haelt', 25, () => { if (h.griff?.art === 'zu') for (const [n, x] of Object.entries(nah(h, h.sicht(), g))) if (x < tief) { tief = x; wer = n; } });
  ok(id + ': aus "Offen" gegriffen', h.griff?.art === 'haelt' && eng > -0.12, `${t.toFixed(1)} s, Hand gegen Hand ${eng.toFixed(2)} mm`);
  ok(id + ': Finger bleiben draussen', tief > -1.2, `tiefste Stelle ${tief.toFixed(2)} mm (${wer})`);
  const N = nah(h, h.sicht(), g), an = Object.keys(N).filter(n => N[n] < 0.9), finger = FINGER.filter(n => an.some(a => a.startsWith(n)));
  ok(id + ': liegt an', an.some(a => a.startsWith('D_')) && finger.length >= (id === 'stift' ? 2 : 3), an.join(' '));
  ok(id + ': Motoren ziehen weiter als die Finger kommen', W.some(k => h.q[k] - h.sicht()[k] > 5) && W.every(k => Math.abs(h.q[k] - g.druck[k]) < 0.05));
  h.wunsch({ dreh: 40, hgb: -20 }); lauf(h, () => Math.abs(h.q.dreh - 40) < 0.1 && Math.abs(h.q.hgb + 20) < 0.1); ok(id + ': Arm drehen, haelt weiter', h.griff?.art === 'haelt' && h.griff.da === 1);
  h.stopp(); h.schritt(DT); ok(id + ': Stopp haelt weiter', h.griff?.art === 'haelt' && Math.abs(h.q.D_g - g.druck.D_g) < 0.05);
  h.lassLos(); const [t2, e2] = lauf(h, () => !h.griff); const offen = FINGER.every(f => Math.abs(h.q[f + '_g'] - g.vor[f + '_g']) < 0.3), [t3, e3] = lauf(h, () => !h.phasen.length && !h.bahn); ok(id + ': losgelassen', !h.griff && !h.phasen.length && Math.min(e2, e3) > -0.12 && offen && Math.abs(h.q.D_sw + 11.6) < 1, `${(t2 + t3).toFixed(1)} s`);
}
// jede Geste -> greifen -> dieselbe Geste
let n = 0; for (const [a, z] of Object.entries(Z)) for (const id of Object.keys(GRIFFE)) {
  if (!nur(n++)) continue; const h = neu(); h.setzeStellung(z, true); h.greife(id); const [t, e] = lauf(h, () => h.griff?.art === 'haelt'), da = h.griff?.art === 'haelt';
  h.neueGeste(z); const [t2, e2] = lauf(h, () => !h.phasen.length && !h.bahn), fern = Math.max(...Object.entries({ ...z, ...z.danach, danach: 0 }).filter(([k]) => k in h.bew).map(([k, w]) => Math.abs(h.q[k] - h.begrenzt(k, w)) / (h.bew[k].bis - h.bew[k].von)));
  if (!da || e < -0.12 || e2 < -0.12 || h.griff || fern > 0.05) ok(`${a} -> ${id} -> ${a}`, false, `gegriffen ${da} ${t.toFixed(1)} s, eng ${e.toFixed(2)} / ${e2.toFixed(2)}, zurueck ${t2.toFixed(1)} s, fehlt ${(fern * 100).toFixed(0)} %`); else console.log(`        ${a} -> ${id} ${t.toFixed(1)} s -> zurueck ${t2.toFixed(1)} s, eng ${Math.min(e, e2).toFixed(2)}`);
}
if (!von || teil === 1) {
  const D = Object.keys(GRIFFE); for (let i = 0; i < D.length; i++) { const h = neu(), x = D[i], y = D[(i + 1) % D.length]; h.greife(x); lauf(h, () => h.griff?.art === 'haelt'); h.greife(y); const [t, e] = lauf(h, () => h.griff?.id === y && h.griff.art === 'haelt'); ok(`${x} loslassen und ${y} nehmen`, h.griff?.id === y && h.griff.art === 'haelt' && e > -0.12, `${t.toFixed(1)} s`); }
  { const h = neu(); h.greife('ball', true); lauf(h, () => h.griff?.art === 'bereit'); lauf(h, () => false, 5); ok('echte Hand: wartet offen auf "Zugreifen"', h.griff?.art === 'bereit' && h.griff.da === 1 && Math.abs(h.q.Zeige_g - GRIFFE.ball.vor.Zeige_g) < 0.5); h.zugreifen(); lauf(h, () => h.griff?.art === 'haelt'); ok('echte Hand: greift nach "Zugreifen"', h.griff?.art === 'haelt'); const s = h.griff.seit; lauf(h, () => false, 3); ok('Haltezeit laeuft', Math.abs(h.griff.seit - s - 3) < 0.1 && s < 1); }
  { const h = neu(); h.greife('ball'); lauf(h, () => h.griff?.art === 'zu' && h.q.Zeige_g > 35); h.stopp(); const q = h.q.Zeige_g; lauf(h, () => false, 1); ok('Stopp mitten im Zugreifen: alles steht', h.griff?.art === 'steht' && h.q.Zeige_g === q); h.lassLos(); lauf(h, () => !h.phasen.length && !h.bahn); ok('danach loslassen', !h.griff && Math.abs(h.q.Zeige_g - GRIFFE.ball.vor.Zeige_g) < 0.3 && Math.abs(h.q.D_sw + 11.6) < 1); }
  { const h = neu(); h.greife('ei'); lauf(h, () => h.griff?.art === 'haelt'); let t = 0, da = 1, gut = true; while (h.griff && t < 2) { h.wunsch({ Zeige_g: 40 - t * 60 }); h.schritt(DT); t += DT; if (h.griff) { gut &&= h.griff.art === 'faellt' && h.griff.ab === 1 && h.griff.da < da; da = h.griff.da; } } ok('Finger-Regler ziehen: Ding faellt einmal und ist dann weg', gut && Math.abs(t - 0.35) < 0.05 && h.sicht() === h.q, t.toFixed(2) + ' s'); }
  { const h = neu(); h.greife('ei'); lauf(h, () => h.griff?.art === 'haelt'); h.wunsch({ Zeige_g: 0 }); h.schritt(DT); h.stopp(); lauf(h, () => false, 0.5); ok('Stopp im Fallen: es haengt nicht in der Luft', !h.griff); h.greife('ei'); lauf(h, () => h.griff?.art === 'haelt'); h.wunsch({ Zeige_g: 0 }); h.schritt(DT); h.greife('ball'); lauf(h, () => h.griff?.id === 'ball' && h.griff.art === 'haelt'); ok('im Fallen gleich das Naechste greifen', h.griff?.id === 'ball'); }
  { const h = neu(); h.greife('ball'); lauf(h, () => h.griff?.art === 'haelt'); const z = GESTEN.offen.ziel, { D_sw, D_ro, D_s, D_g, D_v, ...f } = z; let t = 0; while (t < 6) { h.live(f, { D_sw, D_ro, D_s, D_g, D_v }, 'frei'); h.schritt(DT); t += DT; } ok('Kamera: laesst erst los, macht dann nach', !h.griff && Math.abs(h.q.Zeige_g) < 1 && Math.abs(h.q.D_sw - D_sw) < 1); }
  { const h = neu(); h.greife('ball'); lauf(h, () => h.phasen.length && h.q.D_sw > 10); h.neueGeste(GESTEN.faust.ziel); lauf(h, () => !h.phasen.length); ok('andere Geste, bevor der Ball da ist', !h.griff && h.q.Mittel_g > 85); }
  { const h = neu(), e = h.engste.bind(h); h.greife('ball'); lauf(h, () => h.griff?.art === 'zu'); h.engste = (q, g) => q.Zeige_g > 40 ? { d: -1, paar: { ga: 'Zeige', b: 'D_1' } } : e(q, g); lauf(h, () => !h.phasen.length, 5); ok('klemmt es, steht dort nicht "haelt"', h.griff?.art === 'steht' && h.q.Zeige_g <= 40.1); }
  { const h = neu(), b = h._bahn.bind(h); h._bahn = z => ({ ...b(z), p: [0, 1].map(() => ['D_sw', 'D_ro', 'D_s', 'D_g', 'D_v'].map(k => h.q[k])), dauer: [0.1], T: 0.1 }); h.greife('ball'); lauf(h, () => !h.phasen.length && !h.bahn, 12); ok('kommt der Daumen nicht hin, sagt sie das', !h.griff && h.daneben === true); }
  { const h = neu(); let vor = true, still = 0; h.greife('ball'); let t = 0; while (h.griff?.art !== 'haelt' && t < 20) { const x = h.schritt(DT); t += DT; if (h.griff?.art === 'kommt' && !x) still++; } ok('schritt() meldet Bewegung, waehrend das Ding kommt', still === 0, String(still)); lauf(h, () => false, 0.2); vor = h.schritt(DT); ok('und Ruhe beim Halten', vor === false); }
  for (const [s, z] of [['Nimm den Ball', 'ball'], ['Halt den Ball fest!', 'ball'], ['greif die Flasche', 'flasche'], ['gib mir mal das Ei', 'ei'], ['Apfel', 'apfel'], ['halte den Bleistift', 'stift'], ['Kuli', 'stift'], ['eins', 'zahl1'], ['Faust', 'faust'], ['Ballett', null]]) ok(`Satz "${s}"`, (befehl(s)?.id ?? null) === z, String(befehl(s)?.id));
  for (const s of ['Loslassen', 'lass los', 'Lass den Ball los', 'fallen lassen', 'leg den Stift weg']) ok(`Satz "${s}"`, befehl(s)?.art === 'los', String(befehl(s)?.art));
  for (const s of ['Zugreifen', 'greif zu', 'pack zu']) ok(`Satz "${s}"`, befehl(s)?.art === 'zu', String(befehl(s)?.art));
  { const h = neu(); h.greife('ball'); lauf(h, () => h.griff?.art === 'haelt'); const q = { ...h.q, Zeige_g: h.q.Zeige_g - 3 }; h.uebernimm(q, true); ok('Funk kurz weg, Motoren an: Ding bleibt', h.griff?.art === 'haelt' && h.q.Zeige_g === q.Zeige_g); h.stopp(); h.uebernimm(q, false); lauf(h, () => false, 0.5); ok('Stopp, Motoren aus: Ding faellt', h.griff === null && h.sicht() === h.q); h.greife('ball'); lauf(h, () => h.griff?.art === 'haelt'); h.uebernimm({ ...q, Zeige_g: 5 }, true); lauf(h, () => false, 0.5); ok('echte Hand steht anders: Ding ist weg', h.griff === null); }
  for (const s of ['Halt', 'Stopp', 'stop den Ball']) ok(`Satz "${s}"`, befehl(s)?.art === 'stopp', String(befehl(s)?.art));
}
console.log(fehler ? fehler + ' FEHLER' : 'ALLES OK'); process.exitCode = fehler ? 1 : 0;
