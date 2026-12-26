// Sucht natuerliche Griffe fuer echte Dinge: Finger schliessen bis zur Beruehrung, dann rechnen, wie viel Gewicht die Motoren halten.
// griffe <punkte.bin> <ding> <saat> <sekunden>  -> eine Zeile JSON
#include "hand.h"

// ------------------------------------------------------------------ Kraefte: groesstes Gewicht in einer Richtung, das Haftung und Motoren halten (lineares Programm)
struct Kontakt { V x, n; float mu; int glied; bool weich; };
struct LP {                                                                                       // max x[ziel], A x <= b, x >= 0, b >= 0
  int m, n; vector<double> T;
  LP(int m_, int n_) : m(m_), n(n_), T((m_ + 1) * (n_ + m_ + 1), 0.0) {}
  double& a(int i, int j) { return T[i * (n + m + 1) + j]; }
  double& b(int i) { return T[i * (n + m + 1) + n + m]; }
  double loese(int ziel) {
    const int W = n + m + 1; vector<int> basis(m); for (int i = 0; i < m; i++) { a(i, n + i) = 1; basis[i] = n + i; b(i) += 1e-6 * (1 + (i * 7919 % 101) / 101.0); } a(m, ziel) = -1;
    for (int schritt = 0; schritt < 900; schritt++) {
      int e = -1; double best = -1e-9; if (schritt < 500) { for (int j = 0; j < n + m; j++) if (a(m, j) < best) { best = a(m, j); e = j; } } else for (int j = 0; j < n + m; j++) if (a(m, j) < -1e-9) { e = j; break; }
      if (e < 0) break; int r = -1; double k = 1e300; for (int i = 0; i < m; i++) if (a(i, e) > 1e-9) { const double v = b(i) / a(i, e); if (v < k - 1e-13 || (v < k + 1e-13 && r >= 0 && basis[i] < basis[r])) { k = v; r = i; } }
      if (r < 0) return 1e9; const double p = 1 / a(r, e); double* R = &T[r * W]; for (int j = 0; j < W; j++) R[j] *= p;
      for (int i = 0; i <= m; i++) if (i != r) { double* Z = &T[i * W]; const double f = Z[e]; if (f != 0) for (int j = 0; j < W; j++) Z[j] -= f * R[j]; }
      basis[r] = e;
    }
    return T[m * W + n + m];
  }
};
static float haelt(const vector<Kontakt>& K, const Waechter& w, const float* q, V c, V g) {
  const int E = 6, nk = (int)K.size(), n = nk * E + 1 + 10, m = 12 + 5 * 10 + 2; LP L(m, n); const int LAM = nk * E, F = LAM + 1;
  auto achse = [&](int gl, V& p, V& a) { const Glied& x = GLIED[gl]; p = ort(w.G[x.eltern], {x.p[0], x.p[1], x.p[2]}); a = richt(w.G[x.eltern], {x.a[0], x.a[1], x.a[2]}); };
  for (int k = 0; k < nk; k++) {
    V t = kreuz(K[k].n, fabsf(K[k].n[2]) < .9f ? V{0, 0, 1} : V{1, 0, 0}); t = eins(t); const V s = kreuz(K[k].n, t);
    for (int e = 0; e < E; e++) {
      const float z = e * 1.0471976f; const V f = K[k].n + (t * cosf(z) + s * sinf(z)) * K[k].mu, mo = kreuz(K[k].x - c, f) * (1.f / 30); const int j = k * E + e;
      for (int i = 0; i < 3; i++) { L.a(2 * i, j) = f[i]; L.a(2 * i + 1, j) = -f[i]; L.a(6 + 2 * i, j) = mo[i]; L.a(7 + 2 * i, j) = -mo[i]; }
      auto moment = [&](int gl) { V p, a; achse(gl, p, a); return dot(a, kreuz(K[k].x - p, f)); };          // so viel muss das Gelenk drehen, damit hier f aufs Ding wirkt
      const int gl = K[k].glied; if (gl >= FT && gl < DSCH) {
        const int fi = (gl - FT) / 4, tief = (gl - FT) % 4, z0 = 12 + 10 * fi; for (int h = 0; h <= tief; h++) { const float x = moment(FT + 4 * fi + h); L.a(z0 + 2 * h, j) = x; L.a(z0 + 2 * h + 1, j) = -x; }
        if (fi >= 2) { const float x = moment(KLAPPE); L.a(62, j) = x; L.a(63, j) = -x; }
      } else if (gl >= DSCH) for (int h = 0; h <= gl - DSCH; h++) { const float x = moment(DSCH + h); L.a(52 + 2 * h, j) = x; L.a(53 + 2 * h, j) = -x; }
      else if (gl == KLAPPE) { const float x = moment(KLAPPE); L.a(62, j) = x; L.a(63, j) = -x; }
    }
  }
  for (int i = 0; i < 3; i++) { L.a(2 * i, LAM) = g[i]; L.a(2 * i + 1, LAM) = -g[i]; }
  static const int G0[5] = {4, 7, 10, 13, 19};
  auto heb = [&](int f, int s, float t) { return kurve_(HEBEL[f][s], t); };
  for (int f = 0; f < 4; f++) {
    const int z0 = 12 + 10 * f; const float tg = q[G0[f]] / 90, tv = q[G0[f] + 1] / 100, rA = heb(f, 0, tg), rB = heb(f, 1, tg), r1 = heb(f, 2, tv), r2 = heb(f, 3, tv);
    L.b(z0) = L.b(z0 + 1) = SEIL_A * 8.4f;                                                          // seitlich
    L.b(z0 + 2) = L.b(z0 + 3) = SEIL_A * rA; const float r[3] = {rB, r1, r2};
    for (int h = 0; h < 3; h++) { L.a(z0 + 2 + 2 * h, F + 2 * f) = -r[h]; L.a(z0 + 2 + 2 * h, F + 2 * f + 1) = r[h]; L.a(z0 + 3 + 2 * h, F + 2 * f) = r[h]; L.a(z0 + 3 + 2 * h, F + 2 * f + 1) = -r[h]; }      // ein Seil fuer Mitte und Spitze: beide Gelenke bekommen denselben Zug
    L.b(z0 + 4) = L.b(z0 + 5) = .2f * SEIL_B * r1; L.b(z0 + 6) = L.b(z0 + 7) = .2f * SEIL_B * r2;                 // Reibung in den Gelenken gleicht etwas aus
    if (q[G0[f] + 1] < 1) { L.b(z0 + 4) += 1e4; L.b(z0 + 6) += 1e4; }                                  // ganz gestreckt: der Anschlag haelt
    L.a(z0 + 8, F + 2 * f) = 1; L.b(z0 + 8) = SEIL_B; L.a(z0 + 9, F + 2 * f + 1) = 1; L.b(z0 + 9) = SEIL_B;
  }
  const float tg = q[19] / 60, tv = q[20] / 80; const float D[5] = {SEIL_D * 10.6f, SEIL_D * 8.8f, SEIL_D * 9.8f, SEIL_D * (heb(4, 0, tg) + .5f * heb(4, 1, tg)), SEIL_D * heb(4, 2, tv)};
  for (int h = 0; h < 5; h++) L.b(52 + 2 * h) = L.b(53 + 2 * h) = D[h];
  L.b(62) = L.b(63) = SEIL_A * 14.9f + (q[3] < .5f ? 1e4 : 0);
  return (float)fmax(0, L.loese(LAM) - 1e-4);
}

