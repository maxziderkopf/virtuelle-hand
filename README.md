# Virtuelle Hand

Eine steuerbare 3D-Roboterhand im Browser. Sie zeigt eine Hand aus dem 3D-Drucker mit 24 kleinen Motoren, bevor sie gebaut ist.

- **Gesten**: Faust, Peace, OK, Daumen hoch, Zahlen und kleine Abläufe
- **Greifen**: Ball, Flasche, Becher, Stift, Ei oder Apfel antippen, dann greift die Hand zu und hält fest
- **Regler**: jedes Gelenk einzeln
- **Kamera**: Die Roboterhand macht deine eigene Hand nach.
- **Sprache**: zum Beispiel „Faust“, „Zeigefinger beugen“ oder „Nimm den Ball“
- **Motoren**: zeigt, welcher Motor gerade was tut
- **Echte Hand**: verbindet sich über WLAN mit einem ESP32
- **Bauen**: 3D-Anleitung in 91 Schritten, mit jedem Teil, jeder Schraube und dem passenden Werkzeug
- **Reparieren**: Motor antippen, dann zeigt die App in 3D, wie man ihn tauscht, ein Seil ersetzt oder nachspannt

Ein Aufpasser verhindert, dass Finger und Daumen zusammenstoßen.

## Als App auf dem Handy

https://maxziderkopf.github.io/virtuelle-hand/ in Chrome öffnen und auf „Installieren“ tippen. Kommt der Knopf nicht: drei Punkte oben rechts, „Zum Startbildschirm hinzufügen“, „Installieren“.
Danach läuft die App auch ohne Internet, sogar mit Kamera. Nur die Sprache braucht Internet.

## Echte Hand über WLAN

1. In der Arduino IDE `esp32/roboterhand/roboterhand.ino` öffnen und das Board „ESP32 Wrover Module“ (oder „ESP32 Dev Module“) wählen. Unter Werkzeuge, „Partition Scheme“ die Einstellung „Huge APP“ nehmen, sonst reicht der Platz nicht. Dann hochladen. Es braucht keine Zusatz-Bibliotheken, nur das ESP32-Paket von Espressif (geprüft mit 3.3.10).
2. Der ESP32 macht das WLAN „Roboterhand“ auf (Passwort „roboterhand“, oben im Programm änderbar; weil es hier steht, kennt es jeder).
3. Handy in dieses WLAN, in der App auf „Hand verbinden“, „Verbinden“ und den Zugriff auf das lokale Netzwerk erlauben.
4. Wer mag, meldet die Hand dort auch im Heim-WLAN an. Das Passwort geht nur an den ESP32 und liegt dort unverschlüsselt im Speicher.

**Stand:** Der ESP32 steuert 24 Motoren über zwei PCA9685-Platinen. Geprüft ist das bisher nur am PC mit einem nachgebauten ESP32, noch nicht mit echten Motoren. Ohne Platinen rechnet er nur mit.

### Motoren

| ESP32 | Platinen |
|---|---|
| GPIO 33 | SDA (Daten) |
| GPIO 32 | SCL (Takt) |
| GPIO 13 | OE (schaltet alle Signale aus) |
| 3,3 V und GND | VCC und GND |

Platine A (Adresse 0x40) hat Motor 1–12 an Kanal 1–12, Platine B (0x41, Lötbrücke A0 zu) Motor 13–24. Kanal 0 bleibt frei. Die Motoren bekommen ihren eigenen Strom.
An denselben vier Drähten hängt der Strom-Messer INA260 (0x44, Lötbrücke A1 zu). Er sitzt in der Plus-Leitung aller Motoren.

In der App stellt man unter „Motoren“, „Motoren einrichten“ jeden Motor einmal ein: Mitte, Weg, Enden und Richtung. Bei den Motoren, die einen Finger beugen, geht auch „Fester zugreifen“. Der ESP32 merkt sich das.

### Greifen mit der echten Hand

