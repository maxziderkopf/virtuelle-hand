// Was der ESP32 mit den Nachrichten der App macht. Ohne Arduino geschrieben: laeuft auch im Test auf dem PC (test_logik.cpp).
//
// App -> ESP32 (Text ueber WebSocket):
//   Q <nr> <ms> <21 Zahlen>   naechste Stellung auf dem Weg, ms nach der vorigen, in Zehntel (Grad oder %), Reihenfolge wie BEWEGUNG in handdaten.h
//   L                    los: ab jetzt Stellungen annehmen
//   S                    Stopp: sofort anhalten, Motoren loslassen, bis wieder L kommt
//   E <motor> <winkel>   Einrichten: nur dieser Motor (1-24) faehrt auf diesen Winkel (Zehntel Grad, 0-1800). Alle 0,3 s wiederholen
//   K <motor> <mitte> <weg> <umgekehrt> <von> <bis> <mehr>   Einstellung: Mitte in us, Weg in us je 100 Grad, 0/1, kleinster und groesster Winkel, mehr Zug beim Beugen (Zehntel Grad)
//   G                    Einstellungen abfragen          F   Einrichten fertig
//   N                    WLANs in der Naehe suchen
//   W\t<Name>\t<Passwort>  ins Heim-WLAN gehen          V   Heim-WLAN vergessen
// ESP32 -> App (JSON):  {"nr":..,"z":"folgt","q":[21 Zahlen in Zehntel],"e":<Empfang in dBm>,"p":<gefundene Platinen>,"an":<Motoren mit Signal>,"w":"<Teil Teil>"}
//                       {"kal":[[mitte,weg,umgekehrt,von,bis,mehr], ... 24-mal]}
#pragma once
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include "waechter.h"

enum Zustand { WARTET, FOLGT, GESTOPPT, VERLOREN, GESPERRT, RICHTET };
static const char* const ZUSTAND_NAME[] = {"wartet", "folgt", "gestoppt", "verloren", "gesperrt", "richtet"};
// Startwerte, werden am echten Finger angepasst:
static const uint32_t STILLE_MS = 1000;                      // so lange darf die App schweigen, dann haelt die Hand an
static const uint32_t LOSLASSEN_MS = 10000;                  // so lange haelt sie danach noch, dann laesst sie los
static const uint32_t RUHE_MS = 60000;                       // ohne neue Bewegung: Signale aus
static const uint32_t DRUECKEN_MS = 2000;                    // so lange fest zudruecken, dann nachlassen
static const float NACHLASS = 3;                             // Grad (oder %), um die gebeugte Finger dann nachgeben
static const uint32_t WECKEN_MS = 40;                        // Abstand beim Einschalten von Motor zu Motor
static const float VORRAT_MS = 100;                          // so weit faehrt die Hand der App hinterher, damit sie bei Funk-Wacklern nicht stockt
static const float MOTOR_MAX = 450;                          // Grad je Sekunde, SG90 leer schafft ungefaehr 600
static const float ENG = -0.3f;                              // mm: die App haelt 0,25 mm Luft, der ESP32 greift erst ein, wenn die ganz weg ist
static const float STROM_MAX = 7;                            // Ampere fuer alle Motoren, geschaetzt: 0,15 A je bewegtem Motor + bis 0,4 A nach Tempo

struct Kal { int16_t mitte = 1500, weg = 1000, um = 0, von = 0, bis = 1800, mehr = 0; };   // Impuls bei 90 Grad, us je 100 Grad, Richtung, Grenzen in Zehntel Grad, so viel weiter ganz gebeugt

