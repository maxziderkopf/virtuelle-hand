// Prueft roboterhand/logik.h und waechter.h auf dem PC.   g++ -std=c++17 -O2 -static -o test_logik.exe test_logik.cpp
//   ohne Angabe: Pruefungen        vergleich: gegen die App rechnen (test_esp.mjs)        fahrt: ganze Bewegungen nachfahren (test_esp.mjs)
//   bruecke: spielt den ESP32 fuer nachbau.mjs. Zeile "<ms> <Nachricht>", dazu T = Takt, M = Meldung, G = Einstellungen, I = Impulse, P<n> = Platinen, + / - = verbunden / getrennt
#include "roboterhand/logik.h"
#include <iostream>
#include <string>
static int fehler = 0; static void ok(const char* n, bool g) { std::cout << (g ? "ok      " : "FEHLER  ") << n << "\n"; fehler += !g; }
struct Offen { void lock() {} void unlock() {} } offen;
static HandLogik H; static Pruefer P;
static int nummer(const char* id) { for (int i = 0; i < ANZAHL; i++) if (!strcmp(BEWEGUNG[i].id, id)) return i; return -1; }
static std::string q(int nr, std::initializer_list<std::pair<const char*, int>> L) { int z[ANZAHL] = {}; for (auto& p : L) z[nummer(p.first)] = p.second; std::string s = "Q " + std::to_string(nr) + " 50"; for (int x : z) s += " " + std::to_string(x); return s; }
static uint32_t jetzt; static void neu(int platinen = 0) { H = HandLogik(); P = Pruefer(); H.platinen = platinen; jetzt = 1000; H.verbunden(jetzt); }
static void sag(const std::string& s) { if (!H.nimm(s.c_str(), jetzt)) std::cout << "        unverstanden: " << s << "\n"; }
static void lauf(uint32_t ms, const std::string& wach = "") { for (uint32_t n = ms / 10; n--;) { jetzt += 10; if (!wach.empty() && jetzt % 300 == 0) sag(wach); while (P.schritt(H, offen, jetzt)); H.schritt(0.01f, jetzt); } }
static int anzahlAn() { uint16_t us[MOTOREN]; H.impulse(us); int n = 0; for (int x : us) n += x > 0; return n; }

