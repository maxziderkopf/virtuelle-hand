// Roboterhand: verbindet die App "Virtuelle Hand" ueber WLAN mit dem ESP32.
// Stand: noch OHNE Motoren. Der ESP32 rechnet mit und meldet zurueck, wohin er die Hand bewegen wuerde.
//
// Arduino IDE: Board "ESP32 Wrover Module" (Freenove ESP32-WROVER) oder "ESP32 Dev Module", dann Hochladen.
// Danach macht der ESP32 ein eigenes WLAN auf. Name und Passwort stehen hier:
#define WLAN_NAME     "Roboterhand"
#define WLAN_PASSWORT "roboterhand"      // mindestens 8 Zeichen; gern aendern, dieses hier ist oeffentlich bekannt
#define LAMPE 2                          // blinkt: wartet auf die App, leuchtet: verbunden

// WebSocket-Aufbau nach https://github.com/espressif/esp-idf/tree/v5.5/examples/protocols/http_server/ws_echo_server
#include <WiFi.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <esp_http_server.h>
#include <mutex>
#include "logik.h"
static_assert(sizeof(WLAN_PASSWORT) > 8, "Das WLAN-Passwort braucht mindestens 8 Zeichen");

static HandLogik hand;
static std::mutex sperre;                // hand und die Wuensche unten werden von zwei Aufgaben benutzt
static httpd_handle_t server = nullptr;
static volatile int kunde = -1;          // Verbindung der App, -1 = keine
static Preferences speicher;
static char heimName[33] = "", heimPass[64] = "", neuName[33] = "", neuPass[64] = "";
static volatile bool willSuchen = false, willHeim = false, willVergessen = false;

// ------------------------------------------------------------------ Senden (immer in der Aufgabe des Servers)
struct Post { int fd; size_t n; char text[1]; };
static void sendeJetzt(void* a) {
  Post* p = (Post*)a;
  if (httpd_ws_get_fd_info(server, p->fd) == HTTPD_WS_CLIENT_WEBSOCKET) {
    httpd_ws_frame_t f = {}; f.final = true; f.type = HTTPD_WS_TYPE_TEXT; f.payload = (uint8_t*)p->text; f.len = p->n;
    if (httpd_ws_send_frame_async(server, p->fd, &f) != ESP_OK) httpd_sess_trigger_close(server, p->fd);
  }
  free(p);
}
static void sende(const char* s) {
  const int fd = kunde; if (fd < 0) return;
  const size_t n = strlen(s); Post* p = (Post*)malloc(sizeof(Post) + n); if (!p) return;
  p->fd = fd; p->n = n; memcpy(p->text, s, n + 1);
  if (httpd_queue_work(server, sendeJetzt, p) != ESP_OK) free(p);
}

static void vorstellung(char* b, size_t gross) {
  char n[80] = "\"\""; String ip;
  if (WiFi.status() == WL_CONNECTED) { jsonText(n, sizeof n, WiFi.SSID().c_str()); ip = WiFi.localIP().toString(); }
  snprintf(b, gross, "{\"geraet\":\"roboterhand\",\"fassung\":1,\"anzahl\":%d,\"motoren\":0,\"heim\":%s,\"ip\":\"%s\"}", ANZAHL, n, ip.c_str());
}

// ------------------------------------------------------------------ Server
static bool darf(httpd_req_t* r, char* o, size_t gross) { return httpd_req_get_hdr_value_str(r, "Origin", o, gross) == ESP_OK && herkunftErlaubt(o); }

