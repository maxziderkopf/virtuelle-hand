// 3D-Anzeige: baut die echten Teile aus hand_netze.bin auf und stellt sie nach den Lagen aus kern.js.
import * as T from './three.module.js';
import { OrbitControls } from './OrbitControls.js';
import { mal, kehr, GRIFFE } from './kern.js';
import { baueDing } from './dinge.js';

const KANTE = Math.cos(38 * Math.PI / 180), KORALLE = 0xff5a36, HOCH = new T.Vector3(0, 1, 0), HOLWEG = 200, TIEFE = 600;      // so weit weg taucht ein Ding auf, so tief faellt es (mm)

/** Netz-Stuecke zu einer Geometrie mit weichen Rundungen und scharfen Kanten verbinden. */
export function form(stuecke, puffer) {
  const n = stuecke.reduce((s, m) => s + m.i[1], 0), P = new Float32Array(n * 3), N = new Int8Array(n * 4), C = new Uint8Array(n * 4), farbe = new T.Color();
  let o = 0;
  for (const m of stuecke) {
    const q = new Uint16Array(puffer, m.v[0], m.v[1] * 3), I = new Uint16Array(puffer, m.i[0], m.i[1]), nf = I.length / 3;
    const F = new Float32Array(nf * 3), L = new Float32Array(nf), anz = new Uint32Array(m.v[1] + 1);
    const x = (v, k) => m.lo[k] + q[v * 3 + k] * (m.sk.length ? m.sk[k] : m.sk);
    for (let f = 0; f < nf; f++) {
      const a = I[f * 3], b = I[f * 3 + 1], c = I[f * 3 + 2];
      const ux = x(b, 0) - x(a, 0), uy = x(b, 1) - x(a, 1), uz = x(b, 2) - x(a, 2), vx = x(c, 0) - x(a, 0), vy = x(c, 1) - x(a, 1), vz = x(c, 2) - x(a, 2);
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
      F[f * 3] = nx / l; F[f * 3 + 1] = ny / l; F[f * 3 + 2] = nz / l; L[f] = l;
      anz[a + 1]++; anz[b + 1]++; anz[c + 1]++;
    }
    for (let i = 0; i < m.v[1]; i++) anz[i + 1] += anz[i];
    const wo = anz.slice(), an = new Uint32Array(I.length);
    for (let i = 0; i < I.length; i++) an[wo[I[i]]++] = Math.floor(i / 3);
    farbe.setRGB(m.farbe[0] / 255, m.farbe[1] / 255, m.farbe[2] / 255, T.SRGBColorSpace);
    for (let i = 0; i < I.length; i++, o++) {
      const v = I[i], f = Math.floor(i / 3), fx = F[f * 3], fy = F[f * 3 + 1], fz = F[f * 3 + 2];
      let nx = 0, ny = 0, nz = 0;
      for (let k = anz[v]; k < anz[v + 1]; k++) { const g = an[k], gx = F[g * 3], gy = F[g * 3 + 1], gz = F[g * 3 + 2]; if (gx * fx + gy * fy + gz * fz > KANTE) { nx += gx * L[g]; ny += gy * L[g]; nz += gz * L[g]; } }
      const l = Math.hypot(nx, ny, nz) || 1;
      P[o * 3] = x(v, 0); P[o * 3 + 1] = x(v, 1); P[o * 3 + 2] = x(v, 2);
      N[o * 4] = nx / l * 127; N[o * 4 + 1] = ny / l * 127; N[o * 4 + 2] = nz / l * 127;
      C[o * 4] = farbe.r * 255; C[o * 4 + 1] = farbe.g * 255; C[o * 4 + 2] = farbe.b * 255; C[o * 4 + 3] = 255;
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(P, 3));
  g.setAttribute('normal', new T.BufferAttribute(N, 4, true));
  g.setAttribute('color', new T.BufferAttribute(C, 4, true));
  g.computeBoundingSphere();
  return g;
}
const stoff = () => new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.58, metalness: 0.02 });
const setze = (m4, L) => m4.set(L[0], L[1], L[2], L[3], L[4], L[5], L[6], L[7], L[8], L[9], L[10], L[11], 0, 0, 0, 1);
const RICHTUNG = { Innenseite: [0.18, 0.1, 1], Daumenseite: [1, 0.12, 0.35], Rücken: [-0.22, 0.12, -1] };

