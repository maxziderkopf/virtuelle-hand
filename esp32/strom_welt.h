// Nur fuer Tests auf dem PC: 24 nachgerechnete SG90 mit 50-Hz-Impulsen, Reibung und dehnbaren Seilen, davor ein Strom-Messer wie der INA260.
// Kraft in Teilen der Blockier-Kraft, Winkel in Grad, Strom in A. Alle Werte sind gestreute Annahmen, nichts davon ist an echten Motoren gemessen.
#pragma once
#include <cmath>
#include <random>
#include "roboterhand/logik.h"
struct Offen { void lock() {} void unlock() {} };
struct Wuerfel {
  std::mt19937 r; explicit Wuerfel(uint32_t s) : r(s) {}
  float zw(float a, float b) { return a + (b - a) * std::uniform_real_distribution<float>(0, 1)(r); }
  int ganz(int n) { return std::uniform_int_distribution<int>(0, n - 1)(r); }
  float gauss() { return std::normal_distribution<float>(0, 1)(r); }
};
struct Servo {
  float is, leer, mehr, band, tot, reib, haft, w0, tm, kd = .004f, dehn = 34; bool haelt;            // blockiert, Ruhestrom, dazu mit Signal, Grad bis volle Kraft, tote Zone, Reibung, Haftreibung, Grad/s, Traegheit, Daempfung, Grad Dehnung bei voller Kraft, haelt ohne Signal (digital)
  int takt = 20, phase = 0, klemm = 0, zu = 0; bool fest = false, signal = false; float phi = 90, om = 0, soll = 90, last = 0, tief = 1e9f, auf = 0, an = 0, zug = 0, strom = 0;      // klemm: in diese Richtung geht es ab tief nicht weiter
  float kraft() const { float x = last; if (klemm && (phi - tief) * klemm > 0) x += (phi - tief) / dehn; return x; }                    // Gewicht und gespanntes Seil ziehen zurueck
  void ms(int t, float us, float spannung) {
    if ((t + phase) % takt == 0) { signal = us > 0; if (us > 0) soll = 90 + (us - 1500) / 10; const float e = soll - phi - kd * om, a = fabsf(e) - tot; an = (signal || haelt) && a > 0 ? fminf(1.f, 0.08f + a / band) * 20 : 0; auf = e > 0 ? 1 : -1; zu = 0; }
    const bool treibt = zu++ < an && spannung > 0; const float g = om / w0, m = treibt ? auf * spannung - g : -0.3f * g, k = m - kraft();
    if (fabsf(om) < 4 && fabsf(k) < haft) om = 0;
    else { const float r = om ? (om > 0 ? 1 : -1) * reib : (k > 0 ? 1 : -1) * reib, vor = om; om += (k - r) / tm * w0 * 0.001f; if (vor && vor * om < 0) om = 0; }
    if (fest) om = 0;
    phi += om * 0.001f; if (phi < -5) phi = -5, om = 0; if (phi > 185) phi = 185, om = 0;
    strom = spannung > 0 ? leer + (signal ? mehr : 0) + (treibt ? is * fmaxf(0, spannung - auf * g) : 0) : 0;
  }
};
/** Pendelt er ohne Last um sein Ziel? Solche Motoren gibt es, sie werden hier so lange gedaempft, bis sie ruhig stehen. */
static bool schwingt(Servo p) {
  p.takt = 20; p.last = 0;
  for (float ziel : {150.f, 60.f, 90.f, 95.f}) { for (int t = 0; t < 700; t++) p.ms(t, 1500 + (ziel - 90) * 10, 1); float mi = 1e9f, ma = -1e9f; for (int t = 0; t < 200; t++) { p.ms(t, 1500 + (ziel - 90) * 10, 1); mi = fminf(mi, p.phi); ma = fmaxf(ma, p.phi); } if (ma - mi > .2f) return true; }
  return false;
}
struct Paar2 { int a, b, klemm; float phi, tief; };              // zwei Motoren an derselben Achse (Handgelenk, Drehen)
struct Welt {
  Servo s[MOTOREN]; Wuerfel w; Paar2 zwei[4]; int nz = 0; bool schalter = true; float U = 1, wert = 0;
  float stoer = .010f, ohm, periode, uhr, fenster = 0; int nf = 0;                                    // Messer: Rauschen, Widerstand der Leitung, Dauer einer Messung (seine Uhr geht bis 10 % falsch)
  explicit Welt(uint32_t saat, bool digital = false) : w(saat) {
    const float is = w.zw(.36f, .80f), leer = w.zw(.005f, .04f), mehr = w.zw(0, .012f), band = w.zw(4, 12), tot = w.zw(.5f, 2), reib = w.zw(.05f, .30f), w0 = w.zw(480, 650), tm = w.zw(.03f, .07f), dehn = w.zw(17, 51); const int ta = 19 + w.ganz(3), tb = 19 + w.ganz(3);
    ohm = w.zw(.02f, .10f); periode = 19.84f * w.zw(.9f, 1.1f); uhr = w.zw(0, periode);
    for (int i = 0; i < MOTOREN; i++) {
      Servo& x = s[i]; x.is = is * w.zw(.88f, 1.12f); x.leer = leer * w.zw(.8f, 1.2f); x.mehr = mehr * w.zw(.5f, 1.5f); x.band = band * w.zw(.85f, 1.15f); x.tot = tot * w.zw(.8f, 1.2f); x.reib = reib * w.zw(.6f, 1.4f); x.haft = x.reib * w.zw(1.f, 1.4f); x.w0 = w0 * w.zw(.92f, 1.08f); x.tm = tm * w.zw(.8f, 1.2f); x.dehn = dehn * w.zw(.8f, 1.2f);
      x.haelt = digital; x.phase = i % 12 * 320 * 20 / 4096; while (x.kd < .1f && schwingt(x)) x.kd += .003f;
      x.takt = i < 12 ? ta : tb; x.zug = MOTOR[i].bew < 4 ? w.zw(-.25f, .25f) : w.zw(-.05f, .05f);
      for (int k = 0; k < i; k++) if (MOTOR[k].bew == MOTOR[i].bew) { x.zug = s[k].zug; zwei[nz++] = {k, i, 0, 90, 0}; }
    }
  }
  Paar2* paar(int m) { for (int i = 0; i < nz; i++) if (zwei[i].a == m || zwei[i].b == m) return &zwei[i]; return nullptr; }
  /** Diese Achse geht ab jetzt in diese Richtung nicht weiter (0: wieder frei). */
  void halte(int m, int richtung) { if (Paar2* p = paar(m)) { p->klemm = richtung; p->tief = p->phi; } else { s[m].klemm = richtung; s[m].tief = s[m].phi; } }
  float druck(int m) { return fabsf(s[m].kraft()); }
  /** Eine Millisekunde. */
  void ms(int t, const uint16_t* us) {
    for (int i = 0; i < MOTOREN; i++) s[i].last = s[i].zug * (s[i].phi - 90) / 60;
    for (int i = 0; i < nz; i++) {                              // beide Seile ziehen an derselben Achse und teilen sich das Gewicht
      Paar2& p = zwei[i]; Servo &a = s[p.a], &b = s[p.b]; const float ka = 1 / a.dehn, kb = 1 / b.dehn; p.phi = (a.phi * ka + b.phi * kb - (a.last + b.last)) / (ka + kb); if (p.klemm && (p.phi - p.tief) * p.klemm > 0) p.phi = p.tief;
      a.last = (a.phi - p.phi) * ka; b.last = (b.phi - p.phi) * kb;
    }
    float sum = 0; for (int i = 0; i < MOTOREN; i++) { s[i].ms(t, us[i], schalter ? U : 0); sum += s[i].strom; }
    U += (1 - sum * ohm / 5 - U) * .3f; fenster += sum; nf++; uhr -= 1;
    if (uhr <= 0) { uhr += periode; wert = roundf(fabsf(fenster / nf + stoer * w.gauss()) / .00125f) * .00125f; fenster = 0; nf = 0; }
  }
  /** Der ESP32 liest alle 20 ms den letzten fertigen Wert, egal wann der Messer damit fertig wurde. */
  Messung lies(int takt) { Messung m; m.da = true; m.neu = takt % 2 == 0; m.ampere = wert; m.volt = schalter ? 5 * U : 0; return m; }
};
