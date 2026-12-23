# Virtuelle Hand

Eine steuerbare 3D-Roboterhand im Browser. Sie zeigt eine Hand aus dem 3D-Drucker mit 24 kleinen Motoren, bevor sie gebaut ist.

- **Gesten**: Faust, Peace, OK, Daumen hoch, Zahlen und kleine Abläufe
- **Regler**: jedes Gelenk einzeln
- **Kamera**: Die Roboterhand macht deine eigene Hand nach.
- **Sprache**: zum Beispiel „Faust“ oder „Zeigefinger beugen“
- **Motoren**: zeigt, welcher Motor gerade was tut

Ein Aufpasser verhindert, dass Finger und Daumen zusammenstoßen.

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
| `web/hand_daten.json`, `web/hand_netze.bin` | Form und Maße, erzeugt von `bau_daten.py` aus der Konstruktion (die liegt nicht in diesem Repository) |
| `web/mp/` | Hand-Erkennung MediaPipe |

## Tests

```
node test_kern.mjs faust
node test_wechsel.mjs 0
node test_kamera.mjs
```

`test_browser.mjs` öffnet die ganze Seite in einem unsichtbaren Chrome und spielt ihr eine gezeichnete Hand als Kamera vor.

## Fremde Teile

three.js (MIT) und MediaPipe Tasks Vision (Apache 2.0), siehe [LIZENZEN.md](LIZENZEN.md).