static float kurve(const float* k, float t) { const float x = (t < 0 ? 0 : t > 1 ? 1 : t) * 10; const int i = x >= 9 ? 9 : (int)x; return k[i] + (k[i + 1] - k[i]) * (x - i); }
/** Winkel jedes Motors (0-180) zu einer Stellung, samt Mitnahme: Beugt der Finger unten, dreht der Motor fuer vorn mit. */
static void motorWinkel(const float* q, float* w) {
  for (int i = 0; i < MOTOREN; i++) {
    const Motor& m = MOTOR[i]; float x = m.basis + m.spanne * (m.krumm ? kurve(m.kurve, q[m.bew] / m.breite) : q[m.bew] / m.breite);
    if (m.mit >= 0) x += m.mitnahme * kurve(m.mitkurve, q[m.mit] / m.mitbreite);
    w[i] = x < 0 ? 0 : x > 180 ? 180 : x;
  }
}
/** Unter Last geben Schlauch und Seil nach. Auf Wunsch zieht der Motor darum beim Beugen weiter: gestreckt gar nicht, halb gebeugt kaum (damit nichts anstoesst), ganz gebeugt voll. */
static float fester(const Motor& m, const Kal& k, float w) { const float t = BEWEGUNG[m.bew].beugt ? (w - m.basis) / (m.spanne + m.mitnahme) : 0; return w + k.mehr / 10.0f * t * t; }
static uint16_t impuls(const Kal& k, float w) {               // Winkel -> Impuls in us
  if (k.um) w = 180 - w;
  if (w < k.von / 10.0f) w = k.von / 10.0f;
  if (w > k.bis / 10.0f) w = k.bis / 10.0f;
  const float us = k.mitte + (w - 90) * k.weg / 100; return us < 500 ? 500 : us > 2500 ? 2500 : (uint16_t)(us + 0.5f);
}

/** Warteschlange fuer Stellungen. */
template <int N> struct Reihe {
  float p[N][ANZAHL], ms[N]; int a = 0, n = 0;
  bool voll() const { return n == N; }
  void rein(const float* q, float m) { ms[(a + n) % N] = m; memcpy(p[(a + n++) % N], q, sizeof p[0]); }
  float dauer() const { float s = 0; for (int i = 0; i < n; i++) s += ms[(a + i) % N]; return s; }
  const float* vorn() const { return p[a]; }
  void raus() { a = (a + 1) % N; n--; }
};

struct HandLogik {
  float ist[ANZAHL] = {}, start[ANZAHL] = {}, nachlass = 0;
  Zustand zustand = WARTET;
  uint32_t zuletzt = 0, nr = 0, bewegt = 0, seit = 0;          // letzte Nachricht, ihre Nummer, letzte Bewegung, Beginn dieses Zustands
  Reihe<64> roh, weg;                                          // empfangen und noch zu pruefen / geprueft und noch zu fahren
  uint32_t runde = 0;                                          // zaehlt hoch, wenn die Warteschlangen geleert werden: aeltere Pruefungen gelten dann nicht mehr
  float teil = 0, dauer = 0; bool faehrt = false;              // Stueck von start nach weg.vorn()
  int platinen = 0;                                            // Bit 0: Platine A, Bit 1: Platine B
  int wach = 0; uint32_t geweckt = 0;                          // so viele Motoren haben schon ein Signal
  int einer = -1; float eIst = 0, eSoll = 0;                   // Einrichten: dieser Motor
  int sperrPaar = -1;
  Kal kal[MOTOREN]; bool kalNeu = false;

  void leeren() { roh.n = weg.n = 0; faehrt = false; runde++; }
  void werde(Zustand z, uint32_t t) { leeren(); zustand = z; seit = t; einer = -1; }
  void schlafen() { wach = 0; einer = -1; nachlass = 0; }
  void verbunden(uint32_t t) { werde(WARTET, t); zuletzt = t; nr = 0; }
  void getrennt(uint32_t t) { if (zustand == RICHTET) schlafen(); werde(VERLOREN, t); }

  /** Welche Platinen antworten. Faellt eine aus, waehrend Motoren an sind, haelt die Hand ganz an. */
  void setzePlatinen(int p, uint32_t t) {
    const bool weg = platinen & ~p; platinen = p; if (weg && (wach || zustand == RICHTET)) { schlafen(); werde(GESTOPPT, t); }
  }
  /** Gespeicherte Stellung nach dem Einschalten: So stand die Hand zuletzt. */
  void merke(const int16_t* z) { for (int i = 0; i < ANZAHL; i++) { const float x = z[i] / 10.0f; ist[i] = x < BEWEGUNG[i].von ? BEWEGUNG[i].von : x > BEWEGUNG[i].bis ? BEWEGUNG[i].bis : x; } }

