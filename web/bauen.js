// Bau-Anleitung in 3D: zeigt je Schritt, welche Teile und Schrauben wohin kommen. Daten: zusammenbau/daten.py
import * as T from './three.module.js';
import { OrbitControls } from './OrbitControls.js';
import { form } from './bild.js';
import { kabelplan } from './kabel.js';

const $ = id => document.getElementById(id);
const neu = (tag, klasse, text) => { const e = document.createElement(tag); if (klasse) e.className = klasse; if (text !== undefined) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
const merk = { lies(k, sonst) { try { return JSON.parse(localStorage.getItem('hand.bau.' + k)) ?? sonst; } catch { return sonst; } }, setz(k, w) { try { localStorage.setItem('hand.bau.' + k, JSON.stringify(w)); } catch { /* dann eben nicht */ } } };
const FARBEN = [0xff5a36, 0x4fc3f7, 0xb79bff, 0x74dd92, 0xff9ecb, 0xffa94d, 0xd4e157, 0x4dd0c1, 0xf06292, 0x9fa8ff], SCHRAUBE = 0xffd23f, MUTTER = 0x7bf26a, FERTIG = 0x8fb3bb, VORBEREITET = 0xead9c0;
const css = f => '#' + f.toString(16).padStart(6, '0'), zwei = n => String(n).padStart(2, '0'), ruhig = matchMedia('(prefers-reduced-motion: reduce)');

// ---------------------------------------------------------------- Laden
async function hole(name, fertig) {
  const a = await fetch('./' + name); if (!a.ok) throw new Error(name + ' ' + a.status); if (!a.body) return a.blob();
  const l = a.body.getReader(), t = []; let n = 0; for (;;) { const { done, value } = await l.read(); if (done) break; t.push(value); n += value.length; fertig?.(n); } return new Blob(t);
}
let D, puffer;
try {
  const [d, p] = await Promise.all([hole('bau_daten.json'), hole('bau_netze.bin', n => { $('ladebalken').style.width = Math.min(100, n / 2e4) + '%'; })]);
  D = JSON.parse(await d.text()); puffer = await p.arrayBuffer();
} catch (e) { $('ladetext').textContent = 'Die Teile konnten nicht geladen werden. Prüfe das Internet und lade die Seite neu.'; $('ladebalken').parentNode.remove(); throw e; }

// ---------------------------------------------------------------- Formen
const formen = new Map(), geo = i => { if (!formen.has(i)) formen.set(i, form([D.formen[i]], puffer)); return formen.get(i); };
/** Schraube oder Mutter: z = 0 ist die Aussenseite vom Kopf, die Spitze zeigt nach +z. */
function schraube(t) {
  const P = [], N = [], C = [], r = t.d / 2, m4 = t.d === 4;
  const dreieck = (a, b, c, hell) => { const u = new T.Vector3().subVectors(b, a), n = u.cross(new T.Vector3().subVectors(c, a)).normalize(); for (const v of [a, b, c]) { P.push(v.x, v.y, v.z); N.push(n.x, n.y, n.z); C.push(hell, hell, hell); } };
  const ring = (r, z, n, d = 0) => Array.from({ length: n }, (_, i) => new T.Vector3(Math.cos((i + d) / n * 2 * Math.PI) * r, Math.sin((i + d) / n * 2 * Math.PI) * r, z));
  const band = (A, B, hell = 1) => A.forEach((a, i) => { const j = (i + 1) % A.length; dreieck(a, A[j], B[j], hell); dreieck(a, B[j], B[i], hell); });
  const deckel = (A, z, hell = 1, unten) => { const m = new T.Vector3(0, 0, z); A.forEach((a, i) => { const b = A[(i + 1) % A.length]; unten ? dreieck(m, b, a, hell) : dreieck(m, a, b, hell); }); };
  if (t.k === 'mutter') {
    const s = (m4 ? 7 : 5.5) / Math.sqrt(3), A = ring(s, 0, 6), B = ring(s, t.l, 6), a = ring(r, 0, 24), b = ring(r, t.l, 24);
    band(A, B); band(b, a, .6);
    for (const [G, g, u] of [[A, a, 1], [B, b, 0]]) for (let i = 0; i < 24; i++) { const j = (i + 1) % 24, k = Math.floor(i / 4), v = [G[k], g[i], g[j]]; u ? dreieck(v[0], v[1], v[2], 1) : dreieck(v[0], v[2], v[1], 1); if (i % 4 === 3) { const w = [G[k], g[j], G[(k + 1) % 6]]; u ? dreieck(w[0], w[1], w[2], 1) : dreieck(w[0], w[2], w[1], 1); } }
  } else {
    const h = t.k === 'senk' ? 1.7 : m4 ? 4 : 3, R = t.k === 'senk' ? 3 : m4 ? 3.5 : 2.75, k = t.k === 'senk' ? r : R, n = 28, sk = (t.k === 'senk' ? 2 : m4 ? 3 : 2.5) / Math.sqrt(3);
    deckel(ring(R, 0, n), 0, 1, true); band(ring(R, 0, n), ring(k, h, n)); if (k > r) deckel(ring(k, h, n), h, .85); band(ring(r, h, n), ring(r, t.l, n), .8); deckel(ring(r, t.l, n), t.l, .8); deckel(ring(sk, -.04, 6), -.04, .12, true);
  }
  const g = new T.BufferGeometry(); for (const [k, v] of [['position', P], ['normal', N], ['color', C]]) g.setAttribute(k, new T.Float32BufferAttribute(v, 3)); g.computeBoundingSphere(); return g;
}
/** Rohr entlang einer Punkt-Liste (Schlauch oder Seil), 6-eckig. */
function rohr([o, n], radius) {
  const q = new Float32Array(puffer, o, n * 3), p = Array.from({ length: n }, (_, i) => new T.Vector3(q[i * 3], q[i * 3 + 1], q[i * 3 + 2])), P = [], N = [], I = [];
  const t = p.map((_, i) => new T.Vector3().subVectors(p[Math.min(n - 1, i + 1)], p[Math.max(0, i - 1)]).normalize()), u = new T.Vector3(1, 0, 0); if (Math.abs(t[0].x) > .8) u.set(0, 1, 0);
  p.forEach((a, i) => {
    u.addScaledVector(t[i], -u.dot(t[i])).normalize(); const v = new T.Vector3().crossVectors(t[i], u);
    for (let k = 0; k < 6; k++) { const w = k / 3 * Math.PI, x = new T.Vector3().addScaledVector(u, Math.cos(w)).addScaledVector(v, Math.sin(w)); N.push(x.x, x.y, x.z); P.push(a.x + x.x * radius, a.y + x.y * radius, a.z + x.z * radius); if (i) { const l = (k + 1) % 6, c = i * 6, d = c - 6; I.push(d + k, d + l, c + l, d + k, c + l, c + k); } }
  });
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setIndex(I); g.computeBoundingSphere(); return g;
}

// ---------------------------------------------------------------- Buehne
class Buehne {
  constructor(canvas) {
    this.canvas = canvas; const r = this.r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.szene = new T.Scene(); this.kamera = new T.PerspectiveCamera(26, 1, 5, 6000); this.szene.add(this.kamera);
    this.szene.add(new T.HemisphereLight(0xffffff, 0x3b7480, 1.7));
    const s = new T.DirectionalLight(0xfff4e6, 1.9); s.position.set(420, 900, 700); const k = new T.DirectionalLight(0xffffff, 1.1); k.position.set(-.4, .6, 1); this.kamera.add(k, k.target); k.target.position.set(0, 0, -1); this.szene.add(s);
    this.wurzel = new T.Group(); this.wurzel.rotation.x = -Math.PI / 2; this.szene.add(this.wurzel);
    this.tisch = new T.Group(); this.tisch.matrixAutoUpdate = false; this.wurzel.add(this.tisch);
    const m = (f, x) => new T.MeshStandardMaterial({ color: f, roughness: .55, metalness: .02, side: T.DoubleSide, ...x });
    this.stoff = { hauch: m(FERTIG, { transparent: true, opacity: .09, depthWrite: false }), fertig: m(FERTIG), glas: m(FERTIG, { transparent: true, opacity: .2, depthWrite: false }), alt: m(VORBEREITET), neu: FARBEN.map(f => m(f)) };
    this.glas = false; this.teile = new Map(); this.seil = new Map(); this.fahrt = null; this.lauf = null; this.neu = true;
    const eisen = () => m(0xffffff, { vertexColors: true, metalness: .25, roughness: .4 });
    this.eisen = D.typen.map(t => { const g = schraube(t), n = D.teile.filter(x => x.t !== undefined && D.typen[x.t] === t).length; return ['fertig', 'neu'].map(a => { const x = new T.InstancedMesh(g, a === 'neu' ? eisen() : eisen(), n); x.count = 0; x.frustumCulled = false; x.userData.wer = []; this.tisch.add(x); return x; }); });
    const k2 = document.createElement('canvas'); k2.width = k2.height = 64; const x2 = k2.getContext('2d'); x2.lineWidth = 7; x2.strokeStyle = '#fff'; x2.beginPath(); x2.arc(32, 32, 26, 0, 7); x2.stroke();
    this.ringe = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({ map: new T.CanvasTexture(k2), color: MUTTER, size: 17, sizeAttenuation: false, transparent: true, depthTest: false })); this.ringe.frustumCulled = false; this.ringe.renderOrder = 5; this.tisch.add(this.ringe);
    this.linien = new T.LineSegments(new T.BufferGeometry(), new T.LineDashedMaterial({ color: 0xffffff, dashSize: 3, gapSize: 3, transparent: true, opacity: .75 })); this.linien.frustumCulled = false; this.tisch.add(this.linien);
    this.steuer = new OrbitControls(this.kamera, canvas); Object.assign(this.steuer, { enableDamping: true, dampingFactor: .12, minDistance: 40, maxDistance: 3200, rotateSpeed: .85, screenSpacePanning: true });
    this.details = Object.entries(D.details).map(([i, f]) => [+i, f.map(n => { const x = new T.Mesh(geo(n), m((([a, b, c]) => a << 16 | b << 8 | c)(D.formen[n].farbe))); x.matrixAutoUpdate = false; x.userData.i = +i; x.visible = false; this.tisch.add(x); return x; })]);
    this.kabel = new Map(); this.marken = [];
    this.steuer.addEventListener('change', () => { this.neu = true; }); this.steuer.addEventListener('start', () => { this.fahrt = null; });
  }
  lage(i, M = new T.Matrix4()) {
    const t = D.teile[i];
    if (t.m) return M.set(...t.m, 0, 0, 0, 1);
    const z = new T.Vector3(...t.a), x = new T.Vector3(...t.q), y = new T.Vector3().crossVectors(z, x); return M.makeBasis(x, y, z).setPosition(...t.p);
  }
  teil(i) { let x = this.teile.get(i); if (!x) { x = new T.Mesh(geo(D.teile[i].f), this.stoff.fertig); x.matrixAutoUpdate = false; x.userData.i = i; this.teile.set(i, x); this.tisch.add(x); } return x; }
  strang(i, art) {
    const k = art + i; let x = this.seil.get(k);
    if (!x) { const s = D.seile[i]; x = new T.Mesh(rohr(art === 'r' ? s.r : s.s, art === 'r' ? 1 : .55), new T.MeshStandardMaterial({ roughness: .5, transparent: true })); x.userData.s = i; this.seil.set(k, x); this.tisch.add(x); }
    return x;
  }

  /** Kabel nr als Gitter-Liste: Linien, Stecker, Steckstelle */
  leitung(nr) {
    let l = this.kabel.get(nr); if (l) return l; const k = D.kabel[nr], stoff = (f, x) => new T.MeshStandardMaterial({ color: f, roughness: .5, transparent: true, ...x });
    l = k.p.map((p, j) => new T.Mesh(rohr(p, k.r), stoff(k.f[j]))); const dunkel = stoff(0x2a3036);
    for (const [a, b, c, d, e, f] of k.s ?? []) { const x = new T.Mesh(new T.BoxGeometry(d - a, e - b, f - c), dunkel); x.position.set((a + d) / 2, (b + e) / 2, (c + f) / 2); l.push(x); }
    if (k.j) l.push(new T.Mesh(rohr(k.j, 2), dunkel));
    for (const x of l) { x.userData.k = nr; this.tisch.add(x); } this.kabel.set(nr, l); return l;
  }
  /** Kabel zeigen: nrs = alle, wahl = das hervorgehobene (oder null), kurz = nur bis zum Riegel */
  zeigeKabel(nrs, wahl = null, kurz = false) {
    for (const l of this.kabel.values()) for (const x of l) x.visible = false; if (this.schein) { this.schein.forEach(x => { this.tisch.remove(x); x.geometry.dispose(); x.material.dispose(); }); this.schein = null; }
    for (const nr of nrs) { const k = D.kabel[nr], l = this.leitung(nr), blass = wahl !== null && nr !== wahl; l.forEach((x, j) => { const linie = j < k.p.length; x.visible = !(kurz && k.s && !linie && j < k.p.length + k.s.length); x.material.opacity = blass ? .3 : 1; x.material.depthWrite = !blass; x.renderOrder = blass ? 1 : 3; if (linie) x.geometry.setDrawRange(0, kurz && k.k ? k.k * 36 : Infinity); }); }
    if (wahl !== null) { const k = D.kabel[wahl]; this.schein = k.p.map(p => { const x = new T.Mesh(rohr(p, k.r + 1.1), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .38, depthTest: false, depthWrite: false })); x.renderOrder = 4; x.userData.k = wahl; this.tisch.add(x); return x; }); }
    this.neu = true;
  }
  /** Kabelplan: voll = feste Teile, glas = durchsichtige, hell = ein Teil in Koralle */
  zeigePlan(voll, glas, hell) {
    this.zeige({ z: [] }, [...voll, ...glas], []); this.lauf = null; const g = new Set(glas); this.glas = false;
    for (const i of this.da) if (D.teile[i].t === undefined) this.teil(i).material = i === hell ? this.stoff.neu[0] : g.has(i) ? this.stoff.hauch : this.stoff.fertig;
    this.genau(); this.neu = true;
  }
  /** Platinen und Klemmen farbig und genau, ausser sie sind gerade neu oder durchsichtig */
  genau() { for (const [i, l] of this.details) { const da = this.da?.includes(i) && !this.neue.has(i), an = da && !this.glas; if (da) this.teil(i).visible = !an; const M = an && this.lage(i); for (const x of l) { x.visible = an; if (an) { x.matrix.copy(M); x.matrixWorldNeedsUpdate = true; } } } }
  /** Punkte einer Linie im Tisch-Rahmen */
  punkte([o, n]) { const q = new Float32Array(puffer, o, n * 3); return Array.from({ length: n }, (_, i) => new T.Vector3(q[i * 3], q[i * 3 + 1], q[i * 3 + 2])); }
  /** Bildschirm-Ort eines Punkts (px in der Buehne), z > 1 = hinter der Kamera */
  aufSchirm(p) { const v = p.clone().applyMatrix4(this.tisch.matrixWorld).project(this.kamera); return [(v.x + 1) / 2 * this.canvas.clientWidth, (1 - v.y) / 2 * this.canvas.clientHeight, v.z]; }
  /** Welches der Kabel liegt am naechsten am Finger? */
  tippeKabel(x, y, nrs) {
    const r = this.canvas.getBoundingClientRect(), a = x - r.left, b = y - r.top; let gut = [20, null]; this.kamera.updateMatrixWorld();
    for (const nr of nrs) for (const l of D.kabel[nr].p) { const q = this.punkte(l).map(p => this.aufSchirm(p)); for (let i = 1; i < q.length; i++) { const [x0, y0, z0] = q[i - 1], [x1, y1, z1] = q[i]; if (z0 > 1 || z1 > 1) continue; const dx = x1 - x0, dy = y1 - y0, t = Math.min(1, Math.max(0, ((a - x0) * dx + (b - y0) * dy) / Math.max(1e-6, dx * dx + dy * dy))), w = Math.hypot(a - x0 - t * dx, b - y0 - t * dy); if (w < gut[0] - .5) gut = [w, nr]; } }
    return gut[1];
  }

  /** Alte Seile duenn und blass, die neuen dick und bunt */
  dicke(x, neu) { const g = x.geometry, d = neu ? 2 : 1; if (g.userData.d !== d) { const p = g.attributes.position, n = g.attributes.normal, r = (g.userData.d === 2 ? -1 : 1) * .9; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * r, p.getY(i) + n.getY(i) * r, p.getZ(i) + n.getZ(i) * r); p.needsUpdate = true; g.userData.d = d; } }

  /** s: Schritt (oder Motor-Fassung davon), da: fertige Teile, straenge: [[Seil, 'r'|'s', Farbe oder null]] */
  zeige(s, da, straenge) {
    const e = s.dreh ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]; this.tisch.matrix.set(e[0], e[1], e[2], 0, e[3], e[4], e[5], 0, e[6], e[7], e[8], 0, 0, 0, 0, 1); this.tisch.matrixWorldNeedsUpdate = true;
    for (const x of this.teile.values()) x.visible = false; for (const x of this.seil.values()) x.visible = false; for (const [, l] of this.details) for (const x of l) x.visible = false; this.zeigeKabel([]); this.marken = [];
    for (const [a, b] of this.eisen) for (const x of [a, b]) { x.count = 0; x.userData.wer = []; }
    this.da = da; this.neue = new Map();                                       // Teil -> { farbe, zuege: [[Nr, Richtung, Weite]] }
    const sorten = new Map();
    s.z.forEach((z, nr) => z.n.forEach((i, j) => {
      const t = D.teile[i]; let x = this.neue.get(i);
      if (!x) {
        let f = z.alt || (z.d === null && !nr && s.z.length > 1 && !da.length) ? VORBEREITET : t.t !== undefined ? (D.typen[t.t].k === 'mutter' ? MUTTER : SCHRAUBE) : null;
        if (f === null) { if (!sorten.has(t.n)) sorten.set(t.n, sorten.size % FARBEN.length); f = FARBEN[sorten.get(t.n)]; }
        this.neue.set(i, x = { farbe: f, zuege: [] });
      }
      const d = z.d && Array.isArray(z.d[0]) || z.d?.includes?.(null) ? z.d[j] : z.d; x.zuege.push([nr, d ? new T.Vector3(...d) : null, z.w]);
    }));
    // Was spaeter aus derselben Richtung kommt, wartet weiter draussen: die Schraube also hinter ihrem Teil
    const ersteR = s.z.map(z => z.d && z.d.every(x => typeof x === 'number') && z.n.some(i => D.teile[i].t === undefined) ? new T.Vector3(...z.d) : null);
    for (const x of this.neue.values()) { const [n0, d0] = x.zuege[0]; if (d0 && x.farbe !== VORBEREITET) for (let k = 0; k < n0; k++) if (ersteR[k]?.dot(d0) > .9) x.zuege.push([k, d0, s.z[k].w]); }
    this.sorten = sorten; this.anz = s.z.length; const M = new T.Matrix4();
    for (const i of da) if (!this.neue.has(i)) this.stelle(i, this.lage(i, M), null);
    for (const [i, x] of this.neue) this.stelle(i, this.lage(i, x.M = new T.Matrix4()), x);
    this.zug = []; for (const [i, art, f] of straenge) { const x = this.strang(i, art); x.visible = true; x.geometry.setDrawRange(0, Infinity); this.dicke(x, f !== null); x.material.color.setHex(f ?? (art === 'r' ? 0xd8e6e8 : 0xb8c8cc)); if (f !== null) this.zug.push(x); }
    this.mitGlas(this.glas); this.striche(); this.neu = true;
  }
  stelle(i, M, x) {
    const t = D.teile[i];
    if (t.t === undefined) { const o = this.teil(i); o.visible = true; o.matrix.copy(M); o.matrixWorldNeedsUpdate = true; o.material = x ? (x.farbe === VORBEREITET ? this.stoff.alt : this.stoff.neu[FARBEN.indexOf(x.farbe)]) : this.stoff.fertig; return; }
    const g = this.eisen[t.t][x ? 1 : 0], n = g.count++; g.setMatrixAt(n, M); g.setColorAt(n, new T.Color(x ? x.farbe : 0xa9c2c8)); g.userData.wer[n] = i; g.instanceMatrix.needsUpdate = g.instanceColor.needsUpdate = true; if (x) { x.g = g; x.nr = n; }
  }
  mitGlas(an) {
    this.glas = an; for (const i of this.da ?? []) if (!this.neue.has(i) && D.teile[i].t === undefined) this.teil(i).material = an ? this.stoff.glas : this.stoff.fertig;
    for (const x of this.seil.values()) { const n = this.zug?.includes(x); x.material.opacity = an && !n ? .16 : 1; x.material.depthWrite = !an || n; x.renderOrder = n ? 2 : 0; }
    for (const [a] of this.eisen) { a.material.transparent = an; a.material.opacity = an ? .25 : 1; a.material.depthWrite = !an; a.material.needsUpdate = true; } this.genau(); this.neu = true;
  }
  /** Teil um a (0 = weit draussen, 1 = am Platz) je Zug verschieben */
  versatz(x, t) { const v = new T.Vector3(); for (const [nr, d, w] of x.zuege) if (d) { const a = Math.min(1, Math.max(0, t - nr)), e = a < .5 ? 4 * a ** 3 : 1 - (2 - 2 * a) ** 3 / 2; v.addScaledVector(d, w * (1 - e)); } return v; }
  setze(t) {
    this.zeit = t; const M = new T.Matrix4();
    for (const [i, x] of this.neue) { const v = this.versatz(x, t); M.makeTranslation(v).multiply(x.M); if (x.g) { x.g.setMatrixAt(x.nr, M); x.g.instanceMatrix.needsUpdate = true; } else { const o = this.teil(i); o.matrix.copy(M); o.matrixWorldNeedsUpdate = true; } }
    const a = this.neue.size ? 1 : Math.min(1, Math.max(0, t / Math.max(1, this.anz)));     // Seile wachsen vom Finger zum Motor
    for (const x of this.zug) { const n = x.geometry.index.count, k = Math.floor(n * (1 - a) / 36) * 36; x.geometry.setDrawRange(k, n - k); }
    this.linien.material.opacity = t >= this.anz ? 0 : .75; if (this.ringe.visible) { const p = this.ringe.geometry.attributes.position; this.kleine.forEach(([c, x], n) => { const v = this.versatz(x, t); p.setXYZ(n, c.x + v.x, c.y + v.y, c.z + v.z); }); p.needsUpdate = true; } this.neu = true;
  }
  striche() {
    const P = [], c = new T.Vector3(), voll = this.neue.size > 90;
    this.kleine = [...this.neue].filter(([i, x]) => x.farbe === MUTTER).map(([i, x]) => [new T.Vector3(...D.teile[i].p).addScaledVector(new T.Vector3(...D.teile[i].a), 1.5), x]);
    this.ringe.geometry.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(this.kleine.length * 3), 3));
    if (!voll) for (const [i, x] of this.neue) { if (x.farbe === VORBEREITET) continue; const v = this.versatz(x, 0); if (v.lengthSq() < 1) continue; const t = D.teile[i]; if (t.p) c.set(...t.p); else { c.copy(geo(t.f).boundingSphere.center).applyMatrix4(x.M); } P.push(c.x, c.y, c.z, c.x + v.x, c.y + v.y, c.z + v.z); }
    const g = this.linien.geometry; g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); this.linien.computeLineDistances(); g.computeBoundingSphere();
  }
  spiele() { if (!this.anz && !this.zug.length) return; this.lauf = { t0: performance.now() + 450, dauer: Math.max(1, this.anz) * (this.zug.length && !this.anz ? 2200 : 950) }; this.setze(0); }

  /** Kugel um alles Neue, im Welt-Rahmen */
  kugel(start) {
    const b = new T.Box3(), k = new T.Sphere(), box = new T.Box3();
    for (const [i, x] of this.neue) { const t = D.teile[i], g = t.t === undefined ? geo(t.f) : this.eisen[t.t][0].geometry; if (!g.boundingBox) g.computeBoundingBox(); box.copy(g.boundingBox).applyMatrix4(x.M); b.union(box); if (start) b.union(box.translate(this.versatz(x, 0).multiplyScalar(.8))); }
    for (const nr of this.dazu ?? []) for (const l of D.kabel[nr].p) for (const p of this.punkte(l)) b.expandByPoint(p);
    if (!this.neue.size) for (const x of this.zug) { x.geometry.computeBoundingBox(); b.union(x.geometry.boundingBox); }
    b.getBoundingSphere(k); this.wurzel.updateMatrixWorld(); return k.applyMatrix4(new T.Matrix4().multiplyMatrices(this.wurzel.matrixWorld, this.tisch.matrix));
  }
  blick(r, sofort) {
    const k = this.kugel(true); this.ringe.visible = this.kleine.length > 0 && k.radius > 75; this.setze(this.zeit ?? 0); this.fahre(k, r, sofort);
  }
  /** Kamera so stellen, dass die Kugel k (Welt) aus Richtung r ins Bild passt */
  fahre(k, r, sofort, mind = 48) {
    const breit = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight), f = Math.tan(this.kamera.fov * Math.PI / 360) * Math.min(1, breit * .95), weit = Math.max(mind, k.radius * 1.16) / Math.sin(Math.atan(f));
    const d = new T.Vector3(...r).normalize(), ort = k.center.clone().addScaledVector(d, weit);
    if (sofort || ruhig.matches) { this.fahrt = null; this.kamera.position.copy(ort); this.steuer.target.copy(k.center); this.steuer.update(); this.neu = true; return; }
    this.fahrt = { t0: performance.now(), a: this.kamera.position.clone(), z: this.steuer.target.clone(), b: ort, y: k.center.clone() };
  }
  tippe(x, y) {
    const r = this.canvas.getBoundingClientRect(), s = new T.Raycaster(); this.kamera.updateMatrixWorld(); s.setFromCamera(new T.Vector2((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), this.kamera);
    for (const h of s.intersectObjects(this.tisch.children, false)) {
      const o = h.object; if (!o.visible || o === this.linien || o === this.ringe) continue; if (o.material === this.stoff.glas || o.material === this.stoff.hauch || (this.glas && o.isInstancedMesh && o.material.transparent)) continue;
      if (o.userData.k !== undefined) { const k = D.kabel[o.userData.k]; return `${k.n}: ${k.von} → ${k.nach}`; }
      if (o.userData.s !== undefined) { const q = D.seile[o.userData.s]; return `${q.g}: ${q.n}${q.m ? ', Motor ' + zwei(q.m) : ''}`; }
      const i = o.isInstancedMesh ? o.userData.wer[h.instanceId] : o.userData.i; if (i === undefined) continue; const t = D.teile[i]; return t.t === undefined ? t.n : D.typen[t.t].n;
    }
    return '';
  }
  bild(jetzt) {
    const c = this.canvas, w = c.clientWidth, h = c.clientHeight, p = Math.min(2, devicePixelRatio); if (this.w !== w || this.h !== h) { this.w = w; this.h = h; this.r.setPixelRatio(p); this.r.setSize(w, h, false); this.kamera.aspect = w / Math.max(1, h); this.kamera.setViewOffset(w, h, 0, -Math.min(34, h * .07), w, h); this.kamera.updateProjectionMatrix(); this.neu = true; }
    if (this.fahrt) { const f = this.fahrt, a = Math.min(1, (jetzt - f.t0) / 650), e = 1 - (1 - a) ** 3; this.kamera.position.lerpVectors(f.a, f.b, e); this.steuer.target.lerpVectors(f.z, f.y, e); this.neu = true; if (a === 1) this.fahrt = null; }
    if (this.lauf) { const a = (jetzt - this.lauf.t0) / this.lauf.dauer; if (a >= 0) this.setze(Math.min(1, a) * Math.max(1, this.anz)); if (a >= 1) this.lauf = null; }
    this.steuer.update(); if (this.neu) { this.neu = false; this.r.render(this.szene, this.kamera); this.marken.forEach(f => f()); }
  }
}