static esp_err_t seiteInfo(httpd_req_t* r) {
  static char o[80], b[220];                                  // der Server arbeitet eine Anfrage nach der anderen ab
  if (darf(r, o, sizeof o)) httpd_resp_set_hdr(r, "Access-Control-Allow-Origin", o);
  httpd_resp_set_hdr(r, "Cache-Control", "no-store"); httpd_resp_set_type(r, "application/json");
  vorstellung(b, sizeof b); return httpd_resp_sendstr(r, b);
}
static esp_err_t seiteStart(httpd_req_t* r) {
  httpd_resp_set_type(r, "text/html; charset=utf-8");
  return httpd_resp_sendstr(r, "<!DOCTYPE html><meta name=viewport content='width=device-width'><title>Roboterhand</title><body style='font:18px sans-serif;margin:32px'>"
    "<h1>Die Roboterhand ist da.</h1><p>Steuern kannst du sie mit der App &bdquo;Virtuelle Hand&ldquo;.</p>");
}
static esp_err_t kanal(httpd_req_t* r) {
  const int fd = httpd_req_to_sockfd(r);
  if (r->method == HTTP_GET) {                                // Handschlag ist fertig, neue Verbindung
    char o[80]; if (!darf(r, o, sizeof o)) return ESP_FAIL;
    const int alt = kunde; kunde = fd;
    { std::lock_guard<std::mutex> g(sperre); hand.verbunden(millis()); }
    if (alt >= 0 && alt != fd) httpd_sess_trigger_close(server, alt);         // es steuert immer nur einer: der Neueste
    char b[220]; vorstellung(b, sizeof b); sende(b);
    return ESP_OK;
  }
  httpd_ws_frame_t f = {}; esp_err_t e = httpd_ws_recv_frame(r, &f, 0); if (e != ESP_OK) return e;
  static char text[400]; if (f.len >= sizeof text) return ESP_FAIL;
  if (f.len) { f.payload = (uint8_t*)text; e = httpd_ws_recv_frame(r, &f, f.len); if (e != ESP_OK) return e; }
  text[f.len] = 0;
  if (fd != kunde || f.type != HTTPD_WS_TYPE_TEXT) return ESP_OK;
  std::lock_guard<std::mutex> g(sperre);
  if (!strcmp(text, "N")) willSuchen = true;
  else if (!strcmp(text, "V")) willVergessen = true;
  else if (text[0] == 'W') { if (zerlegeWlan(text, neuName, neuPass)) willHeim = true; }
  else hand.nimm(text, millis());
  return ESP_OK;
}
static void zu(httpd_handle_t, int fd) {
  if (fd == kunde) { kunde = -1; std::lock_guard<std::mutex> g(sperre); hand.getrennt(); }
  close(fd);
}
static void starteServer() {
  httpd_config_t c = HTTPD_DEFAULT_CONFIG(); c.lru_purge_enable = true; c.max_open_sockets = 5; c.stack_size = 8192; c.send_wait_timeout = 1; c.close_fn = zu;
  if (httpd_start(&server, &c) != ESP_OK) { Serial.println("Der Server startet nicht."); return; }
  httpd_uri_t s = {}; s.method = HTTP_GET;
  s.uri = "/"; s.handler = seiteStart; httpd_register_uri_handler(server, &s);
  s.uri = "/info"; s.handler = seiteInfo; httpd_register_uri_handler(server, &s);
  s.uri = "/ws"; s.handler = kanal; s.is_websocket = true; httpd_register_uri_handler(server, &s);
}

// ------------------------------------------------------------------ WLAN
static bool eigenesAn = false; static uint32_t heimSeit = 0, versuchSeit = 0, naechster = 0; static bool probe = false; static uint32_t suchtSeit = 0;
static void eigenesWlan(bool an) {
  if (an == eigenesAn) return;
  eigenesAn = an; if (an) WiFi.softAP(WLAN_NAME, WLAN_PASSWORT); else WiFi.softAPdisconnect(true);
  Serial.println(an ? "Eigenes WLAN ist an: " WLAN_NAME ", Adresse 192.168.4.1" : "Eigenes WLAN ist aus.");
}
static void insHeim(const char* n, const char* p, uint32_t t) { WiFi.disconnect(); WiFi.begin(n, *p ? p : nullptr); versuchSeit = t ? t : 1; }