struct Wert { float note = -1e9f, unten = 0, kipp = 0, rund = 0, natur = 0; int finger = 0, polster = 0; vector<Kontakt> K; };
static void kontakte(Rechner& R, const Griff& g, vector<Kontakt>& K) {
  for (int gl = HAND; gl < GLIEDER; gl++) {
    if (PKT[gl].empty() || R.nah(gl, g.c, g.u, NAHE) >= NAHE) continue;
    vector<Kontakt> N; vector<float> T; for (auto& p : PKT[gl]) { const V x = ort(R.w.G[gl], p.x); if (R.o->weit(x - g.c, g.u) > 2) continue; V n; const float d = R.o->d(x - g.c, g.u, &n) + (p.weich ? EINDRUCK : 0); if (d < NAHE) { if (R.o->offen && dot(n, g.u) > .7f) continue; N.push_back({x, n * -1.f, p.weich ? R.o->haftWeich : R.o->haftHart, gl, p.weich}); T.push_back(d); } }
    if (N.empty()) continue; vector<int> w; w.push_back((int)(std::min_element(T.begin(), T.end()) - T.begin()));
    while (w.size() < 3 && w.size() < N.size()) { int b = -1; float e = 2.5f; for (int i = 0; i < (int)N.size(); i++) { float m = 1e9f; for (int j : w) m = fminf(m, lang(N[i].x - N[j].x)); if (m > e) { e = m; b = i; } } if (b < 0) break; w.push_back(b); }
    for (int i : w) K.push_back(N[i]);
  }
}
static const char* const FN[4] = {"Zeige", "Mittel", "Ring", "Klein"};
/** Note eines Griffs. Hoch = haelt sicher und sieht natuerlich aus. */
static const V SCHREIB = eins({.4f, .8f, -.46f});
static Wert bewerte(Rechner& R, const Griff& g, float bisher) {
  Wert W; const Ding& o = *R.o; if (R.w.engste(g.q, 0xff, 0.1f) < 0.1f) return W; R.w.lagen(g.q); kontakte(R, g, W.K);
  bool fk[4] = {}, daumen = false, dPol = false; V fn{0, 0, 0}, dn{0, 0, 0}; float schief = 0; int nf = 0;
  for (auto& k : W.K) {
    if (k.glied >= FT && k.glied < DSCH) { fk[(k.glied - FT) / 4] = true; fn = fn + k.n; if ((k.glied - FT) % 4 == 3) { nf++; schief += !k.weich; } else if (o.spitzen && k.glied >= FT + 4) { nf++; schief += 1; } }
    if (k.glied >= DM) { daumen = true; dn = dn + k.n; if (k.glied == D1 && k.weich) dPol = true; if (k.glied != D1 && o.spitzen) schief += .5f; }
  }
  for (bool x : fk) W.finger += x; if (!daumen || W.finger < 2) return W;
  float n = 0; const float gegen = -dot(eins(fn), eins(dn)); n += 1.2f * fmaxf(0, .75f - gegen); if (!dPol) n += 1.1f; if (nf) n += .8f * schief / nf; n += .45f * abs(W.finger - o.finger); n += .5f * fmaxf(0, 25 - g.q[16]) / 45; if (o.name == "stift") n += .7f * (1 - dot(g.u, SCHREIB));                  // Daumen gehoert nach vorn, den Fingern gegenueber
 
  for (int f = 0; f < 3; f++) n += .5f * fabsf(g.q[4 + 3 * f] - g.q[7 + 3 * f]) / 90 + .5f * fabsf(g.q[5 + 3 * f] - g.q[8 + 3 * f]) / 100;
  for (int f = 0; f < 4; f++) { const float gg = g.q[4 + 3 * f] / 90, vv = g.q[5 + 3 * f] / 100; n += .35f * fmaxf(0, fabsf(gg - vv) - .35f); }           // Finger rollt sich gleichmaessig ein
  n += .3f * fmaxf(0, fabsf(g.q[17]) - 65) / 13 + .2f * fabsf(g.q[18]) / 20 + .5f * fmaxf(0, g.q[20] - 40) / 40; if (!o.kugel && !o.spitzen && !o.frei) n += .5f * fmaxf(0, fabsf(g.u[1]) - .15f) + (g.u[0] < 0 ? .6f : 0);
  W.natur = n; const float G = o.gewicht * .00981f; if (1.6f - n < bisher) return W;
  W.unten = haelt(W.K, R.w, g.q, g.c, {0, 0, -1}); if (W.unten < G) return W;
  const V kipp[4] = {{0, -.64f, -.77f}, {0, .64f, -.77f}, {.34f, 0, -.94f}, {-.34f, 0, -.94f}}; W.kipp = W.unten; for (V k : kipp) { W.kipp = fminf(W.kipp, haelt(W.K, R.w, g.q, g.c, k)); if (W.kipp < .7f * G) return W; }
  const V rund[5] = {{1, 0, 0}, {-1, 0, 0}, {0, 1, 0}, {0, -1, 0}, {0, 0, 1}}; W.rund = 99; for (V k : rund) W.rund = fminf(W.rund, haelt(W.K, R.w, g.q, g.c, k));
  const float sicher = fminf(W.kipp / G, 1 + 2 * W.rund / G); W.note = 1.2f * logf(fminf(sicher, 4) + 1e-3f) + .35f * logf(fmaxf(1, fminf(sicher, 16) / 4)) - n;   // mehr als 4-fach sicher zaehlt nur noch wenig
  return W;
}

