"""Die Bau-Anleitung: Kapitel -> Schritte -> Zuege. Ein Zug legt Teile in eine Baugruppe ('arm' ist die Haupt-Baugruppe).
pruefen.py rechnet jeden Zug nach (Weg frei? Inbus frei?), daten.py macht daraus die Seite web/bauen.html."""
import numpy as np
from teile import laden, seile
I = laden()
SEILE, MODS = seile()

# ------------------------------------------------------------------ Teile finden
def satz(art, ort, wahl=None):
    r = [k for k, x in I.items() if k[:2] == art + '|' and '(' + ort + ')' in x['satz'] and (wahl is None or wahl(k))]
    assert r, (art, ort)
    return r
S = lambda ort, wahl=None: satz('S', ort, wahl)
M = lambda ort, wahl=None: satz('M', ort, wahl)
def mitte(k):
    b = I[k]['m'].bounding_box(); return (np.array(b[:3]) + np.array(b[3:])) / 2
def nah(i):
    """Gehoert die Schraube zu Motor i (1..22)?"""
    Mi = np.linalg.inv(MODS[i - 1]['M'])
    def f(k):
        q = Mi[:3, :3] @ mitte(k) + Mi[:3, 3]; return -28 < q[0] < 14 and -21 < q[1] < 16 and -4 < q[2] < 44
    return f
def an(*teile):
    return lambda k: any(I[t]['m'].min_gap(I[k]['m'], 1.0) < 0.2 for t in teile)
def ort(achse, lo, hi):
    return lambda k: lo < mitte(k)[achse] < hi
kurz8 = lambda k: 'M3×8 +' in I[k]['satz']
SEITE = {}
for i, m in enumerate(MODS): SEITE.setdefault(m['seite'], []).append(i + 1)
RAUS = dict(links=(-1, 0, 0), rechts=(1, 0, 0), unten=(0, 1, 0), oben=(0, -1, 0))
LANG = dict(Zeige='Zeigefinger', Mittel='Mittelfinger', Ring='Ringfinger', Klein='Kleiner Finger')

# ------------------------------------------------------------------ Schreibhilfe
KAPITEL, SCHRITTE, DA = [], [], {}
def K(name, info): KAPITEL.append(dict(name=name, info=info))
def schritt(titel, *text, tipp='', **e):
    SCHRITTE.append(dict(kap=len(KAPITEL) - 1, titel=titel, text=list(text), tipp=tipp, zuege=[], **e))
def z(bg, ids, art='teil', **e):
    """Zug: ids in die Baugruppe bg. art teil | mutter | schraube. Extras: zusammen, d (Richtungen), ohne, frei, werkzeug, weg_liste, versatz, daumen (so viel Grad geschwenkt) ..."""
    ids = [ids] if isinstance(ids, str) else list(ids); da = DA.setdefault(bg, [])
    SCHRITTE[-1]['zuege'].append(dict(bg=bg, ids=ids, art=art, da=list(da), **e))
    da += [k for k in ids if k not in da]
def fuege(bg, quelle, **e): z(bg, DA[quelle], gruppe=True, zusammen=True, quelle=quelle, **e)

# ------------------------------------------------------------------ 1 Elektronik
K('Elektronik', 'Zuerst die Bodenplatte. Mit ihr kannst du jeden Motor testen, bevor er eingebaut wird.')
schritt('Muttern in die Bodenplatte', 'Drehe die Platte um und lege die Muttern von unten in ihre Taschen.', tipp='Ein kleiner Tropfen Sekundenkleber neben die Mutter hält sie fest. Der Kleber darf nicht ins Gewinde.')
z('boden', 'Bodenplatte'); z('boden', M('ESP32 und Platinen') + M('Strom-Messer') + M('Buchse und Klemmen') + M('Bodenplatte an Haube'), 'mutter')
schritt('ESP32 einsetzen', 'Schiebe die Platine schräg unter die 2 Haken und klappe sie nach unten.', 'Halte sie mit 2 Laschen fest.')
esp = ['Halte-Lasche #%d' % i for i in range(1, 7) if I['ESP32']['m'].min_gap(I['Halte-Lasche #%d' % i]['m'], 5) < 1.0]
pca = ['Halte-Lasche #%d' % i for i in range(1, 7) if 'Halte-Lasche #%d' % i not in esp]
z('boden', 'ESP32', schwenk=True); z('boden', esp); z('boden', S('ESP32 und Platinen', an(*esp)), 'schraube')
schritt('Die 2 Motor-Platinen', 'Lege beide Platinen auf ihre Ecken. Jede bekommt 2 Laschen.', 'Platine A ist für die Motoren 01 bis 12, Platine B für 13 bis 24.', tipp='Bei Platine B muss vorher die Lötbrücke A0 geschlossen werden, damit sie eine eigene Adresse hat.')
z('boden', ['PCA9685 1', 'PCA9685 2']); z('boden', pca); z('boden', S('ESP32 und Platinen', an(*pca)), 'schraube')
schritt('Der Strom-Messer', 'Löte die Schraubklemme an, dazu 4 Stifte bei Vcc, GND, SCL und SDA. Schließe auch die kleine Lötbrücke A1.',
        'Lege ihn auf seine Ecken, die Schraubklemme zeigt nach rechts. Halte ihn mit 2 Laschen fest.', tipp='Er misst den Strom aller Motoren. So merkt die Hand, wenn ein Finger festsitzt. Die 4 anderen Löcher bleiben leer, dort liegt eine Lasche auf.', blick=(-0.35, 0.71, 0.61))