export class Bild {
  constructor(canvas, daten, puffer) {
    this.canvas = canvas; this.d = daten; this.neu = true; this.fein = 2;
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
    this.szene = new T.Scene();
    this.kamera = new T.PerspectiveCamera(26, 1, 20, 6000);
    const wurzel = new T.Group(); wurzel.rotation.x = -Math.PI / 2; this.szene.add(wurzel); this.wurzel = wurzel;
    this.szene.add(new T.HemisphereLight(0xffffff, 0x2b6673, 1.5));
    const s = new T.DirectionalLight(0xfff4e6, 2.3); s.position.set(420, 1250, 820); s.target.position.set(0, 420, 0);
    s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.normalBias = 1.2; s.shadow.bias = -0.0004;
    Object.assign(s.shadow.camera, { left: -330, right: 330, top: 470, bottom: -470, near: 200, far: 2600 });
    const g = new T.DirectionalLight(0x9fe0ec, 1.1); g.position.set(-700, 500, -900);
    this.szene.add(s, s.target, g);
    const boden = new T.Mesh(new T.CircleGeometry(330, 72), new T.ShadowMaterial({ opacity: 0.32 })); boden.receiveShadow = true; wurzel.add(boden);
    const teller = new T.Mesh(new T.CircleGeometry(230, 72), new T.MeshBasicMaterial({ color: 0x1c6b7a })); teller.position.z = -1.2; wurzel.add(teller);

    // Glieder
    this.gruppe = {}; this.stoffe = {}; this.haut = []; this.technik = []; this.dinge = {};
    for (const gl of daten.glieder) { const G = this.gruppe[gl.id] = new T.Group(); G.matrixAutoUpdate = false; wurzel.add(G); }
    const sorten = new Map();
    for (const m of daten.netze) { if (m.glied === 'motor') continue; const k = m.glied + '|' + m.ebene; if (!sorten.has(k)) sorten.set(k, []); sorten.get(k).push(m); }
    for (const [k, liste] of sorten) {
      const [glied, ebene] = k.split('|'), mat = stoff(), mesh = new T.Mesh(form(liste, puffer), mat);
      mesh.castShadow = mesh.receiveShadow = true;
      if (glied === 'manschette') { this._manschette(mesh); this.gruppe.arm.add(mesh); } else { this.gruppe[glied].add(mesh); (this.stoffe[glied] ??= []).push(mat); }
      if (ebene !== 'immer') this[ebene].push(mesh);
    }
    // 22 Motoren im Unterarm
    const mm = daten.netze.filter(m => m.glied === 'motor'), n = daten.module.length;
    this.modul = daten.module.map(M => new T.Matrix4().set(...M.flat()));
    const fest = new T.InstancedMesh(form(mm.filter(m => !m.nur), puffer), stoff(), n);
    this.modul.forEach((M, i) => fest.setMatrixAt(i, M));
    this.scheiben = mm.filter(m => m.nur).map(m => { const x = new T.InstancedMesh(form([m], puffer), stoff(), m.nur.length); x.nur = m.nur; m.nur.forEach((i, k) => x.setMatrixAt(k, this.modul[i])); return x; });      // normale Rollen und die 4 mit dem G
    for (const x of [fest, ...this.scheiben]) { x.castShadow = x.receiveShadow = true; x.frustumCulled = false; this.gruppe.arm.add(x); this.technik.push(x); }
    this.zeiger = new T.Mesh(new T.TorusGeometry(19, 2.2, 10, 40), new T.MeshBasicMaterial({ color: KORALLE, depthTest: false, transparent: true })); this.zeiger.renderOrder = 9; this.zeiger.visible = false; this.zeiger.matrixAutoUpdate = false; this.gruppe.arm.add(this.zeiger);

    this.steuer = new OrbitControls(this.kamera, canvas);
    Object.assign(this.steuer, { enableDamping: true, dampingFactor: 0.12, enablePan: false, minDistance: 260, maxDistance: 3200, rotateSpeed: 0.85 });
    this.steuer.addEventListener('change', () => { this.neu = true; });
    this.steuer.addEventListener('start', () => { this.fahrt = null; });
    this.ganz = false; this.seite = 'Innenseite'; this.technikAn = false;
    this.zeigeTechnik(false);
  }

