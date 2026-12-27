// Viele zufaellige Haende, viele Bewegungen, zufaellige Klemmer: Merkt es der Klemm-Schutz, und laesst er los?     g++ -std=c++17 -O2 -static -o test_klemmen.exe test_klemmen.cpp
//   test_klemmen gesten <fahrt.txt> <saat> <haende> [digital] [ohne]    eine Zeile je Bewegung, Auswertung: test_klemmen.py     fahrt.txt schreibt test_esp.mjs strom
//   test_klemmen kamera <fahrt.txt> <saat> <haende> [frei]              Bewegung ohne Pause, mittendrin klemmt etwas
#include "strom_welt.h"
#include <fstream>
#include <iostream>
#include <string>
#include <vector>
static bool DIGITAL = false, OHNE = false, FREI = false;
static int partner(int k) {                                    // der andere Beuge-Motor desselben Fingers, bei Paaren an einer Achse der zweite Motor
  for (int i = 0; i < MOTOREN; i++) if (i != k && MOTOR[i].bew == MOTOR[k].bew) return i;
  std::string b(BEWEGUNG[MOTOR[k].bew].id); const size_t n = b.size(); if (n < 3 || (b[n - 1] != 'g' && b[n - 1] != 'v') || b[n - 2] != '_') return -1;
  b[n - 1] = b[n - 1] == 'g' ? 'v' : 'g'; for (int i = 0; i < MOTOREN; i++) if (b == BEWEGUNG[MOTOR[i].bew].id) return i;
  return -1;
}
static bool zwilling(int a, int b) { return a >= 0 && b >= 0 && MOTOR[a].bew == MOTOR[b].bew; }
using Zeilen = std::vector<std::pair<uint32_t, std::string>>;
static void stellung(const std::string& z, float* p) { const char* a = z.c_str() + 1; char* b; strtol(a, &b, 10); strtof(b, &b); for (int i = 0; i < ANZAHL; i++) p[i] = strtof(b, &b) / 10; }