static int bruecke() {
  std::string z; uint32_t vor = 0; char b[900];
  while (std::getline(std::cin, z)) {
    const size_t l = z.find(' '); const uint32_t t = std::stoul(z.substr(0, l)); const std::string m = z.substr(l + 1);
    if (m == "T") { while (P.schritt(H, offen, t)); H.schritt((t - vor) / 1000.0f, t); vor = t; } else if (m == "+") H.verbunden(t); else if (m == "-") H.getrennt(t); else if (m[0] == 'P') H.setzePlatinen(m[1] - '0', t);
    else if (m == "M") { H.meldung(b, sizeof b, -55); std::cout << b << std::endl; } else if (m == "G") { H.kalText(b, sizeof b); std::cout << b << std::endl; }
    else if (m == "I") { uint16_t us[MOTOREN]; H.impulse(us); std::cout << "{\"us\":["; for (int i = 0; i < MOTOREN; i++) std::cout << (i ? "," : "") << us[i]; std::cout << "]}" << std::endl; }
    else if (!H.nimm(m.c_str(), t)) std::cerr << "unverstanden: " << m << std::endl;
  }
  return 0;
}
static int vergleich() {                                      // je Zeile 21 Stellungen, 24 Motor-Winkel, engste Stelle nach web/kern.js
  static Waechter w; float a[ANZAHL], m[MOTOREN], n[MOTOREN], d, wm = 0, dm = 0; int z = 0, eng = 0, falsch = 0;
  for (;; z++) {
    for (float& x : a) if (!(std::cin >> x)) goto fertig;
    for (float& x : m) std::cin >> x;
    std::cin >> d; motorWinkel(a, n); for (int i = 0; i < MOTOREN; i++) wm = fmaxf(wm, fabsf(m[i] - n[i]));
    const float e = w.engste(a, 255, -1e9f); if (d < 0.3f) { eng++; dm = fmaxf(dm, fabsf(fmaxf(e, -2.5f) - fmaxf(d, -2.5f))); }            // tiefer als 3 mm ineinander kennt der ESP32 nur "tief"
    else falsch += e < 0.25f;
  }
fertig:
  std::cout << z << " Stellungen, davon " << eng << " eng. Groesster Unterschied: Motor " << wm << " Grad, Abstand " << dm << " mm, falsch eng " << falsch << "\n";
  return wm > 0.01f || dm > 0.02f || falsch;
}
static int fahrt() {                                          // Nachrichten mit Zeit, dazwischen alle 10 ms ein Takt. "=": Zwischenstand
  std::string z; static Waechter w; float eng = 9, spitze = 0, strom = 0; uint32_t rueck = 0; int gesperrt = 0; bool wieder = false; jetzt = 0; H.platinen = 3;
  while (std::getline(std::cin, z)) {
    const size_t l = z.find(' '); const uint32_t t = std::stoul(z.substr(0, l)); const std::string m = z.substr(l + 1);
    while (jetzt < t) {
      float a[MOTOREN], b[MOTOREN], v[ANZAHL], g[ANZAHL]; H.gestellt(v); motorWinkel(v, a); jetzt += 10; while (P.schritt(H, offen, jetzt)); H.schritt(0.01f, jetzt); H.gestellt(g); motorWinkel(g, b);
      if (memcmp(v, g, sizeof v)) eng = fminf(eng, w.engste(g, 255, -1e9f));
      float s = 0; for (int i = 0; i < MOTOREN; i++) { const float x = fabsf(a[i] - b[i]) * 100; spitze = fmaxf(spitze, x); if (x > 5) s += 0.15f + 0.4f * x / 600; } strom = fmaxf(strom, s);
      if (H.zustand == GESPERRT && !wieder) { gesperrt++; wieder = true; if (gesperrt < 4) std::cout << "   gesperrt bei " << jetzt << " ms: " << FELD[PAAR[H.sperrPaar].a].id << " " << FELD[PAAR[H.sperrPaar].b].id << "\n"; }
      if (H.weg.n + H.roh.n > (int)rueck) rueck = H.weg.n + H.roh.n;
    }
    if (m == "+") H.verbunden(t); else if (m != "=") { if (m == "L") wieder = false; H.nimm(m.c_str(), t); }
    else { float d = 0; if (std::getline(std::cin, z)) { const char* p = z.c_str(); for (int i = 0; i < ANZAHL; i++) { char* e; d = fmaxf(d, fabsf(strtof(p, &e) - H.ist[i])); p = e; } } if (d > 0.11f) { std::cout << "   nicht am Ziel bei " << t << " ms: " << d << " " << ZUSTAND_NAME[H.zustand] << "\n"; fehler++; } }
  }
  std::cout << jetzt / 1000 << " s gefahren: gesperrt " << gesperrt << ", engste Stelle " << eng << " mm, schnellster Motor " << spitze << " Grad/s, hoechstens " << strom << " A geschaetzt, laengster Rueckstand " << rueck << " Stellungen\n";
  return fehler || gesperrt || eng < ENG - 0.1f || strom > STROM_MAX + 0.3f;
}

