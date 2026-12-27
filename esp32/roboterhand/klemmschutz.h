// Klemm-Schutz: merkt am gemessenen Strom aller Motoren, dass einer festsitzt, findet heraus, welcher es ist, und laesst ihn los. Ohne Arduino geschrieben, Test: test_klemmen.cpp
//   0 Nach dem Einschalten bekommen alle Motoren ihr Signal. Bevor sich etwas bewegt, misst er 0,3 s: So viel brauchen sie in Ruhe.
//   1 Steht die Hand 0,3 s still, schaut er auf den Strom. Zieht sie 5 s am Stueck zu viel, ohne still zu stehen, haelt er sie dafuer kurz an.
//   2 Zu viel Strom: Die Motoren verlieren nacheinander kurz ihr Signal, die am weitesten bewegten zuerst. Bei wem der Strom faellt, der ist verdaechtig.
//   3 Der Verdaechtige gibt langsam bis 10 Grad nach. Strom weg: Es war nur Reibung, er bleibt etwas lockerer. Strom noch da, und eine Gegenprobe zeigt, dass es an ihm liegt: Er klemmt.
//   4 Klemmt er, geht seine Bewegung dahin zurueck, wo sie herkam (den Weg prueft und faehrt logik.h). Ist der Weg versperrt, faehrt die ganze Hand so zurueck, wie sie gekommen ist. Zieht er dort immer noch, bleibt sein Signal aus.
//   5 Danach sieht er noch einmal nach. Ist nach drei Runden immer noch etwas, gehen alle Signale aus.
#pragma once
#include <algorithm>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include "handdaten.h"

struct Klemmschutz {
  // Startwerte in Ampere, werden an der echten Hand angepasst:
  static constexpr float VERDACHT = 0.15f;                     // so viel mehr als im Ruhezustand ist zu viel
  static constexpr float ANFANG = 0.45f;                       // so viel duerfen alle Motoren mit Signal in Ruhe mehr brauchen als ohne. Beim ersten Messen ist das noch kein Klemmer
  static constexpr float STUFE = 0.09f;                        // faellt der Strom so viel, wenn ein Motor kein Signal hat, ist er verdaechtig
  static constexpr float RESTE = 0.08f;                        // so nah am Ruhezustand ist die Suche zu Ende
  static constexpr float LEICHT = 0.05f;                       // zieht er weniger, drueckt er nicht mehr
  static constexpr float KRAFT = 0.06f, KRAFT_TRAGEN = 0.20f;  // nach 10 Grad Nachgeben immer noch mehr: er klemmt. Handgelenk, Drehen und Woelben halten auch Gewicht
  static constexpr float DRUCK = 0.20f;                        // zurueckgefahren und immer noch so viel: Signal aus
  static constexpr float OHNE_NAMEN = 0.28f;                   // so viel zu viel, aber kein einzelner Motor faellt auf: die ganze Bewegung zurueck
  static constexpr int GEBEN = 100, ANDERS = 80;               // us, 10 = 1 Grad: so weit gibt er nach / ab so viel ist es eine neue Bewegung (das Nachlassen um 3 Grad ist keine)
  static constexpr int FAST = 15;                              // us: bewegt sich 0,3 s lang kein Motor weiter als 1,5 Grad, steht die Hand fast still
  static constexpr uint32_t STILL = 300, PROBE = 60, LANGE = 5000;                          // ms

  enum { SCHAUT, FUEHLT, GRUND, GIBT_NACH, GEGENPROBE, FAEHRT, NACH, WARTET_NOCH } z = SCHAUT;
  enum Wunsch { NICHTS, GUT, ZURUECK, ALLES_ZURUECK, FERTIG, ALLES_AUS };                   // ZURUECK: die Bewegung von motor. FERTIG: es hat geklemmt und ist geloest
  uint16_t letzt[MOTOREN] = {}, anker[MOTOREN] = {}, beginn[MOTOREN] = {}, gutUs[MOTOREN] = {}, von[MOTOREN] = {}; int16_t geben[MOTOREN] = {}; bool aus[MOTOREN] = {}, klemmt[MOTOREN] = {}, fest[MOTOREN] = {};
  bool start = true, offen = false, halt = false, ganz = false, allein = false, war = false;                 // halt: die Hand soll kurz stehen bleiben. ganz: die ganze Hand faehrt oder fuhr schon zurueck. war: es hat etwas geklemmt
  uint32_t ruhig = 0, fastRuhig = 0, gutSeit = 0, gutWann = 0, tk = 0, ende = 0; float w[5] = {}, mittel = 0, leer = 0, basis = 0, vorher = 0, grund = 0, zuviel = 0;                             // leer: Strom aller Motoren ohne Signal, basis: mit Signal in Ruhe
  int reihe[MOTOREN] = {}, n = 0, k = 0, s[MOTOREN] = {}, ns = 0, j = 0, runde = 0, leicht = 0, motor = 0; uint32_t letzteZeit = 0;

