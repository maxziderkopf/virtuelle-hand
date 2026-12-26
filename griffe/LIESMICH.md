# Griffe rechnen

Hier entstehen die sechs Griffe der App (Ball, Flasche, Becher, Stift, Ei, Apfel). Die App selbst braucht nur das Ergebnis `web/griffe.js`.
Neu rechnen muss man nur, wenn sich Finger, Daumen, Polster oder Handfläche ändern oder ein neues Ding dazukommt. `test_greifen.mjs` meldet, wenn die alten Griffe nicht mehr passen.

**Alles hier ist gerechnet, nichts gemessen.** Angenommen sind: halbe Motorkraft (83 Nmm am SG90), Seile 3 N/mm, Haftung der weichen Polster 0,6 bis 0,7 und harter Teile 0,25 bis 0,35.

## So geht es

Im Ordner `griffe`, in Git Bash. `punkte.py` braucht den Ordner `konzept_c` der Konstruktion daneben (nicht in diesem Repository).

```bash
python -X utf8 punkte.py "$(cd .. && pwd -W)" punkte.bin hebel.h          # Oberfläche der Hand als Punkte, Hebel der Seile
F="-O3 -march=native -ffast-math -fno-finite-math-only -std=c++20 -static -I ../esp32/roboterhand -I ."
g++ $F -o griffe.exe griffe.cpp; g++ $F -o halten.exe halten.cpp
./griffe.exe profile > profile.json                                         # Umrisse und Gewichte der Dinge

mkdir -p neu
./griffe.exe punkte.bin stift 1 60 > neu/anfang.jsonl                       # Griff suchen: Ding, Zufallszahl, Sekunden (mehrere nebeneinander starten)
python zeilen.py 8 neu/anfang.jsonl:0 | VERSATZ=2 ./halten.exe punkte.bin 3 suche 75 1 > neu/stift.jsonl     # Zudrücken verbessern
python zeilen.py 0 neu/stift.jsonl | ./griffe.exe punkte.bin weg > neu/weg_stift.jsonl                       # freier Weg in die Hand
python zeilen.py 0 neu/stift.jsonl | ZS=.0003 ./halten.exe punkte.bin 3 wert > neu/wert_stift.json           # Haltewert für die App
python zeilen.py 0 neu/stift.jsonl | ZS=.0003 ./halten.exe punkte.bin 3 hart                                 # 11 schwere Fälle
python zeilen.py 0 neu/stift.jsonl | ZS=.0003 ./halten.exe punkte.bin 3 ringsum 1,2,3                        # Ding liegt daneben

python sammle.py neu griffe.json && python -X utf8 griffe_js.py              # alle sechs einsammeln, web/griffe.js schreiben
cd .. && node suche_wege.mjs stift > griffe/neu/daumen.json                 # Daumen-Weg für den neuen Griff
node suche_wege.mjs alle griffe/neu/daumen.json                             # in web/wege.js eintragen, die anderen bleiben
for i in 0 1 2; do node test_greifen.mjs $i 3 & done; wait
```

## Was die Dateien tun

| Datei | Aufgabe |
|---|---|
| `punkte.py` | macht aus den Formen der App Punkte mit Richtung, weich oder hart |
| `hand.h` | Hand, Dinge, Abstände |
| `griffe.cpp` | sucht natürliche Haltungen und den freien Weg des Dings in die Hand |
| `halten.cpp` | rechnet in kleinen Zeitschritten, ob die Hand das Ding wirklich hält: Seile federn, Polster drücken sich ein, das Ding kann rutschen, kippen und fallen |
| `zeilen.py`, `sammle.py`, `griffe_js.py` | Ergebnisse weiterreichen, einsammeln, für die App schreiben |
| `griffe.json` | die sechs ausgewählten Griffe mit ihren Haltewerten |

## Stand der sechs Griffe

Haltewert in g, jeweils der schlechteste von neun Handgelenk-Stellungen:

| Ding | wiegt | normal | wenig Haftung | weiche Seile | beides | liegt 3 mm daneben |
|---|---|---|---|---|---|---|
| Ball | 58 | 262 | 162 | 167 | 79 | hält |
| Flasche | 25 | 172 | 103 | 120 | 66 | hält |
| Becher | 8 | 136 | 89 | 83 | 57 | hält |
| Stift | 10 | 52 | 47 | 38 | 33 | hält |
| Ei | 60 | 242 | 205 | 161 | 143 | hält |
| Apfel | 180 | 633 | 484 | 533 | 373 | hält |
