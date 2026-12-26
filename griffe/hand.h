// Die Dinge zum Greifen, die Oberflaeche der Hand und die Hebel der Seile. Benutzt von griffe.cpp (Griffe suchen) und halten.cpp (haelt es wirklich?).
#pragma once
#include <algorithm>
#include <array>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <random>
#include <string>
#include <vector>
#include "waechter.h"
#include "hebel.h"
using std::vector; using std::string; typedef std::array<float, 3> V;
static V operator+(V a, V b) { return {a[0] + b[0], a[1] + b[1], a[2] + b[2]}; }
static V operator-(V a, V b) { return {a[0] - b[0], a[1] - b[1], a[2] - b[2]}; }
static V operator*(V a, float k) { return {a[0] * k, a[1] * k, a[2] * k}; }
static float dot(V a, V b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
static V kreuz(V a, V b) { return {a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]}; }
static float lang(V a) { return sqrtf(dot(a, a)); }
static V eins(V a) { return a * (1 / fmaxf(1e-9f, lang(a))); }

// ------------------------------------------------------------------ Dinge
struct Ding {
  string name; float gewicht; bool kugel; float r; vector<std::array<float, 2>> p;                 // Umriss (Abstand von der Achse, Laenge), offen, Enden auf der Achse; Nullpunkt = Schwerpunkt
  int finger; bool spitzen;                                                                       // so viele Finger sollen anfassen; true: nur mit den Kuppen
  float haftHart, haftWeich; bool offen = false, frei = false;                                                  // offen: oben ist nichts, woran man druecken kann (Becher); frei: die Achse darf ueberall hinzeigen (fast rund)
  float hoch = 0, rmax = 0, t0 = 0, t1 = 0; int nr = 0, nt = 0; vector<float> tab;                    // groesster Abstand vom Schwerpunkt; Tabelle der Abstaende alle 0,5 mm, 12 mm Rand
  void tabelle() {
    if (kugel) return; t0 = p.front()[1]; t1 = p.back()[1]; for (auto& q : p) { rmax = fmaxf(rmax, q[0]); t0 = fminf(t0, q[1]); t1 = fmaxf(t1, q[1]); }
    nr = (int)((rmax + 12) * 2) + 2; nt = (int)((t1 - t0 + 24) * 2) + 2; tab.resize(nr * nt); for (int j = 0; j < nt; j++) for (int i = 0; i < nr; i++) tab[j * nr + i] = d({i * .5f, 0, t0 - 12 + j * .5f}, {0, 0, 1}, nullptr);
  }
  /** Nur der Abstand, schnell. Weiter als 12 mm weg: eine untere Grenze. */
  float weit(V v, V u) const {
    if (kugel) return lang(v) - r; const float t = dot(v, u), rho = sqrtf(fmaxf(0, dot(v, v) - t * t)), a = rho * 2, b = (t - t0 + 12) * 2; const int i = (int)a, j = (int)b;
    if (b < 0 || i >= nr - 1 || j >= nt - 1) { const float dr = fmaxf(0, rho - rmax), dt = fmaxf(0, fmaxf(t0 - t, t - t1)); return sqrtf(dr * dr + dt * dt); }
    const float fa = a - i, fb = b - j, *q = &tab[j * nr + i]; return (q[0] * (1 - fa) + q[1] * fa) * (1 - fb) + (q[nr] * (1 - fa) + q[nr + 1] * fa) * fb;
  }
  /** Abstand und Richtung nach aussen aus der Tabelle, nur nah am Ding. */
  float weitN(V v, V u, V& n) const {
    if (kugel) { const float l = lang(v); n = v * (1 / fmaxf(l, 1e-6f)); return l - r; } const float t = dot(v, u); V s = v - u * t; const float rho = lang(s); s = rho > 1e-5f ? s * (1 / rho) : V{1, 0, 0};
    const float a = rho * 2, b = (t - t0 + 12) * 2; const int i = (int)a, j = (int)b; if (b < 0 || i >= nr - 1 || j >= nt - 1) return 9; const float fa = a - i, fb = b - j, *q = &tab[j * nr + i];
    float dr = (q[1] - q[0]) * (1 - fb) + (q[nr + 1] - q[nr]) * fb, dt = (q[nr] - q[0]) * (1 - fa) + (q[nr + 1] - q[1]) * fa; const float l = 1 / fmaxf(1e-6f, hypotf(dr, dt)); n = s * (dr * l) + u * (dt * l);
    return (q[0] * (1 - fa) + q[1] * fa) * (1 - fb) + (q[nr] * (1 - fa) + q[nr + 1] * fa) * fb;
  }
  float d(V v, V u, V* n) const {                                                                 // v: Punkt vom Schwerpunkt aus, u: Achse. n: Richtung vom Ding weg
    if (kugel) { const float l = lang(v); if (n) *n = eins(v); return l - r; }
    const float t = dot(v, u); const V q = v - u * t; const float rho = lang(q); float best = 1e18f, nr = 0, nt = 0; bool drin = false; float bx = 0, by = 0;
    for (size_t i = 0; i + 1 < p.size(); i++) {
      const float ax = p[i][0], ay = p[i][1], ex = p[i + 1][0] - ax, ey = p[i + 1][1] - ay, wx = rho - ax, wy = t - ay, k = fminf(1, fmaxf(0, (wx * ex + wy * ey) / (ex * ex + ey * ey))), dx = wx - ex * k, dy = wy - ey * k, e = dx * dx + dy * dy;
      if (e < best) { best = e; bx = dx; by = dy; if (e < 1e-8f) { const float l = hypotf(ex, ey); bx = ey / l * 1e-4f; by = -ex / l * 1e-4f; } }
      if ((ay > t) != (p[i + 1][1] > t)) { const float x = ax + ex * (t - ay) / ey; if (rho < x) drin = !drin; }
    }
    const float l = sqrtf(best); nr = bx / fmaxf(l, 1e-9f); nt = by / fmaxf(l, 1e-9f); if (drin) { nr = -nr; nt = -nt; }
    if (n) { const V s = rho > 1e-6f ? q * (1 / rho) : V{1, 0, 0}; *n = s * nr + u * nt; }
    return drin ? -l : l;
  }
};
static vector<std::array<float, 2>> ei() { vector<std::array<float, 2>> p; for (int i = 0; i <= 32; i++) { const float w = 3.14159265f * i / 32; const float y = -cosf(w); p.push_back({22 * sinf(w) * (1 - 0.12f * y), 28.5f * y}); } p.front()[0] = p.back()[0] = 0; return p; }
static vector<std::array<float, 2>> apfel() { vector<std::array<float, 2>> p; for (int i = 0; i <= 36; i++) { const float w = 3.14159265f * i / 36, s = sinf(w), c = cosf(w); const float g = expf(-s * s * 9); p.push_back({37 * s * (1 + 0.04f * -c), -35 * c * (1 - 0.22f * g)}); } p.front()[0] = p.back()[0] = 0; return p; }
static vector<Ding> dinge() {
  vector<Ding> L = {
    {"ball", 58, true, 33, {}, 3, false, .35f, .7f},
    {"flasche", 25, false, 0, {{0, -88}, {28, -88}, {32, -84}, {32.5f, -78}, {32.5f, 40}, {30, 58}, {22, 78}, {14.5f, 92}, {13, 98}, {13, 104}, {15, 105}, {15, 119}, {0, 119}}, 4, false, .25f, .6f},
    {"stift", 10, false, 0, {{0, -72}, {1.2f, -70}, {5, -58}, {5, 68}, {4, 71}, {0, 71}}, 2, true, .25f, .6f},
    {"becher", 8, false, 0, {{0, -48}, {28, -48}, {29, -46}, {38.5f, 42}, {40.5f, 43}, {40.5f, 46}, {0, 46}}, 4, false, .3f, .6f, true},
    {"ei", 60, false, 0, ei(), 4, false, .25f, .6f, false, true},
    {"apfel", 180, false, 0, apfel(), 4, false, .25f, .6f, false, true},
    {"mandarine", 80, true, 28, {}, 3, false, .3f, .6f},
    {"dose", 355, false, 0, {{0, -57}, {26, -57}, {33, -50}, {33, 48}, {27, 57}, {0, 57}}, 4, false, .25f, .6f},
  };
  for (Ding& d : L) { d.hoch = d.r; for (auto& q : d.p) d.hoch = fmaxf(d.hoch, hypotf(q[0], q[1])); d.tabelle(); }
  return L;
}