1. Ein Ding antippen: Die Hand macht auf und wartet.
2. Das Ding hineinhalten wie im Bild und auf „Zugreifen“ tippen. Drehen und Handgelenk gehen auch, während sie hält.
3. „Loslassen“ tippen. Nach 45 Sekunden warnt die App, nach 55 lässt die Hand von selbst los, weil die Motoren eine Pause brauchen.

Bei „Stopp“ gehen die Motoren aus, dann hält nichts mehr fest. Die Griffe sind gerechnet, noch nicht mit einer echten Hand gemessen. Wie sie entstehen, steht in [griffe/LIESMICH.md](griffe/LIESMICH.md).

### Klemm-Schutz

Ein SG90 meldet nicht, ob er festsitzt. Der Strom aller Motoren verrät es:

1. Steht die Hand 0,3 Sekunden still und zieht trotzdem zu viel Strom, bekommen die Motoren nacheinander kurz kein Signal. Bei wem der Strom fällt, der ist verdächtig.
2. Der Verdächtige gibt 10° nach. Zieht er immer noch, klemmt er, und seine Bewegung fährt den Weg zurück, den sie gekommen ist.
3. Die App sagt, welcher Finger es war, und wartet auf „Weiter“.

Beim Greifen ist Drücken gewollt, dann schaut er weg. Über 8 A gehen nach 0,3 Sekunden alle Signale aus. Ist der Kippschalter aus, sagt die App das auch. Ohne Strom-Messer läuft die Hand wie bisher, nur ohne diesen Schutz.
Die Grenzwerte stehen oben in `klemmschutz.h`. Sie kommen aus einer Rechnung mit zufällig gestreuten Motoren, noch nicht aus einer Messung.

