// Was der ESP32 mit den Nachrichten der App macht. Ohne Arduino geschrieben: laeuft auch im Test auf dem PC (test_logik.cpp).
//
// App -> ESP32 (Text ueber WebSocket):
//   Q <nr> <ms> <21 Zahlen>   naechste Stellung auf dem Weg, ms nach der vorigen, in Zehntel (Grad oder %), Reihenfolge wie BEWEGUNG in handdaten.h
//   L                    los: ab jetzt Stellungen annehmen
//   S                    Stopp: sofort anhalten, Motoren loslassen, bis wieder L kommt
//   E <motor> <winkel>   Einrichten: nur dieser Motor (1-24) faehrt auf diesen Winkel (Zehntel Grad, 0-1800). Alle 0,3 s wiederholen
//   K <motor> <mitte> <weg> <umgekehrt> <von> <bis> <mehr>   Einstellung: Mitte in us, Weg in us je 100 Grad, 0/1, kleinster und groesster Winkel, mehr Zug beim Beugen (Zehntel Grad)
//   G                    Einstellungen abfragen          F   Einrichten fertig
//   A <0 oder 1>         Greifen aus / an: Beim Greifen ist Druecken gewollt, der Klemm-Schutz schaut dann nicht hin. L setzt es auf aus
//   N                    WLANs in der Naehe suchen
//   W\t<Name>\t<Passwort>  ins Heim-WLAN gehen          V   Heim-WLAN vergessen
// ESP32 -> App (JSON):  {"nr":..,"z":"folgt","q":[21 Zahlen in Zehntel],"e":<Empfang in dBm>,"p":<gefundene Platinen>,"an":<Motoren mit Signal>,"w":"<Teil Teil>"}
//                       mit Strom-Messer dazu "i":<Strom in 0,01 A>,"r":<davon in Ruhe, beim Einrichten: ohne diesen Motor>,"u":<Spannung in 0,01 V>, im Zustand "klemmt" auch "k":[<Motoren, die geklemmt haben>]
//                       {"kal":[[mitte,weg,umgekehrt,von,bis,mehr], ... 24-mal]}
#pragma once
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include "waechter.h"
#include "klemmschutz.h"

enum Zustand { WARTET, FOLGT, GESTOPPT, VERLOREN, GESPERRT, RICHTET, LOEST, KLEMMT, UEBERLAST, STROMLOS };       // LOEST: ein Finger sitzt fest und faehrt gerade zurueck. KLEMMT: fertig, wartet auf L
static const char* const ZUSTAND_NAME[] = {"wartet", "folgt", "gestoppt", "verloren", "gesperrt", "richtet", "loest", "klemmt", "ueberlast", "stromlos"};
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
static const float ZUVIEL = 8;                               // Ampere, gemessen: laenger als 0,3 s, dann gehen alle Signale aus. Das Netzteil kann 10
static const float SPANNUNG_DA = 3.5f;                       // Volt: darunter ist der Kippschalter aus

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

