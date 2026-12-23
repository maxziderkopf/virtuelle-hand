// Uebersetzt 21 Punkte einer echten Hand (MediaPipe) in Bewegungen der Roboterhand. Reine Rechnung, ohne Kamera testbar.
// Punkte: x nach rechts, y nach unten, z von der Kamera weg (Meter). 0 Handgelenk, 1-4 Daumen, 5-8 Zeige, 9-12 Mittel, 13-16 Ring, 17-20 Klein.
const FINGER = ['Zeige', 'Mittel', 'Ring', 'Klein'], G = 180 / Math.PI;
const ab = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], sk = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], lg = a => Math.hypot(...a);
const ein = a => { const l = lg(a) || 1; return a.map(x => x / l); }, kr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const wi = (a, b) => Math.acos(Math.max(-1, Math.min(1, sk(ein(a), ein(b))))) * G;
const st = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const grenze = (x, a, b) => Math.max(a, Math.min(b, x));

/** Gibt { finger, daumen, art, arm } zurueck. posen = daumen_posen aus hand_daten.json */
export function uebersetze(P, rechts, posen, vorher = null) {
  const c = rechts ? 1 : -1, p = P.map(q => Array.isArray(q) ? [c * q[0], q[2], -q[1]] : [c * q.x, q.z, -q.y]);      // wie in der Konstruktion: x Daumenseite, -y Handflaeche, z hoch
  const hoch = ein(ab(p[9], p[0])), quer0 = ab(p[5], p[17]), quer = ein(ab(quer0, hoch.map(x => x * sk(quer0, hoch)))), flach = kr(quer, hoch), S = lg(ab(p[10], p[9])) + lg(ab(p[11], p[10])) + lg(ab(p[12], p[11]));      // S: Laenge des Mittelfingers als Massstab
  const finger = {}, krumm = {}, roh = [];
  FINGER.forEach((n, i) => {
    const [m, a, b, e] = [5, 6, 7, 8].map(k => p[k + i * 4]), v = ab(a, m), g = Math.atan2(sk(v, flach), sk(v, hoch)) * G;
    const vor = wi(ab(b, a), v) + wi(ab(e, b), ab(b, a));
    krumm[n] = Math.max(0, g) + vor; roh.push([g, vor]);
    // Die Erkennung sieht eingerollte Finger flacher, als sie sind: ist ein Finger deutlich zu, ganz schliessen
    const g0 = g < -90 ? 90 : g, zu = st(vor, 75, 115) * st(g0 + Math.max(0, vor - 130) * 0.4, 25, 48);
    finger[n + '_g'] = grenze(g0 * 1.08 - 5 + zu * (95 - g0 * 1.08), 0, 90);
    const v0 = grenze((vor - 38) / 95 * 100, 0, 100); finger[n + '_v'] = v0 + zu * 0.6 * (100 - v0);
    finger[n + '_s'] = Math.atan2(sk(v, quer), sk(v, hoch)) * G * (1 - st(g, 20, 55));
  });
  // Daumen: beruehrt er eine Fingerspitze, liegt er quer ueber der Hand oder ist er frei?
  const sp = p[4], nah = FINGER.map((n, i) => [lg(ab(sp, p[8 + i * 4])) / S, n]).filter(([a, n]) => krumm[n] < (a < 0.26 ? 190 : 165)).sort((a, b) => a[0] - b[0])[0];
  const quert = sk(ab(sp, p[5]), quer) / S, halt = vorher || '';
  let art = 'frei';
  const zeigeZu = krumm.Zeige > 165;                                  // Faust und Daumen hoch: da liegt der Daumen weiter aussen
  if (nah && nah[0] < (halt === 'spitze' + nah[1] ? 0.52 : 0.38)) art = 'spitze' + nah[1];
  else if (quert < (halt === 'quer' ? (zeigeZu ? 0.2 : 0.08) : zeigeZu ? 0.13 : -0.04)) art = 'quer';
  let daumen;
  if (art === 'frei') {
    const v = ab(p[3], p[2]), weg = Math.atan2(sk(v, quer), sk(v, hoch)) * G;
const eng = st(finger.Zeige_g, 8, 25);                          // geht der Zeigefinger zu, bleibt der Daumen gestreckt und nah am Platz: nur so kommt er vorbei
    daumen = { D_sw: 0, D_ro: 0, D_s: grenze((weg - 30) * 0.6, -8, 18 - 12 * eng), D_g: 0, D_v: grenze(wi(ab(p[4], p[3]), v) - 15, 0, 35) * (1 - eng) };
  } else if (art === 'quer') daumen = { D_sw: 46.4, D_ro: -68.9, D_s: -20, D_g: 1, D_v: 59.2 };
  else {
    const n = art.slice(6), q = posen[{ Zeige: 'OK (Zeige)', Mittel: 'Mittel', Ring: 'Ring', Klein: 'Klein' }[n]];
    daumen = { D_sw: q[0], D_ro: q[1], D_s: q[2], D_g: q[3], D_v: q[4] };
    finger[n + '_g'] = Math.max(0, q[5][0] - 4); finger[n + '_v'] = Math.max(0, q[5][1] / 0.95 - 6); finger[n + '_s'] = 0;
  }
  // Arm: steht der eigene Unterarm ungefaehr senkrecht, ergibt sich alles aus der Lage der Handflaeche
  const b = Math.asin(grenze(-flach[2], -1, 1)), d = Math.atan2(flach[0], -flach[1]);
  const u = [Math.cos(d) * hoch[0] + Math.sin(d) * hoch[1], -Math.sin(d) * hoch[0] + Math.cos(d) * hoch[1], hoch[2]], vz = -Math.sin(b) * u[1] + Math.cos(b) * u[2];
  return { finger, daumen, art, mass: { roh, spitzen: FINGER.map((_, i) => lg(ab(sp, p[8 + i * 4])) / S), quert }, arm: { dreh: d * G, hgb: b * G, hgs: Math.atan2(-u[0], vz) * G } };
}

/** Eine neue Daumen-Haltung gilt erst, wenn sie kurz ruhig steht (eine Finger-Spitze etwas laenger: die streift man oft nur). */
export class Ruhig {
  constructor() { this.art = null; this.neu = null; this.seit = 0; }
  nimm(art, dt) {
    if (art !== this.neu) { this.neu = art; this.seit = 0; } else this.seit += dt;
    if (this.art === null || this.seit >= (art.startsWith('spitze') ? 0.26 : 0.12)) this.art = art;
    return this.art === art;                                         // false: gerade im Uebergang
  }
}
/** Glaettet die zitternden Messwerte: ruhig halten, schnell folgen. */
export class Glatt {
  constructor() { this.w = {}; }
  nimm(ziel, dt) {
    for (const [k, x] of Object.entries(ziel)) { const a = this.w[k]; if (a === undefined) { this.w[k] = x; continue; } const e = x - a; this.w[k] = a + e * Math.min(1, dt * (3 + Math.min(14, Math.abs(e) * 0.7))); }
    return { ...this.w };
  }
}
export const KNOCHEN = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