z('boden', 'Strom-Messer'); z('boden', ['Halte-Lasche #7', 'Halte-Lasche #8']); z('boden', S('Strom-Messer'), 'schraube')
schritt('Strom-Buchse und Klemmen', 'Lege die Buchse in ihren Halter und schraube den Bügel darüber.', 'Lege die 3 Hebel-Klemmen nebeneinander ein, die lange nach vorn. Die Öffnungen zeigen nach innen.')
z('boden', ['Buchse', 'Wago']); z('boden', ['Bügel Buchse', 'Bügel Wago']); z('boden', S('Buchse und Klemmen'), 'schraube')
schritt('Elkos und Kabel', 'Binde die 2 Elkos mit Kabelbindern auf ihre Böcke. Je einer gehört an V+ und GND einer Platine.',
        'Schließe die Strom-Kabel an. Der Kippschalter bleibt mit seinen 2 Kabeln noch lose daneben liegen.', 'Stecke die 14 Daten-Kabel: 5 vom ESP32 zu Platine A, 5 von Platine A zu Platine B und 4 von Platine B zum Strom-Messer.',
        app='kabel-strom', kabel=lambda k: k['g'] in 'sd' and k['id'] not in ('s2', 's3'), tipp='Achtung beim Elko: Der helle Streifen gehört an GND.')
z('boden', ['Elko 1', 'Elko 2'])
schritt('ESP32 mit dem Handy verbinden', 'Stecke den ESP32 mit dem USB-Kabel an den PC und spiele sein Programm auf. Danach blinkt seine kleine Lampe.',
        'Öffne am Handy die WLAN-Einstellungen und wähle „Roboterhand“. Das Passwort ist „roboterhand“. Fragt das Handy wegen fehlendem Internet, bleib trotzdem verbunden.',
        'Tippe hier auf „Hand verbinden“, dann auf „Verbinden“ und erlaube den Zugriff auf Geräte im lokalen Netzwerk.', bg='boden', zeig=['ESP32'], app='verbinden',
        tipp='Das Aufspielen kann Claude machen: Schreib einfach „ESP32 steckt“. Hierher zurück kommst du in der App mit „Bauen“.')

# ------------------------------------------------------------------ 2 Motoren am Tisch
GROSS = [i for i in range(1, 23) if MODS[i - 1]['rolle'].endswith(' Glieder')]; KLEIN = [i for i in range(1, 23) if i not in GROSS]      # die 4 mit dem G haben eine flachere Rille
def scheibe(i): return 'Seilscheibe groß #%d' % (GROSS.index(i) + 1) if i in GROSS else 'Seilscheibe #%d' % (KLEIN.index(i) + 1)
def modul(i): return dict(halter='Servo-Halter #%d' % i, servo='SG90 #%d' % i, platte='Klemmplatte %02d' % i, horn='Servo-Horn #%d' % i, scheibe=scheibe(i), schlitten='Spann-Schlitten #%d' % i)
def richt(i, k): return tuple(float(x) for x in MODS[i - 1]['M'][:3, 'xyz'.index(k[1])] * (1 if k[0] == '+' else -1))
K('22 Motoren am Tisch', 'Diese 4 Schritte machst du für jeden Motor. Tippe seine Nummer an.')
def motor_schritte(titel, texte, tipp, tu):
    schritt(titel, *texte, tipp=tipp, varianten=[])
    kopf = SCHRITTE.pop()
    for i in range(1, 23):
        SCHRITTE.append(dict(kap=kopf['kap'], titel=titel, text=[], tipp='', zuege=[])); tu(i); v = SCHRITTE.pop(); v['nr'] = i; kopf['varianten'].append(v)
    SCHRITTE.append(kopf)
def m1(i):
    m = modul(i); g = 'mod%d' % i
    z(g, m['halter']); z(g, S('Seile spannen', nah(i)), 'schraube', d=[richt(i, '+z')], werkzeug=0, weg=40)
    z('schl%d' % i, m['schlitten']); z('schl%d' % i, M('Seile spannen', nah(i)), 'mutter'); fuege(g, 'schl%d' % i, d=[richt(i, '-y')])
def m2(i):
    m = modul(i); g = 'mod%d' % i; z(g, m['servo'], d=[richt(i, '+y')]); z(g, m['platte'], d=[richt(i, '+y')])
def m3(i):
    m = modul(i); g = 'rad%d' % i; z(g, m['scheibe']); z(g, M('Seile klemmen', nah(i)), 'mutter'); z(g, m['horn'], d=[richt(i, '-z')])
def m4(i): fuege('mod%d' % i, 'rad%d' % i, d=[richt(i, '+z')])
motor_schritte('Halter und Spanner', ['Lege die Spann-Schraube von der Seite in den Halter.', 'Stecke die Mutter in den roten Schlitten. Schiebe ihn von innen in den Halter und drehe die Schraube ein paar Umdrehungen hinein.'],
               'Die Schraube nur locker eindrehen. Mit ihr spannst du später das Seil nach.', m1)
motor_schritte('Motor einsetzen', ['Schiebe den Motor von außen in den Halter. Das Kabel kommt in den Kabel-Schlitz.', 'Lege die Klemmplatte mit der richtigen Nummer darauf.'],
               'Klebe die Platte mit einem Stück Klebeband fest, bis der Motor am Arm sitzt. Die 2 langen Schrauben kommen erst dann.', m2)