  _manschette(mesh) {
    const p = mesh.geometry.attributes.position, n = mesh.geometry.attributes.normal, w = new Float32Array(p.count);
    let lo = 1e9, hi = -1e9; for (let i = 0; i < p.count; i++) { lo = Math.min(lo, p.array[i * 3 + 2]); hi = Math.max(hi, p.array[i * 3 + 2]); }
    for (let i = 0; i < p.count; i++) { const t = Math.min(1, Math.max(0, (p.array[i * 3 + 2] - lo - 4) / (hi - lo - 8))); w[i] = t * t * (3 - 2 * t); }
    this.man = { mesh, p: p.array.slice(), n: n.array.slice(), w }; p.setUsage(T.DynamicDrawUsage); n.setUsage(T.DynamicDrawUsage); mesh.frustumCulled = false;
  }
  _biege(M) {
    const { mesh, p, n, w } = this.man, P = mesh.geometry.attributes.position, N = mesh.geometry.attributes.normal;
    for (let i = 0; i < w.length; i++) {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], a = n[i * 4], b = n[i * 4 + 1], c = n[i * 4 + 2], t = w[i], u = 1 - t;
      for (let k = 0; k < 3; k++) {
        const o = k * 4;
        P.array[i * 3 + k] = u * p[i * 3 + k] + t * (M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3]);
        N.array[i * 4 + k] = u * n[i * 4 + k] + t * (M[o] * a + M[o + 1] * b + M[o + 2] * c);
      }
    }
    P.needsUpdate = N.needsUpdate = true;
  }

  /** G: Lagen aus kern.js, winkel/einbau: Motor-Winkel */
  stelle(G, winkel, motoren) {
    for (const k in this.gruppe) setze(this.gruppe[k].matrix, G[k]);
    if (!this.technikAn) this._biege(mal(kehr(G.arm), G.hand));
    if (this.technikAn && winkel) {
      const R = new T.Matrix4(), X = new T.Matrix4();
      for (const x of this.scheiben) { x.nur.forEach((i, k) => x.setMatrixAt(k, X.multiplyMatrices(this.modul[i], R.makeRotationZ((winkel[i] - motoren[i].einbau_grad) * Math.PI / 180)))); x.instanceMatrix.needsUpdate = true; }
    }
    this.neu = true;
  }
  /** Ding in der Hand: griff aus kern.js ({ id, art, da, ab }) oder null. Es haengt an der Hand, darum bewegt es sich mit ihr. */
  ding(griff) {
    for (const [id, g] of Object.entries(this.dinge)) g.visible = id === griff?.id && griff.da > 0;
    this.neu = true; if (!griff) return;
    let g = this.dinge[griff.id]; if (!g) { g = this.dinge[griff.id] = baueDing(griff.id); g.matrixAutoUpdate = false; this.gruppe.hand.add(g); g.visible = griff.da > 0; }
    const { c, u, von } = GRIFFE[griff.id], faellt = griff.art === 'faellt', da = faellt ? griff.ab : griff.da, ort = new T.Vector3(...c).addScaledVector(new T.Vector3(...von), HOLWEG * (1 - da)); let gross = Math.min(1, da / 0.3);
    if (faellt) { const t = 1 - griff.da / griff.ab; ort.addScaledVector(new T.Vector3(0, 0, -1).transformDirection(this.gruppe.hand.matrix.clone().invert()), TIEFE * t * t); gross *= Math.min(1, (1 - t) / 0.15); }
    g.matrix.compose(ort, new T.Quaternion().setFromUnitVectors(HOCH, new T.Vector3(...u).normalize()), new T.Vector3(gross, gross, gross));
  }
  zeigeTechnik(an) { this.technikAn = an; for (const m of this.haut) m.visible = !an; for (const m of this.technik) m.visible = an; if (!an) this.zeiger.visible = false; this.neu = true; }
  zeigeMotor(nr) {                                                   // 1..22, 0 = keiner
    this.zeiger.visible = nr > 0 && nr <= this.modul.length;
    if (this.zeiger.visible) this.zeiger.matrix.multiplyMatrices(this.modul[nr - 1], new T.Matrix4().makeTranslation(0, 0, 37));
    this.neu = true;
  }
  melde(glieder) {
    const s = [...glieder].sort().join(); if (s === this._gemeldet) return; this._gemeldet = s;
    for (const [k, ms] of Object.entries(this.stoffe)) for (const m of ms) { m.emissive.setHex(glieder.has(k) ? KORALLE : 0); m.emissiveIntensity = 0.55; }
    this.neu = true;
  }

  // ---------------------------------------------------------------- Blick
  _platz(seite, ganz, aspekt) {
    const ziel = ganz ? new T.Vector3(8, 372, 0) : new T.Vector3(18, 598, 0), hoch = ganz ? 880 : 330, breit = ganz ? 330 : 300;
    const h = Math.max(hoch, breit / aspekt), weit = h / 2 / Math.tan(this.kamera.fov * Math.PI / 360) + 40;
    return { ziel, ort: new T.Vector3(...RICHTUNG[seite]).normalize().multiplyScalar(weit).add(ziel) };
  }
  blick(seite = this.seite, ganz = this.ganz, sofort = false) {
    this.seite = seite; this.ganz = ganz;
    const p = this._platz(seite, ganz, this.kamera.aspect);
    if (sofort || matchMedia('(prefers-reduced-motion: reduce)').matches) { this.kamera.position.copy(p.ort); this.steuer.target.copy(p.ziel); this.steuer.update(); this.neu = true; return; }
    const a = this.kamera.position.clone().sub(this.steuer.target), b = p.ort.clone().sub(p.ziel);
    this.fahrt = { t: 0, z0: this.steuer.target.clone(), z1: p.ziel, a: new T.Spherical().setFromVector3(a), b: new T.Spherical().setFromVector3(b) };
    let d = this.fahrt.b.theta - this.fahrt.a.theta; d = Math.atan2(Math.sin(d), Math.cos(d)); this.fahrt.d = d;
  }
  groesse() {
    const b = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!b || !h) return;
    this.r.setPixelRatio(Math.min(devicePixelRatio || 1, this.fein)); this.r.setSize(b, h, false);
    this.kamera.aspect = b / h; this.kamera.updateProjectionMatrix(); this.blick(this.seite, this.ganz, true);
  }
  zeichne(dt) {
    const f = this.fahrt;
    if (f) {
      f.t = Math.min(1, f.t + dt / 0.55); const u = f.t * f.t * (3 - 2 * f.t);
      this.steuer.target.lerpVectors(f.z0, f.z1, u);
      this.kamera.position.setFromSpherical(new T.Spherical(f.a.radius + (f.b.radius - f.a.radius) * u, f.a.phi + (f.b.phi - f.a.phi) * u, f.a.theta + f.d * u)).add(this.steuer.target);
      this.neu = true; if (f.t >= 1) this.fahrt = null;
    }
    this.steuer.update();
    if (!this.neu) return false;
    this.neu = false; this.r.render(this.szene, this.kamera); return true;
  }

  sparsam() { this.fein = 1.25; this.r.shadowMap.enabled = false; this.szene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); this.groesse(); }
  /** Kleines Bild einer Stellung (fuer die Knoepfe), Hintergrund durchsichtig. id: mit diesem Ding in der Hand. */
  miniatur(G, px = 168, id = null) {
    const k = new T.PerspectiveCamera(20, 1, 20, 6000), alt = {}, tech = this.technikAn, W = this.canvas.width, H = this.canvas.height, war = Object.values(this.dinge).filter(g => g.visible).map(g => [g, g.matrix.clone()]);
    for (const g in this.gruppe) alt[g] = this.gruppe[g].matrix.clone();
    if (tech) this.zeigeTechnik(false);
    for (const g in this.gruppe) setze(this.gruppe[g].matrix, G[g]);
    this.ding(id && { id, art: 'haelt', da: 1 });
    const p = id ? new T.Vector3(-4, 606, 0) : new T.Vector3(18, 604, 0); k.position.copy(p).add(new T.Vector3(0.3, 0.1, 1).normalize().multiplyScalar(id ? 640 : 860)); k.lookAt(p);
    const arm = this.gruppe.arm.children.map(c => [c, c.visible]); arm.forEach(([c]) => { c.visible = false; }); this.gruppe.sockel.visible = false;
    this.r.setPixelRatio(1); this.r.setSize(px, px, false); this.r.render(this.szene, k);
    const bild = this.canvas.toDataURL('image/png');
    arm.forEach(([c, v]) => { c.visible = v; }); this.gruppe.sockel.visible = true;
    for (const g in this.gruppe) this.gruppe[g].matrix.copy(alt[g]);
    this.ding(null); for (const [g, m] of war) { g.visible = true; g.matrix.copy(m); }
    if (tech) this.zeigeTechnik(true);
    this.r.setPixelRatio(Math.min(devicePixelRatio || 1, this.fein)); this.r.setSize(this.canvas.clientWidth || W, this.canvas.clientHeight || H, false);
    this.neu = true; return bild;
  }
}
