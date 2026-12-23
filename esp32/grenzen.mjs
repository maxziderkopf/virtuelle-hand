// Schreibt roboterhand/grenzen.h aus web/hand_daten.json, damit App und ESP32 dieselben Grenzen kennen.   Aufruf: node esp32/grenzen.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { Hand } from '../web/kern.js';
const hier = path.dirname(fileURLToPath(import.meta.url)), web = path.join(hier, '../web');
const d = JSON.parse(fs.readFileSync(path.join(web, 'hand_daten.json'), 'utf8')), b = fs.readFileSync(path.join(web, 'hand_netze.bin'));
const h = new Hand(d, b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), f = x => { const t = String(Math.round(x * 100) / 100); return (t.includes('.') ? t : t + '.0') + 'f'; };
const zeilen = d.bewegungen.map(w => `  {"${w.id}", ${f(w.von)}, ${f(w.bis)}, ${f(1.3 * 300 / Math.max(0.25, h.grad_je[w.id]))}},`);
fs.writeFileSync(path.join(hier, 'roboterhand/grenzen.h'), `// Erzeugt von esp32/grenzen.mjs aus web/hand_daten.json. Nicht von Hand aendern.
#pragma once
struct Bewegung { const char* id; float von, bis, tempo; };   // tempo: Grad (oder %) je Sekunde, etwas schneller als die App
static const int ANZAHL = ${d.bewegungen.length};
static const Bewegung BEWEGUNG[ANZAHL] = {
${zeilen.join('\n')}
};
`); console.log(zeilen.join('\n'));