motor_schritte('Rolle vorbereiten', ['Lege die Mutter von unten in die Rolle.', 'Drücke den Kreuz-Hebel aus der Motor-Tüte darüber. Er deckt die Mutter zu.'],
               'Die 4 Rollen mit dem G gehören zu den Motoren %s und %02d. Ihre Rille ist flacher, damit ziehen sie mehr Seil.' % (', '.join('%02d' % i for i in GROSS[:-1]), GROSS[-1]), m3)
motor_schritte('Rolle aufstecken', ['Stelle den Motor in der App unter „Motoren“ auf seinen Einbau-Winkel.', 'Stecke die Rolle so auf, dass die Klemm-Schraube nach oben zeigt wie im Bild. Drehe die kleine Schraube aus der Motor-Tüte in die Mitte.'],
               'Der Winkel ist wichtig: Sonst ist der Motor am Ende, bevor der Finger ganz gebeugt ist.', m4)
SCHRITTE[-1]['app'] = 'motoren'

# ------------------------------------------------------------------ 3 Arm
K('Achse und Drehplatte', 'Das Rückgrat vom Arm. Vorn heißt: zur Hand. Oben heißt: die offene Seite der Achse.')
seitlich = [i for i in range(1, 23) if MODS[i - 1]['seite'] != 'oben']
schritt('Muttern in die Achse', 'Lege alle Muttern in ihre Taschen. Die Motor-Muttern kommen von innen, die am Fuß von außen.', tipp='Jede Mutter mit einem Tropfen Sekundenkleber sichern. Später kommst du an viele nicht mehr heran.')
z('arm', 'Viereck-Achse'); z('arm', [k for i in seitlich for k in M('Motor-Halter an Achse', nah(i))], 'mutter')
z('arm', M('Achse an Drehplatte') + [k for k in M('Deckel') if not kurz8(k)] + M('Haut', an('Viereck-Achse')), 'mutter')
schritt('Vorderrohr anschrauben', 'Lege die Muttern ins Vorderrohr und schiebe es vorn auf die Achse.', 'Drehe die 6 Senkkopf-Schrauben von innen hinein.', tipp='Hier brauchst du den Winkel-Schlüssel: das kurze Ende in die Schraube, das lange schwenken.')
z('rohr', 'Vorderrohr'); z('rohr', M('Achse an Vorderrohr') + M('Haut', an('Vorderrohr')), 'mutter'); fuege('arm', 'rohr', d=[(0, 0, 1)]); z('arm', S('Achse an Vorderrohr'), 'schraube')
schritt('Drehplatte anschrauben', 'Lege 4 Muttern von oben und 3 Muttern unten in die Nabe.', 'Setze die Achse auf die Platte und drehe die 6 Schrauben von unten fest.')
z('dreh', 'Drehplatte'); z('dreh', M('Drehteller an Drehplatte') + M('Hauptrad an Nabe'), 'mutter'); fuege('arm', 'dreh', d=[(0, 0, -1)]); z('arm', S('Achse an Drehplatte'), 'schraube')
schritt('Drehteller anschrauben', 'Drehe das untere Blech um 45°. Dann siehst du die Löcher vom oberen Blech.', 'Schraube das obere Blech mit 4 Senkkopf-Schrauben fest. Sie müssen ganz im Blech verschwinden.')
z('arm', ['Drehteller Blech oben', 'Drehteller Kugelring', 'Drehteller Blech unten'], zusammen=True, d=[(0, 0, -1)]); z('arm', S('Drehteller an Drehplatte'), 'schraube', ohne=['Drehteller Blech unten'])

# ------------------------------------------------------------------ 4 Sockel
K('Sockel', 'Danach steht der Arm von selbst, und du hast beide Hände frei.')
schritt('Haube vorbereiten', 'Drehe die Haube um. Lege 4 Muttern in die Pfosten und 4 in die Motor-Böcke.', 'Löse die 2 Kabel vom Kippschalter: eins aus Klemme 1, eins aus dem Strom-Messer. Schraube den Schalter von innen in die Rückwand.')
z('haube', 'Haube'); z('haube', M('Zahnrad-Schutz an Haube') + M('Sockel-Motoren'), 'mutter'); z('haube', 'Schalter')
schritt('Haube an den Drehteller', 'Lege 4 Muttern auf das untere Blech, in den schmalen Spalt.', 'Schiebe die Haube über das Rohr der Drehplatte und drehe 4 Schrauben von unten fest.', tipp='Halte die Muttern mit Klebeband im Spalt. Danach muss sich der Teller frei drehen.')
z('arm', M('Drehteller an Haube'), 'mutter'); fuege('arm', 'haube', d=[(0, 0, -1)]); z('arm', S('Drehteller an Haube'), 'schraube')
schritt('Großes Zahnrad', 'Schiebe das Zahnrad von unten auf das Rohr.', 'Drehe die erste Schraube von hinten ein. Drehe den Arm um ein Drittel weiter, dann kommt die nächste an dieselbe Stelle.')
z('arm', 'Hauptrad', d=[(0, 0, -1)]); z('arm', S('Hauptrad an Nabe'), 'schraube', drehen=True)
schritt('Sockel-Motoren 23 und 24', 'Stelle beide Motoren in der App auf 90° und den Arm genau nach vorn.', 'Stecke die kleinen Zahnräder auf. Setze jeden Motor von unten ein und schraube ihn mit 2 langen Schrauben fest.', tipp='Beide Motoren müssen gleichzeitig passen. Klemmt es, versetze ein Zahnrad um einen Zahn.')
for i in (1, 2):
    z('sv%d' % i, 'SG90 Sockel #%d' % i); z('sv%d' % i, 'Servo-Rad #%d' % i)
