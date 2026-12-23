// Prueft roboterhand/logik.h auf dem PC. Ohne Angabe: Pruefungen. Mit "bruecke": spielt den ESP32 fuer test_funk.mjs (Zeile "<ms> <Nachricht>", T = Takt, M = Meldung, + / - = verbunden / getrennt).
#include "roboterhand/logik.h"
#include <cmath>
#include <iostream>
#include <string>
static int fehler = 0; static void ok(const char* n, bool g) { std::cout << (g ? "ok      " : "FEHLER  ") << n << "\n"; fehler += !g; }
static std::string q(int nr, int w) { std::string s = "Q " + std::to_string(nr); for (int i = 0; i < ANZAHL; i++) s += " " + std::to_string(w); return s; }
static int bruecke() {
  HandLogik h; std::string z; uint32_t vor = 0; char b[260];
  while (std::getline(std::cin, z)) {
    const size_t l = z.find(' '); const uint32_t t = std::stoul(z.substr(0, l)); const std::string m = z.substr(l + 1);
    if (m == "T") { h.schritt((t - vor) / 1000.0f, t); vor = t; } else if (m == "+") h.verbunden(t); else if (m == "-") h.getrennt();
    else if (m == "M") { h.meldung(b, sizeof b, -55); std::cout << b << std::endl; } else if (!h.nimm(m.c_str(), t)) std::cerr << "unverstanden: " << m << std::endl;
  }
  return 0;
}
int main(int c, char**) {
  if (c > 1) return bruecke();
  char b[260], n[33], p[64]; const int G = 4, S = 6;        // Zeige_g 0..90, Zeige_s -3..15
  { HandLogik h; h.verbunden(0); h.nimm(q(1, 500).c_str(), 10); h.schritt(0.1f, 20); ok("vor dem Los bewegt sich nichts", h.ist[G] == 0 && h.zustand == WARTET); }
  { HandLogik h; h.verbunden(0); h.nimm("L", 5); h.nimm(q(7, 5000).c_str(), 10); for (int i = 0; i < 100; i++) h.schritt(0.01f, 10 + i * 10);
    ok("Grenzen: 500 Grad gewuenscht, 90 und 15 bekommen", h.ist[G] == 90 && h.ist[S] == 15 && h.nr == 7); }
  { HandLogik h; h.verbunden(0); h.nimm("L", 0); h.nimm(q(1, 900).c_str(), 0); h.schritt(0.05f, 50); ok("nie schneller als erlaubt", std::fabs(h.ist[G] - BEWEGUNG[G].tempo * 0.05f) < 0.01f);
    h.schritt(5.0f, 60); ok("auch nicht nach einer Pause im Takt", h.ist[G] <= BEWEGUNG[G].tempo * 0.151f);
    h.nimm("S", 70); const float a = h.ist[G]; h.nimm(q(2, 0).c_str(), 80); h.schritt(0.1f, 90); ok("Stopp haelt sofort, neue Stellungen prallen ab", h.ist[G] == a && h.zustand == GESTOPPT);
    h.nimm("L", 100); h.schritt(0.1f, 110); ok("Los allein bewegt nichts", h.ist[G] == a); h.nimm(q(3, 0).c_str(), 120); h.schritt(0.1f, 130); ok("danach folgt sie wieder", h.ist[G] < a); }
  { HandLogik h; h.verbunden(0); h.nimm("L", 0); h.nimm(q(1, 900).c_str(), 0); h.schritt(0.01f, 1000); ok("1,0 s Stille ist noch gut", h.zustand == FOLGT); h.schritt(0.01f, 1001); const float a = h.ist[G]; h.schritt(0.1f, 1200); ok("danach haelt sie an", h.zustand == VERLOREN && h.ist[G] == a);
    h.nimm(q(2, 900).c_str(), 1300); h.schritt(0.1f, 1310); ok("und wartet auf ein neues Los", h.ist[G] == a); }
  { HandLogik h; h.verbunden(4294967000u); h.nimm("L", 4294967000u); h.nimm(q(1, 100).c_str(), 4294967200u); h.schritt(0.01f, 100); ok("Ueberlauf der Uhr nach 49 Tagen", h.zustand == FOLGT); }
  { HandLogik h; h.verbunden(0); h.nimm("L", 0); bool alle = true; for (const std::string& s : {std::string("Q"), std::string("Q "), std::string("Q 1"), std::string("Q x 1 2"), q(1, 5) + " 9", q(1, 5) + "x", std::string("Hallo"), std::string(""), std::string("Q 1 nan nan"), q(1, 5).substr(0, 20)}) alle &= !h.nimm(s.c_str(), 10);
    h.schritt(0.1f, 20); ok("Unsinn wird abgelehnt und bewegt nichts", alle && h.ist[G] == 0); }
  { HandLogik h; for (int i = 0; i < ANZAHL; i++) h.ist[i] = BEWEGUNG[i].von; h.nr = 4294967295u; const int l = h.meldung(b, sizeof b, -100); ok("laengste Meldung passt", l > 0 && b[l - 1] == '}'); std::cout << "        " << b << "\n"; char klein[40]; ok("zu kleiner Platz wird gemeldet", h.meldung(klein, sizeof klein, 0) == -1); }
  ok("WLAN mit Leerzeichen und Umlaut", zerlegeWlan("W\tMein Zuhause \xc3\xbc\tgeheim 123", n, p) && !strcmp(n, "Mein Zuhause \xc3\xbc") && !strcmp(p, "geheim 123"));
  ok("offenes WLAN", zerlegeWlan("W\tCafe\t", n, p) && !*p);
  ok("falsche WLAN-Angaben", !zerlegeWlan("W\t\tgeheim123", n, p) && !zerlegeWlan("W\tA\tkurz", n, p) && !zerlegeWlan("W\tA", n, p) && !zerlegeWlan(("W\t" + std::string(33, 'a') + "\tgeheim123").c_str(), n, p) && !zerlegeWlan(("W\tA\t" + std::string(64, 'a')).c_str(), n, p));
  jsonText(b, sizeof b, "a\"b\\c\n"); ok("Sonderzeichen im WLAN-Namen", !strcmp(b, "\"a\\\"b\\\\c\\u000a\""));
  ok("nur die eigene App darf steuern", herkunftErlaubt("https://maxziderkopf.github.io") && herkunftErlaubt("http://localhost:3000") && !herkunftErlaubt("https://maxziderkopf.github.io.boese.de") && !herkunftErlaubt("http://localhost.boese.de") && !herkunftErlaubt("null") && !herkunftErlaubt(""));
  std::cout << (fehler ? std::to_string(fehler) + " FEHLER" : std::string("ALLES OK")) << "\n"; return fehler;
}