  static bool zahlen(const char* a, long* z, int n) {          // genau n ganze Zahlen, jede nach einem Leerzeichen
    for (int i = 0; i < n; i++) { if (*a != ' ') return false; char* p; z[i] = strtol(a + 1, &p, 10); if (p == a + 1) return false; a = p; }
    return !*a;
  }
  /** Nachricht der App. Gibt false zurueck, wenn sie unverstaendlich ist (dann bleibt alles, wie es war). */
  bool nimm(const char* s, uint32_t t) {
    long z[ANZAHL + 2];
    if (!strcmp(s, "S")) { zuletzt = t; schlafen(); werde(GESTOPPT, t); return true; }
    if (!strcmp(s, "L")) { zuletzt = t; if (zustand == RICHTET) schlafen(); werde(FOLGT, t); bewegt = t; return true; }
    if (!strcmp(s, "F")) { zuletzt = t; if (zustand == RICHTET) { schlafen(); werde(GESTOPPT, t); } return true; }
    if (s[0] == 'Q' && zahlen(s + 1, z, ANZAHL + 2)) {
      zuletzt = t; nr = (uint32_t)z[0]; if (zustand != FOLGT) return true;
      if (roh.voll()) { werde(VERLOREN, t); return true; }     // kommt nicht nach: lieber anhalten und neu abgleichen
      float q[ANZAHL]; for (int i = 0; i < ANZAHL; i++) { const float x = z[i + 2] / 10.0f; q[i] = x < BEWEGUNG[i].von ? BEWEGUNG[i].von : x > BEWEGUNG[i].bis ? BEWEGUNG[i].bis : x; }
      roh.rein(q, z[1] < 5 ? 5 : z[1] > 100 ? 100 : z[1]); return true;
    }
    if (s[0] == 'E' && zahlen(s + 1, z, 2)) {
      if (z[0] < 1 || z[0] > MOTOREN || z[1] < 0 || z[1] > 1800) return false;
      zuletzt = t; if (zustand != RICHTET) { schlafen(); werde(RICHTET, t); }
      eSoll = z[1] / 10.0f; if (einer != z[0] - 1) { einer = z[0] - 1; eIst = eSoll; } return true;
    }
    if (s[0] == 'K' && zahlen(s + 1, z, 7)) {
      if (z[0] < 1 || z[0] > MOTOREN || z[1] < 1000 || z[1] > 2000 || z[2] < 700 || z[2] > 1400 || z[3] < 0 || z[3] > 1 || z[4] < 0 || z[5] > 1800 || z[5] - z[4] < 100 || z[6] < 0 || z[6] > 200) return false;
      Kal& k = kal[z[0] - 1]; k.mitte = z[1]; k.weg = z[2]; k.um = z[3]; k.von = z[4]; k.bis = z[5]; k.mehr = z[6]; kalNeu = true; zuletzt = t; return true;
    }
    return false;
  }

  /** Ergebnis des Aufpassers fuer die vorderste Stellung aus roh. */
  void geprueft(uint32_t r, bool frei, int paar, uint32_t t) {
    if (r != runde || !roh.n) return;
    if (!frei) { werde(GESPERRT, t); sperrPaar = paar; return; }
    if (weg.voll()) return;                                    // gleich noch einmal versuchen
    weg.rein(roh.vorn(), roh.ms[roh.a]); roh.raus();
  }

  /** So lange braucht das Stueck von start nach b (ms): im Takt der App (Rueckstand wird schneller aufgeholt), nie schneller als erlaubt, nie mehr Strom als erlaubt. */
  float stueck(const float* b, float ms) const {
    float d = 0; for (int i = 0; i < ANZAHL; i++) d = fmaxf(d, fabsf(b[i] - start[i]) / BEWEGUNG[i].tempo * 1000);
    if (d == 0) return 0;
    const float v = weg.dauer() + roh.dauer(); d = fmaxf(d, ms * (v < VORRAT_MS / 2 ? 1.2f : v > VORRAT_MS ? 1 / (1 + (v - VORRAT_MS) / 200) : 1));
    float wa[MOTOREN], wb[MOTOREN], fest = 0, summe = 0; motorWinkel(start, wa); motorWinkel(b, wb);
    for (int i = 0; i < MOTOREN; i++) { const float x = fabsf(wb[i] - wa[i]); d = fmaxf(d, x / MOTOR_MAX * 1000); if (x > 0.05f) { fest += 0.15f; summe += x; } }
    return fmaxf(d, summe / 600 * 0.4f / (STROM_MAX - fest) * 1000);
  }

