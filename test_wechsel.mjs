// Jede Geste und Zahl nach jeder anderen, dazu zufaellige Ketten mit Einzel-Befehlen und Unterbrechungen.  node test_wechsel.mjs <teil 0..5>
import fs from 'node:fs';
import { Hand, GESTEN, zahl, befehl } from './web/kern.js';
const d = JSON.parse(fs.readFileSync('web/hand_daten.json', 'utf8')), b = fs.readFileSync('web/hand_netze.bin'), puffer = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const teil = +process.argv[2] || 0, Z = { ...Object.fromEntries(Object.entries(GESTEN).map(([k, g]) => [k, g.ziel])), z1: zahl(1), z2: zahl(2), z3: zahl(3), z4: zahl(4) }, N = Object.keys(Z);
const flach = z => { const { danach, ...r } = z; return { ...r, ...danach }; };
const spur = [];
let sprung = 0; const fahr = (x, sek) => { let t = 0, m = 9, hilfe = false; while (t < sek) { const vor = { ...x.q }, v = x.schritt(1 / 60); for (const k of x.ids) sprung = Math.max(sprung, Math.abs(x.q[k] - vor[k]) * 60 * Math.max(0.25, x.grad_je[k]) / (300 * x.tempo)); t += 1 / 60; if (x.letzteHilfe) hilfe = true; if (Math.round(t * 60) % 20 === 0) spur.push({ ...x.q }); if (Math.round(t * 60) % 3 === 0) m = Math.min(m, x.engste(x.q, null).d); if (!v && !x.phasen.length) break; } return [t, m, hilfe]; };
const fehlt = (x, z) => Math.max(...Object.entries(flach(z)).map(([k, w]) => Math.abs(x.q[k] - x.begrenzt(k, w)) / (x.bew[k].bis - x.bew[k].von)));
let n = 0, schlecht = [], lang = 0, hilfen = 0, halb = 0;
N.forEach((a, i) => { if (i % 6 !== teil) return; for (const c of N) { if (a === c) continue; const x = new Hand(d, puffer); x.geste(Z[a]); fahr(x, 12); x.geste(Z[c]); const [t, m, h] = fahr(x, 14), f = fehlt(x, Z[c]); n++; hilfen += h; lang = Math.max(lang, t); if (f > 0.05 || m < -0.1) schlecht.push(`${a}>${c} fehlt ${(f * 100).toFixed(0)} % eng ${m.toFixed(2)} ${JSON.stringify(x.gesperrt)}`); } });
let r = 77 + teil * 991; const zf = k => { r = (r * 16807) % 2147483647; return r % k; };
const S = ['Zeigefinger beugen', 'Zeigefinger strecken', 'kleiner Finger strecken', 'Mittelfinger strecken', 'Daumen beugen', 'Daumen strecken', 'Ringfinger beugen'];
const x = new Hand(d, puffer), weg = [];
for (let i = 0; i < 60; i++) {
  const art = zf(10); let z, name;
  if (art < 3) { const b = befehl(S[zf(S.length)]); z = b.ziel; name = b.id; x.neueGeste(z); } else { name = N[zf(N.length)]; z = Z[name]; x.neueGeste(z); }
  weg.push(name); const kurz = zf(5) === 0, [t, m, h] = fahr(x, kurz ? 0.5 : 14); if (kurz) { weg.push('(ab)'); if (m < -0.1) schlecht.push('Kette ' + weg.slice(-4).join('>') + ' eng ' + m.toFixed(2)); continue; }
  n++; hilfen += h; const f = fehlt(x, z); if (f > 0.05 && art < 3) halb++; else lang = Math.max(lang, t); if ((f > 0.05 && art >= 3) || m < -0.1) schlecht.push(`Kette ${weg.slice(-4).join('>')} fehlt ${(f * 100).toFixed(0)} % eng ${m.toFixed(2)} ${JSON.stringify(x.gesperrt)}`);
}
console.log(`Teil ${teil}: ${n} Wechsel, laengster ${lang.toFixed(1)} s, Selbsthelfer ${hilfen} mal, Einzel-Befehle am Hindernis gestoppt ${halb}, schnellste Bewegung ${sprung.toFixed(2)} x erlaubt, ${sprung > 1.05 ? 'FEHLER Sprung, ' : ''}` + (schlecht.length ? schlecht.length + ' FEHLER\n   ' + schlecht.slice(0, 12).join('\n   ') : 'alle gut'));
if (process.env.SPUR) fs.writeFileSync(process.env.SPUR + '/spur_w' + teil + '.json', JSON.stringify(spur));
process.exitCode = schlecht.length || sprung > 1.05 ? 1 : 0;
