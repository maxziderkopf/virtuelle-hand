// Die sechs Dinge zum Greifen als 3D-Koerper. Nullpunkt = Mitte, y-Achse = Achse des Dings (u in griffe.js), Masse in mm.
import * as T from './three.module.js';
import { GRIFFE } from './griffe.js';
const RUND = 72, HART = Math.cos(35 * Math.PI / 180), DECKE = 1e9;

/** Drehteil aus einem Umriss [Abstand von der Achse, Hoehe]. Scharfe Kanten bleiben scharf. baender: [bis zu dieser Hoehe, Farbe] von unten nach oben. */
function drehteil(umriss, baender, stoff = {}, schatten = true) {
  const p = [umriss[0]], P = [], N = [], C = [], I = [], farbe = new T.Color();
  for (const b of umriss.slice(1)) {                                                    // an den Farbgrenzen teilen
    const a = p.at(-1), h = baender.map(x => x[0]).filter(w => w > Math.min(a[1], b[1]) + 1e-6 && w < Math.max(a[1], b[1]) - 1e-6); if (b[1] < a[1]) h.reverse();
    for (const w of h) p.push([a[0] + (b[0] - a[0]) * (w - a[1]) / (b[1] - a[1]), w]); p.push(b);
  }
  const n = p.slice(1).map((b, i) => { const r = b[0] - p[i][0], h = b[1] - p[i][1], l = Math.hypot(r, h); return [h / l, -r / l]; }), glatt = (i, k) => { const a = n[i], b = n[k]; if (!b || a[0] * b[0] + a[1] * b[1] < HART) return a; const l = Math.hypot(a[0] + b[0], a[1] + b[1]); return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]; };
  n.forEach((_, i) => {
    const o = P.length / 3, m = (p[i][1] + p[i + 1][1]) / 2; farbe.set(baender.find(([h]) => m < h)[1]);
    for (const [[r, h], [nr, nh]] of [[p[i], glatt(i, i - 1)], [p[i + 1], glatt(i, i + 1)]]) for (let k = 0; k <= RUND; k++) { const w = k / RUND * 2 * Math.PI, c = Math.cos(w), s = Math.sin(w); P.push(r * c, h, r * s); N.push(nr * c, nh, nr * s); C.push(farbe.r, farbe.g, farbe.b); }
    for (let k = 0; k < RUND; k++) { const a = o + k, b = a + RUND + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  });
  const g = new T.BufferGeometry(); for (const [name, w] of [['position', P], ['normal', N], ['color', C]]) g.setAttribute(name, new T.Float32BufferAttribute(w, 3)); g.setIndex(I);
  const x = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, ...stoff })); x.castShadow = schatten; x.receiveShadow = true; return x;
}
const rohr = (kurve, r, farbe, zu = false) => { const x = new T.Mesh(new T.TubeGeometry(kurve, zu ? 160 : 12, r, 8, zu), new T.MeshStandardMaterial({ color: farbe, roughness: 0.8 })); x.castShadow = x.receiveShadow = true; return x; };

const BAU = {
  ball: g => {                                                                          // Tennisball: Die Naht liegt genau auf der Kugel
    const naht = new T.Curve(), a = 0.72 * g.r, b = 0.28 * g.r, c = 2 * Math.sqrt(a * b); naht.getPoint = (t, o = new T.Vector3()) => { const w = t * 2 * Math.PI; return o.set(a * Math.cos(w) + b * Math.cos(3 * w), a * Math.sin(w) - b * Math.sin(3 * w), c * Math.sin(2 * w)); };
    const k = new T.Mesh(new T.SphereGeometry(g.r, 64, 40), new T.MeshStandardMaterial({ color: 0xcfe03a, roughness: 0.95 })); k.castShadow = k.receiveShadow = true; return [k, rohr(naht, 0.8, 0xf6f7ea, true)];
  },
  flasche: g => {                                                                       // durchsichtig, mit Schild und Deckel
    const i = g.umriss.findIndex(([r, h]) => h > 104.5), hals = g.umriss.slice(0, i);
    return [drehteil(hals, [[DECKE, 0xc6edf7]], { transparent: true, opacity: 0.42, roughness: 0.12, depthWrite: false }, false), drehteil([[32.7, -44], [32.7, 14]], [[-34, 0xff5a36], [4, 0xffffff], [DECKE, 0xff5a36]], { side: T.DoubleSide }), drehteil([[0, hals.at(-1)[1]], ...g.umriss.slice(i)], [[DECKE, 0xff5a36]])];
  },
  becher: g => [drehteil([...g.umriss.slice(0, -1), [39.2, 46], [37.2, 42], [27.4, -46], [0, -46]], [[-20, 0xfbf8f1], [16, 0x1f8a70], [DECKE, 0xfbf8f1]], { roughness: 0.8 })],     // oben offen
  stift: g => [drehteil(g.umriss, [[-69, 0x2b2b2e], [-58, 0xe2b97f], [58, 0x2f6fe0], [64, 0xd5dbde], [DECKE, 0xef8f8a]])],
  ei: g => [drehteil(g.umriss, [[DECKE, 0xfff6e8]], { roughness: 0.6 })],
  apfel: g => {
    const h = g.umriss.at(-1)[1], stiel = new T.CatmullRomCurve3([[0, h - 3, 0], [0.4, h + 5, 0], [2.6, h + 13, 0]].map(x => new T.Vector3(...x))); return [drehteil(g.umriss, [[DECKE, 0xd3302a]], { roughness: 0.32 }), rohr(stiel, 1.3, 0x6b4a2a)];
  },
};
/** Neues Ding als Gruppe */
export function baueDing(id) { const x = new T.Group(); x.add(...BAU[id](GRIFFE[id])); return x; }