  /** Ein Zeitschritt. dt in Sekunden, t in ms */
  void schritt(float dt, uint32_t t) {
    if (dt > 0.1f) dt = 0.1f;
    if ((zustand == FOLGT || zustand == RICHTET) && (int32_t)(t - zuletzt) > (int32_t)STILLE_MS) getrennt(t);
    if (zustand == RICHTET) { const float r = eSoll - eIst, m = 90 * dt; eIst += r > m ? m : r < -m ? -m : r; return; }
    if (zustand != FOLGT) { if (wach && t - seit > LOSLASSEN_MS) schlafen(); return; }

    float ms = dt * 1000;
    while (ms > 0) {
      if (!faehrt) {
        if (!weg.n) break;
        memcpy(start, ist, sizeof ist); dauer = stueck(weg.vorn(), weg.ms[weg.a]); teil = 0; faehrt = true;
        if (dauer == 0) { weg.raus(); faehrt = false; continue; }
      }
      bewegt = t;
      if (platinen && wach < MOTOREN) { if (!wach || t - geweckt >= WECKEN_MS) { geweckt = t; wach++; } break; }      // erst alle Motoren nacheinander wecken, dann bewegen
      const float n = fminf(ms, dauer - teil), *b = weg.vorn(); teil += n; ms -= n;
      if (teil >= dauer - 1e-3f) { memcpy(ist, b, sizeof ist); weg.raus(); faehrt = false; }
      else for (int i = 0; i < ANZAHL; i++) ist[i] = start[i] + (b[i] - start[i]) * teil / dauer;
    }
    const uint32_t still = t - bewegt;
    if (still > RUHE_MS) schlafen();
    const float soll = wach && still > DRUECKEN_MS ? NACHLASS : 0; nachlass += soll > nachlass ? fminf(5 * dt, soll - nachlass) : -fminf(30 * dt, nachlass - soll);
  }

  /** Stellung, die die Motoren wirklich bekommen: gebeugte Finger geben nach dem Zudruecken etwas nach. */
  void gestellt(float* q) const { for (int i = 0; i < ANZAHL; i++) q[i] = BEWEGUNG[i].beugt && ist[i] > 20 ? ist[i] - nachlass : ist[i]; }
  /** Impuls je Motor in us, 0 = kein Signal, der Motor laesst los. */
  void impulse(uint16_t* us) const {
    float q[ANZAHL], w[MOTOREN]; gestellt(q); motorWinkel(q, w);
    for (int i = 0; i < MOTOREN; i++) us[i] = zustand == RICHTET ? (i == einer ? impuls(kal[i], eIst) : 0) : i < wach ? impuls(kal[i], fester(MOTOR[i], kal[i], w[i])) : 0;
  }
  bool steht(uint32_t t) const { return !faehrt && !weg.n && !roh.n && t - bewegt > 3000; }

  int meldung(char* b, size_t gross, int empfang) const {
    int n = snprintf(b, gross, "{\"nr\":%lu,\"z\":\"%s\",\"q\":[", (unsigned long)nr, ZUSTAND_NAME[zustand]);
    for (int i = 0; i < ANZAHL && n < (int)gross; i++) n += snprintf(b + n, gross - n, i ? ",%ld" : "%ld", (long)(ist[i] * 10 + (ist[i] < 0 ? -0.5f : 0.5f)));
    if (n < (int)gross) n += snprintf(b + n, gross - n, "],\"e\":%d,\"p\":%d,\"an\":%d", empfang, platinen, zustand == RICHTET ? 1 : wach);
    if (n < (int)gross && zustand == GESPERRT && sperrPaar >= 0) n += snprintf(b + n, gross - n, ",\"w\":\"%s %s\"", FELD[PAAR[sperrPaar].a].id, FELD[PAAR[sperrPaar].b].id);
    if (n < (int)gross) n += snprintf(b + n, gross - n, "}");
    return n < (int)gross ? n : -1;
  }
  int kalText(char* b, size_t gross) const {
    int n = snprintf(b, gross, "{\"kal\":[");
    for (int i = 0; i < MOTOREN && n < (int)gross; i++) n += snprintf(b + n, gross - n, "%s[%d,%d,%d,%d,%d,%d]", i ? "," : "", kal[i].mitte, kal[i].weg, kal[i].um, kal[i].von, kal[i].bis, kal[i].mehr);
    if (n < (int)gross) n += snprintf(b + n, gross - n, "]}");
    return n < (int)gross ? n : -1;
  }
};