for i in (1, 2): fuege('arm', 'sv%d' % i, d=[(0, 0, -1)])
z('arm', S('Sockel-Motoren'), 'schraube')
schritt('Zahnrad-Schutz', 'Lege in jede Hälfte 2 Muttern. Schraube beide Hälften unter die Zahnräder.', 'Jetzt kann kein Kabel mehr in die Zähne kommen.')
for j in (1, 2):
    s_ = mitte('Zahnrad-Schutz #%d' % j)[1] > 0; z('schutz%d' % j, 'Zahnrad-Schutz #%d' % j); z('schutz%d' % j, M('Kabel-Riegel', lambda k, s_=s_: (mitte(k)[1] > 0) == s_), 'mutter')
for j in (1, 2): fuege('arm', 'schutz%d' % j, d=[(0, 0, -1)])
z('arm', S('Zahnrad-Schutz an Haube'), 'schraube')

# ------------------------------------------------------------------ 5 Handgelenk
seil = lambda *g: [i for i, s in enumerate(SEILE) if (s['gruppe'], s['name'].split(' ')[0]) in g or s['gruppe'] in g]
K('Handgelenk', 'Ein Kreuz-Gelenk: Es beugt vor und zurück und zur Seite.')
schritt('Kreuz in die Gabel', 'Lege die 4 Stoppmuttern von vorn in die Taschen vom Kreuz.', 'Setze das Kreuz zwischen die Gabel und drehe die 2 dicken M4-Schrauben ein.', tipp='Nur so fest, dass sich das Kreuz leicht dreht, aber nicht wackelt.')
b_ = [k for k in M('Achse beugen') + M('Achse seitlich') if an('Kreuz')(k)]; g_ = [k for k in M('Achse beugen') + M('Achse seitlich') if k not in b_]
z('kreuz', 'Kreuz'); z('kreuz', b_, 'mutter')
if g_: z('arm', g_, 'mutter')
fuege('arm', 'kreuz', d=[(0, 0, 1)]); z('arm', S('Achse beugen'), 'schraube')
schritt('Handwurzel auf das Kreuz', 'Lege die 4 Muttern hinten in die Handwurzel.', 'Setze sie auf das Kreuz und drehe die anderen 2 M4-Schrauben ein.')
z('wurzel', 'Handwurzel'); z('wurzel', M('an Handwurzel'), 'mutter'); fuege('arm', 'wurzel', d=[(0, 0, 1)]); z('arm', S('Achse seitlich'), 'schraube')
schritt('Seile vom Handgelenk', 'Stecke die 8 Schläuche von innen in ihre Sitze.', 'Fädle die 8 Seile von vorn ein, bis die Hülse am Absatz anliegt. Den 4 Seilen zum Beugen hilfst du mit der Pinzette in das Loch gegenüber.', 'Ziehe jetzt schon den Stoff-Ärmling über den Arm und schiebe ihn weit nach hinten.', tipp='Das geht nur jetzt: Sitzt die Hand einmal drauf, kommst du hier nicht mehr hin. Die 4 Schläuche zum Kreuz liegen mit Absicht in einem Bogen. Kürze sie nicht.', seile=seil('HG'), schlauch=1, seil=1, bg='arm')

# ------------------------------------------------------------------ 6 Finger
K('Vier Finger', 'Jeder Finger besteht aus 3 Gliedern und einem Träger. Alle 4 gehen gleich.')
for n, f in LANG.items():
    ge = [k for k, x in I.items() if '(' + f + ' Gelenk' in x['satz']]
    mu, sc = [sorted([k for k in ge if k[0] == q], key=lambda k: -mitte(k)[2]) for q in 'MS']
    schritt(f + ': Spitze', 'Lege die Mutter in das Mittelglied, stecke das Endglied hinein und drehe die Schraube ein.', tipp='Bewege das Gelenk: Es soll von selbst fallen, aber nicht wackeln.')
    z('s_' + n, n + ' Mittelglied'); z('s_' + n, [mu[0]], 'mutter'); z('s_' + n, n + ' Endglied', d=[(0, 0, 1)]); z('s_' + n, [sc[0]], 'schraube')
    schritt(f + ': Grundglied', 'Mutter in das Grundglied, die Spitze einsetzen, Schraube eindrehen.')
    z('f_' + n, n + ' Grundglied'); z('f_' + n, [mu[1]], 'mutter'); fuege('f_' + n, 's_' + n, d=[(0, 0, 1)]); z('f_' + n, [sc[1]], 'schraube')
    schritt(f + ': Träger', 'Mutter in den Träger, den Finger einsetzen, Schraube eindrehen.', 'Das Polster kommt erst ganz am Schluss. Darunter liegen die Hülsen der Seile.')
    z('t_' + n, n + ' Träger'); z('t_' + n, [mu[2]], 'mutter'); fuege('t_' + n, 'f_' + n, d=[(0, 0, 1)]); z('t_' + n, [sc[2]], 'schraube')

