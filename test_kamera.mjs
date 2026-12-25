// Test der Kamera-Uebersetzung ohne Kamera: aus einer Stellung der virtuellen Hand werden 21 Punkte gebaut (mit Zittern),
// uebersetze() muss sie zuruecklesen, die Hand muss sie ohne Stoss nachmachen.   node test_kamera.mjs
import fs from 'node:fs';
import { Hand, GESTEN, zahl, befehl, punkt, FINGER } from './web/kern.js';
import { uebersetze, Glatt, Ruhig } from './web/kamera.js';
const d = JSON.parse(fs.readFileSync('web/hand_daten.json', 'utf8')), b = fs.readFileSync('web/hand_netze.bin'), puffer = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
let fehler = 0; const ok = (n, c, t = '') => { if (!c) fehler++; console.log((c ? 'ok      ' : 'FEHLER  ') + n + (t ? '  ' + t : '')); };
const gl = Object.fromEntries(d.glieder.map(g => [g.id, g]));
const kasten = g => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const m of d.netze.filter(n => n.glied === g)) { const q = new Uint16Array(puffer, m.v[0], m.v[1] * 3); for (let i = 0; i < q.length; i++) { const x = m.lo[i % 3] + q[i] * m.sk; lo[i % 3] = Math.min(lo[i % 3], x); hi[i % 3] = Math.max(hi[i % 3], x); } } return [lo, hi]; };
const mitte = g => { const [l, h] = kasten(g); return l.map((x, i) => (x + h[i]) / 2); };
// Punkt-Orte in Ruhelage: [Glied, Ort]
const ORT = [['hand', d.gelenk], ['D_m', mitte('D_m')], ['D_0', gl.D_0.p], ['D_1', gl.D_1.p], ['D_1', (() => { const [l, h] = kasten('D_1'); return [(l[0] + h[0]) / 2, (l[1] + h[1]) / 2, h[2] - 6]; })()]];
for (const n of FINGER) { for (const k of [0, 1, 2]) ORT.push([`${n}_${k}`, [mitte(`${n}_${k}`)[0], gl[`${n}_${k}`].p[1], gl[`${n}_${k}`].p[2]]]); const [l, h] = kasten(n + '_2'); ORT.push([n + '_2', [(l[0] + h[0]) / 2, (l[1] + h[1]) / 2, h[2] - 5]]); }
let r = 1; const zufall = () => { r = (r * 16807) % 2147483647; return r / 2147483647 - 0.5; };
const punkte = (h, q, spiegel = 1, zittern = 0.002) => { const G = h.lagen(q); return ORT.map(([g, p]) => { const w = punkt(G[g], p); return { x: spiegel * w[0] / 1000 + zufall() * zittern, y: -w[2] / 1000 + zufall() * zittern, z: w[1] / 1000 + zufall() * zittern }; }); };
const h = new Hand(d, puffer), voll = z => { const { danach, ...x } = z; return { ...Object.fromEntries(h.ids.map(i => [i, 0])), ...x, ...danach }; };
const ART = { offen: 'frei', faust: 'quer', peace: 'quer', hoch: 'frei', ok: 'spitzeZeige', zeigen: 'quer', rock: 'quer', locker: 'frei', zahl2: 'frei', zahl3: 'frei', zahl4: 'quer' };
const alle = { ...Object.fromEntries(Object.entries(GESTEN).map(([k, g]) => [k, g.ziel])), zahl2: zahl(2), zahl3: zahl(3), zahl4: zahl(4) };
for (const seite of [1, -1]) for (const [n, z] of Object.entries(alle)) {
  const q = voll(z), u = uebersetze(punkte(h, q, seite), seite > 0, d.daumen_posen); let g = 0, v = 0, s = 0;
  for (const f of FINGER) { if (u.art === 'spitze' + f) continue; g = Math.max(g, Math.abs(u.finger[f + '_g'] - q[f + '_g'])); v = Math.max(v, Math.abs(u.finger[f + '_v'] - q[f + '_v'])); if (q[f + '_g'] < 10) s = Math.max(s, Math.abs(u.finger[f + '_s'] - q[f + '_s'])); }
  ok(`${seite > 0 ? 'rechte' : 'linke '} Hand: ${n.padEnd(6)}`, u.art === ART[n] && g < 22 && v < 25, `Daumen ${u.art}, Abweichung unten ${g.toFixed(0)}°, vorn ${v.toFixed(0)} %, seitlich ${s.toFixed(0)}°`);
}
// Arm
let am = 0; for (let i = 0; i < 200; i++) { const q = { ...voll(GESTEN.offen.ziel), dreh: zufall() * 150, hgb: zufall() * 90, hgs: zufall() * 40 }, u = uebersetze(punkte(h, q, 1, 0), true, d.daumen_posen).arm; for (const k of ['dreh', 'hgb', 'hgs']) am = Math.max(am, Math.abs(u[k] - q[k])); }
ok('Arm drehen, Handgelenk (200 Lagen)', am < 8, 'groesste Abweichung ' + am.toFixed(1) + '°');
// Ablauf: Vormacher wechselt jede 1,6 s fliessend die Geste, die Hand folgt mit 25 Bildern je Sekunde
for (const tempo of [0.97, 1, 1.03]) {      // Daumen und Finger klemmten sich frueher nur bei manchen Tempi gegenseitig fest
const x = new Hand(d, puffer), glatt = new Glatt(), ruhig = new Ruhig(); let art = null, eng = 9, von = voll(GESTEN.offen.ziel); const ende = []; x.tempo *= tempo;
for (const n of ['faust', 'offen', 'ok', 'offen', 'peace', 'zeigen', 'hoch', 'faust', 'rock', 'zahl4', 'zahl3', 'offen']) {
  const nach = voll(alle[n]);
  for (let t = 0; t < 3.6; t += 0.04) {
    const m = Math.min(1, t / 0.5), q = Object.fromEntries(h.ids.map(k => [k, von[k] + (nach[k] - von[k]) * m])), u = uebersetze(punkte(h, q), true, d.daumen_posen, ruhig.art);
    if (ruhig.nimm(u.art, 0.04)) x.live(glatt.nimm({ ...u.finger, ...u.arm }, 0.04), u.daumen, art = u.art);
    for (let i = 0; i < 3; i++) x.schritt(0.04 / 3); if (process.env.SPUR === n && Math.round(t / 0.04) % 5 === 0) console.log(n, t.toFixed(2), art, 'Phasen', x.phasen.map(p => (p.nochmal ? 'H:' : '') + Object.keys(p.ziel).filter(k => /_g|sw/.test(k)).map(k => k + Math.round(p.ziel[k])).join(',')).join(' | '), 'q', Math.round(x.q.Zeige_g), Math.round(x.q.Klein_g), Math.round(x.q.D_sw), JSON.stringify(x.gesperrt)); eng = Math.min(eng, x.engste(x.q, null).d);
  }
  let ab = 0; for (const f of FINGER) for (const k of ['_g', '_v']) ab = Math.max(ab, Math.abs(x.q[f + k] - nach[f + k])); ende.push(`${n} ${ab.toFixed(0)}`); if (ab > 28) ok('nachgemacht: ' + n, false, 'fehlt ' + ab.toFixed(0) + ' ' + art + JSON.stringify(x.gesperrt)); von = nach;
}
ok(`Ablauf mit 12 Gesten, Tempo ${tempo}: ohne Stoss`, eng > -0.1, 'engste Stelle ' + eng.toFixed(2) + ' mm; groesste Finger-Abweichung am Ende: ' + ende.join(', '));
}
// Aufnahmen: Film einer Menschenhand, Punkte vom echten Erkennungs-Paket (test_browser.mjs punkte)
const SOLL = { offen: ['frei', 0, 0, 0, 0], faust: ['quer', 1, 1, 1, 1], peace: ['quer', 0, 0, 1, 1], ok: ['spitzeZeige', 2, 0, 0, 0], zeigen: ['quer', 0, 1, 1, 1], hoch: ['frei', 1, 1, 1, 1], daumenhoch: ['frei', 1, 1, 1, 1], rock: ['quer', 0, 1, 1, 0] };
for (const seite of ['rechts', 'links']) {
  const P = JSON.parse(fs.readFileSync(`test_punkte_${seite}.json`)), y = new Hand(d, puffer), gl2 = new Glatt(), ru = new Ruhig(), dt = 1 / P.fps; y.tempo = 1; let m = 0, enge = 9;
  P.bilder.forEach((p, i) => {
    while (P.marken[m + 1] && i / P.fps >= P.marken[m + 1][1]) m++;
    if (p) { const u = uebersetze(p, seite === 'rechts', d.daumen_posen, ru.art); if (ru.nimm(u.art, dt)) y.live(gl2.nimm({ ...u.finger, ...u.arm }, dt), u.daumen, u.art); }
    for (let k = 0; k < 4; k++) y.schritt(dt / 4); if (process.env.SPUR === P.marken[m][0] && i % 3 === 0 && p) { const u = uebersetze(p, seite === 'rechts', d.daumen_posen, ru.art); console.log(i, u.art, ru.art, 'nah', u.mass.spitzen.map(x => x.toFixed(2)).join(' '), 'quer', u.mass.quert.toFixed(2), 'roh', u.mass.roh.map(r => r.map(Math.round).join('/')).join(' '), 'q', FINGER.map(f => Math.round(y.q[f + '_g']) + '/' + Math.round(y.q[f + '_v'])).join(' '), 'Ph', y.phasen.map(p => Object.keys(p.ziel).length + (p.bahn ? 'b' : '')).join(), JSON.stringify(y.gesperrt)); } if (i % 2 === 0) enge = Math.min(enge, y.engste(y.q, null).d);
    const ende = Math.round((P.marken[m + 1]?.[1] ?? P.bilder.length / P.fps) * P.fps) - 1;
    if (i === ende) { const [g] = P.marken[m], s = SOLL[g], ist = FINGER.map(f => y.q[f + '_g'] > 75 && y.q[f + '_v'] > 65 ? 1 : y.q[f + '_g'] < 15 && y.q[f + '_v'] < 30 ? 0 : 2), da = { frei: y.q.D_sw < 5 && Math.abs(y.q.D_ro) < 30, quer: y.q.D_sw > 40, spitzeZeige: y.q.D_ro > 45 }[s[0]];
      // 'hoch' zeigt die Handflaeche von vorn: da springt das Paket selbst hin und her (Hand steht still, Punkte nicht) -> nur melden
      (g === 'hoch' ? (n, gut, t) => console.log(gut ? 'ok     ' : 'HINWEIS', n, t) : ok)(`Film ${seite} ${g.padEnd(10)}`, ru.art === s[0] && ist.join() === s.slice(1).join() && da, `Daumen ${ru.art}${da ? '' : ' (nicht angekommen)'}, Finger ` + FINGER.map(f => Math.round(y.q[f + '_g']) + '/' + Math.round(y.q[f + '_v'])).join(' ')); }
  });
  ok(`Film ${seite}: ohne Stoss`, enge > -0.1, 'engste Stelle ' + enge.toFixed(2) + ' mm');
}
// Saetze
for (const [s, z] of [['Zeigefinger beugen', 'Zeige_zu'], ['den kleinen Finger strecken', 'Klein_auf'], ['Daumen hoch', 'hoch'], ['Daumen beugen', 'D_zu'], ['Dreh die Hand', 'dreh'], ['Zeigefinger', 'zeigen'], ['mittelfinger zu', 'Mittel_zu'], ['Hand zu', 'faust'], ['wie geht es dir', null]]) ok('Satz "' + s + '"', (befehl(s)?.id ?? null) === z, String(befehl(s)?.id));
console.log(fehler ? fehler + ' FEHLER' : 'ALLES OK'); process.exitCode = fehler ? 1 : 0;
