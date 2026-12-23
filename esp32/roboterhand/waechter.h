// Aufpasser des ESP32: rechnet aus einer Stellung, wie nah sich Finger, Daumen und Handflaeche kommen. Gleiche Rechnung wie web/kern.js (abstand, engste).
#pragma once
#include <cmath>
#include "handdaten.h"
enum { G_ZEIGE = 1, G_MITTEL = 2, G_RING = 4, G_KLEIN = 8, G_DAUMEN = 16, G_KLAPPE = 64 };

struct Waechter {
  float G[GLIEDER][12];                                       // Lage jedes Glieds: Zeilen von [Drehung | Ort]

  static void mal(const float* A, const float* B, float* o) {
    for (int i = 0; i < 12; i += 4) for (int j = 0; j < 4; j++) o[i + j] = A[i] * B[j] + A[i + 1] * B[4 + j] + A[i + 2] * B[8 + j] + (j == 3 ? A[i + 3] : 0.0f);
  }
  static void dreh(const float* p, const float* a, float grad, float* R) {
    const float w = grad * 0.017453292519943295f, c = cosf(w), s = sinf(w), k = 1 - c, x = a[0], y = a[1], z = a[2];
    const float D[9] = {c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k};
    for (int i = 0; i < 3; i++) { for (int j = 0; j < 3; j++) R[4 * i + j] = D[3 * i + j]; R[4 * i + 3] = p[i] - (D[3 * i] * p[0] + D[3 * i + 1] * p[1] + D[3 * i + 2] * p[2]); }
  }
  void lagen(const float* q) {
    static const float EINS[12] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0};
    for (int i = 0; i < GLIEDER; i++) {
      const Glied& g = GLIED[i]; const float* el = g.eltern < 0 ? EINS : G[g.eltern];
      if (g.bew < 0) { for (int k = 0; k < 12; k++) G[i][k] = el[k]; continue; }
      float R[12]; dreh(g.p, g.a, q[g.bew] * g.faktor, R); mal(el, R, G[i]);
    }
  }
  static void ort(const float* M, const float* p, float* o) { for (int i = 0; i < 3; i++) o[i] = M[4 * i] * p[0] + M[4 * i + 1] * p[1] + M[4 * i + 2] * p[2] + M[4 * i + 3]; }

  /** Punkte von P im Abstands-Raster von F. min: bisher kleinster Abstand in 1/20 mm. */
  float punkteIn(const Feld& P, const Feld& F, float min, float stop) const {
    const float *A = G[P.glied], *B = G[F.glied]; float M[12];                       // von P (1/100 mm ab Ecke) direkt in Kaestchen von F
    for (int i = 0; i < 3; i++) {
      const float b0 = B[i], b1 = B[4 + i], b2 = B[8 + i];                            // Spalte i von B = Zeile i der umgekehrten Drehung
      for (int j = 0; j < 3; j++) M[4 * i + j] = b0 * A[j] + b1 * A[4 + j] + b2 * A[8 + j];
      const float t = b0 * (A[3] - B[3]) + b1 * (A[7] - B[7]) + b2 * (A[11] - B[11]);
      M[4 * i + 3] = (M[4 * i] * P.ecke[0] + M[4 * i + 1] * P.ecke[1] + M[4 * i + 2] * P.ecke[2] + t - F.ecke[i]) * 0.5f;
      for (int j = 0; j < 3; j++) M[4 * i + j] *= 0.005f;
    }
    const int bx = (F.n[0] + 3) / 4, by = (F.n[1] + 3) / 4; const float gx = F.n[0] - 1, gy = F.n[1] - 1, gz = F.n[2] - 1;
    auto D = [&](int x, int y, int z) -> float { return BLOCK[F.d[((z >> 2) * by + (y >> 2)) * bx + (x >> 2)]][(z & 3) * 16 + (y & 3) * 4 + (x & 3)]; };
    for (const int16_t *p = P.p, *ende = p + 3 * P.punkte; p < ende; p += 3) {
      const float X = p[0], Y = p[1], Z = p[2];
      const float u = M[0] * X + M[1] * Y + M[2] * Z + M[3]; if (!(u >= 0 && u < gx)) continue;
      const float v = M[4] * X + M[5] * Y + M[6] * Z + M[7]; if (!(v >= 0 && v < gy)) continue;
      const float w = M[8] * X + M[9] * Y + M[10] * Z + M[11]; if (!(w >= 0 && w < gz)) continue;
      const int iu = (int)u, iv = (int)v, iw = (int)w; const float fu = u - iu, fv = v - iv, fw = w - iw;
      auto kante = [&](int y, int z) { const float l = D(iu, y, z); return l + (D(iu + 1, y, z) - l) * fu; };
      const float a = kante(iv, iw), b = kante(iv + 1, iw), c = kante(iv, iw + 1), e = kante(iv + 1, iw + 1);
      const float g = a + (b - a) * fv, h = c + (e - c) * fv, x = g + (h - g) * fw;
      if (x < min) { min = x; if (min < stop) return min; }
    }
    return min;
  }

  /** Engste Stelle in mm ueber der erlaubten Luft (negativ: zu nah). Weiter weg als etwa 0,5 mm ist ungenau. gruppen: was sich bewegt hat. Hoert auf, sobald es enger als stop ist. */
  float engste(const float* q, uint8_t gruppen, float stop, int* welches = nullptr) {
    lagen(q); float M[FELDER][3], eng = 1e9f; for (int i = 0; i < FELDER; i++) ort(G[FELD[i].glied], FELD[i].c, M[i]);
    for (int i = 0; i < PAARE; i++) {
      const Paar& p = PAAR[i]; const Feld &A = FELD[p.a], &B = FELD[p.b]; if (!((A.gruppe | B.gruppe) & gruppen)) continue;
      const float x = M[p.a][0] - M[p.b][0], y = M[p.a][1] - M[p.b][1], z = M[p.a][2] - M[p.b][2], weit = A.r + B.r + 1; if (x * x + y * y + z * z > weit * weit) continue;
      const float s = (stop + p.luft) * 20; float e = punkteIn(A, B, 40, s); if (e >= s) e = punkteIn(B, A, e, s);
      e = e / 20 - p.luft; if (e < eng) { eng = e; if (welches) *welches = i; if (e < stop) return e; }
    }
    return eng;
  }
};
