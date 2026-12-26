// Rechenkern der Hand ("Aufpasser"): Gelenke, Grenzen, Zusammenstoss-Waechter, sanfte Bewegung, Motor-Winkel, Gesten.
// Ohne Anzeige und ohne Browser, damit er im Test laeuft und spaeter 1:1 auf den ESP32 uebertragen werden kann.
// Laengen in mm, Winkel in Grad (vorn beugen der Finger in Prozent).

export const FINGER = ['Zeige', 'Mittel', 'Ring', 'Klein'];
export const FINGER_NAME = { Zeige: 'Zeigefinger', Mittel: 'Mittelfinger', Ring: 'Ringfinger', Klein: 'Kleiner Finger', D: 'Daumen' };
import { FERTIGE_WEGE } from './wege.js';
import { GRIFFE } from './griffe.js';
export { GRIFFE };
const DAUMEN = ['D_sw', 'D_ro', 'D_s', 'D_g', 'D_v'];
const ARM = ['dreh', 'hgb', 'hgs'], GREIFER = ['wo', ...FINGER.flatMap(n => [n + '_g', n + '_v', n + '_s']), ...DAUMEN];      // alles, was beim Greifen mitmacht
const HOLEN = 0.9, GEHEN = 0.6, FALLEN = 0.35;                                            // Sekunden: Ding kommt in die Hand, wird weggenommen, faellt heraus
const MOTOR_TEMPO = 300;      // Grad je Sekunde bei Tempo 1 (SG90 leer bis ca. 600)
const ANLAUF = 0.18;          // Sekunden bis zum vollen Tempo
const LUFT = 0.25;            // mm Mindest-Abstand zwischen harten Teilen
const LUFT_POLSTER = -0.6;    // Daumen-Spitze an Finger-Spitze: weiche Polster duerfen sich druecken
const NAH = 6;                // mm: weiter weg wird nicht genau gerechnet

// ---------------------------------------------------------------- starre Lagen: 12 Zahlen, Zeilen von [R | t]
export const EINS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export function mal(A, B) {
  const o = new Array(12);
  for (let i = 0; i < 12; i += 4) for (let j = 0; j < 4; j++)
    o[i + j] = A[i] * B[j] + A[i + 1] * B[4 + j] + A[i + 2] * B[8 + j] + (j === 3 ? A[i + 3] : 0);
  return o;
}
export function kehr(A) {
  const [a, b, c, x, d, e, f, y, g, h, i, z] = A;
  return [a, d, g, -(a * x + d * y + g * z), b, e, h, -(b * x + e * y + h * z), c, f, i, -(c * x + f * y + i * z)];
}
export function dreh(p, a, grad) {
  const w = grad * Math.PI / 180, c = Math.cos(w), s = Math.sin(w), k = 1 - c, [x, y, z] = a;
  const R = [c + x * x * k, x * y * k - z * s, x * z * k + y * s, 0, y * x * k + z * s, c + y * y * k, y * z * k - x * s, 0, z * x * k - y * s, z * y * k + x * s, c + z * z * k, 0];
  for (let i = 0; i < 12; i += 4) R[i + 3] = p[i / 4] - (R[i] * p[0] + R[i + 1] * p[1] + R[i + 2] * p[2]);
  return R;
}
export const punkt = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2] + M[3], M[4] * p[0] + M[5] * p[1] + M[6] * p[2] + M[7], M[8] * p[0] + M[9] * p[1] + M[10] * p[2] + M[11]];

export class Hand {
  constructor(daten, puffer) {
    this.d = daten;
    this.bew = Object.fromEntries(daten.bewegungen.map(b => [b.id, b]));
    this.ids = daten.bewegungen.map(b => b.id);
    this.q = Object.fromEntries(this.ids.map(i => [i, 0]));       // Ist
    this.v = Object.fromEntries(this.ids.map(i => [i, 0]));       // Tempo
    this.ziel = { ...this.q };                                    // Soll
    this.tempo = 0.7;
    this.waechter = true;
    this.gesperrt = {};                                           // Gruppe -> Name des Teils, an das sie stossen wuerde
    this.phasen = [];
    this.griff = null;                                            // Ding in der Hand: { id, art, da: 0 weg .. 1 in der Hand, fest: 1 = Finger liegen an, seit: so viele Sekunden schon }
    this._motoren();
    this._felder(puffer);
    this.setzeStellung(GESTEN.offen.ziel, true);
    this.wege = new Map();
    for (const w of FERTIGE_WEGE) {                               // vorher gruendlich gesucht (suche_wege.mjs), fuer hin und zurueck
      const g = w.id.startsWith('zahl') ? zahl(+w.id[4]) : GESTEN[w.id]?.ziel ?? GRIFFE[w.id].vor, alt = this.q;
      this.q = { ...this.q, ...Object.fromEntries(Object.entries(g).filter(([k]) => k in this.bew)) };
      const a = w.p[0], b = w.p.at(-1);
      this.wege.set(this._schluessel(a, b), w.p); this.wege.set(this._schluessel(b, a), [...w.p].reverse());
      this.q = alt;
    }
  }

  // -------------------------------------------------------------- Gelenke
  lagen(q = this.q) {
    const G = {};
    for (const g of this.d.glieder) {
      const el = g.eltern ? G[g.eltern] : EINS;
      G[g.id] = g.bew ? mal(el, dreh(g.p, g.a, q[g.bew] * g.faktor)) : el;
    }
    return G;
  }

  begrenzt(id, wert) { const b = this.bew[id]; return Math.min(b.bis, Math.max(b.von, +wert || 0)); }