static void wlanPflege(uint32_t t) {
  if (willVergessen) {
    willVergessen = false; heimName[0] = heimPass[0] = 0; speicher.remove("name"); speicher.remove("pass"); eigenesWlan(true); WiFi.disconnect(); versuchSeit = heimSeit = 0; sende("{\"wlan\":\"vergessen\"}");
  }
  if (willHeim) { { std::lock_guard<std::mutex> g(sperre); willHeim = false; } probe = true; heimSeit = 0; insHeim(neuName, neuPass, t); sende("{\"wlan\":\"versucht\"}"); }
  if (willSuchen) { willSuchen = false; if (!versuchSeit && WiFi.scanComplete() != WIFI_SCAN_RUNNING) WiFi.scanNetworks(true); suchtSeit = t ? t : 1; }
  const int gefunden = WiFi.scanComplete();
  if (gefunden >= 0) {
    static char b[900]; size_t n = snprintf(b, sizeof b, "{\"netze\":[");
    for (int i = 0, k = 0; i < gefunden && n + 90 < sizeof b; i++) { if (!WiFi.SSID(i).length()) continue; if (k++) b[n++] = ','; n += jsonText(b + n, sizeof b - n - 4, WiFi.SSID(i).c_str()); }
    snprintf(b + n, sizeof b - n, "]}"); WiFi.scanDelete(); if (suchtSeit) sende(b); suchtSeit = 0;
  } else if (suchtSeit && t - suchtSeit > 12000) { suchtSeit = 0; sende("{\"netze\":[]}"); }
  const bool drin = WiFi.status() == WL_CONNECTED;
  if (versuchSeit && drin) {
    versuchSeit = 0; heimSeit = t ? t : 1;
    if (probe) { probe = false; strcpy(heimName, neuName); strcpy(heimPass, neuPass); speicher.putString("name", heimName); speicher.putString("pass", heimPass); }
    Serial.printf("Im Heim-WLAN: %s, Adresse %s oder roboterhand.local\n", heimName, WiFi.localIP().toString().c_str());
    char b[220]; vorstellung(b, sizeof b); sende(b);
  } else if (versuchSeit && t - versuchSeit > 15000) {
    versuchSeit = 0; naechster = t + 60000; WiFi.disconnect(); eigenesWlan(true);
    if (probe) { probe = false; sende("{\"wlan\":\"fehler\"}"); }
  } else if (heimSeit && !drin) { heimSeit = 0; naechster = t; }                                    // Heim-WLAN ist weg
  if (!drin && !versuchSeit && heimName[0] && (int32_t)(t - naechster) >= 0 && kunde < 0 && WiFi.softAPgetStationNum() == 0) insHeim(heimName, heimPass, t);
  if (heimSeit && t - heimSeit > 120000 && WiFi.softAPgetStationNum() == 0) eigenesWlan(false);      // im Heim-WLAN braucht es das eigene nicht mehr
}

// ------------------------------------------------------------------ Start und Takt
void setup() {
  Serial.begin(115200); pinMode(LAMPE, OUTPUT);
  speicher.begin("hand"); speicher.getString("name", heimName, sizeof heimName); speicher.getString("pass", heimPass, sizeof heimPass);
  WiFi.persistent(false); WiFi.setAutoReconnect(false); WiFi.setHostname("roboterhand"); WiFi.mode(WIFI_AP_STA); WiFi.setSleep(false);
  eigenesWlan(true);
  if (MDNS.begin("roboterhand")) MDNS.addService("http", "tcp", 80);
  starteServer();
}
void loop() {
  static uint32_t vorher = millis(), gemeldet = 0; const uint32_t t = millis();
  char b[260]; int n = 0;
  {
    std::lock_guard<std::mutex> g(sperre); hand.schritt((t - vorher) / 1000.0f, t); vorher = t;
    if (kunde >= 0 && t - gemeldet >= 100) { gemeldet = t; n = hand.meldung(b, sizeof b, WiFi.status() == WL_CONNECTED ? WiFi.RSSI() : 0); }
  }
  if (n > 0) sende(b);
  wlanPflege(t);
  digitalWrite(LAMPE, kunde >= 0 || t % 1000 < 120);
  delay(5);
}
