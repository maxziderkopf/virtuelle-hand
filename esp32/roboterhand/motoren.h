// Die zwei PCA9685-Platinen (A = 0x40: Motor 01-12, B = 0x41: Motor 13-24, jeweils Kanal 1-12, Kanal 0 bleibt frei).
// Register und Reihenfolge beim Einstellen nach https://github.com/adafruit/Adafruit-PWM-Servo-Driver-Library/blob/master/Adafruit_PWMServoDriver.cpp
#pragma once
#include <Wire.h>
#define DATEN 33                         // SDA
#define TAKTGEBER 32                     // SCL
#define AUS_DRAHT 13                     // OE beider Platinen: HIGH = alle Motoren ohne Signal

struct Motoren {
  static const uint8_t MODE1 = 0x00, KANAL0 = 0x06, PRESCALE = 0xFE, SCHLAF = 0x10, WEITER = 0x20, NEUSTART = 0x80, TEILER = 121;      // 25 MHz / 4096 / 122 = 50 Impulse je Sekunde
  int da = 0; uint16_t alt[MOTOREN] = {}; uint32_t gesucht = 0;

  static bool schreib(uint8_t adr, uint8_t reg, uint8_t w) { Wire.beginTransmission(adr); Wire.write(reg); Wire.write(w); return Wire.endTransmission() == 0; }
  static bool stellEin(uint8_t adr) {
    if (!schreib(adr, MODE1, SCHLAF) || !schreib(adr, PRESCALE, TEILER) || !schreib(adr, MODE1, WEITER)) return false;
    delay(5); return schreib(adr, MODE1, NEUSTART | WEITER);
  }
  void anfang() { pinMode(AUS_DRAHT, OUTPUT); digitalWrite(AUS_DRAHT, HIGH); Wire.begin(DATEN, TAKTGEBER, 400000); Wire.setTimeOut(20); }
  /** Fehlende Platinen suchen. Nur, wenn gerade kein Motor ein Signal hat. */
  void suche(uint32_t t) {
    if (da == 3 || (gesucht && t - gesucht < 2000)) return;
    gesucht = t ? t : 1;
    for (int p = 0; p < 2; p++) if (!(da & 1 << p)) { Wire.beginTransmission(0x40 + p); if (Wire.endTransmission() != 0 || !stellEin(0x40 + p)) continue; for (int i = 0; i < 12; i++) alt[p * 12 + i] = 1; if (platine(p, nullptr)) da |= 1 << p; }
  }
  /** Zwoelf Kanaele auf einmal. Die Impulse starten versetzt, damit nicht alle Motoren im selben Augenblick Strom ziehen. */
  bool platine(int p, const uint16_t* us) {
    uint16_t* a = alt + p * 12; bool neu = false; for (int i = 0; i < 12; i++) neu |= a[i] != (us ? us[i] : 0);
    if (!neu) return true;
    Wire.beginTransmission(0x40 + p); Wire.write(KANAL0 + 4);
    for (int i = 0; i < 12; i++) {
      const uint16_t u = us ? us[i] : 0, an = u ? i * 320 : 0, aus = u ? an + (uint32_t)u * 25 / 122 : 4096;                         // 4096 = ganz aus
      Wire.write(an & 255); Wire.write(an >> 8); Wire.write(aus & 255); Wire.write(aus >> 8);
    }
    if (Wire.endTransmission() != 0) return false;
    for (int i = 0; i < 12; i++) a[i] = us ? us[i] : 0;
    return true;
  }
  /** Impulse hinschicken. Antwortet eine Platine nicht mehr, sind sofort alle Motoren aus. */
  void stelle(const uint16_t* us) {
    bool an = false; for (int i = 0; i < MOTOREN; i++) an |= us[i] > 0;
    if (!an) digitalWrite(AUS_DRAHT, HIGH);
    for (int p = 0; p < 2; p++) if (da & 1 << p && !platine(p, us + p * 12)) { da &= ~(1 << p); digitalWrite(AUS_DRAHT, HIGH); return; }
    if (an) digitalWrite(AUS_DRAHT, LOW);
  }
};

// Der Strom-Messer INA260 (Loetbruecke A1 zu = Adresse 0x44) sitzt im Plus-Draht aller Motoren. Register nach dem Datenblatt: https://www.ti.com/lit/ds/symlink/ina260.pdf
struct StromMesser {
  static const uint8_t ADRESSE = 0x44, EINSTELLUNG = 0x00, STROM = 0x01, SPANNUNG = 0x02, HERSTELLER = 0xFE;
  static const uint16_t MITTELN = 0x6427;                      // Mittel aus 16 Messungen, Strom 1,1 ms und Spannung 0,14 ms lang: alle 19,84 ms ein neuer Wert
  Messung m; bool da = false, strom = false; int pech = 0; uint32_t gesucht = 0;

  static bool lies(uint8_t reg, uint16_t& w) {
    Wire.beginTransmission(ADRESSE); Wire.write(reg); if (Wire.endTransmission(false) != 0 || Wire.requestFrom(ADRESSE, (uint8_t)2) != 2) return false;
    w = Wire.read() << 8; w |= Wire.read(); return true;
  }
  static bool stellEin() { Wire.beginTransmission(ADRESSE); Wire.write(EINSTELLUNG); Wire.write(MITTELN >> 8); Wire.write(MITTELN & 255); return Wire.endTransmission() == 0; }
  /** Alle 10 ms: abwechselnd Spannung und Strom. Fehlt er, wird er alle 2 s gesucht, und die Hand laeuft ohne Klemm-Schutz weiter. */
  const Messung& miss(uint32_t t) {
    uint16_t w; m.neu = false;
    if (!da) {
      if (gesucht && t - gesucht < 2000) return m;
      gesucht = t ? t : 1; if (lies(HERSTELLER, w) && w == 0x5449 && stellEin()) { da = true; strom = false; pech = 0; gesucht = t; }
      return m;
    }
    if (!m.da && t - gesucht < 50) return m;                   // der erste Wert ist noch nicht fertig
    if (!lies(strom ? STROM : SPANNUNG, w)) { if (++pech >= 3) { da = false; m = Messung(); gesucht = t; } return m; }
    pech = 0;
    if (strom) { m.ampere = fabsf((int16_t)w * 0.00125f); m.neu = m.da = true; } else m.volt = w * 0.00125f;                 // andersherum eingebaut ist der Strom negativ, das macht nichts
    strom = !strom; return m;
  }
};