// ---------------------------------------------------------------- Zustand
const S = D.schritte, fertig = new Set(merk.lies('fertig', [])), name = (n, v) => D.kapitel[S[n].k].name + '|' + S[n].titel + (v ? '|' + v : '');
const alleNr = n => S[n].varianten ? S[n].varianten.map(v => name(n, v.nr)) : [name(n)], istFertig = n => alleNr(n).every(k => fertig.has(k)), GANZ = S.reduce((a, _, n) => a + alleNr(n).length, 0);
const wahl = +new URLSearchParams(location.search).get('schritt'); let nr = wahl ? Math.min(S.length, Math.max(1, wahl)) - 1 : Math.max(0, S.findIndex((_, n) => name(n) === merk.lies('wo'))), motor = merk.lies('motor', 1), buehne;
try { buehne = new Buehne($('bild')); } catch (e) { $('ladetext').textContent = 'Das 3D-Bild konnte nicht starten. Bitte einen anderen Browser nehmen.'; $('ladebalken').parentNode.remove(); throw e; }

/** Welche Schlaeuche und Seile liegen vor diesem Schritt schon? */
function straenge(n, s) {
  const r = []; if (s.bg !== 'arm') { if (S[n].nurkurz) S[n].seile.forEach((i, k) => r.push([i, 's', FARBEN[k + 4]])); return r; }
  const da = new Set(), neue = new Set((S[n].seile ?? []).flatMap(i => [S[n].schlauch && 'r' + i, S[n].seil && 's' + i].filter(Boolean)));
  for (let k = 0; k < n; k++) for (const i of S[k].seile ?? []) { if (S[k].schlauch) da.add('r' + i); if (S[k].seil) da.add('s' + i); }
  for (const k of da) if (!neue.has(k)) r.push([+k.slice(1), k[0], null]);
  (S[n].seile ?? []).forEach((i, k) => { for (const a of 'rs') if (neue.has(a + i) && (a === 'r' || D.seile[i].s)) r.push([i, a, FARBEN[k % FARBEN.length]]); });
  return r;
}
const RICHTUNG = [.55, .45, 1];
function zeige(n, sofort) {
  nr = n; const s0 = S[n], v = s0.varianten?.find(x => x.nr === motor) ?? s0.varianten?.[0], s = v ? { ...s0, ...v } : s0; merk.setz('wo', name(n)); merk.setz('motor', motor);
  const kap = D.kapitel[s0.k], imKap = S.filter(x => x.k === s0.k);
  $('titel').textContent = s0.titel; $('wo').textContent = `${kap.name}, ${imKap.indexOf(s0) + 1} von ${imKap.length}`; document.title = s0.titel + ' – Zusammenbau';
  $('info').textContent = kap.info; $('info').hidden = imKap[0] !== s0;
  // Motor-Wahl
  $('nummern').hidden = !v; $('nummern').replaceChildren(...(s0.varianten ?? []).map(x => { const b = neu('button', fertig.has(name(n, x.nr)) ? 'ok' : '', zwei(x.nr)); b.setAttribute('aria-pressed', x.nr === motor); b.setAttribute('aria-label', `Motor ${x.nr}${b.className ? ', fertig' : ''}`); b.onclick = () => { motor = x.nr; zeige(n); $('nummern').children[x.nr - 1].focus(); }; return b; }));
  const m = v ? motor : s0.motor, mo = D.motoren[m - 1]; $('motor').hidden = !m;
  if (m) $('motor').replaceChildren(...[['Motor', zwei(m)], ['bewegt', mo.n], ['sitzt', { links: 'links am Arm', rechts: 'rechts am Arm', oben: 'oben auf dem Deckel', unten: 'unten am Arm' }[mo.seite]], ['Steckplatz', 'Platine ' + mo.s], ['Einbau-Winkel', Math.round(mo.w) + '°']].flatMap(([a, b]) => [neu('dt', '', a), neu('dd', '', b)]));
  if (v) { const b = $('nummern').children[motor - 1]; $('nummern').scrollLeft = b.offsetLeft - $('nummern').clientWidth / 2 + 24; }
  // 3D
  const da = D.gruppen[s.bg].slice(0, s.da); buehne.zeige(s, da, straenge(n, s)); buehne.dazu = null; if (s0.kabel) { buehne.zeigeKabel(s0.kabel, null, !!s0.kurz); if (s0.bg === 'boden') buehne.dazu = s0.kabel; } roentgen(!!s0.blick?.x || !s.z.length && !!s0.seile); buehne.blick(s0.blick?.r ?? RICHTUNG, sofort); if (ruhig.matches) buehne.setze(99); else buehne.spiele(); $('sagt').textContent = '';
  // Teile-Liste
  const li = (f, anzahl, text, eckig) => { const l = neu('li'), p = neu('span', 'farbe' + (eckig ? ' eckig' : '')); if (f === null) p.style.visibility = 'hidden'; else p.style.background = css(f); l.append(p, neu('b', '', anzahl), neu('span', '', text)); return l; };
  const zahl = new Map(); for (const z of s.z) { if (z.schon) continue; if (z.alt) { zahl.set(z.alt, [VORBEREITET, 1, 1]); continue; } for (const i of z.n) { const t = D.teile[i], k = t.t === undefined ? t.n : D.typen[t.t].n, x = zahl.get(k); if (s.z.some(q => q !== z && !q.alt && q.n.includes(i) && s.z.indexOf(q) < s.z.indexOf(z))) continue; if (x) x[1]++; else zahl.set(k, [buehne.neue.get(i).farbe, 1, t.t === undefined]); } }
  const inbus = (s.wz ?? []).map(w => 'Inbus ' + w.replace('kugel', ' mm mit Kugelkopf').replace('winkel', ' mm, Winkel-Schlüssel').replace(/([\d])$/, '$1 mm'));
  $('teile').replaceChildren(...[...zahl].map(([k, [f, a, e]]) => li(f, a + ' ×', k, e)), ...inbus.map(w => li(null, '', w))); $('brauchst').hidden = !zahl.size;
  $('text').replaceChildren(...s0.text.map(t => { const l = neu('li'); l.append(neu('span', '', t)); return l; }));
  $('nochmal').hidden = !s0.varianten && s0.z.every(z => z.schon);
  $('inapp').hidden = !s0.app; if (s0.app) { const plan = s0.app.startsWith('kabel-'); $('inapp').href = plan ? '?kabel=' + s0.app.slice(6) : './?tab=' + s0.app; $('inapp').textContent = plan ? 'Kabelplan öffnen' : { verbinden: 'Hand verbinden', motoren: 'Motoren in der App öffnen' }[s0.app]; $('inapp').onclick = plan ? e => { e.preventDefault(); kabel.auf(s0.app.slice(6)); } : null; }
  $('tipp').hidden = !s0.tipp; $('tipp').replaceChildren(neu('b', '', 'Tipp'), s0.tipp ?? '');
  seilListe(s0);
  $('zurueck').disabled = !n; $('weiter').textContent = v ? (fertig.has(name(n, motor)) ? 'Nächster Motor' : `Motor ${zwei(motor)} fertig`) : n === S.length - 1 ? 'Alles fertig' : 'Fertig, weiter';
  $('inhalt').scrollTop = 0; stand();
}
function seilListe(s) {
  if (!s.seile?.length) return $('seile').replaceChildren();
  if (s.motor) { const l = neu('ul'); s.seile.forEach((i, k) => { const e = neu('li'), p = neu('span', 'farbe'); p.style.background = css(FARBEN[k]); e.append(p, neu('span', '', D.seile[i].n)); l.append(e); }); l.className = 'seilnamen'; return $('seile').replaceChildren(neu('h2', '', 'Seine Seile'), l); }
  const t = neu('table'), kopf = neu('tr'), motorSpalte = s.seile.some(i => D.seile[i].m); for (const [k, c] of [['', ''], [s.schlauch && !s.seil ? 'Schlauch' : s.schlauch ? 'Schlauch und Seil' : 'Seil', ''], ...(motorSpalte ? [['Motor', 'r']] : []), ...(s.schlauch ? [[s.seil ? 'Schlauch' : 'Länge', 'r']] : []), ...(s.seil ? [[s.schlauch ? 'Seil' : 'Länge', 'r']] : [])]) kopf.append(neu('th', c, k)); t.append(kopf);
  s.seile.forEach((i, k) => { const q = D.seile[i], r = neu('tr'), f = neu('td'), p = neu('span', 'farbe'); p.style.background = css(FARBEN[(s.nurkurz ? k + 4 : k) % FARBEN.length]); f.append(p); r.append(f, neu('td', '', new Set(s.seile.map(j => D.seile[j].g)).size > 1 ? `${q.g}: ${q.n}` : q.n)); if (motorSpalte) r.append(neu('td', 'r', q.m ? zwei(q.m) : '')); if (s.schlauch) r.append(neu('td', 'r', q.lr + ' mm')); if (s.seil) r.append(neu('td', 'r', q.ls + ' mm')); t.append(r); });
  $('seile').replaceChildren(neu('h2', '', 'Zuschneiden'), t); if (s.seil) $('seile').append(neu('p', 'leise', 'Beim Seil sind 10 cm zum Festhalten dabei.'));
}
function stand() { const a = fertig.size ? Math.min(1, [...fertig].length / GANZ) : 0; $('stand').firstElementChild.style.transform = `scaleX(${a})`; $('stand').setAttribute('aria-valuenow', Math.round(a * 100)); }
function roentgen(an) { buehne.mitGlas(an); $('roentgen').setAttribute('aria-pressed', an); }