// ------------------------------------------------------------------ Hand
struct Punkt { V x, n; bool weich; };
struct Haufen { V m; float r; int a, b; };
static vector<Punkt> PKT[GLIEDER]; static vector<Haufen> HAU[GLIEDER]; static V MITTE[GLIEDER]; static float RAD[GLIEDER];
enum { HAND = 3, KLAPPE = 4, FT = 5, DSCH = 21, DM = 22, DT = 23, D0 = 24, D1 = 25 };                  // Finger f: FT + 4 * f + (0 Traeger, 1 unten, 2 Mitte, 3 Spitze)
static const float EINDRUCK = 0.5f, NAHE = 0.45f;                                                 // so tief druecken sich die weichen Polster ein / so nah gilt als beruehrt
static bool lade(const char* f) {
  FILE* h = fopen(f, "rb"); if (!h) return false; int n = 0; if (fread(&n, 4, 1, h) != 1 || n != GLIEDER) return false;
  for (int g = 0; g < n; g++) {
    int c; if (fread(&c, 4, 1, h) != 1) return false; vector<float> b(c * 7); if (c && fread(b.data(), 4, c * 7, h) != (size_t)c * 7) return false;
    for (int i = 0; i < c; i++) { const float* p = &b[i * 7]; if ((g == HAND || g == KLAPPE) && (p[1] > -4 || p[2] < 455)) continue; PKT[g].push_back({{p[0], p[1], p[2]}, {p[3], p[4], p[5]}, p[6] > 0}); }
    std::sort(PKT[g].begin(), PKT[g].end(), [](const Punkt& x, const Punkt& y) { auto k = [](const Punkt& p) { return std::array<int, 4>{(int)floorf(p.x[2] / 9), (int)floorf(p.x[0] / 9), (int)floorf(p.x[1] / 9), p.weich}; }; return k(x) < k(y); });
    for (int i = 0; i < (int)PKT[g].size();) { auto k = [&](int j) { auto& p = PKT[g][j]; return std::array<int, 4>{(int)floorf(p.x[2] / 9), (int)floorf(p.x[0] / 9), (int)floorf(p.x[1] / 9), p.weich}; }; int j = i; V s{0, 0, 0}; while (j < (int)PKT[g].size() && k(j) == k(i)) s = s + PKT[g][j++].x; Haufen h{s * (1.f / (j - i)), 0, i, j}; for (int x = i; x < j; x++) h.r = fmaxf(h.r, lang(PKT[g][x].x - h.m)); HAU[g].push_back(h); i = j; }
    V lo{1e9f, 1e9f, 1e9f}, hi{-1e9f, -1e9f, -1e9f}; for (auto& q : PKT[g]) for (int k = 0; k < 3; k++) { lo[k] = fminf(lo[k], q.x[k]); hi[k] = fmaxf(hi[k], q.x[k]); }
    MITTE[g] = (lo + hi) * .5f; for (auto& q : PKT[g]) RAD[g] = fmaxf(RAD[g], lang(q.x - MITTE[g]));
  }
  fclose(h); return true;
}
static V ort(const float* M, V p) { return {M[0] * p[0] + M[1] * p[1] + M[2] * p[2] + M[3], M[4] * p[0] + M[5] * p[1] + M[6] * p[2] + M[7], M[8] * p[0] + M[9] * p[1] + M[10] * p[2] + M[11]}; }
static V richt(const float* M, V p) { return {M[0] * p[0] + M[1] * p[1] + M[2] * p[2], M[4] * p[0] + M[5] * p[1] + M[6] * p[2], M[8] * p[0] + M[9] * p[1] + M[10] * p[2]}; }
struct Griff { float q[ANZAHL]; V c, u; };