/** Was der Strom-Messer sagt. neu: der Strom ist frisch gemessen. */
struct Messung { bool da = false, neu = false; float ampere = 0, volt = 0; };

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
  Messung mess; Klemmschutz schutz; float gut[ANZAHL] = {};    // gut: Stellung, in der zuletzt nichts geklemmt hat
  Reihe<64> her; int gespart = 0; uint32_t einzeln = 0;                         // her: der Weg seit gut. einzeln: diese Bewegungen sind schon allein zurueckgegangen (ein Bit je Bewegung)
  bool greift = false, verweigert = false, leer = false; uint32_t klemmer = 0, leerSeit = 0, vielSeit = 0;             // klemmer: ein Bit je Motor
  Kal kal[MOTOREN]; bool kalNeu = false;

  void leeren() { roh.n = weg.n = 0; faehrt = false; runde++; }
  void werde(Zustand z, uint32_t t) { leeren(); zustand = z; seit = t; einer = -1; if (z != LOEST && z != KLEMMT) schutz.loesen(schutz.letzt); }
  void schlafen() { wach = 0; einer = -1; nachlass = 0; }
  void verbunden(uint32_t t) { werde(WARTET, t); zuletzt = t; nr = 0; greift = false; }
  void getrennt(uint32_t t) { if (zustand == LOEST) return; if (zustand == RICHTET) schlafen(); werde(VERLOREN, t); }                 // einen festen Finger loest sie auch ohne App fertig

  /** Welche Platinen antworten. Faellt eine aus, waehrend Motoren an sind, haelt die Hand ganz an. */
  void setzePlatinen(int p, uint32_t t) {
    const bool weg = platinen & ~p; platinen = p; if (weg && (wach || zustand == RICHTET)) { schlafen(); werde(GESTOPPT, t); }
  }
  /** Gespeicherte Stellung nach dem Einschalten: So stand die Hand zuletzt. */
  void merke(const int16_t* z) { for (int i = 0; i < ANZAHL; i++) { const float x = z[i] / 10.0f; ist[i] = x < BEWEGUNG[i].von ? BEWEGUNG[i].von : x > BEWEGUNG[i].bis ? BEWEGUNG[i].bis : x; } istGut(); }

  static bool zahlen(const char* a, long* z, int n) {          // genau n ganze Zahlen, jede nach einem Leerzeichen
    for (int i = 0; i < n; i++) { if (*a != ' ') return false; char* p; z[i] = strtol(a + 1, &p, 10); if (p == a + 1) return false; a = p; }
    return !*a;
  }
  /** Nachricht der App. Gibt false zurueck, wenn sie unverstaendlich ist (dann bleibt alles, wie es war). */
  bool nimm(const char* s, uint32_t t) {
    long z[ANZAHL + 2];
    if (!strcmp(s, "S")) { zuletzt = t; schlafen(); werde(GESTOPPT, t); return true; }
    if (!strcmp(s, "L")) { zuletzt = t; if (zustand == RICHTET) schlafen(); werde(FOLGT, t); bewegt = t; greift = false; return true; }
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
    if (s[0] == 'A' && zahlen(s + 1, z, 1)) { if (z[0] < 0 || z[0] > 1) return false; zuletzt = t; greift = z[0]; if (greift && zustand == FOLGT) schutz.loesen(schutz.letzt); return true; }
    if (s[0] == 'K' && zahlen(s + 1, z, 7)) {
      if (z[0] < 1 || z[0] > MOTOREN || z[1] < 1000 || z[1] > 2000 || z[2] < 700 || z[2] > 1400 || z[3] < 0 || z[3] > 1 || z[4] < 0 || z[5] > 1800 || z[5] - z[4] < 100 || z[6] < 0 || z[6] > 200) return false;
      Kal& k = kal[z[0] - 1]; k.mitte = z[1]; k.weg = z[2]; k.um = z[3]; k.von = z[4]; k.bis = z[5]; k.mehr = z[6]; kalNeu = true; zuletzt = t; return true;
    }
    return false;
  }

  /** Ergebnis des Aufpassers fuer die vorderste Stellung aus roh. */
  void geprueft(uint32_t r, bool frei, int paar, uint32_t t) {
    if (r != runde || !roh.n) return;
    if (!frei && zustand == LOEST) { leeren(); verweigert = true; return; }                   // da geht es nicht zurueck: der Klemm-Schutz sucht einen anderen Weg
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
    if (zustand != FOLGT && zustand != LOEST) { if (wach && t - seit > LOSLASSEN_MS) schlafen(); return; }

    float ms = schutz.halt ? 0 : dt * 1000;                    // der Klemm-Schutz will kurz in Ruhe nachsehen
    while (ms > 0) {
      if (!faehrt) {
        if (!weg.n) break;
        memcpy(start, ist, sizeof ist); dauer = stueck(weg.vorn(), weg.ms[weg.a]); teil = 0; faehrt = true;
        if (dauer == 0) { weg.raus(); faehrt = false; continue; }
      }
      if (zustand == FOLGT) bewegt = t;
      if (platinen && wach < MOTOREN) { if (!wach || t - geweckt >= WECKEN_MS) { geweckt = t; wach++; } break; }      // erst alle Motoren nacheinander wecken, dann bewegen
      const float n = fminf(ms, dauer - teil), *b = weg.vorn(); teil += n; ms -= n;
      if (teil >= dauer - 1e-3f) { memcpy(ist, b, sizeof ist); weg.raus(); faehrt = false; if (zustand == FOLGT) merkeWeg(); }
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
  /** Zeitschritt mit Strom-Messer. us: die Impulse, die wirklich an die Motoren gehen. Ohne Messer bleibt es bei schritt() und impulse(). */
  void takt(float dt, uint32_t t, const Messung& m, uint16_t* us) {
    schritt(dt, t); mess = m; if (m.da) versorgung(t);
    uint16_t soll[MOTOREN]; impulse(soll);
    if (!m.da) { schutz.loesen(soll); if (zustand == LOEST) werde(KLEMMT, t); memcpy(us, soll, sizeof soll); return; }
    switch (schutz.takt(t, soll, m.neu, m.ampere, (zustand == FOLGT && !greift) || zustand == LOEST, verweigert ? -1 : faehrt || weg.n || roh.n, us)) {
      case Klemmschutz::GUT: istGut(); break;
      case Klemmschutz::ZURUECK: { float q[ANZAHL]; memcpy(q, ist, sizeof q); const int b = MOTOR[schutz.motor].bew; q[b] = gut[b]; einzeln |= 1u << b; werde(LOEST, t); roh.rein(q, 100); verweigert = false; break; }
      case Klemmschutz::ALLES_ZURUECK: allesZurueck(t); break;
      case Klemmschutz::FERTIG: istGut(); klemmtJetzt(t); break;
      case Klemmschutz::ALLES_AUS: klemmtJetzt(t); schlafen(); break;
      default: break;
    }
  }
  void istGut() { memcpy(gut, ist, sizeof gut); einzeln = 0; her.n = 0; her.rein(ist, 50); }
  /** Den gefahrenen Weg merken. Liegt der letzte Punkt auf der geraden Linie zum neuen, braucht es ihn nicht (so sind es hoechstens etwa 40 Punkte je Bewegung). */
  void merkeWeg() {
    if (her.n >= 2 && gespart < 6) {
      const float *a = her.p[her.n - 2]; float* b = her.p[her.n - 1]; float l = 1e-9f, u = 0, x = 0;
      for (int i = 0; i < ANZAHL; i++) { const float d = ist[i] - a[i]; l += d * d; u += d * (b[i] - a[i]); }
      for (int i = 0; i < ANZAHL; i++) x = fmaxf(x, fabsf(a[i] + (ist[i] - a[i]) * fminf(1, fmaxf(0, u / l)) - b[i]));
      if (x < 0.2f) { memcpy(b, ist, sizeof ist); gespart++; return; }
    }
    if (her.voll()) { for (int i = 1; i < her.n / 2; i++) memcpy(her.p[i], her.p[2 * i], sizeof her.p[0]); her.n /= 2; }                   // ganz lange Wege: jeden zweiten Punkt vergessen
    her.rein(ist, 50); gespart = 0;
  }
  void allesZurueck(uint32_t t) {                               // denselben Weg rueckwaerts. Was schon allein zurueck ist, bleibt dort
    if (verweigert) einzeln &= ~(1u << MOTOR[schutz.motor].bew);
    werde(LOEST, t); verweigert = false; float q[ANZAHL];
    for (int k = her.n - 2; k >= 0; k--) { memcpy(q, her.p[k], sizeof q); for (int b = 0; b < ANZAHL; b++) if (einzeln >> b & 1) q[b] = gut[b]; roh.rein(q, 50); }
  }
  void klemmtJetzt(uint32_t t) { werde(KLEMMT, t); klemmer = 0; for (int i = 0; i < MOTOREN; i++) if (schutz.klemmt[i]) klemmer |= 1u << i; }
  void versorgung(uint32_t t) {                                 // Kippschalter aus oder viel zu viel Strom
    const bool l = mess.volt < SPANNUNG_DA; if (l != leer) { leer = l; leerSeit = t; }
    if (leer && t - leerSeit >= 100 && zustand != STROMLOS) { schlafen(); werde(STROMLOS, t); }
    if (!leer && t - leerSeit >= 500 && zustand == STROMLOS) werde(GESTOPPT, t);
    if (mess.ampere < ZUVIEL) vielSeit = t; else if (t - vielSeit > 300) { schlafen(); werde(UEBERLAST, t); }
  }
  bool steht(uint32_t t) const { return !faehrt && !weg.n && !roh.n && t - bewegt > 3000; }

  int meldung(char* b, size_t gross, int empfang) const {
    int n = snprintf(b, gross, "{\"nr\":%lu,\"z\":\"%s\",\"q\":[", (unsigned long)nr, ZUSTAND_NAME[zustand]);
    for (int i = 0; i < ANZAHL && n < (int)gross; i++) n += snprintf(b + n, gross - n, i ? ",%ld" : "%ld", (long)(ist[i] * 10 + (ist[i] < 0 ? -0.5f : 0.5f)));
    if (n < (int)gross) n += snprintf(b + n, gross - n, "],\"e\":%d,\"p\":%d,\"an\":%d", empfang, platinen, zustand == RICHTET ? 1 : wach);
    if (n < (int)gross && zustand == GESPERRT && sperrPaar >= 0) n += snprintf(b + n, gross - n, ",\"w\":\"%s %s\"", FELD[PAAR[sperrPaar].a].id, FELD[PAAR[sperrPaar].b].id);
    if (n < (int)gross && mess.da) n += snprintf(b + n, gross - n, ",\"i\":%d,\"r\":%d,\"u\":%d", (int)(mess.ampere * 100 + 0.5f), (int)((zustand == RICHTET ? schutz.leer : schutz.basis) * 100 + 0.5f), (int)(mess.volt * 100 + 0.5f));
    if (n < (int)gross && zustand == KLEMMT) {
      n += snprintf(b + n, gross - n, ",\"k\":["); bool erster = true;
      for (int i = 0; i < MOTOREN && n < (int)gross; i++) if (klemmer >> i & 1) { n += snprintf(b + n, gross - n, erster ? "%d" : ",%d", i + 1); erster = false; }
      if (n < (int)gross) n += snprintf(b + n, gross - n, "]");
    }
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
    const bool da = (h.zustand == FOLGT || h.zustand == LOEST) && h.roh.n && !h.weg.voll();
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