# ------------------------------------------------------------------ 7 Handflaeche
K('Handfläche', 'Zwei Hälften mit einem Scharnier. So kann sich die Hand wölben.')
sh, sv = sorted(S('Scharnier'), key=lambda k: mitte(k)[2]); nh, nv = sorted(M('Scharnier'), key=lambda k: mitte(k)[2])
schritt('Muttern und erste Schraube', 'Halte die 2 Stoppmuttern von oben vor ihre Augen und schiebe sie nach hinten in die Tasche.', 'Lege 4 Muttern innen in die Daumen-Wand.', 'Stecke die vordere Scharnier-Schraube schon jetzt ein kleines Stück in ihr Auge.', tipp='Die Reihenfolge ist wichtig: Sitzt die zweite Hälfte erst drin, passt die vordere Schraube nicht mehr hinein.')
z('hand', 'Boden Haupt'); z('hand', [nh], 'mutter', posen=[(0, 0, 0, 0), (0, 0, 2.5, 0), (0, .5, 2.5, 0), (0, .5, 2.5, -30), (0, .5, 3, -30), (0, 1, 3, -30), (0, 1, 3.5, -30), (0, 1, 3.5, -60), (0, 1, 4, -60), (0, 2, 4, -60), (0, 2, 4.5, -60), (0, 2.5, 4.5, -60), (0, 2.5, 4.5, -75), (0, 2.5, 5, -75), (0, 4.5, 5, -75), (0, 4.5, 5.5, -75), (0, 9, 5.5, -75)], zeig=(0, 1, .5))
z('hand', [nv], 'mutter', posen=[(0, 0, 0, 0), (0, 0, 2.5, 0), (0, .5, 2.5, 0), (0, .5, 3.5, 0), (0, .5, 3.5, 30), (0, 1, 3.5, 30), (0, 1, 4, 30), (0, 2, 4, 30), (0, 2, 4, 15), (0, 2.5, 4, 15), (0, 2.5, 4.5, 15), (0, 5.5, 4.5, 15), (0, 5.5, 4.5, 0), (0, 9, 4.5, 0)], zeig=(0, 1, .5))
z('hand', M('Daumen-Fuß an Handfläche'), 'mutter'); z('hand', [sv], 'schraube', versatz=(0, 0, -17.0), werkzeug=0)
schritt('Zweite Hälfte einhängen', 'Setze die zweite Hälfte zwischen die Augen.', 'Schiebe die vordere Schraube durch und drehe beide Schrauben fest.', tipp='An die vordere Schraube kommst du nur schräg. Nimm den Kugelkopf-Inbus. Nur so fest, dass das Scharnier leicht geht.')
z('hand', 'Boden Klappe', versetzt={sv: (0, 0, -17.0)}); z('hand', [sv], 'schraube', weg=17.0, schon=True); z('hand', [sh], 'schraube')
SPR = [k for k, x in I.items() if 'spreizen)' in x['satz']]
for a_, fs in (('Haupt', ('Zeige', 'Mittel')), ('Klappe', ('Ring', 'Klein'))):
    schritt('%s einbauen' % ' und '.join(LANG[n] for n in fs), 'Lege die Stoppmuttern von oben in den Kamm.', 'Stelle beide Finger auf den Boden, setze den Kamm darauf und drehe die Schrauben von unten ein.', tipp='Die Schrauben an den Fingern sind Drehachsen: nur leicht anziehen. Die am Kamm-Fuß richtig fest.')
    kn = [k for k in M('Kamm') + [q for q in SPR if q[0] == 'M'] if an('Kamm ' + a_)(k)]
    z('kamm_' + a_, 'Kamm ' + a_); z('kamm_' + a_, kn, 'mutter')
    for n in fs: fuege('hand', 't_' + n)
    fuege('hand', 'kamm_' + a_)
    nahe = lambda k: any(np.linalg.norm((mitte(k) - mitte(q))[[0, 2]]) < 2 for q in kn)
    z('hand', [k for k in S('Kamm') + [q for q in SPR if q[0] == 'S'] if nahe(k)], 'schraube')
schritt('Muttern in die Hand-Deckel', 'Lege in jeden Deckel die Muttern für seine Seiten-Schrauben und für die Schale.', 'Lege die Deckel noch beiseite.', tipp='Auch hier hilft ein Tropfen Sekundenkleber.')
for a_ in ('Haupt', 'Klappe'):
    z('deck_' + a_, 'Deckel ' + a_); z('deck_' + a_, [k for k in M('Deckel', kurz8) + M('Handrücken-Schalen') if an('Deckel ' + a_)(k)], 'mutter')

# ------------------------------------------------------------------ 8 Hand an den Arm
K('Hand und Schläuche', 'Die Schläuche führen die Seile vom Finger bis zum Motor.')
schritt('Hand anschrauben', 'Setze die offene Hand auf die Handwurzel. Drehe die 4 Schrauben von innen ein.', tipp='An 2 Schrauben kommst du durch das Fenster in der Seitenwand.')
fuege('arm', 'hand', d=[(0, 0, 1)]); z('arm', S('an Handwurzel'), 'schraube')
for g, t in (('Zeige', 'Zeigefinger'), ('Mittel', 'Mittelfinger'), ('Ring', 'Ringfinger'), ('Klein', 'Kleiner Finger')):
    schritt('Schläuche: ' + t, 'Schneide die 6 Schläuche auf 2 mm genau zu und beschrifte beide Enden mit der Motor-Nummer.', 'Stecke jeden vorn in den Kamm und führe ihn durch das Handgelenk bis zu seinem Loch in der Achse.', tipp='Die Schläuche sind mit Absicht etwas länger und liegen in einem leichten Bogen. Zu kurze machen das Handgelenk steif. Schneide gerade ab und drehe die Messerspitze einmal in jeder Öffnung: So rutscht das Seil später leicht hinein.', seile=seil(g), schlauch=1, bg='arm')