static void gesten(const Zeilen& Z, int saat, int lauf) {
  static HandLogik H; H = HandLogik(); static Pruefer P; P = Pruefer(); Offen o; Welt W(saat * 1000 + lauf, DIGITAL); Wuerfel w(saat * 7919 + lauf); H.platinen = 3; const int gerade = w.ganz(2);
  float ziel[MOTOREN] = {}, von[MOTOREN] = {}, letzte[ANZAHL] = {}, bruch[2] = {}, wegwar[2] = {}, hoch = 0, hoch300 = 0, r300[15] = {}, gross = 0, druck = 0, weich = 0; uint16_t us[MOTOREN] = {}, raus[MOTOREN] = {}; uint32_t t = 0, rt = 0, seit = 0, los = 0; int j[2] = {-1, -1}, bew = 0, nr = 0, vorG = 0; bool ruhe = false, scharf[2] = {}, zu[2] = {}, leer = false, gemeldet = false, stopp = false; double amEnde = 0; size_t i = 0; uint32_t wer = 0, frueh = 0;
  for (Servo& x : W.s) x.phi = x.soll = 90;
  int gefuehlt = 0, vorZ = 0, nein = 0;
  const auto ende = [&] {                                      // je Bewegung: Hand, Klemmer, davon genannt, falsch genannt, ms bis los ab Klemmen / ab Ruhe, Strom des Klemmers beim Ruhe-Beginn, fehlender Weg, nachgefuehlt, gemeldet, alle Signale aus, hoechster Strom, ueber 0,3 s, Druck am Ende, Strom am Ende, Aufpasser hielt an, zu frueh gemeldet, festgehaltene Motoren, genannte Motoren (Bits), Rueckweg vom Aufpasser verweigert
    int kl = 0, gef = 0, falsch = 0; uint32_t echt = 0; for (int q = 0; q < 2; q++) if (j[q] >= 0 && zu[q]) { kl++; echt |= 1u << j[q]; if (wer >> j[q] & 1 || (zwilling(j[0], j[1]) && wer & (1u << j[0] | 1u << j[1]))) gef++; }
    for (int k = 0; k < MOTOREN; k++) if (wer >> k & 1 && !(echt >> k & 1)) falsch++;
    if (bew && !leer) printf("%d %d %d %d %d %d %.3f %.1f %d %d %d %.2f %.2f %.3f %.3f %d %d %d %d %u %d\n", saat * 1000 + lauf, kl, gef, falsch, los ? (int)(los - seit) : -1, los ? (int)(los - rt) : -1, gross, std::max(wegwar[0], wegwar[1]), gefuehlt - vorG, gemeldet, stopp, hoch, hoch300, druck, amEnde, H.zustand == GESPERRT, (int)frueh, j[0], j[1], (unsigned)wer, nein);
    vorG = gefuehlt; nein = 0; };
  while (i < Z.size()) {
    while (i < Z.size() && Z[i].first <= t) {
      const std::string& m = Z[i].second;
      if (m == "+") H.verbunden(t); else if (m == "R") ruhe = true, rt = t;
      else if (m[0] == 'N') {
        ende(); bew++; ruhe = false; for (int q = 0; q < 2; q++) { if (j[q] >= 0) W.halte(j[q], 0), W.s[j[q]].fest = false; j[q] = -1; zu[q] = scharf[q] = false; wegwar[q] = 0; } hoch = hoch300 = gross = druck = weich = 0; amEnde = 0; los = 0; wer = frueh = 0; gemeldet = stopp = false;
        if (H.zustand != FOLGT) {                              // Weiter getippt, der Finger ist wieder frei. Die App wuerde von hier aus neu planen; der Test stellt die Hand stattdessen dahin, wo die naechste Bewegung beginnt
          memcpy(H.ist, letzte, sizeof letzte); H.istGut(); H.nimm("L", t); float g[MOTOREN]; motorWinkel(H.ist, g); for (int k = 0; k < MOTOREN; k++) W.s[k].phi = W.s[k].soll = g[k], W.s[k].om = 0;
        }
        for (int k = 0; k < MOTOREN; k++) von[k] = W.s[k].phi;
        size_t e = i; while (e < Z.size() && Z[e].second != "R") e++; size_t q = e; while (q > i && Z[q].second[0] != 'Q') q--; float zv[MOTOREN], md = 0; memcpy(zv, ziel, sizeof zv); stellung(Z[q].second, letzte); motorWinkel(letzte, ziel); for (int k = 0; k < MOTOREN; k++) md = std::max(md, fabsf(ziel[k] - zv[k])); leer = bew > 1 && md < 9;      // Daumen hoch und Eins sind dieselbe Stellung
        if (!leer && w.zw(0, 1) < .5f) {
          std::vector<int> v; for (int k = 0; k < MOTOREN; k++) if (fabsf(ziel[k] - von[k]) > 12) v.push_back(k);
          if (!v.empty()) { j[0] = v[w.ganz(v.size())]; const int pa = partner(j[0]); if (pa >= 0 && (zwilling(j[0], pa) || (w.zw(0, 1) < .4f && fabsf(ziel[pa] - von[pa]) > 12))) j[1] = pa; for (int q2 = 0; q2 < 2; q2++) bruch[q2] = w.zw(.05f, .95f), scharf[q2] = j[q2] >= 0; }
        }
      } else H.nimm(m.c_str(), t);
      i++;
    }
    while (P.schritt(H, o, t)) {}
    if (OHNE) { H.schritt(.01f, t); H.impulse(raus); } else H.takt(.01f, t, W.lies(t / 10 + gerade), raus);
    if (H.verweigert && H.zustand == LOEST && H.schutz.z != Klemmschutz::FAEHRT && vorZ == Klemmschutz::FAEHRT) nein++;
#ifdef SPUR
    if (bew == SPUR && H.schutz.z != vorZ) { static const char* N[] = {"SCHAUT", "FUEHLT", "GRUND", "GIBT_NACH", "GEGENPROBE", "FAEHRT", "NACH", "WARTET_NOCH"}; printf("   %6u ms seit Ruhe %6d  %-11s -> %-11s runde %d ns %d j %d motor %d mittel %.3f basis %.3f grund %.3f zustand %s klemmt bei %d,%d zu %d,%d her %d\n", t, ruhe ? (int)(t - rt) : -1, N[vorZ], N[H.schutz.z], H.schutz.runde, H.schutz.ns, H.schutz.j, H.schutz.motor + 1, H.schutz.mittel, H.schutz.basis, H.schutz.grund, ZUSTAND_NAME[H.zustand], j[0] + 1, j[1] + 1, zu[0], zu[1], H.her.n);
      if (H.schutz.z == Klemmschutz::SCHAUT || H.schutz.z == Klemmschutz::WARTET_NOCH) for (int k = 0; k < MOTOREN; k++) if (W.s[k].strom - W.s[k].leer - W.s[k].mehr > .05f) printf("        Motor %d: steht %.1f, soll %.1f, Impuls %d, Last %.2f, Strom %.2f, klemm %d tief %.1f fest %d\n", k + 1, W.s[k].phi, W.s[k].soll, raus[k], W.s[k].last, W.s[k].strom, W.s[k].klemm, W.s[k].tief, W.s[k].fest); }
#endif
    if (H.schutz.z != vorZ) { if (H.schutz.z == Klemmschutz::FUEHLT) gefuehlt++; vorZ = H.schutz.z; } if (H.zustand == KLEMMT || H.zustand == LOEST) { if (!gemeldet) { gemeldet = true; if (!ruhe) frueh = 1; } if (H.zustand == KLEMMT) { wer = H.klemmer; stopp |= !H.wach && t - H.seit < 5000; } }
    for (int q = 0; q < 2; q++) if (scharf[q]) {
      if (q == 1 && zwilling(j[0], j[1])) { if (zu[0]) scharf[1] = false, zu[1] = true, wegwar[1] = wegwar[0]; continue; }
      Servo& x = W.s[j[q]]; const float r = ziel[j[q]] - von[j[q]], g = von[j[q]] + r * bruch[q];
      if ((x.phi - g) * r > 0) { W.halte(j[q], r > 0 ? 1 : -1); const float a = w.zw(0, 1); if (!zwilling(j[0], j[1])) { if (a < .25f) x.dehn = 5; if (a > .92f) x.fest = true; } scharf[q] = false; zu[q] = true; if (q == 0 || !zu[0]) seit = t; wegwar[q] = fabsf(ziel[j[q]] - x.phi); los = 0; }
    }
    double I = 0; for (int k = 0; k < 10; k++) { W.ms(t + k, raus); for (int q = 0; q < 2; q++) if (zu[q]) I += (W.s[j[q]].strom - W.s[j[q]].leer - W.s[j[q]].mehr) / 10; }
    hoch = std::max(hoch, W.wert); r300[nr++ % 15] = W.wert; if (nr % 2) { float a = 0; for (float x : r300) a += x / 15; hoch300 = std::max(hoch300, a); }
    if (zu[0] || zu[1]) { weich += (I - weich) * .3f; if (ruhe && t - rt == 280) gross = weich; if (ruhe && t - rt >= 280 && !los && weich < .06f) los = t; if (weich > .1f) los = 0; if (ruhe && t - rt == 4700) for (int q = 0; q < 2; q++) if (zu[q]) druck = std::max(druck, W.druck(j[q])); }
    if (ruhe && t - rt >= 4400 && t - rt < 4800) { double sum = 0; if (zu[0] || zu[1]) sum = I; amEnde += sum / 40; }
    t += 10;
  }
  ende(); (void)us;
}