/** Prueft neben der Bewegung her jede neue Stellung, bevor sie gefahren wird. sperren()/frei() schuetzen die HandLogik. */
struct Pruefer {
  Waechter w; float von[ANZAHL]; uint32_t runde = 0; bool gueltig = false;
  static uint8_t gruppen(const float* a, const float* b) {
    uint8_t g = 0;
    for (int i = 0; i < ANZAHL; i++) if (a[i] != b[i]) { const char* n = BEWEGUNG[i].id; g |= n[0] == 'w' ? G_KLAPPE | G_RING | G_KLEIN : n[0] == 'Z' ? G_ZEIGE : n[0] == 'M' ? G_MITTEL : n[0] == 'R' ? G_RING : n[0] == 'K' ? G_KLEIN : n[0] == 'D' ? G_DAUMEN : 0; }
    return g;                                                  // Drehen und Handgelenk stossen nirgends an
  }
  /** Geht es auf geradem Weg von a nach b, ohne dass etwas anstoesst? Aus einer engen Stelle heraus ist erlaubt. */
  bool frei(const float* a, const float* b, int* paar) {
    const uint8_t g = gruppen(a, b); if (!g) return true;
    float weit = 0; for (int i = 0; i < ANZAHL; i++) if (BEWEGUNG[i].id[0] != 'h' && BEWEGUNG[i].id[0] != 'd') weit = fmaxf(weit, fabsf(b[i] - a[i]));
    const int n = weit > 40 ? 16 : (int)(weit / 6) + 1; float q[ANZAHL], vorher = 1e9f; bool eng = false;
    for (int s = 1; s <= n; s++) {
      for (int i = 0; i < ANZAHL; i++) q[i] = a[i] + (b[i] - a[i]) * s / n;
      if (w.engste(q, g, ENG, paar) >= ENG) { eng = false; continue; }
      if (!eng) { float v[ANZAHL]; for (int i = 0; i < ANZAHL; i++) v[i] = a[i] + (b[i] - a[i]) * (s - 1) / n; vorher = w.engste(v, g, -1e9f); }
      const float d = w.engste(q, g, -1e9f, paar); if (d < vorher - 0.02f) return false;
      vorher = d; eng = true;
    }
    return true;
  }
  /** Eine Stellung bearbeiten. Gibt false zurueck, wenn nichts zu tun war. */
  template <class S> bool schritt(HandLogik& h, S& schloss, uint32_t t) {
    float ziel[ANZAHL]; uint32_t r; int paar = -1;
    schloss.lock();
    const bool da = h.zustand == FOLGT && h.roh.n && !h.weg.voll();
    if (da) { memcpy(ziel, h.roh.vorn(), sizeof ziel); if (!gueltig || runde != h.runde) { runde = h.runde; memcpy(von, h.ist, sizeof von); gueltig = true; } }
    r = h.runde; schloss.unlock(); if (!da) return false;
    const bool gut = frei(von, ziel, &paar);
    schloss.lock(); h.geprueft(r, gut, paar, t); schloss.unlock();
    if (gut) memcpy(von, ziel, sizeof von);
    return true;
  }
};

/** Zerlegt "W\tName\tPasswort". Name 1-32 Zeichen, Passwort leer oder 8-63 (so verlangt es WPA2). */
static bool zerlegeWlan(const char* s, char (&name)[33], char (&pass)[64]) {
  if (s[0] != 'W' || s[1] != '\t') return false;
  const char* a = s + 2; const char* m = strchr(a, '\t'); if (!m || strchr(m + 1, '\t')) return false;
  const size_t n = m - a, p = strlen(m + 1);
  if (n < 1 || n > 32 || p > 63 || (p && p < 8)) return false;
  memcpy(name, a, n); name[n] = 0; memcpy(pass, m + 1, p + 1); return true;
}

/** Text sicher in JSON schreiben (WLAN-Namen duerfen Anfuehrungszeichen enthalten). */
static size_t jsonText(char* b, size_t gross, const char* s) {
  size_t n = 0; auto dazu = [&](char c) { if (n + 1 < gross) b[n++] = c; };
  dazu('"');
  for (; *s && n + 8 < gross; s++) { const unsigned char c = *s; if (c == '"' || c == '\\') { dazu('\\'); dazu(c); } else if (c < 32) n += snprintf(b + n, gross - n, "\\u%04x", c); else dazu(c); }
  dazu('"'); b[n] = 0; return n;
}

/** Nur die eigene App darf steuern. Fremde Webseiten schickt der Browser mit ihrem eigenen Namen, die fliegen raus. */
static bool herkunftErlaubt(const char* o) {
  if (!strcmp(o, "https://maxziderkopf.github.io")) return true;
  const char* l = "http://localhost"; const size_t n = strlen(l);
  return !strncmp(o, l, n) && (o[n] == 0 || o[n] == ':');
}
