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