schritt('Schläuche: Daumen und Wölben', 'Der Daumen bekommt 10 Schläuche: 8 durch das Fenster in der Daumen-Wand, die 2 zum Schwenken durch die Löcher daneben. Lass alle außen 3 cm überstehen.', 'Die 2 Schläuche zum Wölben enden in der Hand.', 'Bewege das Handgelenk ein paar Mal in alle Richtungen. Dabei rutschen die Schläuche von selbst in ihre Lage.', tipp='Geht das Handgelenk schwer, ist ein Schlauch zu kurz oder hängt fest. Lege alles ordentlich, gleich kommt der Deckel darauf.', seile=seil('D', 'W'), schlauch=1, bg='arm', ohne_kurz=1)
schritt('Seil „wölben auf“', 'Fädle dieses eine Seil jetzt ein. Seine Hülse sitzt innen in der Hand, an der Klappe.', tipp='Unter dem Deckel kommst du später nicht mehr heran.', seile=[i for i in seil('W') if 'auf' in SEILE[i]['name']], seil=1, bg='arm')
schritt('Hand-Deckel schließen', 'Zuerst der kleine Deckel: ein bisschen nach vorn halten, dann nach unten drücken.', 'Dann der große: hinten unter die Kante schieben und vorn herunterklappen.', 'Drehe die 4 kurzen Schrauben von der Seite ein.', tipp='Der Deckel kommt vor dem Daumen drauf. Eine seiner Schrauben liegt später hinter dem Daumen-Fuß. Durch die Kerbe im Fuß erreichst du sie trotzdem.')
fuege('arm', 'deck_Klappe', posen=[(0, 0, 0, 0), (0, .3, 0, 0), (0, .3, .3, 0), (0, .6, .3, 0), (0, .6, .6, 0), (0, 12, .6, 0), (0, 40, .6, 0)], zeig=(0, 1, 0), grenze=1.0)
fuege('arm', 'deck_Haupt', posen=[(0, 0, 0, 0), (0, 0, 0, -5), (0, 0, .4, -5), (0, .4, .4, -5), (0, .4, .4, -8), (0, .4, .8, -8), (0, .8, .8, -8), (0, .8, .8, -14), (0, .8, 1.2, -14), (0, 1.2, 1.2, -14), (0, 1.2, 1.6, -14), (0, 2, 1.6, -14), (0, 2, 2, -14), (0, 10, 2, -14), (0, 40, 2, -14)], punkt=(0, 14.0, 486.0), zeig=(0, 1, 0), grenze=1.2)
z('arm', S('Deckel', kurz8), 'schraube')

# ------------------------------------------------------------------ 9 Daumen
K('Daumen', 'Er kann schwenken, rollen, zur Seite, beugen: 5 Bewegungen.')
dm, ds = [sorted(f('Daumen Gelenke'), key=lambda k: -mitte(k)[2]) for f in (M, S)]
KURZ, ZEHN = [i for i, q in enumerate(SEILE) if q['motor'] is None], [i for i in seil('D') if SEILE[i]['motor']]
schritt('Spitze und Grundglied', 'Mutter in das Grundglied, Endglied einsetzen, Schraube eindrehen.')
z('d1', 'Daumen Grundglied'); z('d1', [dm[0]], 'mutter'); z('d1', 'Daumen Endglied'); z('d1', [ds[0]], 'schraube')
schritt('Träger und Mittelhand', 'Mutter in den Träger, das Grundglied einsetzen, Schraube eindrehen.', 'Lege die Stoppmutter in die Mittelhand und stecke die 4 kurzen Schläuche vorn in ihre Löcher.', 'Setze den Träger ein. Jeder Schlauch kommt dabei in das Loch genau gegenüber. Dann die Schraube eindrehen.',
        tipp='Führe die Schläuche mit einer Pinzette. Sie sind später der Weg für 4 Seile.', seile=KURZ, schlauch=1, blick=(0.8, 0.5, -0.3))
z('d2', 'Daumen Träger'); z('d2', [dm[1]], 'mutter'); fuege('d2', 'd1'); z('d2', [ds[1]], 'schraube')
z('d3', 'Daumen Mittelhand'); z('d3', M('Daumen seitlich'), 'mutter'); fuege('d3', 'd2'); z('d3', S('Daumen seitlich'), 'schraube')
schritt('Daumen einsetzen', 'Lege die Mutter in das Schwenkteil, das ist der Daumenballen.', 'Schiebe den Zapfen der Mittelhand hinein und drehe die Quer-Schraube ein.', tipp='Der Daumen soll sich leicht rollen lassen. Prüfe das, bevor die Seile kommen.')
z('daumen', 'Daumen Schwenkteil'); z('daumen', M('Schwenkteil'), 'mutter'); fuege('daumen', 'd3'); z('daumen', S('Schwenkteil'), 'schraube')
schritt('Seile: Daumen', 'Presse an jedes der 10 Seile eine Hülse.', 'Schiebe 8 Seile vorn in den Daumen. An jedem Gelenk kommt die Spitze außen heraus: Greife sie mit der Pinzette und stecke sie in das nächste Loch gegenüber.', 'Schiebe weiter, bis die Hülse am Absatz anliegt. Im Daumenballen finden die Seile ihren Weg meist allein und kommen unten in der Mitte heraus.', 'Die 2 Schwenk-Seile steckst du unten außen in das Schwenkteil. Sie kommen in der Rille am Rand heraus.',
        tipp='Halte den Daumen gestreckt und gerade. Hakt ein Seil: 1 cm zurück, etwas drehen, noch einmal schieben. Klebe an jedes Ende ein Stück Klebeband mit der Motor-Nummer.', seile=ZEHN, seil=1, bg='daumen', bild='gelenk')
