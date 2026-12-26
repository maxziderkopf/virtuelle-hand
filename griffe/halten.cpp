// Haelt die Hand das Ding wirklich, wenn die Motoren diesen Befehl bekommen?
// Zeitablauf in kleinen Schritten: Seile und Motoren federn (hoechstens halbe Motorkraft), Polster druecken sich ein, Haftung ist begrenzt, das Ding hat Gewicht und Traegheit, kann rutschen, kippen und herausfallen.
// halten <punkte.bin> <steifigkeit der Seile N/mm>                     < zeilen "ding cx cy cz ux uy uz 21*q 21*druck"   -> Tabelle
// halten <punkte.bin> <steifigkeit> suche <sekunden> <saat>            < dieselben zeilen                                 -> JSON mit verbessertem Befehl; VERSATZ=2: er muss auch halten, wenn das Ding ringsum 2 mm daneben liegt
// halten <punkte.bin> <steifigkeit> wert | hart | ringsum <mm,mm,..>   < dieselben zeilen                                 -> Haltewert fuer die App | 11 schwere Faelle | wie weit darf es daneben liegen
#include "hand.h"
static const float RAD_ = 0.017453292519943295f, NACH = 3;                                          // so viel laesst der ESP32 nach 2 s nach
static float ZS = .0005f, HAFT = 1;                                                                // Zeitschritt in s; Haftung mal so viel
struct Lage9 { float m[9]; };                                                                       // Drehung des Dings
static V mv(const Lage9& R, V a) { return {R.m[0] * a[0] + R.m[1] * a[1] + R.m[2] * a[2], R.m[3] * a[0] + R.m[4] * a[1] + R.m[5] * a[2], R.m[6] * a[0] + R.m[7] * a[1] + R.m[8] * a[2]}; }
static V mtv(const Lage9& R, V a) { return {R.m[0] * a[0] + R.m[3] * a[1] + R.m[6] * a[2], R.m[1] * a[0] + R.m[4] * a[1] + R.m[7] * a[2], R.m[2] * a[0] + R.m[5] * a[1] + R.m[8] * a[2]}; }
static float klemm(float x, float g) { return x > g ? g : x < -g ? -g : x; }

