// Vergleicht die Rechnung des ESP32 (esp32/roboterhand, uebersetzt als test_logik) mit der App.   LOGIK=<test_logik.exe> node test_esp.mjs vergleich | fahrt <teil 0..3> | greifen <teil 0..3> | ketten <0..> | kamera <rechts|links>
// Bewegungen fuer den Test vom Klemm-Schutz schreiben (esp32/test_klemmen.cpp):   node test_esp.mjs strom <gesten|rechts|links> <fahrt.txt>      "N" = naechste Bewegung, "R" = Ruhe beginnt
import fs from 'node:fs'; import { spawnSync } from 'node:child_process';
import { Hand, GESTEN, FOLGEN, GRIFFE, zahl, befehl } from './web/kern.js'; import { uebersetze, Glatt, Ruhig } from './web/kamera.js'; import { eckpunkte } from './web/funk.js';
const d = JSON.parse(fs.readFileSync('web/hand_daten.json', 'utf8')), b = fs.readFileSync('web/hand_netze.bin'), puffer = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), [, , was, teil] = process.argv;
const lauf = (art, zeilen) => { const r = spawnSync(process.env.LOGIK, [art], { input: zeilen.join('\n') + '\n', maxBuffer: 1e8 }); process.stdout.write(r.stdout); process.stderr.write(r.stderr); process.exitCode = r.status; console.log(r.status ? 'FEHLER' : 'ALLES OK'); };
const Z = { ...Object.fromEntries(Object.entries(GESTEN).map(([k, g]) => [k, g.ziel])), z1: zahl(1), z2: zahl(2), z3: zahl(3), z4: zahl(4) }, N = Object.keys(Z), h = new Hand(d, puffer);
if (was === 'vergleich') {
  let r = 4711; const zf = () => (r = (r * 16807) % 2147483647) / 2147483647, L = [], dazu = q => L.push([...h.ids.map(i => q[i].toFixed(3)), ...h.motorWinkel(q).map(x => x.toFixed(3)), h.engste(q, null).d.toFixed(4)].join(' '));
  const runde = q => Object.fromEntries(h.ids.map(i => [i, +q[i].toFixed(3)]));
  for (let i = 0; i < 1500; i++) dazu(runde(Object.fromEntries(h.ids.map(k => [k, h.bew[k].von + zf() * (h.bew[k].bis - h.bew[k].von)]))));
  for (const a of N) { h.neueGeste(Z[a]); for (let i = 0; i < 600; i++) { h.schritt(1 / 60); if (i % 5 === 0) dazu(runde(h.q)); } }
  for (const g in GRIFFE) { h.greife(g); for (let i = 0; i < 400; i++) { h.schritt(1 / 60); if (i % 4 === 0) dazu(runde(h.q)); } }
  lauf('vergleich', L);
} else {
  const L = ['0 +', '0 L']; let t = 0, nr = 0, k = 0, P = [], wann = -1e9, war = h.ids.map(() => 0), vor = war; const liste = () => h.ids.map(i => h.q[i]);
  const takt = () => {                                                       // wie App und funk.js zusammen; Funk: 0-40 ms Verspaetung
    h.schritt(1 / 60); t += 1000 / 60; const q = liste(); if (q.some((x, i) => x !== vor[i])) { P.push({ ms: 1000 / 60, q }); vor = q; } if (t - wann < 49 || (!P.length && t - wann < 300)) return;
    const s = Math.round(t + (++k * 37 % 40)); for (const p of P.length ? eckpunkte(war, P) : [{ ms: 50, q }]) L.push(`${s} Q ${++nr} ${p.ms} ${p.q.map(x => Math.round(x * 10)).join(' ')}`); if (P.length) war = P.at(-1).q; P = []; wann = t;
  };
  h.setzeStellung(Object.fromEntries(h.ids.map(i => [i, 0])), true);                          // wie beim Verbinden: die App uebernimmt die Stellung des ESP32
  const pruefe = () => { for (let i = 0; i < 40 || P.length && i < 300; i++) takt();                 // bis alles geschickt ist
    L.push(`${Math.round(t) + 600} =`, h.ids.map(i => (Math.round(h.q[i] * 10) / 10).toFixed(1)).join(' ')); t += 610; };
  if (was === 'ketten') {                                                        // zufaellige Befehle, viele mitten in der Bewegung abgebrochen
    let r = 77 + teil * 991; const zf = k => { r = (r * 16807) % 2147483647; return r % k; }, S = ['Zeigefinger beugen', 'Zeigefinger strecken', 'kleiner Finger strecken', 'Mittelfinger strecken', 'Daumen beugen', 'Daumen strecken', 'Ringfinger beugen'];
    for (let n = 0; n < 90; n++) { h.tempo = [0.4, 0.6, 1][zf(3)]; h.neueGeste(zf(3) ? Z[N[zf(N.length)]] : befehl(S[zf(S.length)]).ziel); const kurz = zf(2) ? 5 + zf(50) : 400; for (let i = 0; i < kurz; i++) { takt(); if (kurz === 400 && i > 30 && !h.phasen.length) break; } if (kurz === 400) pruefe(); }
  } else if (was === 'kamera') film(1);
  function film(mal) {                                                           // Film einer Menschenhand
    const P = JSON.parse(fs.readFileSync(`test_punkte_${teil}.json`)), g = new Glatt(), ru = new Ruhig(), dt = 1 / P.fps; h.tempo = 1; let naechstes = 0;
    for (let m = 0; m < mal; m++) P.bilder.forEach((p, j) => { const i = j + m * P.bilder.length; if (p) { const u = uebersetze(p, teil === 'rechts', d.daumen_posen, ru.art); if (ru.nimm(u.art, dt)) h.live(g.nimm({ ...u.finger, ...u.arm }, dt), u.daumen, u.art); } while (naechstes < (i + 1) * dt) { takt(); naechstes += 1 / 60; } });
    h.live = () => {}; pruefe();
  }
  if (was === 'strom' && teil !== 'gesten') film(6);
  if (was === 'strom' && teil === 'gesten') {                                    // ein Rundweg ueber alle Wechsel zwischen den Gesten, dazwischen 5 s Ruhe
    const bis = n => { for (let i = 0; i < n; i++) takt(); }, besucht = new Set(); let a = N[0], n = 0; bis(200); h.tempo = 0.7; h.neueGeste(Z[a]); bis(400);
    while (besucht.size < N.length * (N.length - 1)) {
      const c = N.find(x => x !== a && !besucht.has(a + '>' + x)) ?? N.find(x => x !== a && N.some(y => y !== x && !besucht.has(x + '>' + y))); besucht.add(a + '>' + c);
      h.tempo = [0.7, 1, 0.8, 0.4][n++ % 4]; L.push(`${Math.round(t)} N ${a}>${c}`); h.neueGeste(Z[c]); for (let i = 0; i < 900; i++) { takt(); if (i > 20 && !h.phasen.length && !P.length) break; } L.push(`${Math.round(t)} R`); bis(300); a = c;
    }
  }
  if (was === 'greifen') {                                                       // jede Geste -> jedes Ding greifen, Arm bewegen, loslassen oder gleich die naechste Geste
    const bis = bed => { for (let i = 0; i < 1500 && !bed(); i++) takt(); }; let n = 0; h.tempo = [0.6, 1, 0.8, 0.4][+teil];
    for (const a of N) for (const g in GRIFFE) if (n++ % 4 === +teil) {
      h.neueGeste(Z[a]); bis(() => !h.phasen.length && !h.bahn); h.greife(g, n % 3 === 0); bis(() => ['bereit', 'haelt'].includes(h.griff?.art)); h.zugreifen(); bis(() => h.griff.art === 'haelt'); if (h.griff.art !== 'haelt') throw new Error('nicht gegriffen: ' + a + ' ' + g); pruefe();
      h.wunsch({ dreh: 60 - n, hgb: n % 2 ? 40 : -40, hgs: 15 }); bis(() => Math.abs(h.q.dreh - 60 + n) < 0.05 && Math.abs(Math.abs(h.q.hgb) - 40) < 0.05); pruefe(); if (n % 2) { h.lassLos(); bis(() => !h.phasen.length && !h.bahn); pruefe(); }
    }
  }
  const plan = []; if (was === 'fahrt') N.forEach((a, i) => { if (i % 4 === +teil) for (const c of N) if (a !== c) plan.push(Z[a], Z[c]); });
  if (was === 'fahrt' && +teil === 0) for (const f of Object.values(FOLGEN)) plan.push(...f.liste(0.4).map(([z]) => z)); h.tempo = [0.7, 1, 0.7, 0.4][+teil];                             // danach nur noch fuer fahrt
 
  for (const z of plan) { h.neueGeste(z); for (let i = 0; i < 900; i++) { takt(); if (i > 30 && !h.phasen.length) break; } for (let i = 0; i < 40; i++) takt(); L.push(`${Math.round(t) + 140} =`, h.ids.map(i => (Math.round(h.q[i] * 10) / 10).toFixed(1)).join(' ')); t += 150; }
  const z = []; for (let i = 0; i < L.length; i++) { if (/ =$/.test(L[i])) { z.push([+L[i].split(' ')[0], L[i] + '\n' + L[++i]]); } else z.push([+L[i].split(' ')[0], L[i]]); }
  const sortiert = z.map((x, i) => [x[0], i, x[1]]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(x => x[2]);
  if (was === 'strom') { fs.writeFileSync(process.argv[4], sortiert.filter(x => !/ =\n/.test(x)).join('\n') + '\n'); console.log(sortiert.length, 'Nachrichten,', Math.round(t / 1000), 's'); } else lauf('fahrt', sortiert);
}
