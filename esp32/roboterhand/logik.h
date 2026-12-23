// Was der ESP32 mit den Nachrichten der App macht. Ohne Arduino geschrieben: laeuft auch im Test auf dem PC (test_logik.cpp).
//
// App -> ESP32 (Text ueber WebSocket):
//   Q <nr> <21 Zahlen>   Stellung in Zehntel (Grad oder %), Reihenfolge wie in grenzen.h
//   L                    los: ab jetzt Stellungen annehmen
//   S                    Stopp: sofort anhalten, bis wieder L kommt
//   N                    WLANs in der Naehe suchen
//   W\t<Name>\t<Passwort>  ins Heim-WLAN gehen          V   Heim-WLAN vergessen
// ESP32 -> App (JSON):  {"nr":..,"z":"folgt","q":[21 Zahlen in Zehntel],"e":<Empfang in dBm>}
#pragma once
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include "grenzen.h"

enum Zustand { WARTET, FOLGT, GESTOPPT, VERLOREN };
static const char* const ZUSTAND_NAME[] = {"wartet", "folgt", "gestoppt", "verloren"};
static const uint32_t STILLE_MS = 1000;                      // so lange darf die App schweigen, dann haelt die Hand an

struct HandLogik {
  float ist[ANZAHL] = {}, soll[ANZAHL] = {};
  Zustand zustand = WARTET;
  uint32_t zuletzt = 0, nr = 0;

  void halten() { memcpy(soll, ist, sizeof soll); }
  void verbunden(uint32_t t) { halten(); zustand = WARTET; zuletzt = t; nr = 0; }
  void getrennt() { halten(); zustand = VERLOREN; }

  /** Nachricht Q, L oder S. Gibt false zurueck, wenn sie unverstaendlich ist (dann bleibt alles, wie es war). */
  bool nimm(const char* s, uint32_t t) {
    if (!strcmp(s, "S")) { zuletzt = t; halten(); zustand = GESTOPPT; return true; }
    if (!strcmp(s, "L")) { zuletzt = t; halten(); zustand = FOLGT; return true; }
    if (s[0] != 'Q' || s[1] != ' ') return false;
    char* p; const char* a = s + 2; const unsigned long n = strtoul(a, &p, 10); if (p == a) return false;
    float neu[ANZAHL];
    for (int i = 0; i < ANZAHL; i++) {
      a = p; if (*a != ' ') return false;
      const long w = strtol(a, &p, 10); if (p == a) return false;
      const float x = w / 10.0f; neu[i] = x < BEWEGUNG[i].von ? BEWEGUNG[i].von : x > BEWEGUNG[i].bis ? BEWEGUNG[i].bis : x;
    }
    if (*p) return false;                                     // zu viele Zahlen oder Muell dahinter
    zuletzt = t; nr = n;
    if (zustand == FOLGT) memcpy(soll, neu, sizeof soll);
    return true;
  }

  /** Bewegt alles ein Stueck Richtung Ziel, nie schneller als erlaubt. dt in Sekunden, t in ms */
  void schritt(float dt, uint32_t t) {
    if (zustand == FOLGT && (int32_t)(t - zuletzt) > (int32_t)STILLE_MS) getrennt();
    if (dt > 0.1f) dt = 0.1f;
    for (int i = 0; i < ANZAHL; i++) {
      const float r = soll[i] - ist[i], m = BEWEGUNG[i].tempo * dt;
      ist[i] = r > m ? ist[i] + m : r < -m ? ist[i] - m : soll[i];
    }
  }

  int meldung(char* b, size_t gross, int empfang) const {
    int n = snprintf(b, gross, "{\"nr\":%lu,\"z\":\"%s\",\"q\":[", (unsigned long)nr, ZUSTAND_NAME[zustand]);
    for (int i = 0; i < ANZAHL && n < (int)gross; i++) n += snprintf(b + n, gross - n, i ? ",%ld" : "%ld", (long)(ist[i] * 10 + (ist[i] < 0 ? -0.5f : 0.5f)));
    if (n < (int)gross) n += snprintf(b + n, gross - n, "],\"e\":%d}", empfang);
    return n < (int)gross ? n : -1;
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
