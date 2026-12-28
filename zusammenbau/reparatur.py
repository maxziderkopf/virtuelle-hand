"""Reparatur-Hilfe: Motor tauschen (24), Seil ersetzen (44), Seile nachspannen (22). Alles beginnt und endet an der fertigen Hand (F.DA['arm']).
Ein Schritt ist wie in folge.py eine Liste von Zuegen in Einbau-Reihenfolge. ab=1: der Schritt baut ab, die Seite spielt ihn rueckwaerts.
daten.py macht daraus D.rep fuer web/reparatur.js.   Aufruf: python reparatur.py    rechnet nach: Weg frei, Werkzeug passt, am Ende ist alles wieder dran"""
import json, sys, time
import numpy as np
import os
import folge as F
import kabel as KA
import pruefen as PR
I, S, M, MODS, SEILE = F.I, F.S, F.M, F.MODS, F.SEILE
_f = os.path.join(F.HIER if hasattr(F, 'HIER') else os.path.dirname(os.path.abspath(__file__)), 'reparatur_blicke.json'); BLICKE = json.load(open(_f)) if os.path.exists(_f) else {}
ALLE = F.DA['arm']; UNTEN = F.SEITE['unten']; AUFTRAEGE = []
HUB = 4.0                                    # so weit kommt die Rolle vom Motor ab (die Welle steht 3,2 ... 3,5 mm hoch)
AUS = 32.0                                   # so weit kommt sie bei den 5 unteren Motoren nach aussen
KNAPP = 0.5                                  # ... und so weit muss sie dabei zur Seite (raus2.py)

# ------------------------------------------------------------------ Kleine Schraube aus der Motor-Tuete (in der Konstruktion nur als Loch): 24 Zusatz-Teile
def rahmen(i): return np.asarray(MODS[i - 1]['M'] if i <= 22 else I['SG90 Sockel #%d' % (i - 22)]['lage'], float)
def welt(i, p): L = rahmen(i); return L[:3, :3] @ np.asarray(p, float) + L[:3, 3]
def achse(i, k): return rahmen(i)[:3, 'xyz'.index(k)]
MITTE = {'Mitte %02d' % i: dict(p=welt(i, (0, 0, 34.8)), a=-achse(i, 'z'), q=achse(i, 'x')) for i in range(1, 25)}
KREUZ = ('Kleine Schraube aus der Motor-Tüte', 'kreuz', 1.8, 7.5)

# ------------------------------------------------------------------ Bausteine
def zug(ids, d, w=None, L=60.0, **e): return dict(ids=[ids] if isinstance(ids, str) else list(ids), d=None if d is None else tuple(float(x) for x in d), w=w, L=L, **e)
def rad(i): return [F.modul(i)['scheibe'], F.modul(i)['horn']] + S('Seile klemmen', F.nah(i)) + M('Seile klemmen', F.nah(i))
def spann(i): return S('Seile spannen', F.nah(i))[0]
def klemme(i): return S('Seile klemmen', F.nah(i))[0]
def hell(*ids, **e): return dict(ids=list(ids), d=None, w=0, schon=1, **e)
def raus(k): return tuple(-I[k]['a'])
def schrauben(l): return [zug([k], raus(k), None, I[k]['h'][1] - I[k]['h'][0] + 4) for k in l]
SCHALEN = ('oben vorn', 'unten vorn', 'oben hinten', 'unten hinten')                       # in dieser Reihenfolge ab
def _haut(hinten, unten=None): return [k for k in S('Haut') if (F.mitte(k)[2] < 200) == hinten and (unten is None or (F.mitte(k)[1] > 0) == unten)]
LASCHE = {v: [k for k in _haut(h, False) if 150 < F.mitte(k)[2] < 300] for v, h in (('vorn', False), ('hinten', True))}
def schalen(weg):
    """Zuege in Einbau-Reihenfolge. Die Laschen-Schrauben halten oben und unten zusammen: Sie muessen auch raus, wenn nur die untere Schale abgeht."""
    out = []
    for n in SCHALEN[::-1]:
        if n not in weg: continue
        u, v = n.split(' '); k = 'Haut ' + n; sc = _haut(v == 'hinten', u == 'unten')
        if u == 'unten':
            k = [k] + M('Haut', F.an(k)); sc += LASCHE[v] if 'oben ' + v not in weg else []
        out += [zug(k, (0, 1 if u == 'unten' else -1, 0), name='Schale ' + n), zug(sc, None, art='schraube')]
    return out
def reihe(l): return l[0] if len(l) == 1 else ', '.join(l[:-1]) + ' und ' + l[-1]
def zahl(n): return {1: 'eine', 2: '2'}.get(n, str(n))

# Welche Schale steht welchem Handgriff im Weg? (gerechnet in pruefen(), hier fest, damit Aenderungen auffallen)
_g = lambda *p: {n: set(v.split('+')) for l, v in p for n in l}                            # noqa: E731
_K = dict(ov='oben vorn', uv='unten vorn', oh='oben hinten', uh='unten hinten')
AB_SPANN = _g(((1, 2, 4, 5, 7, 8, 9), 'ov'), ((3,), 'ov+uv'), ((6, 10), 'uv'), ((11, 12, 13, 15, 17, 19, 20, 21), 'ov+oh'), ((14, 18, 22), 'uv+uh'), ((16,), 'ov+uv+oh+uh'))
AB_SEIL = {**AB_SPANN, **_g(((4,), 'ov+uv'), ((15,), 'ov+uv+oh+uh'))}
AB_MOTOR = _g(((1, 2, 4), 'ov+uv+uh'), ((3,), 'ov+uv'), ((5, 9), 'ov'), ((6,), 'uv'), ((10,), 'uv+uh'), ((7, 8, 11, 12, 15, 16, 19, 20), 'ov+uv+oh+uh'), ((13, 17, 21), 'ov+oh'), ((14, 18, 22), 'uv+uh'))
ab = lambda t, i: [_K[k] for k in ('ov', 'uv', 'oh', 'uh') if k in t[i]]                   # noqa: E731

# ------------------------------------------------------------------ Worte
def gruppe(i): return next(s['gruppe'] for s in SEILE if s['motor'] == i)
def wer(i):
    g = gruppe(i); return {'Klein': ('der kleine Finger', 'den kleinen Finger'), 'D': ('der Daumen', 'den Daumen')}.get(g) or (('der ' + F.LANG[g], 'den ' + F.LANG[g]) if g in F.LANG else ('die Hand', 'die Hand'))
def halte(i):
    g = gruppe(i); return 'Halte ' + wer(i)[1] + (' wie im Bild' if i in (8, 17, 20) else ' gestreckt' if g == 'D' else ' flach' if g == 'W' else ' gerade')
EIN = 'Stecke das Netzteil ein und schalte den Strom ein.'; WIEDER_AUS = 'Schalte den Strom danach wieder aus.'
REGLER = {'Glieder': 'Vorn beugen', 'Grundgelenk': 'Unten beugen', 'seitlich': 'Seitlich', 'Grundgelenk seitlich': 'Seitlich', 'Grundgelenk beugen': 'Unten beugen', 'Spitze beugen': 'Spitze beugen', 'schwenken': 'Schwenken', 'rollen': 'Rollen', 'woelben': 'Handfläche wölben'}
BEWEGT = {m['motor']: m['bewegung'].rstrip(' 12') for m in KA.hd()}
def regler(i):
    """So heisst der Regler von Motor i in der App (KURZ in app.js). Getestet wird nur damit: Die Knoepfe 0 ... 180 Grad bei „Motoren einrichten“ kennen die Grenzen der Finger nicht, das Seil koennte reissen"""
    n = BEWEGT[i]; return n if n.startswith(('Handgelenk', 'Unterarm')) else REGLER[n.split(' ', 1)[1]]
def testen(i): return 'Schiebe in der App den Regler „%s“ langsam an beide Enden. %s' % (regler(i), WIEDER_AUS)


class Auftrag:
    def __init__(s, id_, art, motor, seil=None): s.d = dict(id=id_, art=art, m=motor, seil=seil, schritte=[]); AUFTRAEGE.append(s.d)
    def __call__(s, titel, *text, tipp='', zuege=(), **e): s.d['schritte'].append(dict(titel=titel, text=[t for t in text if t], tipp=tipp, zuege=list(zuege), **e))


def nach_welt(i, v): return tuple(rahmen(i)[:3, :3] @ np.asarray(v, float))
def blick(i, was='rolle'):
    """Kamera-Richtung (Welt) fuer Handgriffe an Motor i, immer etwas von oben. Ausgerechnet (blicke_suchen), sonst eine gute erste Wahl"""
    x, y, z = dict(rolle=(.35, .65, 1), spann=(.3, 1, .55), aussen=(.35, 1, .5))[was]
    return BLICKE.get('%s%02d' % (was, i)) or nach_welt(i, (x if achse(i, 'x')[2] > 0 else -x, y, z))