struct Rechner {
  Waechter w; const Ding* o;
  explicit Rechner(const Ding* d) : o(d) {}
  void glied(int i, const float* q) { const Glied& g = GLIED[i]; if (g.bew < 0) { memcpy(w.G[i], w.G[g.eltern], 48); return; } float R[12]; Waechter::dreh(g.p, g.a, q[g.bew] * g.faktor, R); Waechter::mal(w.G[g.eltern], R, w.G[i]); }
  /** Kleinster Abstand des Glieds zum Ding (weiche Polster duerfen sich eindruecken). */
  float nah(int g, V c, V u, float min) const {
    const V m = ort(w.G[g], MITTE[g]) - c; const float grob = o->kugel ? lang(m) - RAD[g] - o->r : lang(m) - RAD[g] - o->hoch; if (grob > min) return min;
    if (!o->kugel && o->weit(m, u) - RAD[g] > min) return min;
    for (auto& h : HAU[g]) { if (o->weit(ort(w.G[g], h.m) - c, u) - h.r > min) continue; for (int i = h.a; i < h.b; i++) { const Punkt& p = PKT[g][i]; const float e = o->weit(ort(w.G[g], p.x) - c, u) + (p.weich ? EINDRUCK : 0); if (e < min) min = e; } }
    return min;
  }
  float nahe(int a, int b, V c, V u) const { float m = 60; for (int g = a; g <= b; g++) m = nah(g, c, u, m); return m; }
  /** Bewegung k schliessen, bis eins der Glieder a..b das Ding beruehrt. weit: so viele mm bewegt sich das aeusserste Ende je Einheit. */
  bool zu(float* q, int k, int a, int b, float weit, V c, V u) {
    for (int i = 0; i < 80; i++) {
      for (int g = a; g <= b; g++) glied(g, q);
      const float d = nahe(a, b, c, u); if (i == 0 && d < 0) return false; if (d < 0.05f) return true;
      if (q[k] >= BEWEGUNG[k].bis) return true;
      q[k] = fminf(BEWEGUNG[k].bis, q[k] + fmaxf(0.02f, d / weit * 0.98f));
    }
    return true;
  }
};

static const float SEIL_A = 83.f / 10 * .7f, SEIL_B = 83.f / 11.25f * .7f, SEIL_D = 83.f / 10 * .6f;            // N am Finger: halbe Motorkraft (83 N mm), Reibung im Schlauch abgezogen
static float kurve_(const float* k, float t) { const float x = (t < 0 ? 0 : t > 1 ? 1 : t) * 10; const int i = x >= 9 ? 9 : (int)x; return k[i] + (k[i + 1] - k[i]) * (x - i); }