  // -------------------------------------------------------------- Motoren
  _motoren() {
    const n = { Grundgelenk: '_g', Glieder: '_v', seitlich: '_s' }, fest = { 'Daumen schwenken': 'D_sw', 'Daumen rollen': 'D_ro', 'Daumen Grundgelenk seitlich': 'D_s', 'Daumen Grundgelenk beugen': 'D_g', 'Daumen Spitze beugen': 'D_v', 'Handflaeche woelben': 'wo' };
    this.motoren = this.d.motoren.map(m => {
      const [a, b] = m.bewegung.split(' ');
      const id = fest[m.bewegung] || (a === 'Unterarm' ? 'dreh' : a === 'Handgelenk' ? (b === 'beugen' ? 'hgb' : 'hgs') : a + n[b]);
      return { ...m, id, mit: m.mitnahme_durch ? (a === 'Daumen' ? 'D_g' : a + '_g') : null };
    });
    this.grad_je = {};                                            // Motor-Grad je Einheit der Bewegung (fuer das Tempo)
    for (const m of this.motoren) this.grad_je[m.id] = m.motor_grad / (m.bis - m.von);
  }
  static kurve(k, t) {
    if (!k) return t;
    const x = Math.min(1, Math.max(0, t)) * (k.length - 1), i = Math.min(k.length - 2, Math.floor(x));
    return k[i] + (k[i + 1] - k[i]) * (x - i);
  }
  motorWinkel(q = this.q) {
    return this.motoren.map(m => {
      const b = this.bew[m.id];
      let w = m.einbau_grad + (m.kurve ? m.motor_grad * Hand.kurve(m.kurve, q[m.id] / m.bis) : q[m.id] / (m.bis - m.von) * m.motor_grad);
      if (m.mit) w += m.mitnahme_grad * Hand.kurve(m.mitnahme_kurve, q[m.mit] / this.bew[m.mit].bis);
      return Math.min(180, Math.max(0, w));
    });
  }