// ---------------------------------------------------------------- Uebersicht
function plan(an) {
  if (kabel.offen) kabel.zu();
  $('plan').hidden = !an; $('schritt').hidden = an; $('uebersicht').setAttribute('aria-pressed', an); $('inhalt').scrollTop = 0; if (!an) return;
  const n = S.filter((_, i) => istFertig(i)).length; $('planstand').textContent = n ? `${n} von ${S.length} Schritten sind fertig.` : `${S.length} Schritte in ${D.kapitel.length} Kapiteln. Du kannst jederzeit aufhören, die App merkt sich deinen Stand.`;
  $('kapitel').replaceChildren(...D.kapitel.map((k, j) => {
    const d = neu('details'), z = neu('summary', '', ''), l = neu('ul'), ihre = S.map((s, i) => [s, i]).filter(([s]) => s.k === j); d.open = S[nr].k === j; d.name = 'kap';
    z.append(neu('b', '', `${j + 1}. ${k.name}`), neu('span', '', `${ihre.filter(([, i]) => istFertig(i)).length}/${ihre.length}`));
    for (const [s, i] of ihre) { const e = neu('li'), b = neu('button'), h = neu('i', '', istFertig(i) ? '✓' : ''); if (istFertig(i)) h.setAttribute('aria-label', 'fertig'); b.append(h, neu('span', '', s.titel)); if (i === nr) b.setAttribute('aria-current', 'step'); b.onclick = () => { plan(false); zeige(i); $('inhalt').focus(); }; e.append(b); l.append(e); }
    d.append(z, l); return d;
  }));
}