  /** Alles vergessen, was gerade laeuft. Alle Motoren bekommen wieder, was sie sollen. */
  void loesen(const uint16_t* soll) {
    z = SCHAUT; ganz = allein = war = halt = false; offen = true; ns = runde = 0; memset(geben, 0, sizeof geben); memset(aus, 0, sizeof aus); memset(klemmt, 0, sizeof klemmt); memset(fest, 0, sizeof fest); memcpy(beginn, soll, sizeof beginn);
  }
  void fuehle(uint32_t t, const uint16_t* soll) {
    n = 0; for (int i = 0; i < MOTOREN; i++) if (!fest[i]) reihe[n++] = i;
    std::stable_sort(reihe, reihe + n, [&](int a, int b) { return abs(soll[a] - von[a]) > abs(soll[b] - von[b]); });
    k = ns = 0; vorher = mittel; zuviel = mittel - basis; tk = t; z = FUEHLT; runde++; if (n) aus[reihe[0]] = true;
  }
  void naechster(uint32_t t) { j++; tk = t; z = j < ns ? GRUND : WARTET_NOCH; }
  Wunsch gut(const uint16_t* soll) {
    z = SCHAUT; halt = false; offen = !war && letzteZeit == ruhig; if (offen) return NICHTS;              // sie faehrt schon wieder: Als guter Platz zaehlt nur einer, an dem sie steht
    gutWann = letzteZeit; memcpy(gutUs, soll, sizeof gutUs); const bool x = war; war = false; return x ? FERTIG : GUT; }
  static float kraft(int i) { return MOTOR[i].bew < 4 ? KRAFT_TRAGEN : KRAFT; }
  static int zurueck(int soll, int von, int us) { return abs(soll - von) <= us ? von : soll + (von > soll ? us : -us); }

