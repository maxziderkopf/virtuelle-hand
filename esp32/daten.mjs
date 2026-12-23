// Schreibt roboterhand/handdaten.h aus web/hand_daten.json und web/hand_netze.bin: Grenzen, Motoren, Gelenke und die Koerperformen fuer den Aufpasser.
// App und ESP32 rechnen so mit denselben Zahlen. Nach jeder Aenderung an der Konstruktion neu laufen lassen.   Aufruf: node esp32/daten.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { Hand } from '../web/kern.js';
const hier = path.dirname(fileURLToPath(import.meta.url)), web = path.join(hier, '../web');
const d = JSON.parse(fs.readFileSync(path.join(web, 'hand_daten.json'), 'utf8')), roh = fs.readFileSync(path.join(web, 'hand_netze.bin')), puffer = roh.buffer.slice(roh.byteOffset, roh.byteOffset + roh.length);
const h = new Hand(d, puffer), zahl = (x, n = 5) => { const t = String(+(+x).toFixed(n)); return (/[.e]/.test(t) ? t : t + '.0') + 'f'; }, reihe = (L, n) => '{' + L.map(x => zahl(x, n)).join(', ') + '}';
const nr = id => h.ids.indexOf(id), glied = id => d.glieder.findIndex(g => g.id === id), felder = Object.keys(d.felder), feld = id => felder.indexOf(id);
const gerade = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => i / 10), GRUPPE = { Zeige: 1, Mittel: 2, Ring: 4, Klein: 8, D: 16, hand: 32, klappe: 64 };

const bewegungen = d.bewegungen.map(b => `  {"${b.id}", ${zahl(b.von)}, ${zahl(b.bis)}, ${zahl(1.3 * 300 / Math.max(0.25, h.grad_je[b.id]), 2)}, ${/_[gv]$/.test(b.id)}},`);
const motoren = h.motoren.map(m => {                                                     // Winkel = basis + spanne * kurve((q - von) / breite) + mit * mitkurve(q2 / bis2), wie Hand.motorWinkel
  const b = h.bew[m.id], k = !!m.kurve; if (k && m.von !== 0) throw new Error('Kurve ohne Start bei 0: ' + m.bewegung);
  return `  {${nr(m.id)}, ${m.mit ? nr(m.mit) : -1}, ${zahl(m.einbau_grad)}, ${zahl(m.motor_grad)}, ${zahl(k ? m.bis : m.bis - m.von)}, ${k}, ${zahl(m.mit ? m.mitnahme_grad : 0)}, ${zahl(m.mit ? h.bew[m.mit].bis : 1)}, ${reihe(m.kurve || gerade)}, ${reihe(m.mitnahme_kurve || gerade)}},`;
});
if (h.motoren.some((m, i) => m.motor !== i + 1 || m.stecker !== i % 12 + 1 || m.platine !== 'AB'[Math.floor(i / 12)])) throw new Error('Motor-Nummer passt nicht zum Stecker');
const glieder = d.glieder.map(g => `  {${g.eltern ? glied(g.eltern) : -1}, ${g.bew ? nr(g.bew) : -1}, ${zahl(g.faktor ?? 0)}, ${reihe(g.p ?? [0, 0, 0])}, ${reihe(g.a ?? [0, 0, 0], 7)}},   // ${g.id}`);