// ---------------------------------------------------------------- Knoepfe
$('weiter').onclick = () => {
  if (kabel.offen) return kabel.weiter(); if (!$('plan').hidden) return plan(false);
  const v = S[nr].varianten; fertig.add(name(nr, v && motor)); merk.setz('fertig', [...fertig]);
  if (v) { const o = v.find(x => !fertig.has(name(nr, x.nr))); if (o) { motor = o.nr; return zeige(nr); } motor = 1; }
  if (nr < S.length - 1) zeige(nr + 1); else { stand(); $('sagt').textContent = 'Geschafft! Deine Hand ist fertig.'; }
};
$('zurueck').onclick = () => { if (kabel.offen) return kabel.zurueck(); if (!$('plan').hidden) return plan(false); if (nr) zeige(nr - 1); };
$('nochmal').onclick = () => kabel.offen ? kabel.ganz() : buehne.spiele();
$('roentgen').onclick = () => roentgen($('roentgen').getAttribute('aria-pressed') !== 'true');
$('uebersicht').onclick = () => plan(kabel.offen || $('plan').hidden); $('kabelauf').onclick = () => kabel.auf();
addEventListener('keydown', e => { if (e.target.closest('button,a,summary,input') || !$('plan').hidden) return; if (kabel.offen) { if (e.key === 'ArrowRight') kabel.geh(1); else if (e.key === 'ArrowLeft') kabel.geh(-1); return; } if (e.key === 'ArrowRight') { if (nr < S.length - 1) zeige(nr + 1); } else if (e.key === 'ArrowLeft') { if (nr) zeige(nr - 1); } });
let druck = null; $('bild').addEventListener('pointerdown', e => { druck = [e.clientX, e.clientY]; }); $('bild').addEventListener('pointerup', e => { if (druck && Math.hypot(e.clientX - druck[0], e.clientY - druck[1]) < 6 && !(kabel.offen && kabel.tippe(e.clientX, e.clientY))) $('sagt').textContent = buehne.tippe(e.clientX, e.clientY); druck = null; });

const kabel = kabelplan({ D, buehne, T, $, neu, merk, css, zwei, zuSchritt: () => { $('schritt').hidden = false; zeige(nr); } });
zeige(nr, true); const kabelWahl = new URLSearchParams(location.search).get('kabel'); if (kabelWahl !== null) kabel.auf(kabelWahl, true); $('laden').remove();
const schleife = t => { buehne.bild(t); requestAnimationFrame(schleife); }; requestAnimationFrame(schleife);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
window.bau = { D, buehne, zeige, T, kabel, get nr() { return nr; } };                       // fuer die Tests