  /** Alle 10 ms. soll: gewuenschte Impulse, neu: strom ist ein neuer Messwert, darf: jetzt nachsehen erlaubt, weg: 1 faehrt noch zurueck, 0 angekommen, -1 der Aufpasser erlaubt es nicht. raus: Impulse fuer die Motoren */
  Wunsch takt(uint32_t t, const uint16_t* soll, bool neu, float strom, bool darf, int weg, uint16_t* raus) {
    if (neu) { memmove(w, w + 1, 4 * sizeof *w); w[4] = strom; mittel = (w[0] + w[1] + w[2] + w[3] + w[4]) / 5; }
    const Wunsch x = denke(t, soll, neu, darf, weg);
    for (int i = 0; i < MOTOREN; i++) raus[i] = !soll[i] || aus[i] ? 0 : geben[i] ? zurueck(soll[i], von[i], geben[i]) : soll[i];
    return x;
  }
  Wunsch denke(uint32_t t, const uint16_t* soll, bool neu, bool darf, int weg) {
    bool gleich = true, fast = true, an = false, alleAn = true, anders = false; letzteZeit = t;
    for (int i = 0; i < MOTOREN; i++) { gleich &= soll[i] == letzt[i]; fast &= abs(soll[i] - anker[i]) <= FAST; an |= soll[i] > 0; alleAn &= soll[i] > 0; anders |= abs(soll[i] - beginn[i]) > ANDERS; }
    if (!gleich) { memcpy(letzt, soll, sizeof letzt); ruhig = t; offen = true; }
    if (!fast) { memcpy(anker, soll, sizeof anker); fastRuhig = t; }
    if (!an) { loesen(soll); gutSeit = gutWann = t; if (t - ruhig >= STILL) { leer = mittel; if (start) basis = mittel; } return NICHTS; }            // alle Signale aus: So viel brauchen die Motoren von allein
    if (anders && z != FAEHRT) loesen(soll);
    const uint32_t d = t - tk; const int i = s[j];
    switch (z) {
      case SCHAUT:
        halt = darf && (halt || (start && alleAn));             // nach dem Einschalten erst messen, dann bewegen
        if (!darf || mittel - basis < VERDACHT) gutSeit = t;
        if (t - gutSeit > LANGE || (offen && alleAn && !start && t - gutSeit >= STILL && t - fastRuhig >= STILL)) halt = offen = true;
        if (darf && alleAn && !gleich && !start && gutSeit == t && t - gutWann > LANGE) { memcpy(gutUs, soll, sizeof gutUs); gutWann = t; return GUT; }       // Bewegung ohne Pause, aber gerade klemmt nichts: neuer Rueckzugs-Ort
        if (!darf || !offen || !alleAn || t - ruhig < STILL) return NICHTS;
        offen = false; memcpy(beginn, soll, sizeof beginn); zuviel = mittel - basis; runde = 0;
        if (zuviel < (start ? ANFANG : VERDACHT)) { basis = start || zuviel < 0 ? mittel : basis + zuviel * 0.2f; start = false; return gut(soll); }
        for (int m = 0; m < MOTOREN; m++) if (!geben[m]) von[m] = gutUs[m] ? gutUs[m] : soll[m];
        fuehle(t, soll); return NICHTS;
      case FUEHLT:
        if (d < PROBE) return NICHTS;
        if (vorher - w[4] > STUFE) s[ns++] = reihe[k];
        vorher = w[4]; k++; tk = t;
        if (vorher - basis > RESTE && k < n) { aus[reihe[k]] = true; return NICHTS; }
        memcpy(aus, fest, sizeof aus); for (int m = 0; m < ns; m++) aus[s[m]] = true;
        j = 0; z = GRUND; if (ns) return NICHTS;
        if (start) { basis += zuviel; start = false; return gut(soll); }                      // das allererste Mal: viele Motoren brauchen mit Signal je ein kleines bisschen mehr
        if (zuviel < OHNE_NAMEN) { basis += zuviel * 0.2f; return gut(soll); }                // nur ein kleiner Rest, und niemand faellt auf: so lassen
        if (ganz) return ALLES_AUS;
        ganz = war = true; z = FAEHRT; return ALLES_ZURUECK;
      case GRUND:
        if (d >= 80) { grund = w[4]; aus[i] = false; leicht = 0; tk = ende = t; z = GIBT_NACH; }
        return NICHTS;
      case GIBT_NACH:                                          // erst 100 ms am alten Platz, dann je 10 ms ein halbes Grad. Wird es leicht, bleibt er stehen und wartet, ob es so bleibt
        if (d < 100) return NICHTS;
        if (neu) leicht = w[4] - grund < LEICHT ? leicht + 1 : 0;
        if (!leicht && geben[i] < GEBEN) { geben[i] += 5; ende = t; }
        if (leicht >= 4) naechster(t);
        else if (!leicht && geben[i] >= GEBEN && t - ende >= 60) {
          if (w[4] - grund <= kraft(i)) { naechster(t); return NICHTS; }
          vorher = (w[2] + w[3] + w[4]) / 3; aus[i] = true; tk = t; z = GEGENPROBE;
        }
        return NICHTS;
      case GEGENPROBE:                                         // noch einmal kurz ohne Signal: Nur wenn der Strom wirklich an ihm liegt, klemmt er
        if (d < 80) return NICHTS;
        aus[i] = false; if (vorher - w[4] <= kraft(i)) { naechster(t); return NICHTS; }
        klemmt[i] = war = true; motor = i; allein = true; z = FAEHRT; return ZURUECK;
      case FAEHRT:
        halt = false; if (weg > 0) return NICHTS;             // jetzt darf sie wieder fahren
        memcpy(beginn, soll, sizeof beginn); tk = t;
        if (weg < 0 && allein && !ganz) { allein = false; ganz = true; return ALLES_ZURUECK; }
        if (weg < 0) return ALLES_AUS;
        z = allein ? NACH : WARTET_NOCH; allein = false;
        return NICHTS;
      case NACH:
        if (d >= STILL) { if (w[4] - grund > DRUCK) aus[i] = fest[i] = true; naechster(t); }
        return NICHTS;
      case WARTET_NOCH:
        if (d < STILL) return NICHTS;
        if (start) { basis = mittel; start = false; }          // nach dem Einschalten: Wer wirklich klemmte, ist jetzt geloest. Der Rest ist normal
        if (mittel - basis < VERDACHT) return gut(soll);
        if (runde < 3) { fuehle(t, soll); return NICHTS; }
        return ALLES_AUS;
    }
    return NICHTS;
  }
};