schritt('Daumen-Fuß', 'Schiebe das Ende von jedem Schwenk-Seil durch das Loch in seiner Kappe. Setze die 2 Kappen dann von beiden Seiten auf.', 'Fädle alle 10 Seile durch ihre Löcher in der Fuß-Platte und schiebe die Platte bis an die Kappen.', tipp='Die Farben im Bild zeigen dir, welches Seil durch welches Loch geht.', seile=ZEHN, blick=(-0.1, 0.22, -0.97))
z('daumen', ['Daumen Kappe vorn', 'Daumen Kappe hinten']); z('daumen', 'Daumen Fuß-Platte', d=[(-1, 0, 0)])
schritt('Daumen an die Hand', 'Schiebe jedes Seil in den Schlauch genau gegenüber. Vergleiche dabei die Motor-Nummern.', 'Stecke die 10 Schläuche hinten in die Fuß-Platte und drücke den Fuß an die Hand. Die Schläuche rutschen dabei zurück.', 'Schwenke den Daumen zur Handfläche, dann kommst du an alle 4 Schrauben. Drehe sie ein.',
        tipp='Schiebe zuerst alle 10 Seile ein kleines Stück hinein. Dann komm mit dem Daumen langsam näher.', seile=ZEHN)
fuege('arm', 'daumen'); z('arm', S('Daumen-Fuß an Handfläche'), 'schraube', daumen=15)

# ------------------------------------------------------------------ 10 Seile
K('Seile einfädeln', 'Presse an jedes Seil zuerst am Tisch eine Hülse. Dann schiebst du es vom Finger zum Motor.')
for g, t in LANG.items():
    schritt('Seile: ' + t, 'Schiebe jedes Seil vorn in sein Loch. An jedem Gelenk kommt die Spitze außen heraus: Greife sie mit der Pinzette und stecke sie in das nächste Loch gegenüber.', 'Schiebe weiter, bis das Seil am Motor herauskommt und die Hülse am Absatz anliegt.', 'Klebe am anderen Ende ein Stück Klebeband mit der Motor-Nummer an.',
            tipp='Trage eine Schutzbrille: Die Drähte sind spitz und federn. Liegt die Spitze tief in der Rille, hebe sie mit einer Nähnadel heraus. Drücke die Schlaufe beim Weiterschieben mit dem Finger in die Rille. Hakt das Seil: 1 cm zurück, etwas drehen, noch einmal schieben.', seile=seil(g), seil=1, bg='arm', bild='gelenk')
schritt('Seil „wölben zu“', 'Schiebe das Seil von oben schräg durch das Loch im großen Hand-Deckel.', seile=[i for i in seil('W') if 'zu' in SEILE[i]['name']], seil=1, bg='arm')

# ------------------------------------------------------------------ 11 Motoren an den Arm
K('Motoren an den Arm', 'Erst die 5 unten, dann links, dann rechts, zuletzt oben. Die Nummer steht auch auf der Achse.')
def motor_text(i):
    return ['Führe die 2 Seile durch den Halter und schraube den Motor mit 2 langen Schrauben an.', 'Lege beide Seile in die Rille der Rolle und unter die Klemm-Schraube. Straff ziehen, festschrauben.', 'Lass je 3 cm Seil stehen und klebe die Enden außen auf die Rolle. Die brauchst du, falls du später etwas reparierst.']
def motor_an(i):
    m = MODS[i - 1]; r = [k for k, s in enumerate(SEILE) if s['motor'] == i]
    unten = m['seite'] == 'unten'
    schritt('Motor %02d' % i, *motor_text(i), motor=i, seile=r, seil=1,
            tipp='Bei den unteren Motoren sofort klemmen! Sobald die linken Motoren sitzen, kommst du an diese Schraube nicht mehr heran.' if unten else
                 'Lege das Kabel nach hinten in den Kabel-Schlitz der Nachbarn.')
    fuege('arm', 'mod%d' % i, d=[RAUS[m['seite']]]); z('arm', S('Motor-Halter an Achse', nah(i)), 'schraube'); z('arm', S('Seile klemmen', nah(i)), 'schraube')
for s_ in ('unten', 'links', 'rechts'):
    for i in SEITE[s_]: motor_an(i)
ob = [k for k, s in enumerate(SEILE) if s['motor'] in SEITE['oben']]
schritt('Achsen-Deckel', 'Lege 10 Muttern in den Deckel.', 'Stecke die Schläuche der 5 oberen Motoren von innen in den Deckel und führe ihre 10 Seile durch.', 'Lege den Deckel auf die Achse und drehe die 11 Senkkopf-Schrauben ein.', tipp='Kein Schlauch darf eingeklemmt sein. Ziehe an jedem Seil: Es muss leicht laufen.', seile=ob, schlauch=1, seil=1)
z('adeckel', 'Achsen-Deckel'); z('adeckel', [k for i in SEITE['oben'] for k in M('Motor-Halter an Achse', nah(i))], 'mutter'); fuege('arm', 'adeckel', d=[(0, -1, 0)]); z('arm', [k for k in S('Deckel') if not kurz8(k)], 'schraube')
for i in SEITE['oben']: motor_an(i)