struct Zugang { bool ok = false; float q[ANZAHL]; V von; float luft = 0; int art = 0; };
/** Offene Hand vor dem Griff, Richtung, aus der das Ding hineinkommt, und freier Weg der Finger beim Schliessen. */
static Zugang zugang(Rechner& R, const Griff& g) {
  Zugang Z; const float WEG[5] = {-11.6f, -19.8f, 0, 0, 0};
  for (int art = 0; art < 5; art++) {                                                             // 0-2 Daumen nur aufgeklappt, 3 dazu zurueckgeschwenkt, 4 ganz weg
    float a[ANZAHL]; memcpy(a, g.q, sizeof a); for (int f = 0; f < 4; f++) { a[4 + 3 * f] = art == 1 ? 0 : fmaxf(0, g.q[4 + 3 * f] - 45) * .5f; a[5 + 3 * f] = g.q[5 + 3 * f] * (art == 1 ? 0 : art == 2 ? .8f : .4f); }
    a[19] = 0; a[20] = art == 2 ? a[20] * .5f : 0; if (art == 3) a[16] = fmaxf(-20, a[16] - 25); if (art == 4) for (int i = 0; i < 5; i++) a[16 + i] = WEG[i];
    if (R.w.engste(a, 0xff, .25f) < .25f) continue; bool frei = true;
    for (int s = 1; s < 20 && frei; s++) { float q[ANZAHL]; for (int i = 0; i < ANZAHL; i++) q[i] = a[i] + (g.q[i] - a[i]) * s / 20; if (R.w.engste(q, 0xff, .2f) < .2f) { frei = false; break; } const float d = R.nahe(HAND, D1, g.c, g.u); (void)d; for (int gl = FT; gl <= D1; gl++) if (R.nah(gl, g.c, g.u, 9) < -.15f) frei = false; }
    if (!frei) continue; R.w.lagen(a);
    for (int k = 0; k < 40; k++) {
      const float hoch = (k % 10) * .1745f - .1745f, seit = ((k / 10) - 1.5f) * .35f; const V r = eins({sinf(seit), -cosf(hoch) * cosf(seit), sinf(hoch) * cosf(seit)}); float luft = 9;
      for (float s = 3; s < 230 && luft > Z.luft; s += 6) luft = fminf(luft, R.nahe(HAND, D1, g.c + r * s, g.u) + (s < 20 ? 2.5f * (1 - s / 20) : 0));                  // am Schluss darf es die Handflaeche fast beruehren
      if (luft > Z.luft) { Z.luft = luft; Z.von = r; Z.art = art; memcpy(Z.q, a, sizeof a); Z.ok = luft > 1.5f; }
    }
  }
  return Z;
}
typedef std::mt19937 Zufall; static float zf(Zufall& z, float a, float b) { return a + (b - a) * (z() / 4294967296.f); } static float nv(Zufall& z, float s) { return std::normal_distribution<float>(0, s)(z); }
struct Wunsch { V c; float kipp, gier; bool anHand; float wo, s[4], v[4], sw, ro, ds, dv, dg; int art; };                       // was die Suche veraendert
static bool baue(Rechner& R, const Wunsch& w, Griff& g) {
  const Ding& o = *R.o; memset(g.q, 0, sizeof g.q); auto kl = [](int k, float x) { return fminf(BEWEGUNG[k].bis, fmaxf(BEWEGUNG[k].von, x)); };
  g.q[3] = kl(3, w.wo); for (int f = 0; f < 4; f++) { g.q[6 + 3 * f] = kl(6 + 3 * f, w.s[f]); g.q[5 + 3 * f] = kl(5 + 3 * f, w.v[f]); } g.q[16] = kl(16, w.sw); g.q[17] = kl(17, w.ro); g.q[18] = kl(18, w.ds); g.q[20] = kl(20, w.dv); g.q[19] = kl(19, w.dg);
  g.u = {cosf(w.kipp) * cosf(w.gier), sinf(w.gier), sinf(w.kipp) * cosf(w.gier)}; g.c = w.c; R.w.lagen(g.q);
  if (w.anHand) { g.c[1] = -160; for (int i = 0; i < 60; i++) { float d = R.nahe(HAND, KLAPPE, g.c, g.u); for (int f = 0; f < 4; f++) d = R.nah(FT + 4 * f, g.c, g.u, d); if (d < .08f) break; g.c[1] += d * .98f; if (g.c[1] > 20) return false; } }
  if (R.nahe(HAND, KLAPPE, g.c, g.u) < 0) return false; for (int f = 0; f < 4; f++) if (R.nah(FT + 4 * f, g.c, g.u, 9) < 0) return false;
  for (int f = 0; f < 4; f++) {
    const int k = 4 + 3 * f, a = FT + 4 * f; if (o.finger <= 3 && f >= o.finger) { const float p = f > o.finger ? .9f : 1; g.q[k] = kl(k, w.v[f] * .55f * p); continue; }              // nicht gebrauchte Finger: locker gebeugt
    if (!R.zu(g.q, k, a + 1, a + 3, 2.05f, g.c, g.u)) return false; if (!R.zu(g.q, k + 1, a + 2, a + 3, 1.6f, g.c, g.u)) { /* beruehrt schon */ }
  }
  R.w.lagen(g.q); for (int f = 0; f < 4; f++) for (int h = 1; h < 4; h++) if (R.nah(FT + 4 * f + h, g.c, g.u, 9) < -.1f) return false;
  if (R.nahe(DM, DT, g.c, g.u) < 0) return false;
  if (w.art == 0) { if (!R.zu(g.q, 19, D0, D1, 1.45f, g.c, g.u)) return false; } else if (!R.zu(g.q, 16, DSCH, D1, 2.6f, g.c, g.u)) return false;
  R.zu(g.q, 20, D1, D1, .75f, g.c, g.u); R.w.lagen(g.q); return R.nahe(DM, D1, g.c, g.u) >= -.1f;
}
static Wunsch start(const Ding& o, Zufall& z) {
  Wunsch w; const float r = o.kugel ? o.r : o.p[o.p.size() / 3][0]; const bool klein = o.spitzen;
  w.anHand = !klein && z() % 4; w.c = {zf(z, -12, 38), klein ? zf(z, -95, -35) : -15 - r - zf(z, 0, 25), klein ? zf(z, 600, 690) : zf(z, 560, 650)}; w.kipp = o.kugel ? 0 : zf(z, -.6f, .6f) + (o.name != "stift" && z() % 2 ? 3.14159265f : 0); w.gier = o.kugel ? 0 : klein ? zf(z, -.6f, .6f) : o.frei ? zf(z, -.7f, .7f) : zf(z, -.15f, .15f); if (o.frei) w.kipp = zf(z, -3.1f, 3.1f); if (o.name == "stift") { w.gier = .93f + nv(z, .35f); w.kipp = -.86f + nv(z, .6f); w.c = {zf(z, -15, 40), zf(z, -105, -40), zf(z, 595, 675)}; }
  w.wo = zf(z, 0, 20); const float s[4] = {zf(z, -3, 8), zf(z, -4, 4), zf(z, -8, 3), zf(z, -14, 3)}; const float v = zf(z, 5, 85); for (int f = 0; f < 4; f++) { w.s[f] = s[f]; w.v[f] = v + nv(z, 12); }
  w.sw = zf(z, -20, 50); w.ro = zf(z, -78, 78); w.ds = zf(z, -20, 20); w.dv = zf(z, 0, 50); w.dg = zf(z, 0, 50); if (z() % 9 < 6) { w.sw = zf(z, 36, 50); w.ro = zf(z, -72, -42); w.ds *= .4f; w.dg = zf(z, 0, 30); w.dv = zf(z, 0, 35); } w.art = z() % 3 == 0; return w;
}
static Wunsch anders(Wunsch w, Zufall& z, float s) {
  auto n = [&](float x) { return z() % 5 < 2 ? nv(z, x * s) : 0.f; };
  w.c = w.c + V{n(5), n(5), n(6)}; w.kipp += n(.15f); w.gier = fminf(1.4f, fmaxf(-1.4f, w.gier + n(.08f))); w.wo = fminf(20, fmaxf(0, w.wo + n(4))); for (int f = 0; f < 4; f++) { w.s[f] += n(2.5f); w.v[f] = fminf(100, fmaxf(0, w.v[f] + n(12))); }
  auto k = [](float x, float a, float b) { return fminf(b, fmaxf(a, x)); }; w.sw = k(w.sw + n(8), -20, 50); w.ro = k(w.ro + n(14), -78, 78); w.ds = k(w.ds + n(6), -20, 20); w.dv = k(w.dv + n(12), 0, 80); w.dg = k(w.dg + n(10), 0, 60); if (z() % 25 == 0) w.art ^= 1; if (z() % 40 == 0 && w.c[1] < -20) w.anHand ^= 1; return w;
}

