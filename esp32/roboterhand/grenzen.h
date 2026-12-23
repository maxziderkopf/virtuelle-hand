// Erzeugt von esp32/grenzen.mjs aus web/hand_daten.json. Nicht von Hand aendern.
#pragma once
struct Bewegung { const char* id; float von, bis, tempo; };   // tempo: Grad (oder %) je Sekunde, etwas schneller als die App
static const int ANZAHL = 21;
static const Bewegung BEWEGUNG[ANZAHL] = {
  {"dreh", -90.0f, 90.0f, 390.0f},
  {"hgb", -60.0f, 60.0f, 260.0f},
  {"hgs", -25.0f, 25.0f, 273.11f},
  {"wo", 0.0f, 20.0f, 261.74f},
  {"Zeige_g", 0.0f, 90.0f, 412.46f},
  {"Zeige_v", 0.0f, 100.0f, 272.35f},
  {"Zeige_s", -3.0f, 15.0f, 464.9f},
  {"Mittel_g", 0.0f, 90.0f, 390.87f},
  {"Mittel_v", 0.0f, 100.0f, 268.23f},
  {"Mittel_s", -10.0f, 10.0f, 433.33f},
  {"Ring_g", 0.0f, 90.0f, 437.11f},
  {"Ring_v", 0.0f, 100.0f, 286.34f},
  {"Ring_s", -12.0f, 3.0f, 487.5f},
  {"Klein_g", 0.0f, 90.0f, 479.51f},
  {"Klein_v", 0.0f, 100.0f, 318.89f},
  {"Klein_s", -20.0f, 3.0f, 509.66f},
  {"D_sw", -20.0f, 50.0f, 367.92f},
  {"D_ro", -78.0f, 78.0f, 443.12f},
  {"D_s", -20.0f, 20.0f, 398.98f},
  {"D_g", 0.0f, 60.0f, 391.3f},
  {"D_v", 0.0f, 80.0f, 392.95f},
};