struct Halt {
  Rechner R; const Ding* o; float kSeil, m, I;                                                      // m in kg, I in kg mm2 (Kugel gleicher Groesse)
  float th[GLIEDER] = {}, w[GLIEDER] = {}, soll[GLIEDER] = {}, anker[GLIEDER] = {};                 // Gelenke: Winkel (Grad), Geschwindigkeit (rad/s), Befehl, Haftpunkt der Seilreibung
  V c, v{0, 0, 0}, om{0, 0, 0}, u0; Lage9 D; float seit = 0;
  struct Nah { int gl; V x; bool weich, an; V a; }; vector<Nah> N;                                  // Punkte der Hand nah am Ding; a: Haftpunkt auf dem Ding
  float druckJe[GLIEDER] = {};
  Halt(const Ding* d, float k) : R(d), o(d), kSeil(k), m(d->gewicht / 1000) { const float r = d->kugel ? d->r : d->hoch * .6f; I = .4f * m * r * r; }
  static float winkel(const float* q, int gl) { return GLIED[gl].bew < 0 ? 0 : q[GLIED[gl].bew] * GLIED[gl].faktor; }
  void stelle(const float* q, V c_, V u_) { for (int i = 0; i < GLIEDER; i++) th[i] = anker[i] = soll[i] = winkel(q, i); c = c_; u0 = u_; D = {{1, 0, 0, 0, 1, 0, 0, 0, 1}}; N.clear(); lagen(); nahe(); }
  void befehl(const float* q) { for (int i = 0; i < GLIEDER; i++) soll[i] = winkel(q, i); }
  void lagen() {
    static const float E[12] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0};
    for (int i = 0; i < GLIEDER; i++) { const Glied& g = GLIED[i]; const float* el = g.eltern < 0 ? E : R.w.G[g.eltern]; if (g.bew < 0 || i < HAND) { memcpy(R.w.G[i], el, 48); continue; } float M[12]; Waechter::dreh(g.p, g.a, th[i], M); Waechter::mal(el, M, R.w.G[i]); }
  }
  void nahe() {                                                                                     // Liste der nahen Punkte auffrischen, Haftpunkte behalten
    static thread_local vector<Nah> n; n.clear(); const V u = mv(D, u0); seit = 0;
    for (int gl = HAND; gl < GLIEDER; gl++) for (auto& h : HAU[gl]) {
      if (o->weit(ort(R.w.G[gl], h.m) - c, u) - h.r > 1.2f) continue;
      for (int i = h.a; i < h.b; i++) { const Punkt& p = PKT[gl][i]; if (o->weit(ort(R.w.G[gl], p.x) - c, u) < 1.2f) n.push_back({gl, p.x, p.weich, false, {}}); }
    }
    size_t k = 0; for (auto& x : n) { while (k < N.size() && (N[k].gl < x.gl)) k++; for (size_t j = k; j < N.size() && N[j].gl == x.gl; j++) if (N[j].an && N[j].x == x.x) { x.an = true; x.a = N[j].a; break; } }
    N.assign(n.begin(), n.end());
  }
  /** Ein Zeitschritt. g: Kraft auf das Ding in N. brems: das Ding wird leicht festgehalten (N s/mm). */
  void schritt(V g, float brems = 0) {
    lagen(); const V u = mv(D, u0); V F = g, M{0, 0, 0}; float K = 0, C = brems, KM = 0, CM = brems * o->hoch * o->hoch * .3f; float mo[GLIEDER] = {}, st[GLIEDER] = {}, da[GLIEDER] = {}; V P[GLIEDER], A[GLIEDER];
    F = F - v * brems; M = M - om * CM;
    for (int i = KLAPPE; i < GLIEDER; i++) { const Glied& x = GLIED[i]; P[i] = ort(R.w.G[x.eltern], {x.p[0], x.p[1], x.p[2]}); A[i] = richt(R.w.G[x.eltern], {x.a[0], x.a[1], x.a[2]}); }
    for (float& x : druckJe) x = 0;
    for (auto& k : N) {
      const V x = ort(R.w.G[k.gl], k.x), r = x - c; V n; const float d = o->weitN(r, u, n); if (d >= 0) { k.an = false; continue; } if (o->offen && dot(n, u) > .7f) continue;
      const float kn = k.weich ? .2f : 1.f, cn = kn * .002f, kt = kn * .6f, mu = HAFT * (k.weich ? o->haftWeich : o->haftHart); if (!k.an) { k.an = true; k.a = mtv(D, r); }
      int ge[6]; V J[6]; int z = 0; auto gelenk = [&](int j) { ge[z] = j; J[z++] = kreuz(A[j], x - P[j]); };
      if (k.gl >= DSCH) for (int j = DSCH; j <= k.gl; j++) gelenk(j); else if (k.gl >= FT) { const int f0 = (k.gl - FT) / 4 * 4 + FT; if (f0 >= FT + 8) gelenk(KLAPPE); for (int j = f0; j <= k.gl; j++) gelenk(j); } else if (k.gl == KLAPPE) gelenk(KLAPPE);
      V vr = (v + kreuz(om, r)) * -1.f; for (int i = 0; i < z; i++) vr = vr + J[i] * w[ge[i]]; const float vn = dot(vr, n);                                        // Geschwindigkeit der Hand gegen das Ding
      const float fn = fmaxf(0, -d * kn - vn * cn); V s = r - mv(D, k.a); s = s - n * dot(s, n); V ft = s * kt + (vr - n * vn) * cn; const float l = lang(ft);
      if (l > mu * fn) { ft = ft * (mu * fn / fmaxf(l, 1e-9f)); k.a = mtv(D, r - ft * (1 / kt)); }                                                          // rutscht
      const V f = ft - n * fn; F = F + f; M = M + kreuz(r, f); const float rr = dot(r, r); K += kn; C += cn; KM += kn * rr; CM += cn * rr; druckJe[k.gl] += fn;
      for (int i = 0; i < z; i++) { mo[ge[i]] -= dot(J[i], f); const float jj = dot(J[i], J[i]); st[ge[i]] += kn * jj; da[ge[i]] += cn * jj; }
    }
    // Gelenke: Zug im Seil = Steifigkeit mal fehlender Weg, hoechstens die halbe Motorkraft. Traeger Lauf ohne eigene Masse.
    auto dl = [&](int i) { return (soll[i] - th[i]) * RAD_; };
    auto lauf = [&](int i, float moment, float federn, float von, float bis) { const float w1 = (moment + mo[i] + 2 * da[i] * w[i]) / (4 + 2 * da[i] + ZS * (federn + 2 * st[i])); const float t = fminf(bis, fmaxf(von, th[i] + w1 * ZS / RAD_)); w[i] = (t - th[i]) * RAD_ / ZS; th[i] = t; };
    auto reib = [&](int i, float lim) { const float k = 170; float r = k * (anker[i] - th[i]) * RAD_; if (fabsf(r) > lim) { r = klemm(r, lim); anker[i] = th[i] + r / k / RAD_; } return r; };
    for (int f = 0; f < 4; f++) {
      const int i = FT + 4 * f; const float tg = th[i + 1] / 90, tv = th[i + 2] / 95, tt = th[i + 3] / 80, rA = kurve_(HEBEL[f][0], tg), rB = kurve_(HEBEL[f][1], tg), r1 = kurve_(HEBEL[f][2], tv), r2 = kurve_(HEBEL[f][3], tt);
      const float ZA = klemm(kSeil * rA * dl(i + 1), SEIL_A), ZB = klemm(kSeil * (rB * dl(i + 1) + r1 * dl(i + 2) + r2 * dl(i + 3)), SEIL_B);
      lauf(i, klemm(kSeil * 70 * dl(i), SEIL_A * 8.4f), kSeil * 70, -30, 30); lauf(i + 1, ZA * rA + ZB * rB, kSeil * (rA * rA + rB * rB), 0, 90);
      lauf(i + 2, ZB * r1 + reib(i + 2, .2f * SEIL_B * r1), kSeil * r1 * r1 + 170, 0, 95); lauf(i + 3, ZB * r2 + reib(i + 3, .2f * SEIL_B * r2), kSeil * r2 * r2 + 170, 0, 80);
    }
    const float tg = th[D0] / 60, tv = th[D1] / 80, h[5] = {10.6f, 8.8f, 9.8f, kurve_(HEBEL[4][0], tg) + .5f * kurve_(HEBEL[4][1], tg), kurve_(HEBEL[4][2], tv)}; static const float von[5] = {-25, -83, -25, 0, 0}, bis[5] = {55, 83, 25, 60, 80};
    for (int j = 0; j < 5; j++) lauf(DSCH + j, klemm(kSeil * h[j] * h[j] * dl(DSCH + j), SEIL_D * h[j]), kSeil * h[j] * h[j], von[j], bis[j]);
    lauf(KLAPPE, klemm(kSeil * 222 * dl(KLAPPE), SEIL_A * 14.9f), kSeil * 222, 0, 20);
    // das Ding: Kraft N = kg m/s2 -> mm
    const float e = .001f; K *= 2; C *= 2; KM *= 2; CM *= 2;
    v = v + (F - v * (ZS * K)) * (ZS / (m * e + ZS * C + ZS * ZS * K)); om = om + (M - om * (ZS * KM)) * (ZS / (I * e + ZS * CM + ZS * ZS * KM)); c = c + v * ZS; const float wl = lang(om) * ZS;
    if (wl > 1e-9f) { float Q[12]; const V a = eins(om); const float p0[3] = {0, 0, 0}, aa[3] = {a[0], a[1], a[2]}; Waechter::dreh(p0, aa, wl / RAD_, Q); Lage9 q; for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) q.m[3 * i + j] = Q[4 * i] * D.m[j] + Q[4 * i + 1] * D.m[3 + j] + Q[4 * i + 2] * D.m[6 + j]; D = q; }
    seit += ZS; if (seit > .0035f) { lagen(); nahe(); }
  }
};
static const V RICHT[] = {{0, 0, -1}, {-.272f, -.766f, -.583f}, {.272f, -.766f, -.583f}, {-.272f, .766f, -.583f}, {.272f, .766f, -.583f}, {1, 0, 0}, {-1, 0, 0}, {0, -1, 0}, {0, 1, 0}, {0, 0, 1}};
static const char* const RN[] = {"aufrecht", "vor-l", "vor-r", "zur-l", "zur-r", "quer+x", "quer-x", "Handfl.unten", "Handfl.oben", "kopfueber"};
static void nachgeben(const float* druck, float* n) { for (int i = 0; i < ANZAHL; i++) n[i] = BEWEGUNG[i].beugt && druck[i] > 20 ? druck[i] - NACH : druck[i]; }