  // -------------------------------------------------------------- Zusammenstoss-Waechter
  _felder(puffer) {
    this.feld = {};
    for (const [g, f] of Object.entries(this.d.felder)) {
      const [nx, ny, nz] = f.n, p = new Float32Array(puffer, f.p[0], f.p[1] * 3);
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i]); hi[i % 3] = Math.max(hi[i % 3], p[i]); }
      const c = lo.map((x, i) => (x + hi[i]) / 2);
      let r = 0;
      for (let i = 0; i < p.length; i += 3) r = Math.max(r, Math.hypot(p[i] - c[0], p[i + 1] - c[1], p[i + 2] - c[2]));
      this.feld[g] = { lo: f.lo, nx, ny, nz, d: new Int8Array(puffer, f.d, nx * ny * nz), p, c, r };
    }
    // Paare, die sich treffen koennen
    const finger = FINGER.flatMap(n => ['_t', '_0', '_1', '_2'].map(k => n + k)), paare = [];
    for (const d of ['D_m', 'D_t', 'D_0', 'D_1']) for (const o of ['hand', 'klappe', ...finger]) paare.push([d, o]);
    for (let i = 0; i < 3; i++) for (const a of ['_t', '_0', '_1', '_2']) for (const b of ['_t', '_0', '_1', '_2']) paare.push([FINGER[i] + a, FINGER[i + 1] + b]);
    for (const n of FINGER) for (const k of ['_1', '_2']) for (const o of ['hand', 'klappe']) paare.push([n + k, o]);
    const gr = g => g === 'hand' || g === 'klappe' ? g : g.split('_')[0];
    this.paare = paare.map(([a, b]) => ({ a, b, ga: gr(a), gb: gr(b), luft: a === 'D_1' && b.endsWith('_2') ? LUFT_POLSTER : LUFT }));
  }

  /** Kleinster Abstand (mm, negativ = steckt ineinander) zwischen zwei Teilen. Ab NAH ungenau (nur "weit weg"). */
  abstand(G, a, b, stop = -1e9) {
    const A = this.feld[a], B = this.feld[b];
    const ca = punkt(G[a], A.c), cb = punkt(G[b], B.c);
    let min = Math.hypot(ca[0] - cb[0], ca[1] - cb[1], ca[2] - cb[2]) - A.r - B.r;
    if (min > NAH) return min;
    min = NAH;
    for (const [P, F, M, r] of [[A, B, mal(kehr(G[b]), G[a]), B.r], [B, A, mal(kehr(G[a]), G[b]), A.r]]) {
      const { lo, nx, ny, nz, d, c } = F, p = P.p, r2 = (r + NAH) ** 2;
      for (let i = 0; i < p.length; i += 3) {
        const X = p[i], Y = p[i + 1], Z = p[i + 2];
        const x = M[0] * X + M[1] * Y + M[2] * Z + M[3], y = M[4] * X + M[5] * Y + M[6] * Z + M[7], z = M[8] * X + M[9] * Y + M[10] * Z + M[11];
        if ((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2 > r2) continue;
        const u = (x - lo[0]) / 2, v = (y - lo[1]) / 2, w = (z - lo[2]) / 2;
        const iu = Math.floor(u), iv = Math.floor(v), iw = Math.floor(w);
        if (iu < 0 || iv < 0 || iw < 0 || iu >= nx - 1 || iv >= ny - 1 || iw >= nz - 1) continue;
        const fu = u - iu, fv = v - iv, fw = w - iw, o = (iw * ny + iv) * nx + iu, k = nx * ny;
        const e0 = (d[o] * (1 - fu) + d[o + 1] * fu) * (1 - fv) + (d[o + nx] * (1 - fu) + d[o + nx + 1] * fu) * fv;
        const e1 = (d[o + k] * (1 - fu) + d[o + k + 1] * fu) * (1 - fv) + (d[o + k + nx] * (1 - fu) + d[o + k + nx + 1] * fu) * fv;
        const e = (e0 * (1 - fw) + e1 * fw) / 20;
        if (e < min) { min = e; if (min < stop) return min; }
      }
    }
    return min;
  }

  /** Engste Stelle aller Paare, an denen eine der Gruppen beteiligt ist: { d (ueber der erlaubten Luft), paar } */
  engste(q, gruppen, stop = -1e9) {
    const G = this.lagen(q);
    let d = 1e9, paar = null;
    for (const p of this.paare) {
      if (gruppen && !gruppen.has(p.ga) && !gruppen.has(p.gb)) continue;
      if (gruppen && p.ga === p.gb) continue;
      const e = this.abstand(G, p.a, p.b, stop + p.luft) - p.luft;
      if (e < d) { d = e; paar = p; if (d < stop) break; }
    }
    return { d, paar };
  }

  // -------------------------------------------------------------- Bewegen
  setzeStellung(ziel, sofort = false) {
    if (sofort && ziel.danach) ziel = { ...ziel, ...ziel.danach };
    for (const [k, w] of Object.entries(ziel)) if (k in this.bew) this.ziel[k] = this.begrenzt(k, w);
    if (sofort) { this.q = { ...this.ziel }; for (const k of this.ids) this.v[k] = 0; }
  }
  /** Regler oder Kamera: direkt hin, der Waechter passt auf. */
  wunsch(ziel) {
    if (this.nurArm(ziel)) return this.setzeStellung(ziel);
    this.phasen = []; this.bahn = null; this.vorher = null; this._faellt(); this.setzeStellung(ziel);
  }
  /** Das Ding in der Hand oder null (auch, wenn es schon faellt). */
  get ding() { return this.griff?.art === 'faellt' ? null : this.griff; }
  /** Alles bleibt stehen. Was die Hand haelt, haelt sie weiter. */
  stopp() { this.phasen = []; this.bahn = null; this.ziel = { ...this.q }; for (const k of this.ids) this.v[k] = 0; if (this.ding && this.ding.art !== 'haelt') this.ding.art = 'steht'; }

  /** Geste: Daumen auf seinem Weg heraus -> Finger -> Daumen auf seinem Weg hinein -> (danach) letzter Finger dazu. */
  geste(ziel, warte = 0) {
    const f = {}, d = {}; let nach = ziel.danach || null;
    for (const [k, w] of Object.entries(ziel)) if (k in this.bew) (DAUMEN.includes(k) ? d : f)[k] = this.begrenzt(k, w);
    const soll = this.phasen.length ? { ...this.ziel, ...Object.assign({}, ...this.phasen.map(p => p.ziel)) } : { ...this.q };
    const anders = (a, b, wo) => Object.entries(a).some(([k, w]) => wo(k) && Math.abs(w - b[k]) > 2);
    const finger = k => /^(?!D).*_[gvs]$/.test(k) || k === 'wo';
    const dz = Object.fromEntries(DAUMEN.map(k => [k, k in d ? d[k] : soll[k]]));
    let halt = null;
    if (!nach && greift(dz) && dz.D_sw > 25 && f.Zeige_g > 45 && (f.Zeige_v ?? soll.Zeige_v) > 50 && anders(dz, soll, () => true)) { nach = { Zeige_g: f.Zeige_g }; halt = { Zeige_g: 35, Zeige_v: 100 }; Object.assign(f, halt); }      // Daumen quer vor die Faust: der Zeigefinger schliesst immer erst zum Schluss
    const daumenNeu = anders(dz, soll, () => true), drin = greift(soll) || !this.phasen.length && (!!this.gesperrt.D || FINGER.some(n => this.gesperrt[n]?.startsWith('D_'))), rein = greift(dz);
    const fingerNeu = anders({ ...f, ...(nach || {}) }, soll, finger);
    if (!daumenNeu && !fingerNeu) { this.phasen.push({ ziel: { ...f, ...(nach || {}) }, bis: 1, warte }); return; }
    if (drin) {
      const zu = soll.Zeige_g / 90 + soll.Zeige_v / 100;                                   // Daumen quer: seine Wege gelten fuer den Zeigefinger ganz offen oder halb zu (35 Grad, Spitze ganz)
      if (soll.D_sw > 25 && zu > 0.15) this.vorher = zu > 0.9 ? { Zeige_g: 35, Zeige_v: 100 } : { Zeige_g: 0, Zeige_v: 0 };
      else if (!this.vorher && soll.Zeige_g > 35) this.vorher = { Zeige_g: 35 };
      const weg = { ...this.vorher };                                                  // z. B. OK: erst den Zeigefinger vom Daumen nehmen
      if (this.istLive) for (const n of FINGER) if (!(n + '_g' in weg) && f[n + '_g'] < this.q[n + '_g'] - 2 && (this.v[n + '_g'] < -5 || this.gesperrt[n]?.startsWith('D_'))) Object.assign(weg, { [n + '_g']: 90, [n + '_v']: 100 });      // Kamera: ging schon auf, bevor der Daumen weg war: noch einmal schliessen, sonst klemmen sich beide fest
      if (Object.keys(weg).length) this.phasen.push({ ziel: weg, bis: 0.97 });
      this.phasen.push({ ziel: DAUMEN_WEG, bahn: true, bis: 0.99 });
    }
    this.vorher = nach ? Object.fromEntries(Object.keys(nach).map(k => [k, f[k]])) : null;
    if (rein) {
      if (anders(f, soll, () => true)) this.phasen.push({ ziel: f, bis: 0.99, folgt: true, halt });
      this.phasen.push({ ziel: dz, bahn: true, bis: 1, warte: nach ? 0 : warte });
      if (nach) this.phasen.push({ ziel: nach, bis: 1, warte });
    } else this.phasen.push({ ziel: { ...f, ...dz }, bis: 1, warte, folgt: true });
  }
  /** Kamera: Finger folgen laufend, der Daumen wechselt zwischen festen Haltungen (art) auf geplanten Wegen. */
  live(finger, daumen, art) {
    if (this.ding) { if (!['auf', 'geht'].includes(this.ding.art)) this.lassLos(); return; }      // erst loslassen, dann nachmachen
    this.istLive = true;
    if (this.bahn) return;                                          // der Daumen faehrt gerade seinen Weg, die Finger warten
    if (this.phasen.length) {
      if (art === this.liveArt) { for (const p of this.phasen) if (p.folgt) { Object.assign(p.ziel, finger, p.halt); if (p.los) this.setzeStellung(p.ziel); } return; }
      this.phasen = [];                                             // Haltung hat sich schon wieder geaendert: neu planen
    }
    const klemmt = FINGER.some(n => this.gesperrt[n]?.startsWith('D_')) || this.gesperrt.D;
    this.klemmt = klemmt ? (this.klemmt || 0) + 1 : 0;
    if (art !== this.liveArt || this.klemmt > 12) { this.liveArt = art; this.klemmt = 0; this.geste({ ...finger, ...daumen }); return; }
    this.setzeStellung(art === 'frei' ? { ...finger, ...daumen } : finger);
  }
  /** Knopf oder Sprache: alles Laufende abbrechen und die Geste fahren. */
  neueGeste(ziel) { if (this.nurArm(ziel)) return this.setzeStellung(ziel); this._abbruch(); this.geste(ziel); }
  folge(liste) { this._abbruch(); for (const [z, w] of liste) this.geste(z, w); }
  /** Alles Laufende abbrechen. Haelt die Hand etwas, laesst sie es zuerst los. */
  _abbruch() { this.phasen = []; this.bahn = null; this.istLive = false; if (this.ding) this._gibt(); }

  // -------------------------------------------------------------- Greifen (fertige Griffe aus griffe.js)
  /** Hand passend oeffnen, das Ding kommt hinein, alle Finger und der Daumen schliessen gemeinsam und ziehen fest.
      mitHand: echte Hand. Sie wartet offen, bis ein Mensch das Ding hineinhaelt und zugreifen() kommt. */
  greife(id, mitHand = false) {
    const g = GRIFFE[id], art = a => () => { this.griff.art = a; }, bei = p => GREIFER.every(k => Math.abs(this.q[k] - p[k]) < 1);
    this._abbruch(); this.daneben = false; this.geste(g.vor);
    this.phasen.push({ ziel: {}, bis: 1, warte: HOLEN, los1: () => { if (bei(g.vor)) this.griff = { id, art: 'kommt', da: 0, fest: 0, seit: 0 }; else { this.phasen = []; this.daneben = true; } }, lauf: u => { if (this.griff) this.griff.da = weich(u); } });
    if (mitHand) this.phasen.push({ ziel: {}, bis: 1, warte: Infinity, wartet: true, los1: art('bereit') });
    this.phasen.push({ ziel: { ...g.druck }, bis: 1, griff: [g.zu, g.druck], nochmal: true, los1: art('zu'), ende: () => { this.griff.art = bei(g.druck) ? 'haelt' : 'steht'; } });
  }
  zugreifen() { const p = this.phasen[0]; if (p?.wartet) p.warte = 0; }
  /** Finger auf demselben Weg wieder oeffnen, das Ding wird weggenommen. */
  lassLos() { if (!this.ding) return false; this._abbruch(); return true; }
  _gibt() {
    const g = this.griff, { vor, zu } = GRIFFE[g.id], da = g.da; g.art = 'auf'; this.vorher = null;
    this.phasen.push({ ziel: { ...vor }, bis: 1, griff: g.fest ? [zu, vor] : [vor], auf: true, nochmal: true });
    this.phasen.push({ ziel: {}, bis: 1, warte: GEHEN * da, los1: () => { g.art = 'geht'; }, lauf: u => { g.da = da * (1 - weich(u)); }, ende: () => { this.griff = null; } });
    this.phasen.push({ ziel: DAUMEN_WEG, bahn: true, bis: 0.99 });                          // Daumen auf seinem fertigen Weg zurueck, dann ist die Hand frei fuer alles
  }
  /** Das Ding faellt heraus: jemand bewegt einen Finger von Hand, oder die echten Motoren sind aus. */
  _faellt() { const g = this.ding; if (!g) return; if (g.da) Object.assign(g, { art: 'faellt', ab: g.da, war: g.fest }); else this.griff = null; }
  /** So steht die echte Hand (neu verbunden oder angehalten). Das Ding bleibt nur in der Hand, wenn die Motoren an sind und sie noch fast genauso zugreift. */
  uebernimm(q, motorenAn) {
    const g = this.ding, bleibt = g && motorenAn && GREIFER.every(k => Math.abs(q[k] - this.q[k]) < 5);
    this.phasen = []; this.bahn = null; this.vorher = null; this.liveArt = null; this.setzeStellung(q, true);
    if (!bleibt) this._faellt(); else if (g.art !== 'haelt') g.art = 'steht';
  }
  /** Der Arm darf sich bewegen, waehrend die Hand etwas haelt. */
  nurArm(ziel) { return !!this.ding && Object.keys(ziel).every(k => ARM.includes(k)); }
  /** So sieht die Hand aus: das Ding haelt die Finger auf, auch wenn die Motoren schon fester ziehen. */
  sicht() {
    const f = this.griff?.fest; if (!f) return this.q;
    const { zu } = GRIFFE[this.griff.id], o = { ...this.q }; for (const k of GREIFER) o[k] += (zu[k] - o[k]) * f; return o;
  }
  /** Alle Finger und der Daumen gemeinsam auf einer geraden Linie: genau so ist der Griff gerechnet und geprueft. */
  _griffbahn(punkte, auf) {
    const p = [this.q, ...punkte].map(x => GREIFER.map(k => x[k])), v = GREIFER.map(k => MOTOR_TEMPO / Math.max(0.25, this.grad_je[k]));
    const dauer = p.slice(1).map((x, i) => 1.5 * Math.max(...x.map((w, j) => Math.abs(w - p[i][j]) / v[j])));
    return { p, ks: GREIFER, alle: true, auf, dauer, T: dauer.reduce((x, y) => x + y, 0), t: 0, v: 0 };
  }

  _phasen(dt) {
    const p = this.phasen[0];
    if (!p) return;
    this.letzteHilfe = p.nochmal || false;
    if (!p.los) {
      p.los = true; p.start = { ...this.q }; p.zeit = 0; p.ruhe = 0; p.los1?.();
      if (p.bahn) this.bahn = this._bahn(p.ziel);
      if (p.griff) this.bahn = this._griffbahn(p.griff, p.auf);
      this.setzeStellung(p.ziel);
    }
    p.zeit += dt;
    let rest = 0;
    for (const k of Object.keys(p.ziel)) {
      const ganz = Math.abs(this.ziel[k] - p.start[k]);
      if (ganz > 1) rest = Math.max(rest, Math.abs(this.ziel[k] - this.q[k]) / ganz);
    }
    const steht = this.ids.every(k => Math.abs(this.v[k]) < 0.5);
    if (steht && p.zeit > 0.3 && rest > 0.04 && !p.nochmal && !this.bahn && !this.istLive) {        // haengt fest: Daumen kurz weg, Finger zuerst, dann Daumen
      const finger = Object.fromEntries(Object.entries(this.ziel).filter(([k]) => !DAUMEN.includes(k))), daumen = Object.fromEntries(DAUMEN.map(k => [k, this.ziel[k]]));
      if (this.q.Zeige_g > 60 && greift(this.q)) this.phasen.unshift({ ziel: { Zeige_g: 35 }, bis: 0.97, nochmal: true });
      const n = this.phasen.indexOf(p);
      this.phasen.splice(n, 1, { ziel: DAUMEN_WEG, bahn: true, bis: 0.99, nochmal: true }, ...(FINGER.some(k => this.gesperrt[k] && !this.gesperrt[k].startsWith('D_')) ? [{ ziel: SPREIZ, bis: 0.9, nochmal: true }, { ziel: { ...finger, ...SPREIZ }, bis: 0.99, nochmal: true }] : []), { ziel: finger, bis: 0.99, nochmal: true }, { ziel: daumen, bahn: true, bis: 1, warte: p.warte, nochmal: true });
      return;
    }
    if (rest <= 1 - p.bis + 0.01 && !(p.griff && this.bahn) || (steht && p.zeit > 0.4 && !this.bahn)) p.ruhe += dt;
    p.lauf?.(p.warte > 0 ? Math.min(1, p.ruhe / p.warte) : 1);
    if (p.ruhe > (p.warte || 0)) { this.phasen.shift(); p.ende?.(); }
  }

  /** Ein Zeitschritt (Sekunden). */
  schritt(dt) {
    dt = Math.min(dt, 0.04);
    const g = this.griff, da = g?.da, fest = g?.fest;
    this._phasen(dt);
    if (this.griff?.fest) this.griff.seit += dt;
    if (g?.art === 'faellt') { g.da -= g.ab * dt / FALLEN; g.fest = g.war * Math.max(0, g.da / g.ab); if (g.da <= 0) this.griff = null; }
    const ding = this.griff !== g || g?.da !== da || g?.fest !== fest;             // das Ding bewegt sich, auch wenn die Finger stehen
    const neu = {};
    let bewegt = false;
    for (const k of this.ids) {
      const vmax = MOTOR_TEMPO * this.tempo / Math.max(0.25, this.grad_je[k]), a = vmax / ANLAUF;
      const rest = this.ziel[k] - this.q[k];
      const soll = Math.sign(rest) * Math.min(vmax, Math.sqrt(2 * a * Math.abs(rest)) * 0.9, Math.abs(rest) / dt);
      const v = this.v[k] + Math.max(-a * dt, Math.min(a * dt, soll - this.v[k]));
      neu[k] = this.begrenzt(k, Math.abs(rest) < 0.02 ? this.ziel[k] : this.q[k] + v * dt);
      if ((this.ziel[k] - neu[k]) * rest < 0) neu[k] = this.ziel[k];
      if (neu[k] !== this.q[k]) bewegt = true;
    }
    const B = this.bahn, vorT = B?.t;
    if (B) {                                                      // Daumen (oder beim Greifen alle) faehrt seinen gesuchten Weg gemeinsam ab
      B.v = Math.min(this.tempo, B.v + dt * this.tempo / ANLAUF, 0.06 + Math.sqrt(2 * Math.max(0, B.T - B.t) * this.tempo / ANLAUF));
      B.t = Math.min(B.T, B.t + B.v * dt);
      let i = 0, t = B.t;
      while (i < B.dauer.length - 1 && t > B.dauer[i]) t -= B.dauer[i++];
      const u = B.dauer[i] > 0 ? Math.min(1, t / B.dauer[i]) : 1;
      B.ks.forEach((k, j) => { neu[k] = B.p[i][j] + (B.p[i + 1][j] - B.p[i][j]) * u; if (neu[k] !== this.q[k]) bewegt = true; });
    }
    this.gesperrt = {};
    if (!bewegt) { for (const k of this.ids) this.v[k] = 0; if (B && B.t >= B.T) this.bahn = null; if (B?.alle) this._anliegen(B); return !!this.bahn || ding; }
    const alt = { ...this.q };
    for (const k of ['dreh', 'hgb', 'hgs']) this.q[k] = neu[k];                    // stossen nirgends an (geprueft)
    if (B?.alle) {                                                // Greifen: alle zusammen, darum auch die ganze Haltung auf einmal pruefen
      const probe = { ...this.q }; for (const k of B.ks) probe[k] = neu[k];
      const e = this.waechter ? this.engste(probe, null) : { d: 1 };
      if (e.d >= -0.1 || e.d >= this.engste(this.q, null).d - 1e-4) this.q = probe; else this.gesperrt[e.paar.ga] = e.paar.b;
    } else for (const gr of ['wo', ...FINGER, 'D']) {
      const ks = gr === 'wo' ? ['wo'] : gr === 'D' ? DAUMEN : [gr + '_s', gr + '_g', gr + '_v'];
      if (ks.every(k => neu[k] === this.q[k])) continue;
      this._gruppe(gr, ks, neu, gr === 'D' && B ? 0.08 : 0);
    }
    if (B) {
      if (B.ks.every(k => this.q[k] === neu[k])) { B.klemmt = 0; if (B.t >= B.T) this.bahn = null; if (B.alle) this._anliegen(B); }
      else if (B.alle) { B.t = vorT; B.v = 0; B.klemmt = (B.klemmt || 0) + dt; if (B.klemmt > 0.5) { this.bahn = null; this.ziel = { ...this.q }; } }
      else {                                                      // ein Finger ist noch im Weg: auf dem Weg warten, nie hinterherspringen
        for (const k of DAUMEN) this.q[k] = alt[k];
        B.t = vorT; B.v = 0; B.klemmt = (B.klemmt || 0) + dt;
        if (B.klemmt > 0.3) { this.bahn = null; if (B.nochmal < 2) { const n = this._bahn(B.ziel); if (this.bahnGefunden) { n.nochmal = B.nochmal + 1; this.bahn = n; } } }      // Finger steht dort fest: neuen Weg um ihn herum suchen
      }
    }
    for (const k of this.ids) this.v[k] = (this.q[k] - alt[k]) / dt;
    return true;
  }

  /** Merkt sich, ob die Finger gerade am Ding anliegen (zwischen "zu" und "druck"). */
  _anliegen(B) { if (this.griff) this.griff.fest = +(B.dauer.length > 1 && (B.auf ? B.t < B.dauer[0] : B.t > B.dauer[0])); }

  // -------------------------------------------------------------- Weg-Suche fuer den Daumen (5 Bewegungen, Finger stehen still)
  _bahn(ziel) {
    const a = DAUMEN.map(k => this.q[k]), b = DAUMEN.map(k => ziel[k] ?? this.ziel[k]);
    const echt = this.q, fast = { ...echt };                        // Finger sind schon fast am Ziel: den Weg fuer dort suchen, wo sie gleich stehen
    for (const n of FINGER) for (const k of [n + '_g', n + '_v', n + '_s']) if (Math.abs(this.ziel[k] - echt[k]) < 0.05 * (this.bew[k].bis - this.bew[k].von)) fast[k] = this.ziel[k];
    if (this.waechter && this.engste(fast, null).d >= 0) this.q = fast;
    const weg = this.waechter ? this.sucheWeg(a, b, 2500, 12345, 80, 120) : [a, b];
    this.q = echt; this.bahnGefunden = !!weg;
    const p = weg ? [a, ...weg.slice(1, -1), b] : [a, b], v = DAUMEN.map(k => MOTOR_TEMPO / Math.max(0.25, this.grad_je[k]));
    const dauer = p.slice(1).map((x, i) => Math.max(...x.map((w, j) => Math.abs(w - p[i][j]) / v[j])));
    return { p, ks: DAUMEN, dauer, T: dauer.reduce((x, y) => x + y, 0), t: 0, v: 0, ziel, nochmal: 0 };
  }
  _daumenFrei(x, luft) {
    const q = { ...this.q };
    DAUMEN.forEach((k, j) => { q[k] = x[j]; });
    return this.engste(q, NUR_DAUMEN, luft).d >= luft;
  }
  _strecke(a, b, luft) {
    const n = Math.ceil(Math.max(...a.map((w, j) => Math.abs(b[j] - w))) / 1.5) || 1;
    for (const teil of [4, 1]) for (let i = teil; i <= n; i += teil) if ((teil === 4 || i % 4) && !this._daumenFrei(a.map((w, j) => w + (b[j] - w) * i / n), luft)) return false;
    return true;
  }
  /** Fertige Wege gelten oft auch bei etwas anderen Fingern. Man darf mittendrin einsteigen. frei(w) prueft mit den Fingern von jetzt. */
  _bekannt(a, b, frei) {
    const weit = (x, y) => Math.max(...x.map((w, j) => Math.abs(w - y[j]))), L = [];
    for (const { p } of FERTIGE_WEGE) for (const w of [p, [...p].reverse()]) if (weit(w.at(-1), b) < 6) for (let i = 0; i < w.length - 1; i++) L.push([weit(a, w[i]), [a, ...w.slice(i ? i : weit(a, w[0]) < 6 ? 1 : 0, -1), b]]);
    return L.sort((x, y) => x[0] - y[0]).slice(0, 16).find(x => frei(x[1]))?.[1] || null;
  }
  _schluessel(a, b) { return [a, b, FINGER.map(n => [this.q[n + '_g'], this.q[n + '_v'], this.q[n + '_s']])].flat(2).map(w => Math.round(w / 5)).join(); }
  /** Zwei Such-Baeume wachsen aufeinander zu, danach wird der Weg gekuerzt. Gibt Stuetzpunkte oder null. */
  kuerze(weg, luft, zufall, n) {
    for (let i = 0; i < n && weg.length > 2; i++) {
      const u = Math.floor(zufall() * (weg.length - 2)), w = u + 2 + Math.floor(zufall() * (weg.length - u - 2));
      if (this._strecke(weg[u], weg[w], luft)) weg.splice(u + 1, w - u - 1);
    }
    return weg;
  }
  sucheWeg(a, b, versuche = 900, start = 12345, kuerzen = 80, ms = 1e9) {
    const t0 = performance.now();
    const schl = this._schluessel(a, b);
    const alt = this.wege.get(schl), frei = (w, l = 0) => w.every((x, i) => !i || this._strecke(w[i - 1], x, l));
    if (alt && frei([a, ...alt.slice(1, -1), b])) return alt;
    const ende = this.engste({ ...this.q, ...Object.fromEntries(DAUMEN.map((k, j) => [k, b[j]])) }, NUR_DAUMEN).d;
    const luft = Math.min(0.4, ende - 0.05, this.engste(this.q, NUR_DAUMEN).d - 0.05);
    let weg = null;
    if (ende >= 0) {
      const um = DAUMEN.map(k => DAUMEN_WEG[k]), stueck = (x, y) => this._strecke(x, y, luft) ? [x, y] : this._bekannt(x, y, w => frei(w, Math.min(0, luft)));
      weg = stueck(a, b);
      if (!weg) {
        let r = start; const zufall = () => { r = (r + 0x6D2B79F5) | 0; let t = Math.imul(r ^ (r >>> 15), 1 | r); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        const x = stueck(a, um), y = x && stueck(um, b); if (y) weg = [...x, ...y.slice(1)];                               // erst ueber die Haltung "Daumen weg" probieren, von dort sind gute Wege bekannt
        const gr = DAUMEN.map(k => [this.bew[k].von, this.bew[k].bis - this.bew[k].von]);
        const T = [[{ x: a, v: null }], [{ x: b, v: null }]], weit = (x, y) => Math.hypot(...x.map((w, j) => (w - y[j]) / gr[j][1]));
        const wachse = (t, ziel) => {                              // vom naechsten Knoten Richtung Ziel, so weit es frei ist
          let n = t[0]; for (const k of t) if (weit(k.x, ziel) < weit(n.x, ziel)) n = k;
          for (;;) {
            const d = weit(n.x, ziel); if (d < 1e-6) return [n, true];
            const s = Math.min(1, 0.12 / d), x = n.x.map((w, j) => w + (ziel[j] - w) * s);
            if (!this._strecke(n.x, x, luft)) return [n, false];
            n = { x, v: n }; t.push(n);
            if (s === 1) return [n, true];
          }
        };
        const kette = k => { const o = []; for (; k; k = k.v) o.push(k.x); return o; };
        for (let i = 0; i < versuche && !weg && performance.now() - t0 < ms; i++) {
          const [n1] = wachse(T[i % 2], gr.map(([u, w]) => u + zufall() * w)), [n2, da] = wachse(T[1 - i % 2], n1.x);
          if (da) { const x = kette(n1).reverse(), y = kette(n2).slice(1); weg = [...x, ...y]; if (i % 2) weg.reverse(); }
        }
        if (weg) this.kuerze(weg, luft, zufall, kuerzen);
      }
    }
    this.wege.set(schl, weg);
    return weg;
  }

  /** streift: um so viel mm darf der geplante Daumenweg die eingerechnete Luft (0,25 mm) unterschreiten. */
  _gruppe(gr, ks, neu, streift = 0) {
    const probe = { ...this.q };
    for (const k of ks) probe[k] = neu[k];
    if (!this.waechter) { this.q = probe; return; }
    const S = new Set(gr === 'wo' ? ['klappe', 'Ring', 'Klein'] : [gr]);
    const e = this.engste(probe, S);
    if (e.d >= -streift) { this.q = probe; return; }
    const vorher = this.engste(this.q, S).d;
    if (e.d >= vorher - 1e-4) { this.q = probe; return; }                          // wird nicht enger: Heraus-Bewegung erlaubt
    const p = e.paar, wer = p.ga === gr || S.has(p.ga) ? p.b : p.a;
    this.gesperrt[gr] = wer;
    for (const k of ks) {                                                          // einzeln versuchen: am Hindernis entlang gleiten
      if (neu[k] === this.q[k]) continue;
      const t = { ...this.q, [k]: neu[k] }, d = this.engste(t, S).d;
      if (d >= 0 || d >= this.engste(this.q, S).d - 1e-4) this.q = t;
    }
  }
  static teilName(g) {
    if (g === 'hand' || g === 'klappe') return 'die Handfläche';
    const n = g.split('_')[0];
    return n === 'D' ? 'den Daumen' : n === 'Klein' ? 'den kleinen Finger' : 'den ' + FINGER_NAME[n];
  }
}

// ---------------------------------------------------------------- Gesten
const SPREIZ = { Zeige_s: 8, Mittel_s: 1, Ring_s: -6, Klein_s: -14 };
const NUR_DAUMEN = new Set(['D']);
const weich = u => u * u * (3 - 2 * u);
const greift = q => q.D_sw > 8 || Math.abs(q.D_ro) > 35 || q.D_g > 25 || q.D_v > 30;
const DAUMEN_WEG = { D_sw: -11.6, D_ro: -19.8, D_s: 0, D_g: 0, D_v: 0 };
const fi = (n, g, v, s) => ({ [n + '_g']: g, [n + '_v']: v, [n + '_s']: s });
const D = (sw, ro, s, g, v) => ({ D_sw: sw, D_ro: ro, D_s: s, D_g: g, D_v: v });
const zu = (n, s = 0) => fi(n, 90, n === 'Klein' ? 78 : 100, s);
const gerade = (n, s = 0) => fi(n, 0, 0, s);
const alle = f => Object.assign({}, ...FINGER.map(f));
const ruhe = { hgb: 0, hgs: 0, wo: 0 };
const OFFEN = { ...ruhe, ...gerade('Zeige', 8), ...gerade('Mittel', 1), ...gerade('Ring', -6), ...gerade('Klein', -14), ...D(-11.6, -19.8, 0, 0, 0) };
const FAUST = { ...ruhe, ...alle(zu), ...D(46.4, -68.9, -20, 1, 59.2) };
export const GESTEN = {
  offen: { name: 'Offen', worte: ['offen', 'öffnen', 'auf', 'aufmachen', 'papier', 'hand auf'], ziel: OFFEN },
  faust: { name: 'Faust', worte: ['faust', 'zu', 'zumachen', 'stein', 'hand zu'], ziel: { ...FAUST, Zeige_g: 35, danach: { Zeige_g: 90 } } },
  peace: { name: 'Peace', worte: ['peace', 'pies', 'frieden', 'schere', 'victory'], ziel: { ...FAUST, ...gerade('Zeige', 10), ...gerade('Mittel', -7), ...zu('Ring', -6), ...zu('Klein', -8) } },
  hoch: { name: 'Daumen hoch', worte: ['daumen hoch', 'super', 'top', 'like', 'gut'], ziel: { ...FAUST, ...D(0, 0, 0, 0, 0) } },
  ok: { name: 'OK', worte: ['okay', 'ok', 'o.k.', 'perfekt'], ziel: { ...ruhe, ...fi('Zeige', 15, 8, 0), danach: { Zeige_g: 49, Zeige_v: 73 }, ...fi('Mittel', 14, 8, 0), ...fi('Ring', 7, 6, -4), ...fi('Klein', 2, 4, -12), ...D(-16.4, 54.7, 2.4, 59.5, 0) } },
  zeigen: { name: 'Zeigen', worte: ['zeigen', 'zeig', 'zeigefinger', 'da'], ziel: { ...FAUST, ...gerade('Zeige') } },
  rock: { name: 'Rock', worte: ['rock', 'metal', 'heavy metal'], ziel: { ...FAUST, ...gerade('Zeige', 4), ...gerade('Klein', -8) } },
  locker: { name: 'Locker', worte: ['locker', 'shaka', 'hang loose', 'telefon'], ziel: { ...FAUST, ...gerade('Klein', -18), ...D(0, 0, 18, 0, 0) } },
};
export const zahl = n => n === 1 ? { ...FAUST, ...D(0, 0, 8, 0, 0) } : n === 4 ? { ...OFFEN, ...D(46.4, -68.9, -20, 1, 50) }
  : n === 5 ? OFFEN : { ...FAUST, ...D(0, 0, 8, 0, 0), ...gerade('Zeige', 6), ...(n === 3 ? { ...gerade('Mittel', -3), ...zu('Ring', -5), ...zu('Klein', -8) } : {}) };
export const FOLGEN = {
  zaehlen: { name: 'Zählen 1–5', worte: ['zählen', 'zähle', 'zähl', 'eins zwei drei'], liste: () => [1, 2, 3, 4, 5].map(n => [zahl(n), 0.7]) },
  winken: { name: 'Winken', worte: ['winken', 'wink', 'hallo', 'tschüss'], liste: () => [[OFFEN, 0.1], ...[22, -22, 22, -22, 22, 0].map(s => [{ hgs: s }, 0])] },
  welle: { name: 'Welle', worte: ['welle', 'fingerwelle'], liste: () => [[OFFEN, 0.1], [{ ...fi('Klein', 80, 60, -14) }, 0], [{ ...fi('Ring', 80, 60, -6) }, 0], [{ ...fi('Mittel', 80, 60, 1) }, 0], [{ ...fi('Zeige', 80, 60, 8) }, 0.15],
    ...['Klein', 'Ring', 'Mittel', 'Zeige'].map((n, i) => [gerade(n, [-14, -6, 1, 8][i]), 0])] },
  ssp: { name: 'Schere, Stein, Papier', worte: ['schere stein papier', 'spielen', 'spiel', 'schnick schnack schnuck'], liste: (z = Math.random()) => [[GESTEN.faust.ziel, 0.1], ...[-18, 6, -18, 6, -18, 0].map(b => [{ hgb: b }, 0]), [[GESTEN.faust, GESTEN.peace, GESTEN.offen][Math.min(2, Math.floor(z * 3))].ziel, 0.5]] },
};
const ZAHLWORT = { eins: 1, ein: 1, 1: 1, zwei: 2, 2: 2, drei: 3, 3: 3, vier: 4, 4: 4, fünf: 5, 5: 5 };

const FINGERWORT = [[/klein\w* finger|kleinfinger/, 'Klein'], [/ringfinger/, 'Ring'], [/mittelfinger/, 'Mittel'], [/zeigefinger/, 'Zeige'], [/daumen/, 'D']];
function einzeln(t) {
  if (/ (drehen|dreh|umdrehen) /.test(t)) return { art: 'geste', id: 'dreh', name: 'Drehen', ziel: { dreh: / (links|zurück) /.test(t) ? -80 : / (gerade|mitte|vorn) /.test(t) ? 0 : 80 } };
  const f = FINGERWORT.find(([r]) => r.test(t)); if (!f) return null;
  const n = f[1], zuW = / (beugen|beug|krumm|zu|runter|einklappen|schließen) /.test(t), aufW = / (strecken|streck|gerade|auf|ausklappen|öffnen) /.test(t) || (n !== 'D' && / hoch /.test(t));
  if (!zuW && !aufW) return null;
  const ziel = n === 'D' ? { ...DAUMEN_WEG, D_g: zuW ? 40 : 0, D_v: zuW ? 60 : 0 } : { [n + '_g']: zuW ? 90 : 0, [n + '_v']: zuW ? (n === 'Klein' ? 78 : 100) : 0 };
  return { art: 'geste', id: n + (zuW ? '_zu' : '_auf'), name: FINGER_NAME[n] + (zuW ? ' beugen' : ' strecken'), ziel };
}
/** Gesprochener oder getippter Satz -> { art, id, name, ziel | liste } oder null. Das laengste passende Wort gewinnt. */
export function befehl(satz) {
  const t = ' ' + String(satz).toLowerCase().replace(/[!?.,;:]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  if (/ (stopp|stop|anhalten) /.test(t)) return { art: 'stopp', name: 'Stopp' };
  if (/ (loslassen|los lassen|fallen lassen|fallenlassen|weglegen) | lass .*\blos | leg .*\b(weg|hin) /.test(t)) return { art: 'los', id: '', name: 'Loslassen' };
  for (const [id, g] of Object.entries(GRIFFE)) if (g.worte.some(w => t.includes(' ' + w + ' '))) return { art: 'griff', id, ...g };      // "nimm den Ball", auch "halt den Ball fest"
  if (/ (zugreifen|zupacken|(greif|greife|fass|pack) zu) /.test(t)) return { art: 'zu', id: '', name: 'Zugreifen' };
  if (/ halt /.test(t)) return { art: 'stopp', name: 'Stopp' };
  const einer = einzeln(t); if (einer) return einer;
  let best = null, n = 0;
  for (const [art, L] of [['geste', GESTEN], ['folge', FOLGEN]]) for (const [id, g] of Object.entries(L)) for (const w of g.worte)
    if (w.length > n && t.includes(' ' + w.replace(/\./g, ' ').trim() + ' ')) { best = { art, id, ...g }; n = w.length; }
  if (best) return best;
  for (const w of t.trim().split(' ')) if (w in ZAHLWORT) return { art: 'geste', id: 'zahl' + ZAHLWORT[w], name: 'Zahl ' + ZAHLWORT[w], ziel: zahl(ZAHLWORT[w]) };
  return null;
}