def a_aus(A, i, tipp):
    """Erst alles gerade stellen (das ist genau die Einbau-Stellung, „Offen“ ist es nicht), dann Strom aus. Sonst wird spaeter bei geradem Finger festgeklemmt, waehrend der Motor noch auf Faust steht.
    Kein Satz darf sich darauf verlassen, dass ein Motor dagegenhaelt: Beim Wechsel von der App auf diese Seite endet die Verbindung, und nach 60 s Ruhe laesst der ESP32 sowieso los"""
    A('Gerade stellen, Strom aus', 'Verbinde die App mit der Hand. Öffne die Regler und tippe auf „Diese Gruppe gerade stellen“.', 'Warte, bis sich nichts mehr bewegt. Schalte dann den Kippschalter am Sockel aus und ziehe das Netzteil ab.', tipp=tipp,
      zuege=[hell(F.modul(i)['servo'] if i <= 22 else 'SG90 Sockel #%d' % (i - 22))], glas=1, app='gerade')
def blick_schalen(A):
    i = A.d['m']; return (-1 if i in F.SEITE['links'] else 1, -.45, .3)
def a_schalen(A, weg, vorher=''):
    n = len(weg); sc = sum(len(z['ids']) for z in schalen(weg) if z.get('art') == 'schraube')
    A('Schale abnehmen' if n == 1 else '%d Schalen abnehmen' % n, vorher, 'Drehe die %d Senkkopf-Schrauben heraus.' % sc, 'Nimm die Schale %s ab.' % weg[0] if n == 1 else 'Nimm die Schalen in dieser Reihenfolge ab: %s.' % reihe(weg),
      tipp='Die Schrauben sind alle gleich. Du kannst sie nicht verwechseln.', zuege=schalen(weg), ab=1, blick=blick_schalen(A))
def a_schalen_dran(A, weg):
    n = len(weg); r = [w for w in SCHALEN[::-1] if w in weg]; sc = sum(len(z['ids']) for z in schalen(weg) if z.get('art') == 'schraube')
    A('Schale anschrauben' if n == 1 else 'Schalen anschrauben', 'Setze die Schale %s wieder auf.' % r[0] if n == 1 else 'Setze die Schalen in dieser Reihenfolge wieder auf: %s.' % reihe(r), 'Drehe die %d Senkkopf-Schrauben ein.' % sc,
      tipp='Kein Kabel und kein Seil darf unter dem Rand klemmen.', zuege=schalen(weg), blick=blick_schalen(A))
def a_locker(A, i):
    A('Seile lockern', 'Drehe die Spann-Schraube nach rechts, bis beide Seile locker sind.', tipp='Mehr als 8 Umdrehungen sind es nie.', zuege=[hell(spann(i))], werk=dict(k=spann(i), art='inbus', mm=2.5, r=1), blick=blick(i, 'spann'))
def a_spannen(A, i, strom=EIN):
    A('Spannen und testen', 'Drehe die Spann-Schraube nach links, bis beide Seile straff sind und %s nicht mehr wackelt.' % wer(i)[0], strom, testen(i),
      tipp='Eine Umdrehung spannt 0,5 mm. Brummt der Motor, obwohl er steht, ist es zu straff: eine halbe Umdrehung zurück.', zuege=[hell(spann(i))], werk=dict(k=spann(i), art='inbus', mm=2.5, r=-1), blick=blick(i, 'spann'), app='regler')
ROLLE = 'Rolle mit Kreuz-Hebel'
def z_rolle(i): return [zug(rad(i), achse(i, 'z'), HUB, HUB, haengt=1, name=ROLLE), zug(['Mitte %02d' % i], achse(i, 'z'), 24, 40, art='mitte')]
def z_rolle_aussen(i):
    q = [zug(rad(i), achse(i, 'y'), AUS, AUS, haengt=1, versatz=nach_welt(i, (KNAPP, 0, HUB)), name=ROLLE)]; return q + z_rolle(i)
def z_motor(i): m = F.modul(i); return [zug(m['servo'], achse(i, 'y'), 45), zug(m['platte'], achse(i, 'y'), 40, 45), zug(S('Motor-Halter an Achse', F.nah(i)), None, art='schraube')]