int main(int c, char** v) {
  if (c > 1) return !strcmp(v[1], "vergleich") ? vergleich() : !strcmp(v[1], "fahrt") ? fahrt() : bruecke();
  char b[900], n[33], p[64]; const int G = nummer("Zeige_g"), D = nummer("dreh"); uint16_t us[MOTOREN];

  neu(); sag(q(1, {{"dreh", 500}})); lauf(300); ok("vor dem Los bewegt sich nichts", H.ist[D] == 0 && H.zustand == WARTET);
  neu(); sag("L"); sag(q(7, {{"Zeige_g", 5000}, {"hgs", -5000}})); lauf(900); ok("Grenzen: 500 Grad gewuenscht, 90 und -25 bekommen", H.ist[G] == 90 && H.ist[nummer("hgs")] == -25 && H.nr == 7);
  neu(); sag("L"); sag(q(1, {{"Zeige_g", 900}})); lauf(100); ok("nie schneller als erlaubt", H.ist[G] > 10 && H.ist[G] <= BEWEGUNG[G].tempo * 0.1f + 0.01f);
  sag("S"); { const float a = H.ist[G]; sag(q(2, {})); lauf(200); ok("Stopp haelt sofort, neue Stellungen prallen ab", H.ist[G] == a && H.zustand == GESTOPPT); sag("L"); lauf(100); ok("Los allein bewegt nichts", H.ist[G] == a); sag(q(3, {})); lauf(100); ok("danach folgt sie wieder", H.ist[G] < a); }
  neu(); sag("L"); sag(q(1, {{"dreh", 900}})); lauf(200); { sag(q(2, {{"dreh", 900}})); lauf(1000); ok("1,0 s Stille ist noch gut", H.zustand == FOLGT); lauf(10); ok("danach haelt sie an", H.zustand == VERLOREN); const float a = H.ist[D]; sag(q(3, {})); lauf(100); ok("und wartet auf ein neues Los", H.ist[D] == a); }
  { neu(); jetzt = 4294967000u; H.verbunden(jetzt); sag("L"); sag(q(1, {{"dreh", 100}})); lauf(300); ok("Ueberlauf der Uhr nach 49 Tagen", H.zustand == FOLGT && H.ist[D] == 10); }
  { neu(); sag("L"); bool alle = true; const std::string g = q(1, {{"dreh", 5}}); for (const std::string& s : {std::string("Q"), std::string("Q "), std::string("Q 1"), std::string("Q x 1 2"), g + " 9", g + "x", std::string("Hallo"), std::string(""), std::string("Q 1 nan nan"), g.substr(0, 20), std::string("E 0 900"), std::string("E 25 900"), std::string("E 3 1801"), std::string("E 3"), std::string("K 1 1500 1000 0 0"), std::string("K 1 100 1000 0 0 1800 0"), std::string("K 1 1500 9000 0 0 1800 0"), std::string("K 1 1500 1000 0 900 950 0"), std::string("K 1 1500 1000 0 0 1800"), std::string("K 1 1500 1000 0 0 1800 201"), std::string("K 1 1500 1000 0 0 1800 -1")}) alle &= !H.nimm(s.c_str(), jetzt);
    lauf(100); ok("Unsinn wird abgelehnt und bewegt nichts", alle && H.ist[D] == 0 && H.zustand == FOLGT); }

  neu(3); sag("L"); lauf(500); ok("Los allein weckt keinen Motor", anzahlAn() == 0); sag(q(1, {{"dreh", 900}})); lauf(200); { const int a = anzahlAn(); ok("Motoren wachen nacheinander auf, noch ohne Bewegung", a > 2 && a < 10 && H.ist[D] == 0); } sag(q(2, {{"dreh", 900}})); lauf(900); ok("dann sind alle da und es geht los", anzahlAn() == 24 && H.ist[D] > 5);
  sag("S"); ok("Stopp: alle Motoren lassen sofort los", anzahlAn() == 0);
  neu(3); sag("L"); { const std::string f = q(1, {{"Ring_g", 900}, {"Ring_v", 900}}); sag(f); lauf(2500, f); const int R = 2; H.impulse(us); const int fest = us[R]; ok("Finger zu, alle an", H.ist[nummer("Ring_g")] == 90 && anzahlAn() == 24); lauf(3500, f); H.impulse(us); ok("nach 2 s geben gebeugte Finger etwas nach", H.nachlass == NACHLASS && us[R] < fest - 20 && us[R] > fest - 120); ok("die Meldung bleibt bei der echten Stellung", H.ist[nummer("Ring_g")] == 90);
    lauf(58000, f); ok("nach einer Minute Ruhe: Signale aus", anzahlAn() == 0 && H.zustand == FOLGT); sag(q(2, {{"Ring_g", 850}, {"Ring_v", 900}})); lauf(1000); sag(q(2, {{"Ring_g", 850}, {"Ring_v", 900}})); lauf(600); ok("naechste Bewegung weckt sie wieder", anzahlAn() == 24 && H.ist[nummer("Ring_g")] == 85); }
  neu(3); sag("L"); sag(q(1, {{"dreh", 300}})); lauf(990); sag(q(2, {{"dreh", 300}})); lauf(1500); ok("Funk weg: haelt erst", H.zustand == VERLOREN && anzahlAn() == 24); lauf(9900); ok("und laesst nach 10 s los", anzahlAn() == 0);
  neu(3); sag("L"); sag(q(1, {{"dreh", 900}})); lauf(990); sag(q(2, {{"dreh", 900}})); lauf(400); H.setzePlatinen(1, jetzt); ok("eine Platine faellt aus: alles haelt an und laesst los", H.zustand == GESTOPPT && anzahlAn() == 0); H.setzePlatinen(3, jetzt); ok("kommt sie wieder, bleibt es dabei", H.zustand == GESTOPPT && H.platinen == 3);
  { int16_t z[ANZAHL] = {}; z[G] = 455; z[D] = 9999; neu(); H.merke(z); ok("nach dem Einschalten steht sie, wo sie stand", H.ist[G] == 45.5f && H.ist[D] == 90); }
  neu(); sag("L"); { bool voll = false; for (int i = 0; i < 65; i++) { sag(q(i, {{"dreh", i}})); voll |= H.zustand == VERLOREN; } ok("Flut: haelt an, statt Stellungen auszulassen", voll && !H.roh.n); }
  neu(); sag("L"); { sag(q(1, {{"Zeige_g", 900}, {"Zeige_v", 900}})); lauf(900); sag(q(2, {{"Zeige_g", 900}, {"Zeige_v", 900}, {"D_sw", 464}, {"D_ro", -689}, {"D_s", -200}, {"D_g", 10}, {"D_v", 592}})); lauf(900); H.meldung(b, sizeof b, 0); ok("Daumen quer durch die Hand: der Aufpasser haelt an", H.zustand == GESPERRT && strstr(b, "\"w\":\"D_")); std::cout << "        " << strstr(b, "\"w\"") << "\n"; const float a = H.ist[nummer("D_sw")]; ok("und zwar vor dem Anstossen", a < 46); sag("L"); sag(q(3, {{"Zeige_g", 900}, {"Zeige_v", 900}})); lauf(900); ok("zurueck geht immer", H.zustand == FOLGT && H.ist[nummer("D_sw")] == 0); }

  neu(3); sag("E 4 900"); lauf(50); H.impulse(us); ok("Einrichten: nur ein Motor hat ein Signal", anzahlAn() == 1 && us[3] == 1500 && H.zustand == RICHTET); sag("E 4 1800"); lauf(500); H.impulse(us); ok("er faehrt langsam", us[3] > 1900 && us[3] < 2000); lauf(490, "E 4 1800"); sag("E 4 1800"); lauf(600); H.impulse(us); ok("und kommt an", us[3] == 2400);
  sag("K 4 1520 1050 1 100 1700 0"); H.impulse(us); ok("neue Einstellung gilt sofort (umgekehrt, begrenzt)", us[3] == 1520 - 80 * 10.5 && H.kalNeu); H.kalText(b, sizeof b); ok("Einstellungen lassen sich abfragen", strstr(b, "[1500,1000,0,0,1800,0],[1520,1050,1,100,1700,0],[1500")); lauf(1100); ok("App weg: der Motor laesst sofort los", anzahlAn() == 0 && H.zustand == VERLOREN);
  sag("E 9 300"); ok("anderer Motor", anzahlAn() == 1); sag("F"); ok("Einrichten fertig", anzahlAn() == 0 && H.zustand == GESTOPPT); sag("L"); ok("danach geht es normal weiter", H.zustand == FOLGT);

  { neu(3); H.zustand = FOLGT; H.wach = 24; const int Zg = nummer("Zeige_g"), Zv = nummer("Zeige_v"); uint16_t vor[MOTOREN]; const auto nah = [](int a, int b) { return abs(a - b) <= 1; };
    H.impulse(vor); for (int m = 1; m <= MOTOREN; m++) sag("K " + std::to_string(m) + " 1500 1000 0 0 1800 100"); H.impulse(us); ok("Fester zugreifen: gestreckt bleibt alles gleich", !memcmp(us, vor, sizeof us));
    H.ist[Zg] = 90; H.ist[Zv] = 100; H.ist[D] = 45; for (Kal& k : H.kal) k.mehr = 0; H.impulse(vor); for (Kal& k : H.kal) k.mehr = 100; H.impulse(us); bool sonst = true; for (int i = 0; i < MOTOREN; i++) if (i != 1 && i != 3) sonst &= us[i] == vor[i];
    ok("gebeugt ziehen genau die zwei Motoren dieses Fingers 10 Grad weiter", nah(us[1] - vor[1], 100) && nah(us[3] - vor[3], 100) && sonst); 
    H.ist[Zg] = 45; H.ist[Zv] = 50; for (Kal& k : H.kal) k.mehr = 0; H.impulse(vor); for (Kal& k : H.kal) k.mehr = 100; H.impulse(us); ok("halb gebeugt hoechstens ein Viertel davon", us[1] > vor[1] && us[1] - vor[1] <= 25 && us[3] > vor[3] && us[3] - vor[3] <= 25); H.ist[Zv] = 100; H.ist[Zg] = 90; for (Kal& k : H.kal) k.mehr = 0; H.impulse(vor); for (Kal& k : H.kal) k.mehr = 100;
    H.ist[Zg] = 90; H.kal[1].bis = 1700; H.impulse(us); ok("aber nie ueber sein Ende", us[1] == 2300); H.kal[1].bis = 1800; H.kal[1].um = 1; H.impulse(us); ok("auch andersherum", nah(us[1], 3000 - vor[1] - 100)); bool oben = true; for (const Motor& m : MOTOR) if (BEWEGUNG[m.bew].beugt) oben &= BEWEGUNG[m.bew].von == 0 && m.spanne > 0 && m.mitnahme >= 0; ok("Beugen dreht bei allen in dieselbe Richtung", oben); }

  { HandLogik& h = H; neu(3); for (int i = 0; i < ANZAHL; i++) h.ist[i] = BEWEGUNG[i].von; h.nr = 4294967295u; h.zustand = GESPERRT; h.sperrPaar = 71; h.wach = 24; const int l = h.meldung(b, 300, -100); ok("laengste Meldung passt in 300 Zeichen", l > 0 && b[l - 1] == '}'); std::cout << "        " << b << "\n"; char klein[40]; ok("zu kleiner Platz wird gemeldet", h.meldung(klein, sizeof klein, 0) == -1); for (Kal& k : h.kal) k = {2000, 1400, 1, 1000, 1800, 200}; ok("laengste Einstellungen passen in 700 Zeichen", h.kalText(b, 700) > 0); }
  ok("WLAN mit Leerzeichen und Umlaut", zerlegeWlan("W\tMein Zuhause \xc3\xbc\tgeheim 123", n, p) && !strcmp(n, "Mein Zuhause \xc3\xbc") && !strcmp(p, "geheim 123"));
  ok("offenes WLAN", zerlegeWlan("W\tCafe\t", n, p) && !*p);
  ok("falsche WLAN-Angaben", !zerlegeWlan("W\t\tgeheim123", n, p) && !zerlegeWlan("W\tA\tkurz", n, p) && !zerlegeWlan("W\tA", n, p) && !zerlegeWlan(("W\t" + std::string(33, 'a') + "\tgeheim123").c_str(), n, p) && !zerlegeWlan(("W\tA\t" + std::string(64, 'a')).c_str(), n, p));
  jsonText(b, sizeof b, "a\"b\\c\n"); ok("Sonderzeichen im WLAN-Namen", !strcmp(b, "\"a\\\"b\\\\c\\u000a\""));
  ok("nur die eigene App darf steuern", herkunftErlaubt("https://maxziderkopf.github.io") && herkunftErlaubt("http://localhost:3000") && !herkunftErlaubt("https://maxziderkopf.github.io.boese.de") && !herkunftErlaubt("http://localhost.boese.de") && !herkunftErlaubt("null") && !herkunftErlaubt(""));
  std::cout << (fehler ? std::to_string(fehler) + " FEHLER" : std::string("ALLES OK")) << "\n"; return fehler;
}