/** Zudruecken (das Ding wird noch leicht gehalten), dann so weit nachlassen wie der ESP32, dann das eigene Gewicht. false: weg. */
static bool zudruecken(Halt& H, const float* q, const float* druck, V c, float grenze) {
  float nach[ANZAHL], z[ANZAHL]; nachgeben(druck, nach); const V G{0, 0, -H.o->gewicht * .00981f}; const float brems = .004f;
  const int n1 = .25f / ZS, n2 = .15f / ZS, n3 = .1f / ZS, n4 = .2f / ZS; int n = 0; auto weg = [&] { return !(lang(H.c - c) <= grenze); };
  for (int s = 0; s < n1; s++, n++) { if (s % 8 == 0) { for (int i = 0; i < ANZAHL; i++) z[i] = q[i] + (druck[i] - q[i]) * (s + 8) / n1; H.befehl(z); if (weg()) return false; } H.schritt({0, 0, 0}, brems); }
  for (int s = 0; s < n2; s++) H.schritt({0, 0, 0}, brems); H.befehl(nach); for (int s = 0; s < n3; s++) H.schritt({0, 0, 0}, brems); if (weg()) return false;
  for (int s = 0; s < n4; s++) H.schritt(G * fminf(1, 2.f * s / n4), brems * fmaxf(0, 1 - 2.f * s / n4)); return !weg();
}
/** Immer staerker ziehen, bis das Ding 4 mm weit rutscht. Rueckgabe: Vielfaches des Gewichts. */
static float zug(const Halt& H, V richtung, float hoechstens, float dauer) {
  Halt B = H; const V c1 = H.c; const float G = H.o->gewicht * .00981f; const int n = dauer / ZS; float f0 = 0;
  for (int s = 0; s < n; s++) { const float t = (float)s / n, f = f0 + (hoechstens - f0) * t * t; const float a = fminf(1, 8 * t); const V g = eins(RICHT[0] * (1 - a) + richtung * a) * (G * fmaxf(1, f)); B.schritt(g); if (s % 8 == 0 && !(lang(B.c - c1) < 4)) return t < .125f ? .5f : fmaxf(.7f, f); }
  return hoechstens;
}
struct Ergebnis { bool fest = false; float weg = 99, kipp = 0, g[10] = {}, druck[GLIEDER] = {}, th[GLIEDER]; V c; };
static Ergebnis pruefe(const Ding& o, float k, V c, V u, const float* q, const float* druck, float hoch) {
  Ergebnis E; Halt H(&o, k); H.stelle(q, c, u); const bool gut = zudruecken(H, q, druck, c, 15); E.weg = lang(H.c - c); if (!gut) return E; const V c1 = H.c; for (int i = 0; i < .5f / ZS; i++) H.schritt(RICHT[0] * (o.gewicht * .00981f)); if (!(lang(H.c - c1) < 1)) return E;
  E.fest = true; E.weg = lang(H.c - c); E.kipp = acosf(fminf(1, dot(mv(H.D, u), u))) / RAD_; memcpy(E.druck, H.druckJe, sizeof E.druck); memcpy(E.th, H.th, sizeof E.th); E.c = H.c; for (int r = 0; r < 10; r++) E.g[r] = o.gewicht * zug(H, RICHT[r], hoch, 1.2f); return E;
}
/** Wie zu Beginn von hart(): Finger etwas offener, das Ding liegt um v daneben. */
static void offener(const float* q, float* auf) { for (int i = 0; i < ANZAHL; i++) auf[i] = BEWEGUNG[i].beugt ? fmaxf(BEWEGUNG[i].von, q[i] - 8) : q[i]; auf[16] = fmaxf(BEWEGUNG[16].von, q[16] - 3); }
static float punkte(const Ding& o, float k, V c, V u, const float* q, const float* druck, float hoch, V v = {0, 0, 0}) {
  float auf[ANZAHL]; if (lang(v) > 0) offener(q, auf); else memcpy(auf, q, sizeof auf);
  Halt H(&o, k); H.stelle(auf, c + v, u); if (!zudruecken(H, auf, druck, c, 12)) return -9 - fminf(9, lang(H.c - c)) * .1f; const V c1 = H.c; for (int i = 0; i < .3f / ZS; i++) H.schritt(RICHT[0] * (o.gewicht * .00981f)); const float kriecht = lang(H.c - c1) * .5f; if (kriecht > 1) return -5; const float weg = lang(H.c - c), kipp = acosf(fminf(1, dot(mv(H.D, u), u))) / RAD_;
  float summe = 0, min = 99; for (int r = 0; r < 5; r++) { const float l = logf(zug(H, RICHT[r], hoch, .35f)); summe += l; min = fminf(min, l); } return min + summe / 5 * .5f - .15f * fmaxf(0, weg - 1) - .02f * fmaxf(0, kipp - 4) - 6 * fmaxf(0, kriecht - .02f);
}
/** 8 Richtungen quer zur Achse, je w mm: laengs ist es bei Stift und Flasche egal. */
static std::array<V, 8> quer(V u, float w) { std::array<V, 8> r; const V a = eins(kreuz(u, fabsf(u[0]) < .9f ? V{1, 0, 0} : V{0, 1, 0})), b = kreuz(u, a); for (int i = 0; i < 8; i++) { const int j = i * 3 % 8; r[i] = a * (w * cosf(j * RAD_ * 45)) + b * (w * sinf(j * RAD_ * 45)); } return r; }
/** Mittel aus normal und dem schlimmsten Fall (weiche Seile, wenig Haftung). */
static float punkte2(const Ding& o, float k, V c, V u, const float* q, const float* druck, float hoch, float mindestens) {
  const float h = HAFT; HAFT = .6f; const float a = punkte(o, k * .5f, c, u, q, druck, hoch); HAFT = h; static const float VS = getenv("VERSATZ") ? atof(getenv("VERSATZ")) : 0;
  if (VS <= 0) { if (a * .6f + 2.4f < mindestens) return a * .6f + 2.4f - 5; return a * .6f + punkte(o, k, c, u, q, druck, hoch) * .4f; }
  // VERSATZ: das Ding liegt ringsum so viele mm daneben, der schlechteste Fall zaehlt zur Haelfte
  if (a * .3f + 1.2f + 3 < mindestens) return a * .3f - 5; const float b = a * .3f + punkte(o, k, c, u, q, druck, hoch) * .2f; if (b + 3 < mindestens) return b - 5; float s = 6;
  for (V v : quer(u, VS)) { s = fminf(s, punkte(o, k, c, u, q, druck, hoch, v)); if (b + s * .5f < mindestens) return b + s * .5f; } return b + s * .5f;
}
/** Das Ding liegt jetzt etwas anders: Finger und Daumen noch einmal von etwas weiter offen bis zur Beruehrung schliessen. */
static bool schliesse(Rechner& R, const float* alt, V c, V u, float* q) {
  for (int s = 0; s < 4; s++) {
    memcpy(q, alt, sizeof(float) * ANZAHL); const float weit = 1 + s * .7f; auto kl = [](int k, float x) { return fminf(BEWEGUNG[k].bis, fmaxf(BEWEGUNG[k].von, x)); }; bool gut = true;
    for (int f = 0; f < 4; f++) { q[4 + 3 * f] = kl(4 + 3 * f, alt[4 + 3 * f] - 18 * weit); q[5 + 3 * f] = kl(5 + 3 * f, alt[5 + 3 * f] - 9 * weit); } q[19] = kl(19, alt[19] - 9 * weit); q[20] = kl(20, alt[20] - 9 * weit); if (alt[19] < 5) q[16] = kl(16, alt[16] - 4 * weit); R.w.lagen(q);
    if (R.nahe(HAND, KLAPPE, c, u) < -.3f) return false; if (R.nahe(FT, D1, c, u) < -.1f) continue;
    for (int f = 0; f < 4 && gut; f++) { const int k = 4 + 3 * f, a = FT + 4 * f; const float bis = kl(k, alt[k] + 14), bv = kl(k + 1, alt[k + 1] + 20); gut = R.zu(q, k, a + 1, a + 3, 2.05f, c, u); q[k] = fminf(q[k], bis); R.zu(q, k + 1, a + 2, a + 3, 1.6f, c, u); q[k + 1] = fminf(q[k + 1], bv); }
    if (gut) gut = R.zu(q, 19, D0, D1, 1.45f, c, u); if (gut) { q[19] = fminf(q[19], kl(19, alt[19] + 14)); R.zu(q, 20, D1, D1, .75f, c, u); q[20] = fminf(q[20], kl(20, alt[20] + 20)); }
    R.w.lagen(q); if (gut && R.nahe(FT, D1, c, u) >= -.25f && R.w.engste(q, 0xff, 0) >= 0) return true;
  }
  return false;
}
/** Haerte-Test: von etwas offener Hand schliessen, das Ding liegt dabei um v daneben. Rueckgabe: g aufrecht und schlechteste Kipplage (0 = faellt). */
static std::array<float, 3> hart(const Ding& o, float k, V c, V u, const float* q, const float* druck, float hoch, V v) {
  float auf[ANZAHL]; offener(q, auf);
  Halt H(&o, k); H.stelle(auf, c + v, u); if (!zudruecken(H, auf, druck, c, 15)) return {0, 0, 99}; const V c1 = H.c; for (int i = 0; i < .3f / ZS; i++) H.schritt(RICHT[0] * (o.gewicht * .00981f)); if (!(lang(H.c - c1) < 1)) return {0, 0, 99};
  float a = 0, m = 1e9f; for (int r = 0; r < 5; r++) { const float g = o.gewicht * zug(H, RICHT[r], hoch, .8f); if (!r) a = g; m = fminf(m, g); } return {a, m, lang(H.c - c)};
}
/** Haltewert fuer die App: alle 9 Schraeglagen, die das Handgelenk schafft (beugen -50/0/50, seitlich -25/0/25 Grad), dazu die Lage nach dem Zudruecken. */
static int wert(const char* datei, float k) {
  if (!lade(datei)) return 2; const auto L = dinge(); char name[64]; if (getenv("ZS")) ZS = atof(getenv("ZS"));
  while (scanf("%63s", name) == 1) {
    V c, u; float q[ANZAHL], d[ANZAHL]; for (float& x : c) if (scanf("%f", &x) != 1) return 3; for (float& x : u) if (scanf("%f", &x) != 1) return 3; for (float& x : q) if (scanf("%f", &x) != 1) return 3; for (float& x : d) if (scanf("%f", &x) != 1) return 3;
    const Ding* o = nullptr; for (auto& x : L) if (x.name == name) o = &x; if (!o) return 4; u = eins(u); const float hoch = fmaxf(5, fminf(30, 500 / o->gewicht)); struct { const char* n; float haft, k; } F[] = {{"normal", 1, 1}, {"wenig Haftung", .6f, 1}, {"weiche Seile", 1, .5f}, {"beides", .6f, .5f}};
    printf("{\"ding\":\"%s\",\"gewicht\":%.0f", name, o->gewicht);
    for (auto& f : F) {
      HAFT = f.haft; Halt H(o, k * f.k); H.stelle(q, c, u); const bool gut = zudruecken(H, q, d, c, 15); float min = gut ? 1e9f : 0, weg = lang(H.c - c); int wb = 0, ws = 0;
      if (gut) { const V c1 = H.c; for (int i = 0; i < 1.5f / ZS; i++) H.schritt(RICHT[0] * (o->gewicht * .00981f)); const float kriecht = lang(H.c - c1); if (kriecht > 1) min = 0; weg = lang(H.c - c);
        for (int b = -50; b <= 50 && min > 0; b += 50) for (int s = -25; s <= 25; s += 25) { const float x = b * RAD_, y = s * RAD_; const float g = o->gewicht * zug(H, {cosf(x) * sinf(y), -sinf(x), -cosf(x) * cosf(y)}, hoch, 1.6f); if (g < min) { min = g; wb = b; ws = s; } } }
      float summe = 0; for (float x : H.druckJe) summe += x; printf(",\"%s\":{\"g\":%.0f,\"bei\":[%d,%d],\"weg\":%.1f,\"kraft\":%.1f}", f.n, min, wb, ws, weg, summe);
    }
    printf("}\n"); fflush(stdout); HAFT = 1;
  }
  return 0;
}
int main(int zahl, char** a) {
  if (zahl > 3 && !strcmp(a[3], "wert")) return wert(a[1], atof(a[2]));
  if (zahl > 4 && !strcmp(a[3], "ringsum")) {                                                         // ringsum <mm,mm,..>: wie weit darf es quer zur Achse daneben liegen?
    if (!lade(a[1])) return 2; const float k = atof(a[2]); const auto L = dinge(); char name[64]; if (getenv("ZS")) ZS = atof(getenv("ZS"));
    while (scanf("%63s", name) == 1) {
      V c, u; float q[ANZAHL], d[ANZAHL]; for (float& x : c) if (scanf("%f", &x) != 1) return 3; for (float& x : u) if (scanf("%f", &x) != 1) return 3; for (float& x : q) if (scanf("%f", &x) != 1) return 3; for (float& x : d) if (scanf("%f", &x) != 1) return 3;
      const Ding* o = nullptr; for (auto& x : L) if (x.name == name) o = &x; if (!o) return 4; u = eins(u); const float hoch = fmaxf(5, fminf(30, 400 / o->gewicht));
      for (char* s = strdup(a[4]), *m = strtok(s, ","); m; m = strtok(nullptr, ",")) { printf("%-8s %s mm:", name, m); int gut = 0; for (V v : quer(u, atof(m))) { const auto r = hart(*o, k, c, u, q, d, hoch, v); gut += r[1] >= o->gewicht; printf("  (%.1f %.1f %.1f) %.0f/%.0f", v[0], v[1], v[2], r[0], r[1]); } printf("   -> %d von 8\n", gut); fflush(stdout); }
    }
    return 0;
  }
  if (zahl > 3 && !strcmp(a[3], "hart")) {
    if (!lade(a[1])) return 2; const float k = atof(a[2]); const auto L = dinge(); char name[64]; if (getenv("ZS")) ZS = atof(getenv("ZS"));
    while (scanf("%63s", name) == 1) {
      V c, u; float q[ANZAHL], d[ANZAHL]; for (float& x : c) if (scanf("%f", &x) != 1) return 3; for (float& x : u) if (scanf("%f", &x) != 1) return 3; for (float& x : q) if (scanf("%f", &x) != 1) return 3; for (float& x : d) if (scanf("%f", &x) != 1) return 3;
      const Ding* o = nullptr; for (auto& x : L) if (x.name == name) o = &x; if (!o) return 4; u = eins(u); const float hoch = fmaxf(5, fminf(30, 400 / o->gewicht)); string s; int faellt = 0, n = 0; float min = 1e9f;
      auto lauf = [&](const char* was, float kk, float haft, V v) { HAFT = haft; const auto r = hart(*o, kk, c, u, q, d, hoch, v); char b[120]; snprintf(b, 120, "  %s %.0f/%.0f (%.1f mm)", was, r[0], r[1], r[2]); s += b; n++; if (r[1] < o->gewicht) faellt++; min = fminf(min, r[1]); HAFT = 1; };
      lauf("normal", k, 1, {0, 0, 0}); lauf("Haftung 70%", k, .7f, {0, 0, 0}); lauf("Haftung 50%", k, .5f, {0, 0, 0}); lauf("Seile weich", k * .5f, 1, {0, 0, 0}); lauf("Seile steif", k * 2.5f, 1, {0, 0, 0});
      lauf("x+2", k, 1, {2, 0, 0}); lauf("x-2", k, 1, {-2, 0, 0}); lauf("vorn 3", k, 1, {0, -3, 0}); lauf("hinten 1", k, 1, {0, 1, 0}); lauf("hoch 2", k, 1, {0, 0, 2}); lauf("tief 2", k, 1, {0, 0, -2});
      printf("%-8s %d von %d halten das eigene Gewicht (%.0f g) auch gekippt, schwaechster %.0f g |%s\n", name, n - faellt, n, o->gewicht, min, s.c_str()); fflush(stdout);
    }
    return 0;
  }
  if (zahl < 3 || !lade(a[1])) return 2; const float k = atof(a[2]); const auto L = dinge(); char name[64]; const bool suche = zahl > 5 && !strcmp(a[3], "suche"); if (getenv("ZS")) ZS = atof(getenv("ZS")); const float wenig = getenv("HAFT") ? atof(getenv("HAFT")) : 1;
  static const char* const GN[] = {"", "", "", "Hand", "Klappe", "Zt", "Z0", "Z1", "Z2", "Mt", "M0", "M1", "M2", "Rt", "R0", "R1", "R2", "Kt", "K0", "K1", "K2", "Dsch", "Dm", "Dt", "D0", "D1"};
  while (scanf("%63s", name) == 1) {
    V c, u; float q[ANZAHL], d[ANZAHL]; for (float& x : c) if (scanf("%f", &x) != 1) return 3; for (float& x : u) if (scanf("%f", &x) != 1) return 3; for (float& x : q) if (scanf("%f", &x) != 1) return 3; for (float& x : d) if (scanf("%f", &x) != 1) return 3;
    const Ding* o = nullptr; for (auto& x : L) if (x.name == name) o = &x; if (!o) return 4; u = eins(u); const float hoch = fmaxf(5, fminf(30, 400 / o->gewicht));
    const auto t0 = std::chrono::steady_clock::now(); auto zeit = [&] { return std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count(); };
    if (suche) {                                                                                    // Befehl verbessern: kleine zufaellige Aenderungen, die besser sind, bleiben
      std::mt19937 z(atoi(a[5])); auto n01 = [&] { float s = 0; for (int i = 0; i < 12; i++) s += z() / 4294967296.f; return s - 6; }; Waechter W; const double T = atof(a[4]);
      auto frei = [&](const float* x) { float m[ANZAHL]; for (int i = 0; i < ANZAHL; i++) m[i] = (q[i] + x[i]) / 2; return W.engste(x, 0xff, 0) >= 0 && W.engste(m, 0xff, 0) >= 0; };
      auto grenzen = [&](float* x) { for (int i = 0; i < ANZAHL; i++) x[i] = fminf(BEWEGUNG[i].bis, fmaxf(BEWEGUNG[i].von, x[i])); for (int s = 0; s < 40 && !frei(x); s++) for (int i = 0; i < ANZAHL; i++) x[i] = q[i] + (x[i] - q[i]) * .85f; };      // ohne Ding darf sich die Hand mit diesem Befehl nicht selbst beruehren
      Rechner R(o); int n = 0, gut = 0, gesetzt = 0; grenzen(d); float best = -99, breit = 1;
      auto setzen = [&] {                                                                           // das Ding rutscht beim Zudruecken an seinen Platz: dort neu anfassen
        for (int r = 0; r < 4; r++) {
          Halt H(o, k); H.stelle(q, c, u); if (!zudruecken(H, q, d, c, 25)) return; if (lang(H.c - c) < .8f && dot(mv(H.D, u), u) > .999f) return; float q2[ANZAHL]; bool ok = false; V c2, u2;
          for (float t : {1.f, .6f, .3f}) { c2 = c + (H.c - c) * t; u2 = eins(u + (mv(H.D, u) - u) * t); if ((ok = schliesse(R, q, c2, u2, q2))) break; } if (!ok) return;
          float d2[ANZAHL]; for (int i = 0; i < ANZAHL; i++) d2[i] = q2[i] + (d[i] - q[i]); memcpy(q, q2, sizeof q); memcpy(d, d2, sizeof d); c = c2; u = u2; grenzen(d); gesetzt++;
        }
      };
      HAFT = wenig; for (int phase = 0; phase < 3; phase++) {
        setzen(); best = punkte2(*o, k, c, u, q, d, hoch, -99); breit = 1; const double bis = T * (phase + 1) / 3;
        while (zeit() < bis) {
          float x[ANZAHL]; memcpy(x, d, sizeof x); for (int i = 4; i < ANZAHL; i++) if (z() % 3 == 0) { const bool beugt = BEWEGUNG[i].beugt; x[i] += n01() * breit * (beugt ? 4 : 2.5f); x[i] = fminf(q[i] + (beugt ? 14 : 8), fmaxf(q[i] - (beugt ? 3 : 8), x[i])); x[i] = fminf(BEWEGUNG[i].bis, fmaxf(BEWEGUNG[i].von, x[i])); }
          if (!frei(x)) continue; const float p = punkte2(*o, k, c, u, q, x, hoch, best); n++; if (p > best) { best = p; memcpy(d, x, sizeof d); gut++; breit = fminf(1.6f, breit * 1.25f); } else breit = fmaxf(.25f, breit * .97f);
        }
      }
      HAFT = 1; const Ergebnis E = pruefe(*o, k, c, u, q, d, hoch), F = pruefe(*o, k * 2, c, u, q, d, hoch); float min = 1e9f, minF = 1e9f; for (int r = 0; r < 5; r++) { min = fminf(min, E.g[r]); minF = fminf(minF, F.g[r]); }
      fprintf(stderr, "%-8s Punkte %5.2f, %4d Versuche (%d besser, %d gesetzt) %s, verschiebt sich %.1f mm, kippt %.0f Grad, haelt aufrecht %.0f, gekippt %.0f, quer %.0f %.0f, Handfl. unten %.0f oben %.0f, kopfueber %.0f | steifere Seile: %s %.0f %.0f\n", name, best, n, gut, gesetzt, E.fest ? "HAELT" : "FAELLT", E.weg, E.kipp, E.g[0], min, E.g[5], E.g[6], E.g[7], E.g[8], E.g[9], F.fest ? "haelt" : "FAELLT", F.g[0], minF);
      printf("{\"ding\":\"%s\",\"note\":%.3f,\"natur\":0,\"fest\":%s,\"weg\":%.2f,\"dreht\":%.1f,\"unten\":%.0f,\"kipp\":%.0f,\"steif\":[%.0f,%.0f],\"g\":[", name, best, E.fest ? "true" : "false", E.weg, E.kipp, E.g[0], min, F.g[0], minF); for (int r = 0; r < 10; r++) printf("%s%.0f", r ? "," : "", E.g[r]);
      printf("],\"c\":[%.3f,%.3f,%.3f],\"u\":[%.4f,%.4f,%.4f],\"q\":{", c[0], c[1], c[2], u[0], u[1], u[2]); for (int i = 0; i < ANZAHL; i++) printf("%s\"%s\":%.2f", i ? "," : "", BEWEGUNG[i].id, q[i]); printf("},\"druck\":{"); for (int i = 0; i < ANZAHL; i++) printf("%s\"%s\":%.2f", i ? "," : "", BEWEGUNG[i].id, d[i]);
      printf("},\"kraft\":{"); bool erst = true; for (int i = 3; i < GLIEDER; i++) if (E.druck[i] > .04f) { printf("%s\"%s\":%.1f", erst ? "" : ",", GN[i], E.druck[i]); erst = false; } printf("}}\n"); fflush(stdout); continue;
    }
    const Ergebnis E = pruefe(*o, k, c, u, q, d, hoch);
    printf("%-10s %s  verschiebt sich %.1f mm, kippt %.0f Grad | ", name, E.fest ? "HAELT" : "FAELLT", E.weg, E.kipp); for (int r = 0; r < 10; r++) printf("%s %.0f  ", RN[r], E.g[r]);
    printf("\n           Druck N:"); for (int i = 3; i < GLIEDER; i++) if (E.druck[i] > .01f) printf(" %s %.1f", GN[i], E.druck[i]);
    printf("  (%.1f s)\n", zeit()); fflush(stdout);
  }
}