/** Bewegung ohne Pause: Wie lange zieht ein festgehaltener Motor, bis ihn der Klemm-Schutz loslaesst? Ohne Klemmer: Wie oft haelt die Hand unnoetig an? */
static void kamera(const Zeilen& Z, int saat, int lauf) {
  static HandLogik H; H = HandLogik(); static Pruefer P; P = Pruefer(); Offen o; Welt W(saat * 1000 + lauf); Wuerfel w(saat * 7919 + lauf); H.platinen = 3; const int gerade = w.ganz(2); uint16_t raus[MOTOREN] = {}; for (Servo& x : W.s) x.phi = x.soll = 90;
  const uint32_t ende = Z.back().first, ab = 2000 + w.zw(0, .5f) * ende; int m = -1, pausen = 0, falsch = 0; uint32_t seit = 0, los = 0, pause = 0, gezogen = 0; double summe = 0; bool halt = false; float vor[MOTOREN] = {}, weich = 0; size_t i = 0;
  for (uint32_t t = 0; t < 1000; t += 10) { H.takt(.01f, t, W.lies(t / 10 + gerade), raus); for (int k = 0; k < 10; k++) W.ms(t + k, raus); }                // erst eine Sekunde ohne App: So viel brauchen die Motoren von allein
  for (uint32_t t = 1000; t < ende + 12000; t += 10) {
    while (i < Z.size() && Z[i].first + 1000 <= t) { if (Z[i].second == "+") H.verbunden(t); else H.nimm(Z[i].second.c_str(), t); i++; }
    if (i == Z.size() && t % 300 == 0) { std::string s = "Q 1 50"; for (float x : H.ist) s += " " + std::to_string((int)lroundf(x * 10)); if (H.zustand == FOLGT) H.nimm(s.c_str(), t); }
    while (P.schritt(H, o, t)) {}
    H.takt(.01f, t, W.lies(t / 10 + gerade), raus);
#ifdef KAMSPUR
    { static int vz = 0, vh = 0; if (lauf == KAMSPUR && (H.schutz.z != vz || H.zustand != vh)) { static const char* N[] = {"SCHAUT", "FUEHLT", "GRUND", "GIBT_NACH", "GEGENPROBE", "FAEHRT", "NACH", "WARTET_NOCH"}; vz = H.schutz.z; vh = H.zustand; printf("   %7.2f s seit Klemmen %6.2f  %-11s runde %d ns %d motor %d mittel %.3f basis %.3f %s klemmt %d zieht %.2f geben %d\n", t / 1000., m >= 0 ? (t - seit) / 1000. : -1, N[vz], H.schutz.runde, H.schutz.ns, H.schutz.motor + 1, H.schutz.mittel, H.schutz.basis, ZUSTAND_NAME[vh], m + 1, weich, m >= 0 ? H.schutz.geben[m] : 0); } }
#endif
    if (H.schutz.halt) pause += 10; if (H.schutz.halt && !halt) pausen++; halt = H.schutz.halt; if (m < 0 && H.zustand == KLEMMT) { falsch = 1; break; }
    if (!FREI && m < 0 && t > ab && t % 100 == 0) { std::vector<int> v; for (int k = 0; k < MOTOREN; k++) if (fabsf(W.s[k].phi - vor[k]) > 6 && !W.paar(k)) v.push_back(k); if (!v.empty()) { m = v[w.ganz(v.size())]; W.halte(m, W.s[m].phi > vor[m] ? 1 : -1); seit = t; } }
    if (t % 100 == 0) for (int k = 0; k < MOTOREN; k++) vor[k] = W.s[k].phi;
    float I = 0; for (int k = 0; k < 10; k++) { W.ms(t + k, raus); if (m >= 0) I += (W.s[m].strom - W.s[m].leer - W.s[m].mehr) / 10; }
    weich += (I - weich) * .3f; if (m >= 0 && weich > .1f) gezogen += 10, summe += weich; if (m >= 0 && H.zustand == KLEMMT && !los) { los = t; break; }
  }
  printf("%d %d %d %d %d %d %d %d %.3f\n", lauf, m, los ? (int)(los - seit) : -1, (int)gezogen, los ? (int)(H.klemmer >> m & 1) : 0, pausen, (int)pause, falsch, gezogen ? summe / (gezogen / 10) : 0);
}
int main(int c, char** v) {
  if (c < 5) return 1;
  Zeilen Z; { std::ifstream f(v[2]); std::string z; while (std::getline(f, z)) { const size_t l = z.find(' '); Z.push_back({(uint32_t)std::stoul(z.substr(0, l)), z.substr(l + 1)}); } }
  for (int i = 5; i < c; i++) { DIGITAL |= !strcmp(v[i], "digital"); OHNE |= !strcmp(v[i], "ohne"); FREI |= !strcmp(v[i], "frei"); }
  const int saat = atoi(v[3]), n = atoi(v[4]); for (int l = 0; l < n; l++) strcmp(v[1], "kamera") ? gesten(Z, saat, l) : kamera(Z, saat, l);
}