# ------------------------------------------------------------------ Motor tauschen, 01 ... 22
def kabel_punkt(i, s): return [round(float(x), 1) for x in KA.bei(KABEL[i], s)]
_kabel = [k for k in KA.alle(I, MODS)[0] if k['art'] == 'motor']; KABEL = {k['nr']: k['P'] for k in _kabel}; STELLE = {k['nr']: KA.stelle(k) for k in _kabel}
def platz(i): return 'Platine %s, Platz %d' % ('AB'[(i - 1) // 12], (i - 1) % 12 + 1)
KAPUTT = 'Macht der kaputte Motor nicht mit, ist das egal. Wichtig ist, dass die anderen gerade stehen.'
EINBAU = 'Öffne den Motor in der App und tippe auf „Motoren einrichten“. Tippe dann auf „Diesen Motor zurücksetzen“ und auf „Einbau-Stellung“.'
def motor_tauschen(i):
    A = Auftrag('m%02d' % i, 'motor', i); m = F.modul(i); weg = ab(AB_MOTOR, i); stecken = i in (1, 2, 4); u = i in UNTEN; y = achse(i, 'y')
    hol = 'Lege bereit: einen neuen Motor SG90, Klebeband, Inbus 2 und 2,5 mm und einen kleinen Kreuz-Schraubendreher%s.' % (' mit höchstens 3 mm dicker Klinge' if u else '')
    a_aus(A, i, KAPUTT)
    A('Alles bereitlegen', hol, '' if stecken else 'Dazu den Lötkolben und 3 kurze Stücke Schrumpfschlauch.', **({} if stecken else dict(ohne=[hol, 'Dazu eine Nadel und 1 m dünnen, festen Faden.'])), tipp='Bewegt er sich gar nicht? Dann ist vielleicht nur sein Stecker ab. Er steckt auf %s.' % platz(i), zuege=[hell(m['servo'])], glas=1, app='kabel-m%02d' % i)
    a_schalen(A, weg); a_locker(A, i)
    A('Rolle abziehen', 'Drehe die kleine Schraube in der Mitte der Rolle heraus.', 'Ziehe die Rolle gerade vom Motor ab, nur 4 mm. Die Seile bleiben festgeklemmt, die Rolle bleibt an ihnen hängen.',
      tipp='Hier ist es eng: Mehr als 4 mm Platz hat die Rolle nicht. Das reicht genau.' if u else 'Geht sie nicht weit genug ab, löse die Klemm-Schraube der Seile eine halbe Umdrehung.', zuege=z_rolle(i), ab=1, wz=['kreuz'], blick=blick(i))
    A('Motor herausnehmen', 'Halte den Motor-Halter fest und drehe die 2 langen Schrauben heraus.', 'Nimm die Platte ab. Ziehe den Motor nach außen heraus und hebe dabei sein Kabel aus dem Schlitz.',
      tipp='Der Halter ist jetzt lose. Ein Stück Klebeband hält ihn am Arm fest.', zuege=z_motor(i), ab=1, blick=blick(i, 'aussen'))
    da = {m['servo']: tuple(45 * y)}
    if stecken:
        A('Kabel umstecken', 'Suche die Steckstelle vom alten Motor: %s' % (STELLE[i][0].lower() + STELLE[i][1:]), 'Nimm das Klebeband ab und ziehe den Stecker heraus.', 'Stecke den neuen Motor an, Braun auf Braun. Sichere die Stelle wieder mit Klebeband und drücke das Kabel in die Schlitze.',
          zuege=[hell(m['servo'])], vor=da, kabel=i, glas=1, marken=[['Steckstelle', kabel_punkt(i, KA.SG_LANG)], ['Neuer Motor', [round(float(x), 1) for x in welt(i, (-6, 45, 13))]]], blick=(.5 if i == 2 else -.5, 1, .1))
    else:
        A('Neues Kabel anschließen', 'Schneide das alte Kabel 3 cm hinter dem Motor durch. Kürze das Kabel vom neuen Motor auf 5 cm.', 'Schiebe auf jede Ader ein Stück Schrumpfschlauch. Löte gleiche Farben zusammen: Braun, Rot, Orange.', 'Ziehe die Schläuche über die Lötstellen und mache sie warm.',
          tipp='Setze die 3 Lötstellen je 1 cm versetzt, dann passt das Kabel wieder in den Schlitz. Halte den Lötkolben vom Arm weg.', zuege=[hell(m['servo'])], vor=da, kabel=i, marken=[['Hier abschneiden', kabel_punkt(i, 30)], ['Neuer Motor', [round(float(x), 1) for x in welt(i, (-6, 45, 13))]]], blick=blick(i, 'aussen'),
          ohne=['Lege den Sockel auf seine Vorderwand. Klappe die Bodenplatte auf (4 Schrauben) und nimm den %s Kabel-Riegel ab.' % ('vorderen' if i <= 12 else 'hinteren'),
                'Schneide das alte Kabel am Motor ab, klebe einen Faden an sein Ende und ziehe es unten heraus.',
                'Nimm beim neuen Motor die 3 Kontakte aus dem Stecker: die kleine Lasche mit einer Nadel anheben. Klebe sie an den Faden und ziehe sie nach unten.',
                'Stecke die Kontakte zurück: Braun, Rot, Orange. Stecke den Stecker an und schließe Riegel und Boden.'])
    A('Winkel einstellen', EIN + ' Verbinde die App mit der Hand.', EINBAU, 'Die Welle dreht sich und bleibt stehen. ' + WIEDER_AUS,
      tipp='Der Winkel ist wichtig: Sonst ist der Motor am Ende, bevor sich %s ganz bewegt hat.' % wer(i)[0], zuege=[hell(m['servo'])], app='motoren', blick=blick(i, 'aussen'), winkel=1)
    A('Neuen Motor einsetzen', 'Schiebe den Motor von außen in den Halter. Die Welle zeigt zur Rolle.', 'Drücke sein Kabel in den Schlitz.', 'Lege die Platte darauf und drehe die 2 langen Schrauben fest.', zuege=z_motor(i), blick=blick(i, 'aussen'))
    A('Rolle aufstecken', '%s. Drehe die Rolle so, dass die Klemm-Schraube steht wie im Bild.' % halte(i), 'Drücke die Rolle auf die Welle. Halte sie fest und drehe die kleine Schraube wieder in die Mitte.', tipp='Passt es nicht genau, nimm den nächsten Zahn. Den Rest stellst du in der App mit „Mitte“ ein.', zuege=z_rolle(i), wz=['kreuz'], blick=blick(i))
    a_spannen(A, i, 'Schalte den Strom ein.'); a_schalen_dran(A, weg)


# ------------------------------------------------------------------ Motor 23 und 24 im Sockel
def sockel_tauschen(i):
    j = i - 22; A = Auftrag('m%d' % i, 'motor', i); sv, ra, mi = 'SG90 Sockel #%d' % j, 'Servo-Rad #%d' % j, 'Mitte %d' % i; v = (0, 0, -1); schr = [k for k in S('Sockel-Motoren') if (F.mitte(k)[0] > 0) == (F.mitte(sv)[0] > 0)]
    boden = [zug(F.DA['boden'], v, 90, 90, name='Bodenplatte mit Elektronik'), zug(S('Bodenplatte an Haube'), None, art='schraube')]
    schutz = [zug(F.DA['schutz1'], v, 40, name='Hälfte vom Zahnrad-Schutz'), zug(F.DA['schutz2'], v, 40, name='Hälfte vom Zahnrad-Schutz'), zug(S('Zahnrad-Schutz an Haube'), None, art='schraube')]; riegel = [zug(['Kabel-Riegel #1', 'Kabel-Riegel #2'], v, 28, 40), zug(S('Kabel-Riegel'), None, art='schraube')]
    motor = [zug([sv, ra, mi], v, 45, 80, name='Motor mit kleinem Zahnrad'), zug(schr, None, art='schraube')]; von = (.35 if j == 1 else -.35, -.9, -1.0)
    a_aus(A, i, KAPUTT)
    A('Alles bereitlegen', 'Lege bereit: einen neuen Motor SG90, Inbus 2,5 mm und einen kleinen Kreuz-Schraubendreher.', 'Lege den Sockel auf seine Vorderwand, dann kommst du von unten heran.', tipp='Bewegt er sich gar nicht? Dann ist vielleicht nur sein Stecker ab. Er steckt auf %s.' % platz(i), zuege=[hell(sv)], glas=1, app='kabel-m%d' % i, blick=von)
    A('Boden aufklappen', 'Drehe die 4 Schrauben am Rand heraus.', 'Klappe die Bodenplatte wie ein Buch auf. Alle Kabel bleiben dran.', zuege=boden, ab=1, blick=von)
    A('Riegel und Zahnrad-Schutz ab', 'Drehe die 4 Schrauben der 2 Kabel-Riegel heraus und lege die Kabel zur Seite.', 'Drehe die 4 Schrauben vom Zahnrad-Schutz heraus und nimm beide Hälften ab.', zuege=schutz + riegel, ab=1, blick=von)
    A('Motor herausnehmen', 'Drehe die 2 Schrauben von Motor %d heraus.' % i, 'Ziehe ihn mit seinem Zahnrad heraus.', 'Ziehe seinen Stecker ab. Die Steckstelle liegt gleich neben ihm.', zuege=motor, ab=1, blick=von)
    A('Zahnrad umsetzen', 'Drehe die kleine Schraube heraus und ziehe das Zahnrad vom alten Motor ab.', 'Stecke es auf den neuen Motor, aber noch ohne Schraube. Stecke auch das Kabel an, Braun auf Braun.', zuege=[zug([ra], v, 16, 16, frei=1), zug([mi], v, 26, 26, art='mitte', frei=1)], ab=1, zurueck=1, vor={k: (0, 0, -45.0) for k in (sv, ra, mi)}, wz=['kreuz'], blick=von)
    A('Winkel einstellen', EIN + ' Verbinde die App mit der Hand.', EINBAU, WIEDER_AUS + ' Halte das kleine Zahnrad fest und drehe die kleine Schraube hinein.', 'Stelle den Arm genau nach vorn.', zuege=[hell(sv, ra)], app='motoren', blick=von, winkel=1)
    A('Neuen Motor einsetzen', 'Setze den Motor von unten ein. Die Zähne müssen in das große Zahnrad greifen.', 'Drehe die 2 Schrauben fest.', tipp='Klemmt es, versetze das kleine Zahnrad um einen Zahn.', zuege=motor, blick=von)
    A('Schutz und Riegel anschrauben', 'Schraube beide Hälften vom Zahnrad-Schutz an. Kein Kabel darf in die Zähne kommen.', 'Lege die Kabel zurück: Motor 01 bis 12 nach vorn, 13 bis 22 nach hinten. Schraube die Riegel darüber.', zuege=schutz + riegel, blick=von)
    A('Testen und schließen', 'Schalte den Strom ein.', testen(i), 'Klappe den Boden zu und drehe die 4 Schrauben ein.', zuege=boden, blick=von, app='regler')


# ------------------------------------------------------------------ Seil ersetzen
POLSTER = {2: 'Zeige', 3: 'Zeige', 4: 'Ring', 5: 'Ring', 34: 'Klein', 35: 'Klein', 36: 'Mittel', 37: 'Mittel', 16: 'Daumen', 17: 'Daumen'}
_x = lambda k: F.mitte(k)[0]                                                               # noqa: E731
RUECKEN = {a: [zug('Handrücken-Schale ' + a, (0, 1, 0), 40), zug([k for k in S('Handrücken-Schalen') if (_x(k) > -30) == (a == 'Haupt')], None, art='schraube')] for a in ('Klappe', 'Haupt')}
DECKEL = {a: [zug(F.DA['deck_' + a], (0, 1, 0), 40, gebaut=1, name=('Großer' if a == 'Haupt' else 'Kleiner') + ' Hand-Deckel'), zug([k for k in S('Deckel', F.kurz8) if (_x(k) > 0) == (a == 'Haupt')], None, art='schraube')] for a in ('Klappe', 'Haupt')}
AERMEL = [zug(['Haut-Manschette (Stoff)', 'Kabelbinder Unterarm'], (0, 0, -1), 46, frei=1, haengt=1, name='Stoff-Ärmling'), zug('Kabelbinder Handwurzel', (0, 1, 0), 30, frei=1)]
def vorn_frei(r):
    """(Zuege, Titel ab, Text ab, Titel dran, Text dran, braucht) fuer das Finger-Ende von Seil r"""
    if r in POLSTER:
        n = POLSTER[r]; w = 'Daumen' if n == 'Daumen' else 'kleinen Finger' if n == 'Klein' else F.LANG[n]
        return [zug(n + ' Polster (TPU)', tuple(SEILE[r]['huelse'][1]), 26, 26)], 'Polster abziehen', ['Ziehe das weiche Polster vom %s ab. Darunter sitzen die Hülsen der Seile.' % w], 'Polster aufkleben', ['Klebe das Polster mit dünnem doppelseitigem Klebeband wieder auf.'], 'doppelseitiges Klebeband'
    if r in (0, 1, 24, 25):
        return DECKEL['Haupt'] + RUECKEN['Haupt'], 'Hand öffnen', ['Drehe 3 Schrauben heraus und nimm die große Handrücken-Schale ab.', 'Drehe die 2 Schrauben an der Seite heraus. Klappe den großen Hand-Deckel vorn hoch und ziehe ihn nach vorn heraus.'], \
            'Hand schließen', ['Schiebe den Deckel hinten unter die Kante und klappe ihn vorn herunter. Drehe die 2 Schrauben an der Seite ein.', 'Schraube die Handrücken-Schale mit 3 Schrauben darauf.'], ''
    if r == 8: return RUECKEN['Haupt'], 'Handrücken-Schale abnehmen', ['Drehe 3 Schrauben heraus und nimm die große Handrücken-Schale ab.'], 'Handrücken-Schale anschrauben', ['Schraube die Handrücken-Schale mit 3 Schrauben wieder an.'], ''
    if r == 9:
        return DECKEL['Klappe'] + DECKEL['Haupt'] + RUECKEN['Klappe'] + RUECKEN['Haupt'], 'Hand ganz öffnen', ['Drehe 5 Schrauben heraus und nimm beide Handrücken-Schalen ab.', 'Drehe die 4 Schrauben an den Seiten heraus. Nimm zuerst den großen Hand-Deckel ab, dann den kleinen.'], \
            'Hand schließen', ['Setze zuerst den kleinen Hand-Deckel auf, dann den großen. Drehe die 4 Schrauben an den Seiten ein.', 'Schraube beide Handrücken-Schalen mit 5 Schrauben darauf.'], ''
    if 40 <= r <= 43: return AERMEL, 'Ärmling zurückschieben', ['Schneide den vorderen Kabelbinder durch und schiebe den Stoff-Ärmling nach hinten.'], 'Ärmling festbinden', ['Ziehe den Ärmling wieder nach vorn und binde ihn mit einem neuen Kabelbinder fest.'], 'einen neuen Kabelbinder'
    return [], '', [], '', [], ''


def rille(r):
    """0 = hintere Rille (beim Motor), 1 = vordere Rille der Rolle"""
    i = SEILE[r]['motor']; L = np.linalg.inv(np.vstack([rahmen(i)[:3], [0, 0, 0, 1]])); q = np.asarray(SEILE[r]['seil']) @ L[:3, :3].T + L[:3, 3]; h = q[(q[:, 1] > 6.5) & (np.hypot(q[:, 0], q[:, 1]) < 12), 2]
    assert len(h) and np.ptp(h) < .1, (r, h); return int(h.mean() > 36.0)


RILLE = ('die hintere Rille, nah am Motor', 'die vordere Rille, außen')
def seil_marken(r, i, v=0):
    """v = so weit ist der Daumen gerade von seinem Platz weg"""
    h, d = SEILE[r]['huelse']; g = SEILE[r]['gruppe']; ort = lambda p: [round(float(x), 1) for x in p]      # noqa: E731
    motor = (ort(SEILE[r]['seil'][rolle_punkte(r)[2]]), BLICKE.get('rohr%02d' % r) or blick(i)) if i in UNTEN else (ort(welt(i, (0, 0, 42))), blick(i))      # unten haengt die Rolle draussen: dort zeigt die Marke auf den Schlauch
    return [['Am Finger' if g in F.LANG else 'Am Daumen' if g == 'D' else 'An der Hand', ort(np.asarray(h) + v), BLICKE.get('ende%02d' % r) or np.asarray(d) + (0, -.3, .1)], ['Motor %02d' % i, *motor]]


def laenge(r): return int(np.ceil((SEILE[r]['ls'] + 100) / 10) * 10)
RAUS = 'Schiebe das alte Seil vom Motor aus nach vorn, bis seine Hülse herauskommt. Ziehe es dort heraus.', 'Ist es gerissen, hole das Stück mit der Hülse mit einer spitzen Pinzette. Den Rest ziehst du am Motor heraus.'
def am_gelenk(r):
    """An den Gelenken liegt das Seil in einer schmalen, offenen Rille. Blind trifft die Spitze das naechste Loch fast nie (nachgerechnet), von aussen mit der Pinzette in etwa 6 von 10 Versuchen.
    Allein findet es nur an Stellen ohne Gelenk: rollen und schwenken am Daumen, woelben, Handgelenk seitlich"""
    n, g = SEILE[r]['name'], SEILE[r]['gruppe']
    if g == 'W' or n.startswith(('rollen', 'schwenken')) or g == 'HG' and 'beugen' not in n: return ''
    wo = 'Im Handgelenk' if g == 'HG' else 'An jedem Gelenk' if n.startswith(('Glieder', 'Spitze')) else 'Am Gelenk'
    return wo + ' kommt die Spitze außen heraus: Greife sie mit der Pinzette und stecke sie in das %sLoch gegenüber.' % ('nächste ' if 'jedem' in wo else '')
def seil_ersetzen(r):
    s = SEILE[r]; i = s['motor']; A = Auftrag('s%02d' % r, 'seil', i, r); weg = ab(AB_SEIL, i); u = i in UNTEN; frei, t1, x1, t2, x2, dazu = vorn_frei(r)
    p = next(k for k, q in enumerate(SEILE) if q['motor'] == i and k != r); ri = RILLE[rille(r)]; marke = round(s['ls'] - 5.6)              # der Weg endet 5,6 mm hinter der Klemm-Schraube
    a_aus(A, i, 'Motor und %s stehen jetzt beide gerade. Nur so passt das neue Seil am Ende.' % {'der Daumen': 'Daumen', 'die Hand': 'Hand'}.get(wer(i)[0], 'Finger'))
    A('Neues Seil vorbereiten', 'Lege bereit: %s.' % reihe(['Hülsen-Zange', 'Seitenschneider', 'spitze Pinzette', 'Inbus 2 und 2,5 mm'] + ['kleinen Kreuz-Schraubendreher (Klinge höchstens 3 mm dick)'] * u + ['Klebeband'] + [dazu] * bool(dazu)),
      'Schneide am Tisch ein Seil auf %d mm ab und presse auf ein Ende eine Hülse.' % laenge(r), 'Markiere es %d mm hinter der Hülse. Diese Stelle kommt später unter die Klemm-Schraube.' % marke if u else '', tipp='Trage eine Schutzbrille. Gerissene Seile sind spitz und federn.', seil=r, glas=1, marken=seil_marken(r, i))
    a_schalen(A, weg)
    if frei: A(t1, *x1, zuege=frei, ab=1, vorn=1)
    a_locker(A, i)
    heil = 'Klebe das heile Seil („%s“) mit Klebeband an der Rolle fest, damit es nicht verrutscht.' % SEILE[p]['name']
    if u:
        A('Rolle herausnehmen', 'Drehe die kleine Schraube in der Mitte der Rolle heraus.', 'Ziehe die Rolle 4 mm vom Motor ab und dann nach außen heraus. Die Seile wickeln sich dabei ab.', tipp='Innen sitzt der Nachbar-Motor vor der Klemm-Schraube. Draußen kommst du gut heran.', zuege=z_rolle_aussen(i), ab=1, wz=['kreuz'], blick=blick(i))
        A('Klemme lösen', heil, 'Drehe die Klemm-Schraube 2 Umdrehungen auf, nicht ganz heraus. Sie hält beide Seile.', zuege=[hell(klemme(i))], werk=dict(k=klemme(i), art='inbus', mm=2, r=-1), blick=blick(i))
    else: A('Klemme lösen', heil, 'Drehe die Klemm-Schraube 2 Umdrehungen auf, nicht ganz heraus. Sie hält beide Seile.', zuege=[hell(klemme(i))], werk=dict(k=klemme(i), art='inbus', mm=2, r=-1), blick=blick(i))
    A('Altes Seil herausziehen', RAUS[0] + (' Biege die weißen Schläuche davor zur Seite.' if r in (0, 1) else ''), RAUS[1], seil=r, ab=1, glas=1, marken=seil_marken(r, i), enden=1)
    A('Neues Seil einfädeln', 'Schiebe das neue Seil dort hinein, wo das alte herauskam.', am_gelenk(r), 'Schiebe weiter, bis es am Motor aus seinem Schlauch herauskommt und die Hülse am Absatz anliegt.', bild='gelenk' if am_gelenk(r) else None, tipp='Halte dabei %s gerade. Geht es schwer, drehe das Seil zwischen den Fingern.' % ('das Handgelenk' if s['gruppe'] in ('HG', 'W') else wer(i)[1] + ' und das Handgelenk'), seil=r, glas=1, marken=seil_marken(r, i), enden=1)
    if u:
        A('Seil festklemmen', 'Lege das neue Seil unter die Klemm-Schraube. Deine Marke liegt genau unter ihr. Drehe sie fest.', 'Lass 3 cm stehen, schneide den Rest ab und klebe das Ende außen auf die Rolle.', tipp='Das neue Seil gehört in %s.' % ri, zuege=[hell(klemme(i))], werk=dict(k=klemme(i), art='inbus', mm=2, r=1), blick=blick(i), seil=r)
        A('Rolle wieder einsetzen', 'Wickle beide Seile in ihre Rillen und schiebe die Rolle von außen vor den Motor.', '%s. Drehe die Rolle so, dass die Klemm-Schraube steht wie im Bild, und drücke sie auf die Welle.' % halte(i), 'Halte die Rolle fest und drehe die kleine Schraube wieder in die Mitte.', zuege=z_rolle_aussen(i), wz=['kreuz'], blick=blick(i))
    else:
        A('Seil festklemmen', 'Lege das neue Seil in %s, und durch das Loch unter die Klemm-Schraube.' % ri, '%s. Ziehe das neue Seil straff und drehe die Klemm-Schraube fest.' % halte(i), 'Lass 3 cm stehen, schneide den Rest ab und klebe das Ende außen auf die Rolle.', tipp='Die 3 cm brauchst du, wenn du das Seil später noch einmal lösen willst.', zuege=[hell(klemme(i))], werk=dict(k=klemme(i), art='inbus', mm=2, r=1), blick=blick(i), seil=r)
    a_spannen(A, i)
    if frei: A(t2, *x2, zuege=frei, vorn=1)
    a_schalen_dran(A, weg)


# Die 8 Seile durch die Mitte vom Daumen: Durch den Daumenballen findet ein neues Seil allein (nachgerechnet rund 9 von 10 Versuchen, die zwei Roll-Seile 5 bis 8 von 10), an den Gelenken davor
# muss man helfen (am_gelenk). Aber zwischen Daumen und
# Fuss-Platte warten 8 Loecher dicht nebeneinander, blind trifft es dort nur in 0 ... 9 von 100 Versuchen sein eigenes. Darum geht der Daumen dafuer 2 cm
# von der Hand weg: Die Platte bleibt dran, die anderen 9 Seile stecken noch in ihren Loechern, genau eins ist frei.
DAUMEN_M = (8, 9, 16, 17, 20); WEIT = 24.0
def daumen_ebene():
    """Zwischen Fuss-Platte und Daumen: (Richtung vom Daumen weg von der Hand = Schwenk-Achse, Abstand der Ebene in dieser Richtung)"""
    L = np.asarray(I['Daumen Schwenkteil']['lage'], float); return L[:3, 2], float(L[:3, 3] @ L[:3, 2]) + 6.08
def platten_loch(r):
    """Dort geht Seil r von der Fuss-Platte in den Daumen"""
    a, c = daumen_ebene(); q = np.asarray(SEILE[r]['seil'], float); return q[np.flatnonzero((q[:, 2] > 478) & (q @ a > c))[0]]
def daumen_seil_ersetzen(r):
    s = SEILE[r]; i = s['motor']; A = Auftrag('s%02d' % r, 'seil', i, r); weg = list(SCHALEN); frei, t1, x1, t2, x2, dazu = vorn_frei(r); a, _ = daumen_ebene(); v = a * WEIT; von = (.7, .8, .45)
    daumen = [k for k in ALLE if k.startswith('Daumen') and k != 'Daumen Fuß-Platte' and not (frei and 'Polster' in k)] + [k for n in ('Daumen Gelenke', 'Daumen seitlich', 'Schwenkteil') for k in S(n) + M(n)]
    ab_ = [zug(daumen, a, WEIT, WEIT, haengt=1, name='Der ganze Daumen'), zug(S('Daumen-Fuß an Handfläche'), None, art='schraube', schwenk=15)]; fuenf = hell(*[spann(k) for k in DAUMEN_M], *[klemme(k) for k in DAUMEN_M])
    a_aus(A, i, 'Alle 5 Daumen-Motoren und der Daumen stehen jetzt gerade. Nur so passen die Seile am Ende.')
    A('Neues Seil vorbereiten', 'Lege bereit: %s.' % reihe(['Hülsen-Zange', 'Seitenschneider', 'spitze Pinzette', 'Inbus 2 und 2,5 mm', 'Klebeband'] + [dazu] * bool(dazu)), 'Schneide am Tisch ein Seil auf %d mm ab und presse auf ein Ende eine Hülse.' % laenge(r),
      tipp='Das dauert etwas länger: Der Daumen muss dafür 2 cm von der Hand weg. Ist das Seil nur zu locker, reicht „Seile nachspannen“.', seil=r, glas=1, marken=seil_marken(r, i))
    a_schalen(A, weg)
    if frei: A(t1, *x1, zuege=frei, ab=1, vorn=1)
    A('5 Klemmen lösen', 'Drehe an Motor 08, 09, 16, 17 und 20 die Spann-Schraube nach rechts, bis die Seile locker sind.', 'Drehe an denselben 5 Motoren die Klemm-Schraube 2 Umdrehungen auf.', tipp='Jetzt können alle 10 Daumen-Seile rutschen. Dafür stehen an jedem Ende 3 cm über.', zuege=[fuenf], blick=(.75, -.9, .25))
    A('Altes Seil herausziehen', *RAUS, seil=r, ab=1, glas=1, marken=seil_marken(r, i), enden=1)
    A('Daumen abnehmen', 'Schwenke den Daumen zur Handfläche, dann kommst du an alle 4 Schrauben vom Daumen-Fuß. Drehe sie heraus.', 'Halte die 2 Kappen am Daumen fest und ziehe ihn langsam 2 cm von der Hand weg. Die Platte dahinter bleibt an der Hand.',
      tipp='Klebeband hält die 2 Kappen zusammen. Die anderen 9 Daumen-Seile laufen einfach mit.', zuege=ab_, ab=1, blick=von)
    A('Neues Seil einfädeln', 'Schiebe das neue Seil dort hinein, wo das alte herauskam.', am_gelenk(r), 'Schiebe weiter, bis es unten in der Mitte vom Daumen herauskommt.', 'In der Platte ist jetzt genau ein Loch frei. Stecke das Seil mit der Pinzette hinein und schiebe es weiter, bis es am Motor herauskommt und seine Hülse am Absatz anliegt.',
      tipp='Halte den Daumen gestreckt. Hakt das Seil: 1 cm zurück, etwas drehen, noch einmal schieben.', seil=r, glas=1, enden=1, bild='gelenk' if am_gelenk(r) else None, marken=[(m := seil_marken(r, i, v))[0], ['An der Platte', [round(float(x), 1) for x in platten_loch(r)], BLICKE.get('platte%02d' % r) or (.4, -.1, .9)], m[1]])
    A('Daumen anschrauben', 'Drücke den Daumen mit den 2 Kappen wieder an die Hand. Ziehe dabei alle 10 Seile an den Motoren leicht straff, damit keins einklemmt.', 'Drehe die 4 Schrauben ein.', zuege=ab_, blick=von)
    A('Seile festklemmen', 'Halte den Daumen gerade. Ziehe an Motor 08, 09, 16, 17 und 20 beide Seile straff und drehe die Klemm-Schraube fest.', 'Drehe die 5 Spann-Schrauben nach links, bis alles straff ist.', 'Schneide das neue Seil 3 cm hinter der Klemme ab. Klebe alle Enden außen auf die Rollen.', tipp='Das neue Seil gehört in %s.' % RILLE[rille(r)], zuege=[fuenf], blick=(.75, -.9, .25))
    A('Daumen testen', EIN, 'Schiebe in der App alle Regler vom Daumen langsam an beide Enden. ' + WIEDER_AUS, tipp='Bleibt er vor dem Ende stehen, ist ein Seil zu kurz geklemmt: diese Klemme noch einmal lösen.', zuege=[hell(*[k for k in daumen if 'lage' in I[k]], name='Der ganze Daumen')], app='regler', blick=von)
    if frei: A(t2, *x2, zuege=frei, vorn=1)
    a_schalen_dran(A, weg)


def nachspannen(i):
    A = Auftrag('n%02d' % i, 'spannen', i); weg = ab(AB_SPANN, i)
    a_schalen(A, weg, 'Schalte den Kippschalter am Sockel aus.')
    A('Seile spannen', 'Drehe die Spann-Schraube nach links, immer eine halbe Umdrehung. Wackle dazwischen vorsichtig %s.' % ('an der Hand' if wer(i)[0] == 'die Hand' else wer(i)[1].replace('den ', 'am ')), 'Fertig ist es, wenn sich nichts mehr lose anfühlt.', tipp='Eine Umdrehung spannt 0,5 mm, nach 8 ist Schluss. Reicht das nicht, drehe sie ganz zurück, löse die Klemm-Schraube, ziehe beide Seile straff und klemme sie neu.',
      zuege=[hell(spann(i))], werk=dict(k=spann(i), art='inbus', mm=2.5, r=-1), blick=blick(i, 'spann'))
    A('Testen', 'Schalte den Strom ein.', testen(i), tipp='Brummt er, obwohl er steht, ist es zu straff: eine halbe Umdrehung zurück. Steht %s jetzt schief, stelle in der App „Mitte“ neu ein.' % wer(i)[0], zuege=[hell(F.modul(i)['scheibe'])], app='regler', blick=blick(i))
    a_schalen_dran(A, weg)


# ------------------------------------------------------------------ Daten fuer die App
def rolle_punkte(r):
    """Welche Punkte vom Seil liegen auf der Rolle? -> (Loch zur Klemme, letzter Punkt auf der Rolle, Schlauch-Ende), gezaehlt vom Motor aus"""
    s = SEILE[r]; i = s['motor']; L = np.linalg.inv(np.vstack([rahmen(i)[:3], [0, 0, 0, 1]])); q = np.asarray(s['seil']) @ L[:3, :3].T + L[:3, 3]; ro = np.asarray(s['rohr'])
    e = ro[np.linalg.norm(ro[[0, -1]] - s['seil'][0], axis=1).argmin() * -1]; auf_ = np.hypot(q[:, 0], q[:, 1]) < 12.4; k = int(np.argmin(auf_)) - 1; c = int(np.argmax(q[:, 2] < 40.2)); j = int(np.linalg.norm(np.asarray(s['seil']) - e, axis=1).argmin())
    assert 3 <= c < 16 < k < j, (r, c, k, j); return c, k, j


def fuer_app(nr, fl, kabel_nr, blick_von):
    """D.rep: auftraege [{id, art, m, s: Seile, l: Schritt-Nummern}], schritte (Zuege als Nummer in zuege, Saetze als Nummer in worte), mitte: Zusatz-Schraube je Motor.
    Zug wie in der Bauanleitung, dazu h=1: Teil bleibt verschoben haengen statt wegzukommen"""
    zl, sl, wl = {}, {}, {}; aus = []
    def nummer(t, x): return t.setdefault(json.dumps(x, ensure_ascii=False, sort_keys=True), len(t))
    def drei(v): v = np.asarray(v, float) / np.linalg.norm(v); return fl((v[0], v[2], -v[1]), 2)               # Welt -> Kamera-Richtung der Buehne
    def ein_zug(z):
        q = dict(n=[nr[k] for k in z['ids']])
        if z.get('schon'): return dict(q, w=0, d=None, schon=1, **({'name': z['name']} if 'name' in z else {}))
        d = [fl(r, 3) for r in aufloesen(z)]; q['d'] = d[0] if all(r == d[0] for r in d) else d
        if z['w'] is None and z.get('art') == 'schraube': w = max(I[k]['h'][1] - I[k]['h'][0] for k in z['ids']) + 14
        elif z['w'] is None: b = np.array([I[k]['m'].bounding_box() for k in z['ids']]); w = min(110.0, max(28.0, .7 * float((b[:, 3:] - b[:, :3]).max())))
        else: w = z['w']
        q['w'] = round(float(w), 1); q.update({k: v for k, v in (('h', z.get('haengt')), ('name', z.get('name'))) if v}); return q
    for a in AUFTRAEGE:
        l = []
        for s in a['schritte']:
            q = dict(t=nummer(wl, s['titel']), x=[nummer(wl, x) for x in s['text']], z=nummer(zl, [ein_zug(z) for z in s['zuege']]))
            if s['tipp']: q['tipp'] = nummer(wl, s['tipp'])
            for k in ('ab', 'zurueck', 'glas', 'enden', 'winkel', 'app', 'bild'):
                if s.get(k): q[k] = s[k]
            if 'ohne' in s: q['ohne'] = [nummer(wl, x) for x in s['ohne']]
            if 'seil' in s: q['seil'] = s['seil'] if isinstance(s['seil'], list) else [s['seil']]
            if 'kabel' in s: q['kabel'] = kabel_nr['m%02d' % s['kabel']]
            if 'vor' in s: q['vor'] = [[nr[k], fl(v, 1)] for k, v in s['vor'].items()]
            if 'marken' in s: q['marken'] = [[m[0], m[1]] + ([drei(m[2])] if len(m) > 2 else []) for m in s['marken']]
            if 'werk' in s: q['werk'] = [nr[s['werk']['k']], s['werk']['mm'], s['werk']['r']]
            wz = {'Kreuz' if x == 'kreuz' else x for x in s.get('wz', ())} | {'3' if 'M4' in I[k]['satz'] else '2' if 'Senkkopf' in I[k]['satz'] else '2,5' for z in s['zuege'] if z.get('art') == 'schraube' for k in z['ids']} | ({('%g' % s['werk']['mm']).replace('.', ',')} if 'werk' in s else set())
            if wz: q['wz'] = sorted(wz)
            erst = next((k for z in s['zuege'] for k in z['ids'] if k in I), None); b = drei(s['blick']) if s.get('blick') is not None else blick_von(erst)
            if b: q['b'] = b
            l.append(nummer(sl, q))
        d = dict(id=a['id'], art=a['art'], m=a['m'], l=l)
        if a['seil'] is not None: d['s'] = [a['seil']]
        aus.append(d)
    return dict(auftraege=aus, schritte=[json.loads(x) for x in sl], zuege=[json.loads(x) for x in zl], worte=[json.loads(x) for x in wl], mitte=[nr[k] for k in MITTE],
                motor=[nr['SG90 #%d' % i if i <= 22 else 'SG90 Sockel #%d' % (i - 22)] for i in range(1, 25)], rolle=[nr[F.modul(i)['scheibe']] for i in range(1, 23)], daumen=[nr['Daumen Schwenkteil'], *fl(daumen_ebene()[0], 4), round(daumen_ebene()[1], 2)])


for _i in range(1, 23): motor_tauschen(_i)
for _i in (23, 24): sockel_tauschen(_i)
for _r, _s in enumerate(SEILE):
    if _s['motor']: (daumen_seil_ersetzen if _s['gruppe'] == 'D' and _s['motor'] != 17 else seil_ersetzen)(_r)
for _i in range(1, 23): nachspannen(_i)


# ------------------------------------------------------------------ Durchspielen
def aufloesen(z):
    """Zug mit d=None und art schraube: jede Schraube in ihre eigene Richtung"""
    return [tuple(-I[k]['a']) if z.get('art') == 'schraube' else z['d'] for k in z['ids']]
def durchspielen(auf, vorher=None):
    """-> je Zug (Schritt-Nr, Zug, da, verschoben) in der Lage VOR dem Einbau dieses Zugs. Prueft nebenbei, dass am Ende alles wieder am Platz ist.
    vorher: Liste, bekommt (da, verschoben) am Anfang von jedem Schritt"""
    da, wo, out = set(ALLE) | {k for k in MITTE if int(k[-2:]) == auf['m']}, {}, []; ganz = set(da)
    for n, s in enumerate(auf['schritte']):
        for k, v in s.get('vor', {}).items(): da.add(k); wo[k] = np.array(v, float)
        if vorher is not None: vorher.append((set(da), dict(wo)))
        zz = [z for z in s['zuege'] if not z.get('schon')]
        for z in (zz[::-1] if s.get('ab') else zz):
            d = aufloesen(z)
            if s.get('ab'):
                assert all(k in da for k in z['ids']), (auf['id'], s['titel'], z['ids'][:2])
                out.append((n, z, da - set(z['ids']), dict(wo)))
                for k, r in zip(z['ids'], d):
                    if s.get('zurueck'): continue
                    if z.get('haengt'): wo[k] = wo.get(k, 0) + np.array(r) * z['w']
                    else: da.discard(k); wo.pop(k, None)
            else:
                for k, r in zip(z['ids'], d):
                    assert z.get('haengt') and k in da or k not in da or 'Sockel' in k or k in wo, (auf['id'], s['titel'], k)
                    if z.get('haengt'): wo[k] = wo.get(k, 0) - np.array(r) * z['w']
                    else: da.add(k); wo.pop(k, None)
        wo = {k: v for k, v in wo.items() if np.abs(v).max() > 1e-6}
    assert da == ganz and not wo, (auf['id'], 'am Ende fehlt', list(ganz - da)[:4], list(wo)[:4]); return out


_ecken = {}
def ecken_von(k):
    if k not in _ecken: m = I[k]['m'].to_mesh(); _ecken[k] = np.asarray(m.vert_properties, float)[:, :3][np.asarray(m.tri_verts)]
    return _ecken[k]


def rohr_ecken(n=6, r=1.0):
    """alle Schlaeuche als sechseckige Rohre (Dreiecke), sie verdecken auch"""
    if 'rohre' not in _ecken:
        out = []
        for s in SEILE:
            q = np.asarray(s['rohr'], float); t = np.gradient(q, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]; u = np.cross(t, (.31, .17, .93)); u /= np.linalg.norm(u, axis=1)[:, None]; v = np.cross(t, u)
            K = np.stack([q + r * (u * np.cos(w) + v * np.sin(w)) for w in np.arange(n) * 2 * np.pi / n], 1); L = np.roll(K, -1, 1); out += [np.stack([K[:-1], L[:-1], K[1:]], 2).reshape(-1, 3, 3), np.stack([L[:-1], L[1:], K[1:]], 2).reshape(-1, 3, 3)]
        _ecken['rohre'] = np.concatenate(out)
    return _ecken['rohre']


def blicke_suchen(a):
    """Von wo sieht man die Punkte am besten? Ein Sichtstrahl je Punkt und Richtung: moeglichst alle frei und nahe an der Wunsch-Richtung"""
    name, da, wo, punkte, wunsch, vorn = a; punkte = np.asarray(punkte, float); p = punkte.mean(0); punkte = punkte - p; r0 = np.linalg.norm(punkte, axis=1).max(); wunsch = np.asarray(wunsch, float) / np.linalg.norm(wunsch); ecken = []; WEG = 140.0
    for k in da:
        if k not in I: continue
        q = np.array(I[k]['m'].bounding_box()) + np.tile(wo.get(k, np.zeros(3)), 2)
        if np.linalg.norm(np.maximum(0, np.maximum(q[:3] - p, p - q[3:]))) < WEG: ecken.append(ecken_von(k) + wo.get(k, 0))
    ecken.append(rohr_ecken()); E = np.concatenate(ecken) - p; M = E.mean(1); R = np.linalg.norm(E - M[:, None], axis=2).max(1); best = None
    grob = [(h, w) for h in range(-55, 66, 20) for w in range(0, 360, 24)]
    alle = []
    for runde in (0, 1):                                                                   # erst grob ringsum, dann fein um die drei besten Blicke
        for h, w in grob if not runde else sorted({(h0 + i, (w0 + j) % 360) for _, h0, w0 in sorted(alle, reverse=True)[:3] for i in (-10, 0, 10) for j in (-12, 0, 12) if abs(h0 + i) < 66}):
            d = np.array([np.cos(np.radians(h)) * np.cos(np.radians(w)), np.cos(np.radians(h)) * np.sin(np.radians(w)), np.sin(np.radians(h))])
            if d @ vorn < .25: continue                                                    # so schraeg sieht man nicht mehr hinein
            x = np.cross((0, 0, 1), d); x /= np.linalg.norm(x); y = np.cross(d, x); L = M @ d; nah = (L > -R - r0) & (L < WEG) & (np.hypot(M @ x, M @ y) < r0 + R); T = E[nah]; zu = np.zeros(len(punkte), bool)
            if len(T):                                                                     # Dreiecke in der Ebene quer zum Blick: liegt der Strahl drin und davor?
                X, Y, Z = T @ x, T @ y, T @ d; fl = (X[:, 1] - X[:, 0]) * (Y[:, 2] - Y[:, 0]) - (X[:, 2] - X[:, 0]) * (Y[:, 1] - Y[:, 0]); gut = np.abs(fl) > 1e-9; X, Y, Z, fl = X[gut], Y[gut], Z[gut], fl[gut]
                for n, (u, v, w0) in enumerate(zip(punkte @ x, punkte @ y, punkte @ d)):
                    b1 = ((u - X[:, 0]) * (Y[:, 2] - Y[:, 0]) - (X[:, 2] - X[:, 0]) * (v - Y[:, 0])) / fl; b2 = ((X[:, 1] - X[:, 0]) * (v - Y[:, 0]) - (u - X[:, 0]) * (Y[:, 1] - Y[:, 0])) / fl
                    zu[n] = np.any((b1 >= 0) & (b2 >= 0) & (b1 + b2 <= 1) & (Z[:, 0] + b1 * (Z[:, 1] - Z[:, 0]) + b2 * (Z[:, 2] - Z[:, 0]) > w0 + .3))
            s = -4 * zu.mean() + d @ wunsch + .15 * d[2]
            alle.append((s, h, w))
            if best is None or s > best[0]: best = (s, d, zu.mean())
    return name, [round(float(x), 2) for x in best[1]], round(float(best[2]), 2)


def probe(a):
    """Ein Zug: Weg frei? Eine Schraube: kommt das Werkzeug heran?"""
    import pruefer as P
    titel, z, fehlt, wo = a; ids = z['ids']; da = [k for k in ALLE if k not in fehlt]; ver = dict(wo)
    fest = [(k, I[k]['m'].translate(tuple(ver[k])) if k in ver else I[k]['m']) for k in da if 'Stoff' not in k]; W = P.Welt(fest); out = []
    if z.get('art') == 'mitte':                                                            # kleiner Kreuz-Schraubendreher: gerade, sonst bis 2 Grad schraeg
        k = ids[0]; p, o = MITTE[k]['p'] + ver.get(k, 0), -MITTE[k]['a']; i = int(k[-2:]); r = 1.5 if i in UNTEN else 2.0; gut = None
        for g in (0, 1, 2):
            for q in (P.rund(o, 12) if g else [o]):
                e = o * np.cos(np.radians(g)) + q * np.sin(np.radians(g)) if g else o
                if W.schnitt(P.stab(p + o * .1, e, 70, r))[0] < .3: gut = g; break
            if gut is not None: break
        return [(titel, k, gut is not None, 'Klinge %.0f mm, %s Grad schräg' % (2 * r, gut), W.schnitt(P.stab(p + o * .1, o, 70, r))[1][:3] if gut is None else '')]
    if z.get('art') == 'schraube':
        if 'schwenk' in z: dreht, Q = PR.daumen_schwenk(I, z['schwenk']); fest = [(k, m.transform(Q)) if k in dreht else (k, m) for k, m in fest]
        for k in ids:
            x = I[k]; rest = P.Welt(fest); a_ = x['a']; kopf = x['p'] - x['p'] @ a_ * a_ + a_ * x['h'][0]; f = P.frei_weg(x['m'], rest, -a_, x['h'][1] - x['h'][0] + 4, 1.0); w = P.werkzeug(kopf, -a_, rest, 1.75 if 'M4' in x['satz'] else 1.2 if 'Senkkopf' in x['satz'] else 1.5)
            out.append((titel, k, f[0] and w[0] in ('gerade', 'kugel', 'winkel'), '%s %s' % w[:2], f[2][:2] if not f[0] else w[2][:2] if w[0] != 'gerade' else ''))
        return out
    fz = P.V([I[k]['m'].translate(tuple(ver[k])) if k in ver else I[k]['m'] for k in ids if k in I])
    if 'versatz' in z: fz = fz.translate(tuple(np.asarray(z['versatz']) - (0 if not any(k in ver for k in ids) else np.asarray(ver[ids[0]]))))
    f = P.frei_weg(fz, W, z['d'], z['L'], 1.0); return [(titel, ids[0], f[0], '%.0f mm frei' % z['L'], f[2][:3] if not f[0] else '')]


def griffe(i):
    """Passt AB_* noch? Schalen, die dem Inbus oder der Hand im Weg stehen. Dazu: Werkzeug an Spann- und Klemm-Schraube ohne diese Schalen, Welle unter der angehobenen Rolle"""
    import pruefer as P
    y, z = achse(i, 'y'), achse(i, 'z'); R = rahmen(i)[:3]
    kasten = lambda a, b: P.Manifold.cube(tuple(float(v - u) for u, v in zip(a, b))).translate(tuple(float(u) for u in a)).transform(R)      # noqa: E731
    raum = dict(spann=P.stab(welt(i, (-18.6, 11, 35.75)), y, 60, 1.5), klemme=P.stab(welt(i, (0, -6, 41.6)), z, 60, 5), loch=kasten((-14, -14, 29), (14, 45, 46)), motor=kasten((-28, 11, -5), (13, 60, 29)))
    v = {a: {n: (q ^ I['Haut ' + n]['m']).volume() for n in SCHALEN} for a, q in raum.items()}; dicht = lambda a, g: {n for n in SCHALEN if v[a][n] > g}      # noqa: E731
    dazu = lambda s: s | {n.replace('hinten', 'vorn') for n in s if 'hinten' in n}                       # noqa: E731  hinten geht erst ab, wenn vorn ab ist
    g = sum(v['loch'].values()); rolle = {n for n in SCHALEN if v['loch'][n] > .25 * g}
    # Fuer den Ausbau vom Motor zaehlt nur der gepruefte Weg (probe), hier nur Spannen und Seil
    soll = dict(spann=dazu(dicht('spann', 5)), seil=dazu(dicht('spann', 5) | dicht('klemme', 30) | rolle)); out = []
    for a, t in (('spann', AB_SPANN), ('seil', AB_SEIL)): out.append(('Schalen fürs ' + a, 'Motor %02d' % i, set(ab(t, i)) >= soll[a], '+'.join(sorted(t[i])), '' if set(ab(t, i)) == soll[a] else sorted(soll[a])))
    haut = {k for k in ALLE if k.startswith('Haut ') or ('satz' in I[k] and '(Haut)' in I[k]['satz'])}
    def werk(weg, k, r, v0=None):
        W = P.Welt([(q, I[q]['m'].translate(v0) if v0 and q in rad(i) else I[q]['m']) for q in ALLE if q not in weg]); x = I[k]; a_ = x['a']; p = x['p'] - x['p'] @ a_ * a_ + a_ * x['h'][0] + (np.array(v0) if v0 else 0); return P.werkzeug(p, -a_, W, r)
    def schrauben_weg(s): return {'Haut ' + n for n in s} | {k for q in schalen(s) for k in q['ids']}
    w = werk(schrauben_weg(ab(AB_SPANN, i)), spann(i), 1.5); out.append(('Inbus an der Spann-Schraube', 'Motor %02d' % i, w[0] == 'gerade', '%s %s' % w[:2], w[2][:2]))
    v0 = tuple(float(x) for x in nach_welt(i, (KNAPP, AUS, HUB))) if i in UNTEN else None
    w = werk(schrauben_weg(ab(AB_SEIL, i)), klemme(i), 1.2, v0); out.append(('Inbus an der Klemme', 'Motor %02d' % i, w[0] == 'gerade', '%s %s' % w[:2], w[2][:2]))
    welle = P.stab(welt(i, (0, 0, 27.0)), z, 3.7, 2.4); m = F.modul(i); W = P.Welt([(k, I[k]['m'].translate(tuple(z * HUB)) if k in rad(i) else I[k]['m']) for k in ALLE if k not in haut and k not in (m['servo'], m['platte']) and k not in S('Motor-Halter an Achse', F.nah(i))])
    f = P.frei_weg(P.V([I[m['servo']]['m'], welle]), W, y, 60, 1.0); out.append(('Motor mit Welle unter der Rolle durch', 'Motor %02d' % i, f[0], '60 mm frei', f[2][:3] if not f[0] else '')); return out


def blick_aufgaben():
    """Seil-Enden an der Hand, dazu je Motor Spann-Schraube, Rolle und Motor-Ausbau"""
    BLICKE.clear(); out = []
    for a in AUFTRAEGE:
        L = []; durchspielen(a, L); bei = lambda titel: L[next(n for n, s in enumerate(a['schritte']) if s['titel'] == titel)]      # noqa: E731
        if a['art'] == 'seil':
            r = a['seil']; h, d = SEILE[r]['huelse']; d = np.asarray(d, float); da, wo = bei('Neues Seil einfädeln'); v = wo.get('Daumen Schwenkteil') if SEILE[r]['gruppe'] == 'D' else None; h = np.asarray(h) + (0 if v is None else v)
            out.append(('ende%02d' % r, da, wo, [h + d * x for x in (0, 1, 2, 3, 4, 6, 8, 11, 15, 20)], d + (0, -.3, .1), d))
            if v is not None: out.append(('platte%02d' % r, da, wo, [platten_loch(r) + v * x for x in (0, .05, .1, .2, .35)], (.4, -.1, .9), v / WEIT))
        if a['art'] == 'seil' and a['m'] in UNTEN: q = np.asarray(SEILE[r]['seil'], float); e = rolle_punkte(r)[2]; z = np.asarray(nach_welt(a['m'], (0, .7, .7))); out.append(('rohr%02d' % r, *bei('Neues Seil einfädeln'), [q[e] + (q[e - 1] - q[e]) * x for x in (0, .5, 1)] + [q[e] + z * x for x in (3, 7, 12)], blick(a['m']), achse(a['m'], 'z')))
        if a['art'] == 'motor' and a['m'] <= 22:
            i = a['m']; da, wo = bei('Rolle abziehen'); k = spann(i); kopf = I[k]['p'] - I[k]['p'] @ I[k]['a'] * I[k]['a'] + I[k]['a'] * I[k]['h'][0]
            kreis = lambda m, r: [m + achse(i, 'x') * r * np.cos(q) + achse(i, 'y') * r * np.sin(q) for q in np.arange(8) * np.pi / 4]      # noqa: E731
            out += [('spann%02d' % i, da, wo, [kopf - I[k]['a'] * q for q in (.4, 2, 5, 9, 14)], blick(i, 'spann'), achse(i, 'y')), ('rolle%02d' % i, da, wo, kreis(welt(i, (0, 0, 46)), 2) + kreis(welt(i, (0, 0, 46)), 9), blick(i), achse(i, 'z')),
                    ('aussen%02d' % i, da, wo, [welt(i, (x, 18, z)) for x in (-16, -5, 6) for z in (4, 13, 22)], blick(i, 'aussen'), achse(i, 'y'))]
    return out


if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    t = time.time(); alle_, wie = {}, 0
    if 'blicke' in sys.argv:                                                               # nur neu suchen, wenn sich an Teilen, Schlaeuchen oder Ablaeufen etwas geaendert hat
        import hashlib, inspect
        war, auf_ = BLICKE.get('_stand'), blick_aufgaben(); h = hashlib.sha1(inspect.getsource(blicke_suchen).encode()); r2 = lambda x: np.round(np.asarray(x, float), 1).tolist()      # noqa: E731
        for k in sorted(I): h.update(repr((k, r2(I[k]['m'].bounding_box()), round(I[k]['m'].volume()))).encode())
        h.update(repr([(n, sorted(da), sorted((k, r2(v)) for k, v in wo.items()), r2(p), r2(w), r2(v)) for n, da, wo, p, w, v in auf_]).encode()); h.update(repr([r2(s['rohr']) for s in SEILE]).encode()); h = h.hexdigest()
        if h == war: print('%d Blicke, unverändert | %.0f s' % (len(auf_), time.time() - t)); sys.exit()
        with ProcessPoolExecutor(8) as ex: e = list(ex.map(blicke_suchen, auf_, chunksize=2))
        json.dump({'_stand': h, **{n: d for n, d, _ in e}}, open(_f, 'w', encoding='utf-8'), indent=0); print('%d Blicke, am meisten verdeckt: %s | %.0f s' % (len(e), sorted(((v, n) for n, d, v in e), reverse=True)[:4], time.time() - t)); sys.exit()
    for a in AUFTRAEGE:
        for n, z, da, wo in durchspielen(a):
            wie += 1
            if z.get('frei') or z.get('gebaut'): continue                                  # Stoff und Tisch-Arbeit; Hand-Deckel sind in pruefen.py gerechnet
            fehlt = frozenset(k for k in ALLE if k not in da); s = (tuple(z['ids']), fehlt, tuple(sorted((k, tuple(np.round(v, 2))) for k, v in wo.items()))); alle_.setdefault(s, (a['id'] + ' ' + a['schritte'][n]['titel'], z, fehlt, tuple((k, tuple(v)) for k, v in wo.items())))
    with ProcessPoolExecutor(8) as ex:
        erg = [e for l in ex.map(probe, alle_.values(), chunksize=4) for e in l] + [e for l in ex.map(griffe, range(1, 23), chunksize=2) for e in l]
    schlecht = [e for e in erg if not e[2]]
    for e in erg:
        if not e[2] or e[4]: print('  %-7s %-44s %-46s %s %s' % ('FEHLER' if not e[2] else 'Hinweis', e[0], str(e[1])[:46], e[3], [(q[0][:26], round(q[1], 1)) if isinstance(q, tuple) else q for q in e[4]]))
    n = [sum(a['art'] == q for a in AUFTRAEGE) for q in ('motor', 'seil', 'spannen')]
    print('%d Motoren, %d Seile, %d mal Spannen, %d Schritte | %d Handgriffe, %d verschiedene geprüft, %d FEHLER | %.0f s' % (*n, sum(len(a['schritte']) for a in AUFTRAEGE), wie, len(erg), len(schlecht), time.time() - t))
    sys.exit(bool(schlecht))