Das geht mit Chrome ab Fassung 142 auf Android und am PC. Firefox und Safari (auch jeder Browser auf dem iPhone) lassen eine `https`-Seite nicht an Geräte im WLAN.
Grundlage: [Local Network Access in Chrome](https://developer.chrome.com/blog/local-network-access).

Was der ESP32 von sich aus tut: Er kennt die Grenzen jeder Bewegung und begrenzt Tempo und Strom. Jede Stellung prüft er mit den echten Körperformen, bevor er sie anfährt, und hält an, wenn etwas zusammenstoßen würde. Er fährt den Weg der App Punkt für Punkt nach, auch wenn der Funk kurz stockt. Bei Stopp hält er sofort an, ebenso, wenn die App länger als 1 Sekunde schweigt. Nach einer Unterbrechung übernimmt die App erst die Stellung der echten Hand, damit nichts springt. Klemmt ein Finger, lässt er ihn los. Er nimmt nur Befehle von dieser Seite an.

## Starten

Die Seite braucht keinen Bauschritt. Auf dem PC im Ordner `web`:

```
python -m http.server 3000
```

Dann `http://localhost:3000` öffnen. Die Kamera geht nur auf `localhost` oder auf einer `https`-Seite.
Beim ersten Kamera-Start werden etwa 22 MB geladen.

## Datenschutz

Das Kamerabild wird nur auf dem eigenen Gerät ausgewertet und nirgends hingeschickt.
Die Hand-Erkennung würde Nutzungszahlen an Google melden. `web/app.js` sperrt das.
Die Schrift kommt von Google Fonts. Für die Sprache nutzt der Browser seinen eigenen Dienst, bei Chrome läuft er über Google.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `web/kern.js` | Rechenkern: Gelenke, Bewegungen, Aufpasser, Daumen-Wege |
| `web/kamera.js` | Übersetzt 21 Hand-Punkte in Bewegungen |
| `web/bild.js`, `web/app.js` | 3D-Bild und Bedienung |
| `web/griffe.js`, `web/dinge.js` | die sechs Griffe und die 3D-Formen der Dinge |
| `griffe/` | rechnet die Griffe aus und prüft, ob sie halten |
| `web/hand_daten.json`, `web/hand_netze.bin` | Form und Maße, erzeugt von `bau_daten.py` aus der Konstruktion (die liegt nicht in diesem Repository) |
| `web/bauen.html`, `web/bauen.js` | Bauanleitung in 3D |
| `web/kabel.js` | Kabelplan in 3D: 51 Einträge (Strom, Daten, Motoren), jedes Kabel von wo nach wo. Öffnen: Bauen → Übersicht → Kabelplan, oder `web/bauen.html?kabel=m05` |
| `web/reparatur.js` | Reparatur-Hilfe in 3D: 24 Motoren, 44 Seile, 22-mal Nachspannen. Öffnen: Motoren → Motor antippen → „reparieren“, oder `web/bauen.html?reparatur=15` |
| `web/bau_daten.json`, `web/bau_netze.bin` | Schritte, Teile und Schrauben dafür (vereinfachte Formen, keine Druckdateien), erzeugt in `zusammenbau/` |
| `web/mp/` | Hand-Erkennung MediaPipe |
| `web/funk.js` | Verbindung zum ESP32 |
| `alles_neu.py` | Bringt nach einer Änderung an der Konstruktion die ganze App auf den neuesten Stand und prüft sie: `python -X utf8 alles_neu.py` |
| `web/sw.js`, `web/manifest.webmanifest` | macht die Seite zur App. Bei jeder Änderung `FASSUNG` in `sw.js` und `app.js` hochzählen |
| `esp32/roboterhand/` | Programm für den ESP32: `logik.h` (Bewegung und Schutz), `waechter.h` (Aufpasser), `klemmschutz.h` (Klemm-Schutz), `motoren.h` (Platinen und Strom-Messer). `handdaten.h` kommt aus `node esp32/daten.mjs` |

## Tests

```
node test_kern.mjs faust
node test_wechsel.mjs 0
node test_kamera.mjs
node test_greifen.mjs
```

`esp32/test_logik.cpp` prüft die Rechenlogik des ESP32 auf dem PC (mit g++ übersetzen). `test_esp.mjs` vergleicht sie mit der App und lässt sie alle Gesten, Griffe, abgebrochene Befehle und Kamera-Bewegungen nachfahren. `test_funk.mjs` spielt App und nachgebauten ESP32 zusammen durch.
`esp32/test_klemmen.cpp` und `test_klemmen.py` lassen 320 zufällige Hände (`strom_welt.h`) alle Gesten fahren und halten dabei Finger fest. Die Fahrt dafür schreibt `node test_esp.mjs strom gesten fahrt.txt`.

`zusammenbau/folge.py` enthält die Reihenfolge und alle Texte der Bauanleitung. `pruefen.py` rechnet nach, ob jedes Teil, jede Schraube und der Inbus-Schlüssel an seinen Platz kommen. `test_bauen.mjs` sucht die besten Blickwinkel und spielt die Seite durch.
`zusammenbau/kabel.py` rechnet alle Kabelwege und prüft sie: nichts stößt an, die Schaltung hat keinen Kurzschluss, jede Klemme hat genug Plätze, alles passt durch das Rohr im Drehteller. Kabeldicke und Stecker-Maße sind angenommen, bis die echten Teile gemessen sind.
`zusammenbau/reparatur.py` enthält alle Schritte und Texte der Reparatur-Hilfe. Es rechnet nach, ob jeder Handgriff an der fertigen Hand frei ist und ob am Ende alles wieder dran ist. `reparatur.py blicke` sucht für jede Stelle einen Blick, der nicht verdeckt ist. `node test_bauen.mjs reptest` spielt alle Reparaturen in der App durch.
Nach einer Änderung an der Konstruktion reicht `python -X utf8 alles_neu.py`: rechnet virtuelle Hand, ESP32-Zahlen und Bauanleitung neu, sucht die Blickwinkel, zählt die Fassung hoch und testet. Fehlt ein neues Teil in `folge.py`, bricht es ab.

`test_browser.mjs` öffnet die ganze Seite in einem unsichtbaren Chrome und spielt ihr eine gezeichnete Hand als Kamera vor.

## Fremde Teile

three.js (MIT) und MediaPipe Tasks Vision (Apache 2.0), siehe [LIZENZEN.md](LIZENZEN.md).