/** Weg hinein fuer fertige Griffe: griffe <punkte.bin> weg < zeilen "ding c u 21*q 21*druck". Feiner gesucht als waehrend der Suche: mehr Handstellungen und Richtungen. */
static int wege() {
  const auto L = dinge(); char name[64];
  while (scanf("%63s", name) == 1) {
    Griff g; float druck[ANZAHL]; for (float& x : g.c) if (scanf("%f", &x) != 1) return 3; for (float& x : g.u) if (scanf("%f", &x) != 1) return 3; for (float& x : g.q) if (scanf("%f", &x) != 1) return 3; for (float& x : druck) if (scanf("%f", &x) != 1) return 3;
    const Ding* o = nullptr; for (auto& x : L) if (x.name == name) o = &x; if (!o) return 4; g.u = eins(g.u); Rechner R(o); struct Beste { float note = -1, luft = 0, eng = 0, tief = 0; float a[ANZAHL]; V von; int auf = 0; } B;
    // tief: so weit greifen die Finger beim Schliessen ins Ding hinein (soll 0 sein); eng: Hand gegen Hand auf dem ganzen Weg bis zum festen Druecken
    for (int f1 = 0; f1 < 5; f1++) for (int f2 = 0; f2 < 4; f2++) for (int da = 0; da < 6; da++) {
      float a[ANZAHL]; memcpy(a, g.q, sizeof a); const float kg = f1 * .2f, kv = f2 * .25f; for (int f = 0; f < 4; f++) { a[4 + 3 * f] = fminf(g.q[4 + 3 * f] * kg, 50); a[5 + 3 * f] = g.q[5 + 3 * f] * kv; }
      a[19] = 0; a[20] = da % 2 ? a[20] * .5f : 0; a[16] = fmaxf(-20, a[16] - (da / 2) * 12); if (R.w.engste(a, 0xff, .4f) < .4f) continue; float eng = 9, tief = 0; bool frei = true;
      for (int s = 1; s <= 36 && frei; s++) { float q[ANZAHL]; for (int i = 0; i < ANZAHL; i++) q[i] = s <= 30 ? a[i] + (g.q[i] - a[i]) * s / 30 : g.q[i] + (druck[i] - g.q[i]) * (s - 30) / 6; eng = fminf(eng, R.w.engste(q, 0xff, 0)); if (eng < 0) { frei = false; break; } if (s < 30) for (int gl = FT; gl <= D1; gl++) tief = fminf(tief, R.nah(gl, g.c, g.u, 0)); if (tief < -.6f) frei = false; }
      if (!frei) continue; R.w.lagen(a);
      for (int k = 0; k < 91; k++) {
        const float hoch = (k % 13) * .13f - .26f, seit = ((k / 13) - 3) * .22f; const V r = eins({sinf(seit), -cosf(hoch) * cosf(seit), sinf(hoch) * cosf(seit)}); float luft = 12;
        for (float s = 2; s < 250 && luft > 1.2f; s += 5) luft = fminf(luft, R.nahe(HAND, D1, g.c + r * s, g.u) + (s < 20 ? 2.5f * (1 - s / 20) : 0)); if (luft <= 1.2f) continue;
        const float gerade = -r[1], note = fminf(luft, 7) + 3 * gerade + 2.5f * tief + .8f * fminf(eng, 1.5f) - .5f * (da / 2) - 1.2f * fabsf(kg - .4f) - .8f * fabsf(kv - .5f); if (note > B.note) { B.note = note; B.luft = luft; B.eng = eng; B.tief = tief; memcpy(B.a, a, sizeof a); B.von = r; B.auf = f1 * 100 + f2 * 10 + da; }
      }
    }
    fprintf(stderr, "%-8s %s Luft %.1f mm, Hand-Hand %.2f mm, Finger im Ding %.2f mm, von %.2f %.2f %.2f, Oeffnung %d\n", name, B.note > 0 ? "frei" : "KEIN WEG", B.luft, B.eng, B.tief, B.von[0], B.von[1], B.von[2], B.auf);
    if (B.note > 0) { printf("{\"ding\":\"%s\",\"luft\":%.1f,\"eng\":%.2f,\"von\":[%.3f,%.3f,%.3f],\"vor\":{", name, B.luft, B.eng, B.von[0], B.von[1], B.von[2]); for (int i = 0; i < ANZAHL; i++) printf("%s\"%s\":%.2f", i ? "," : "", BEWEGUNG[i].id, B.a[i]); printf("}}\n"); fflush(stdout); }
  }
  return 0;
}
int main(int zahl, char** a) {
  if (zahl == 3 && !strcmp(a[2], "weg")) return lade(a[1]) ? wege() : 2;
  if (zahl == 2 && !strcmp(a[1], "profile")) { printf("{"); bool e = true; for (auto& d : dinge()) { printf("%s\"%s\":{\"g\":%.0f,\"r\":%.1f,\"p\":[", e ? "" : ",", d.name.c_str(), d.gewicht, d.kugel ? d.r : 0); for (size_t i = 0; i < d.p.size(); i++) printf("%s[%.2f,%.2f]", i ? "," : "", d.p[i][0], d.p[i][1]); printf("]}"); e = false; } printf("}\n"); return 0; }
  if (zahl < 5 || !lade(a[1])) { fprintf(stderr, "griffe <punkte.bin> <ding> <saat> <sekunden>\n"); return 2; }
  const auto L = dinge(); const Ding* o = nullptr; for (auto& d : L) if (d.name == a[2]) o = &d; if (!o) return 3;
  Zufall z(atoi(a[3]) * 7919 + 13); Rechner R(o); const auto t0 = std::chrono::steady_clock::now(); const double T = atof(a[4]); auto zeit = [&] { return std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count(); };
  long n = 0, gebaut = 0; float bestN = -1e9f; Griff bestG{}; Wert bestW; const int KETTEN = 3;                                  // mehrere Ketten je Lauf, jede fuer sich
  for (int kette = 0; kette < KETTEN; kette++) {
    const double e0 = T * kette / KETTEN, e1 = T * (kette + 1) / KETTEN; Wunsch w{}; Griff g{}; Wert W; W.note = -1e9f; Griff kg{}; Wert kw; kw.note = -1e9f; Wunsch kwu{}; Zugang kz;
    while (zeit() < e0 + (e1 - e0) * .3) { n++; const Wunsch x = start(*o, z); if (!baue(R, x, g)) continue; gebaut++; const Wert y = bewerte(R, g, kw.note); if (y.note > kw.note) { const Zugang Z = zugang(R, g); if (Z.ok) { kw = y; kg = g; kwu = x; kz = Z; } } }
    if (kw.note < -1e8f) continue; w = kwu; W = kw;
    while (zeit() < e1) {
      const float t = 1 - (float)((zeit() - e0) / (e1 - e0) - .3) / .7f; n++; const Wunsch x = anders(w, z, .15f + 1.1f * t); if (!baue(R, x, g)) continue; gebaut++; const float schwelle = W.note + .12f * t * logf(zf(z, 1e-4f, 1));
      const Wert y = bewerte(R, g, schwelle); if (y.note > schwelle) { if (y.note > kw.note) { const Zugang Z = zugang(R, g); if (!Z.ok) continue; kw = y; kg = g; kz = Z; } w = x; W = y; }
    }
    fprintf(stderr, "%s %s.%d: Note %.2f, haelt %.0f g, gekippt %.0f g\n", a[2], a[3], kette, kw.note, kw.unten / .00981f, kw.kipp / .00981f); if (kw.note > bestN) { bestN = kw.note; bestG = kg; bestW = kw; }
    printf("{\"ding\":\"%s\",\"note\":%.3f,\"natur\":%.3f,\"unten\":%.0f,\"kipp\":%.0f,\"rund\":%.0f,\"c\":[%.2f,%.2f,%.2f],\"u\":[%.4f,%.4f,%.4f],\"q\":{", a[2], kw.note, kw.natur, kw.unten / .00981f, kw.kipp / .00981f, kw.rund / .00981f, kg.c[0], kg.c[1], kg.c[2], kg.u[0], kg.u[1], kg.u[2]);
    for (int i = 0; i < ANZAHL; i++) printf("%s\"%s\":%.2f", i ? "," : "", BEWEGUNG[i].id, kg.q[i]); printf("},\"luft\":%.1f,\"art\":%d,\"von\":[%.3f,%.3f,%.3f],\"vor\":{", kz.luft, kz.art, kz.von[0], kz.von[1], kz.von[2]); for (int i = 0; i < ANZAHL; i++) printf("%s\"%s\":%.2f", i ? "," : "", BEWEGUNG[i].id, kz.q[i]); printf("},\"an\":["); string s; for (auto& k : kw.K) { char b[40]; snprintf(b, 40, "%s\"%d%s\"", s.empty() ? "" : ",", k.glied, k.weich ? "w" : ""); s += b; } printf("%s]}\n", s.c_str());
  }
  fprintf(stderr, "%s %s: %ld Versuche, %ld gebaut\n", a[2], a[3], n, gebaut); return bestN < -1e8f;
}