const K = 4, WEIT = 50, TIEF = -60, block = [], index = [], punkte = [], felderZ = [], bekannt = new Map(); let ganz = 0;      // Bloecke aus 4x4x4 Rasterpunkten. Ganz weit draussen (0) oder tief innen (1) reicht ein Wert fuer den ganzen Block
block.push(...Array(64).fill(WEIT), ...Array(64).fill(TIEF));
for (const [id, f] of Object.entries(d.felder)) {                                        // Raster auf den Koerper zuschneiden: weiter weg als 0,5 mm interessiert den ESP32 nicht
  const [nx, ny, nz] = f.n, v = new Int8Array(puffer, f.d, nx * ny * nz), F = h.feld[id], lo = [1e9, 1e9, 1e9], hi = [0, 0, 0];
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) if (v[(z * ny + y) * nx + x] <= 10) [x, y, z].forEach((c, i) => { lo[i] = Math.min(lo[i], c); hi[i] = Math.max(hi[i], c); });
  [nx, ny, nz].forEach((n, i) => { lo[i] = Math.max(0, lo[i] - 1); hi[i] = Math.min(n - 1, hi[i] + 1); });
  const n = hi.map((x, i) => x - lo[i] + 1), ecke = f.lo.map((x, i) => x + 2 * lo[i]), i0 = index.length, p0 = punkte.length / 3;
  const w = (x, y, z) => { x += lo[0]; y += lo[1]; z += lo[2]; return x > hi[0] || y > hi[1] || z > hi[2] ? WEIT : v[(z * ny + y) * nx + x]; }; ganz += n[0] * n[1] * n[2];
  for (let z = 0; z < n[2]; z += K) for (let y = 0; y < n[1]; y += K) for (let x = 0; x < n[0]; x += K) {
    const b = []; for (let c = 0; c < K; c++) for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) b.push(w(x + i, y + j, z + c));
    if (b.every(t => t >= WEIT)) index.push(0); else if (b.every(t => t <= TIEF)) index.push(1);
    else { const s = b.join(); if (!bekannt.has(s)) { bekannt.set(s, block.length / 64); block.push(...b); } index.push(bekannt.get(s)); }
  }
  for (let i = 0; i < F.p.length; i++) { const w = Math.round((F.p[i] - ecke[i % 3]) * 100); if (Math.abs(w) > 32767) throw new Error('Punkt zu weit weg'); punkte.push(w); }
  felderZ.push(`  {"${id}", ${glied(id)}, ${GRUPPE[id] ?? GRUPPE[id.split('_')[0]]}, ${reihe(ecke, 4)}, {${n.join(', ')}}, INDEX + ${i0}, PUNKTE + ${p0 * 3}, ${F.p.length / 3}, ${reihe(F.c, 4)}, ${zahl(F.r, 4)}},`);
}
const paare = h.paare.map(p => `{${feld(p.a)}, ${feld(p.b)}, ${zahl(p.luft)}}`), breit = (L, n) => { const o = []; for (let i = 0; i < L.length; i += n) o.push(L.slice(i, i + n).join(',')); return o.join(',\n'); };
fs.writeFileSync(path.join(hier, 'roboterhand/handdaten.h'), `// Erzeugt von esp32/daten.mjs aus web/hand_daten.json (Stand ${d.stand}). Nicht von Hand aendern.
#pragma once
#include <cstdint>
struct Bewegung { const char* id; float von, bis, tempo; bool beugt; };   // tempo: hoechstens so viel Grad (oder %) je Sekunde, etwas schneller als die App
struct Motor { int8_t bew, mit; float basis, spanne, breite; bool krumm; float mitnahme, mitbreite, kurve[11], mitkurve[11]; };
struct Glied { int8_t eltern, bew; float faktor, p[3], a[3]; };
struct Feld { const char* id; uint8_t glied, gruppe; float ecke[3]; uint8_t n[3]; const uint16_t* d; const int16_t* p; uint16_t punkte; float c[3], r; };   // d: Nummern der Bloecke aus 4x4x4 Abstaenden (1/20 mm, alle 2 mm), p: Oberflaechen-Punkte ab ecke in 1/100 mm
struct Paar { uint8_t a, b; float luft; };
static const int ANZAHL = ${h.ids.length}, MOTOREN = ${h.motoren.length}, GLIEDER = ${d.glieder.length}, FELDER = ${felder.length}, PAARE = ${paare.length};
static const Bewegung BEWEGUNG[ANZAHL] = {\n${bewegungen.join('\n')}\n};
static const Motor MOTOR[MOTOREN] = {\n${motoren.join('\n')}\n};
static const Glied GLIED[GLIEDER] = {\n${glieder.join('\n')}\n};
static const int8_t BLOCK[][64] = {\n${breit(block, 64).replaceAll(/^(.*?),?$/gm, '{$1},')}\n};
static const uint16_t INDEX[] = {\n${breit(index, 40)}\n};
static const int16_t PUNKTE[] = {\n${breit(punkte, 30)}\n};
static const Feld FELD[FELDER] = {\n${felderZ.join('\n')}\n};
static const Paar PAAR[PAARE] = {\n  ${breit(paare, 6).replaceAll('\n', '\n  ')}\n};
`);
console.log('Raster', ganz, '->', block.length + index.length * 2, 'Byte, Punkte', punkte.length * 2, 'Byte');