# ------------------------------------------------------------------ 12 Kabel
K('Kabel und Boden', 'Alle 22 Kabel laufen durch die Mitte vom Drehteller nach unten.')
schritt('Kabel nach unten führen', 'Stecke an jedes Motor-Kabel eine Verlängerung und sichere die Stelle mit Klebeband.', 'Führe die Kabel durch das Rohr im Drehteller nach unten.', 'Lege die 12 Kabel von Motor 01 bis 12 nach vorn und die 10 von 13 bis 22 nach hinten. Klemme sie mit den 2 Riegeln fest.',
        app='kabel-motoren', kabel=lambda k: k.get('m', 99) <= 22, kurz=True, tipp='Lass im Rohr 1 cm Luft. Der Arm dreht sich, und die Kabel drehen sich mit. Unter dem Riegel darf keine Steckstelle liegen.')
z('arm', ['Kabel-Riegel #1', 'Kabel-Riegel #2']); z('arm', S('Kabel-Riegel'), 'schraube')
schritt('Stecken und schließen', 'Lege den Sockel auf seine Vorderwand und die Bodenplatte wie ein aufgeklapptes Buch davor.', 'Schließe die 2 Kabel vom Kippschalter wieder an: eins in Klemme 1, eins an Vin+ vom Strom-Messer. Stecke dann Motor 01 bis 12 an Platine A, Platz 1 bis 12, und Motor 13 bis 24 an Platine B, Platz 1 bis 12.', 'Teste in der App jede Bewegung mit den Reglern. Klappe den Boden zu und drehe 4 Schrauben von außen ein.', app='kabel-motoren', kabel=lambda k: k['g'] == 'm' or k['id'] in ('s2', 's3'), tipp='Braunes Kabel ist GND. Es kommt an die Seite, an der GND steht.')
fuege('arm', 'boden', d=[(0, 0, -1)]); z('arm', S('Bodenplatte an Haube'), 'schraube')

# ------------------------------------------------------------------ 13 Haut
K('Haut und Polster', 'Erst wenn sich alles bewegt und die Seile gespannt sind.')
hs = lambda *b: [k for k in S('Haut') if any(ort(2, a, a + 40)(k) and (mitte(k)[1] > 0) == u for a, u in b)]
for h, b in (('Haut unten hinten', [(70, True)]), ('Haut oben hinten', [(70, False), (165, False)]), ('Haut unten vorn', [(340, True)]), ('Haut oben vorn', [(340, False), (255, False)])):
    wo = h.replace('Haut ', ''); mu = M('Haut', an(h)) if 'unten' in h else []
    schritt('Schale %s' % wo, *((['Lege 2 Muttern in die Laschen der Schale.'] if mu else []) + ['Setze die Schale gerade auf und drehe die Senkkopf-Schrauben ein.']), tipp='Musst du später noch einmal an einen Motor? Tippe in der Übersicht auf „Reparieren“. Dort siehst du, welche Schalen ab müssen.' if h == 'Haut oben vorn' else '')
    z('h_' + h, h)
    if mu: z('h_' + h, mu, 'mutter')
    fuege('arm', 'h_' + h, d=[(0, 1 if 'unten' in h else -1, 0)]); z('arm', hs(*b), 'schraube')
schritt('Handrücken-Schalen', 'Setze beide Schalen auf die Hand-Deckel und drehe 5 kurze Schrauben ein.', tipp='Willst du die Hand später öffnen: Schalen ab, dann die 4 Deckel-Schrauben an der Seite lösen. Der Daumen bleibt dran.')
for a_ in ('Klappe', 'Haupt'): z('arm', 'Handrücken-Schale ' + a_, d=[(0, 1, 0)])
z('arm', S('Handrücken-Schalen'), 'schraube')
schritt('Polster', 'Klebe die 5 weichen Polster auf.', 'An den Fingerkuppen nur mit dünnem doppelseitigem Klebeband, sonst mit flexiblem Sekundenkleber.', tipp='Unter den Kuppen liegen Hülsen. Mit Klebeband kommst du später wieder heran.')
z('arm', [n + ' Polster (TPU)' for n in ('Zeige', 'Mittel', 'Ring', 'Klein', 'Daumen')])
schritt('Ärmling am Handgelenk', 'Ziehe den Ärmling nach vorn über das Gelenk. Binde ihn vorn und hinten mit je einem Kabelbinder in der Rille fest.', 'Fertig! Starte in der App mit einer langsamen Geste.')
z('arm', ['Haut-Manschette (Stoff)', 'Kabelbinder Unterarm', 'Kabelbinder Handwurzel'], zusammen=True, weich=True)

if __name__ == '__main__':
    alle = [y for s in SCHRITTE for y in (s.get('varianten') or [s])]
    drin = [k for s in alle for y in s['zuege'] if not y.get('gruppe') and not y.get('schon') for k in y['ids']]
    fehlt = [k for k in I if k not in drin]; doppelt = {k for k in drin if drin.count(k) > 1}
    print(len(KAPITEL), 'Kapitel,', len(SCHRITTE), 'Schritte,', len(drin), 'von', len(I), 'Teilen | fehlt:', fehlt, '| doppelt:', doppelt)
    offen = [k for k in I if k not in DA['arm']]; print('nicht in der Haupt-Baugruppe:', offen)
    for k in KAPITEL: print(' ', k['name'], sum(1 for s in SCHRITTE if KAPITEL[s['kap']] is k))
