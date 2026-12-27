"""Der Kabelplan: Wege aller Kabel in Welt-Lage (Hand fertig gebaut), Laengen, Farben, Anschluesse und genauere Modelle der Elektronik.
Benutzt von folge.py (Schritte) und daten.py (Seite).   Aufruf: python kabel.py    rechnet nach: stoesst nichts an, passt alles durch, wo liegen die Steckstellen
Annahmen (am Ende messen): Servo-Kabel 3,8 x 1,3 mm und 250 mm lang, Verlaengerung 300 mm, Stecker 7,9 x 2,7 x 14 mm. Die Lage der Stifte am ESP32 ist
nur ein Vorschlag, dort zaehlt die Zahl neben dem Stift."""
import json, math, os, sys
import numpy as np
from manifold3d import Manifold, CrossSection
from scipy.optimize import linear_sum_assignment
from teile import laden, seile, HIER

KABEL = (3.8, 1.3); SG_LANG, VERL = 250.0, 300.0; STECKER = (7.9, 2.7, 14.0); R_SERVO, R_STROM, R_DATEN = 0.65, 1.35, 0.7
box = lambda x0, x1, y0, y1, z0, z1: Manifold.cube((x1 - x0, y1 - y0, z1 - z0)).translate((x0, y0, z0))      # noqa: E731
V = lambda L: Manifold.batch_boolean(list(L), __import__('manifold3d').OpType.Add)                              # noqa: E731


# ------------------------------------------------------------------ Kurven
def glatt(P, r=6.0, n=6):
    """Eckige Punkt-Liste -> weiche Kurve: jede Ecke wird im Abstand bis r durch einen Bogen (quadratische Bezier-Kurve) ersetzt."""
    P = [np.asarray(p, float) for p in P]; P = [p for i, p in enumerate(P) if i == 0 or np.linalg.norm(p - P[i - 1]) > 1e-6]; out = [P[0]]
    for a, b, c in zip(P[:-2], P[1:-1], P[2:]):
        u, v = a - b, c - b; lu, lv = np.linalg.norm(u), np.linalg.norm(v); e = min(r, lu * .49, lv * .49); s, t = b + u / lu * e, b + v / lv * e
        out += [(1 - k) ** 2 * s + 2 * k * (1 - k) * b + k * k * t for k in np.linspace(0, 1, n)]
    return np.array(out + [P[-1]])


def lang(P): return float(np.linalg.norm(np.diff(P, axis=0), axis=1).sum())
def bei(P, s):
    """Punkt nach s mm auf der Kurve"""
    l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; return np.array([np.interp(s, l, P[:, k]) for k in range(3)])


# ------------------------------------------------------------------ Platinen (Masse wie konzept_c/sockel_c.py)
PCA_XY = ((20.0, -60.0), (16.0, 58.0)); Z_PCB = 8.3; Z_OBEN = Z_PCB + 1.6
def pca(k, x, y):
    """Punkt auf Platine k (0 = A, 1 = B): x laengs, y quer von oben gesehen, Servo-Stecker unten (-y). A ist um 180 Grad gedreht."""
    s = -1 if k == 0 else 1; return np.array([PCA_XY[k][0] + s * x, PCA_XY[k][1] + s * y])
def kanal_x(c): return (c // 4 - 1.5) * 12.7 + (c % 4 - 1.5) * 2.54
Y_MASSE, Y_PLUS, Y_SIGNAL = -10.8, -8.26, -5.72                                    # 3 Stift-Reihen, Masse am Rand
LEISTE = ('GND', 'OE', 'SCL', 'SDA', 'VCC', 'V+')                                    # Seitenleisten, von der Schraubklemme zu den Servo-Steckern
def leiste(k, ende, name):
    """Stift der Seitenleiste; ende -1 = links, +1 = rechts (von oben, Servo-Stecker unten)"""
    p = pca(k, ende * 31.0, 6.35 - 2.54 * LEISTE.index(name)); return np.array([p[0], p[1], Z_OBEN + 1.6]), np.array([(-1 if k == 0 else 1) * ende, 0, 0.0])
def schraube_pca(k, plus):
    p = pca(k, 2.54 if plus else -2.54, 12.0); return np.array([p[0], p[1], Z_OBEN + 3.2])


# Klemmen: Reihe laengs y, Draehte von -x
WX, WY, WL, WB, WH, ZB = 84.0, -2.0, 18.8, 67.6, 8.4, 3.3
_o = WY + WB / 2
KLEMMEN = ((_o, 18.8, 3), (_o - 18.8, 18.8, 3), (_o - 37.6, 30.0, 5))                # (Ende +y, Breite, Plaetze)
def klemme(n, platz):
    o, b, a = KLEMMEN[n]; return np.array([WX - WL / 2 + 5.0, o - b / 2 + (a - 1) / 2 * 5.6 - 5.6 * platz, ZB + 4.0])


BU_X, BU_Y = 78.0, 78.0; SCH = (20.0, 72.0, 38.0)
ESP = (-72.0, -65.0); ESP_STIFT = {'5V': -54.0, 'GND': -56.54, '3V3': -62.0, 'GND 2': -64.54, '33': -67.08, '32': -69.62, '13': -72.16}
def esp(n): return np.array([ESP_STIFT[n], -46.0, Z_OBEN + 2.5])


# Strom-Messer INA260: Klemme zeigt nach +x, die 4 Stifte stehen links (Masse wie konzept_c/sockel_c.py)
INA = (-66.0, 46.0); INA_B = 22.86; MESSER = {'VCC': 0, 'GND': 1, 'SCL': 2, 'SDA': 3}
def messer(n, z): return np.array([INA[0] + 2.54 - INA_B / 2, INA[1] + INA_B / 2 - 2.54 - 2.54 * MESSER[n], z])
def messer_klemme(plus): return np.array([INA[0] + 19.05 - INA_B / 2, INA[1] + INA_B / 2 - (8.89 if plus else 13.97), Z_OBEN + 4.5])


def modelle():
    """Name im Teile-Satz -> [(Teil-Name, Farbe, Koerper)] in Welt-Lage. Nur zum Ansehen."""
    out = {}
    for k in (0, 1):
        def b(x0, x1, y0, y1, z0, z1):
            p, q = pca(k, x0, y0), pca(k, x1, y1); return box(min(p[0], q[0]), max(p[0], q[0]), min(p[1], q[1]), max(p[1], q[1]), z0, z1)
        z = Z_OBEN; loch = V([Manifold.cylinder(4, 1.4, 1.4, 20).translate((*pca(k, sx * 28.0, sy * 9.5), z - 3)) for sx in (1, -1) for sy in (1, -1)])
        stifte = [b(kanal_x(c) - .32, kanal_x(c) + .32, y - .32, y + .32, z + 2, z + 8.5) for c in range(16) for y in (Y_MASSE, Y_PLUS, Y_SIGNAL)]
        seite = [b(*sorted((e * 29.8, e * 32.3)), -7.6, 7.6, z, z + 2.6) for e in (-1, 1)]
        nadeln = [b(*sorted((e * 32.2, e * 38.0)), 6.35 - 2.54 * j - .32, 6.35 - 2.54 * j + .32, z + 1.28, z + 1.92) for e in (-1, 1) for j in range(6)]
        schwarz = [b(kanal_x(4 * g) - 1.27, kanal_x(4 * g + 3) + 1.27, y - 1.2, y + 1.2, z, z + 2.5) for g in range(4) for y in (Y_MASSE, Y_PLUS, Y_SIGNAL)] + seite + [b(-5.0, 5.0, -1.2, 3.2, z, z + 1.2)]
        kl = b(-5.1, 5.1, 5.0, 12.6, z, z + 9.0) - V([b(s * 2.54 - 1.7, s * 2.54 + 1.7, 9.0, 13.0, z + 1.4, z + 5.0) for s in (1, -1)] + [Manifold.cylinder(3, 1.6, 1.6, 20).translate((*pca(k, s * 2.54, 8.6), z + 8.0)) for s in (1, -1)])
        out['PCA9685 %d' % (k + 1)] = [('Platine', (24, 78, 122), b(-31.25, 31.25, -12.7, 12.7, z - 1.6, z) - loch), ('Leisten', (34, 38, 44), V(schwarz)), ('Stifte', (222, 186, 96), V(stifte + nadeln)), ('Klemme', (64, 150, 92), kl)]
    x, y = ESP; z = Z_OBEN; ob = z + 11.0
    raster = [box(px - 1.27, px + 1.27, py - 1.27, py + 1.27, z, z + 2.5) for py in (-46.0, -84.0) for px in np.arange(-94.0, -49.0, 2.54)]
    nadel = [box(px - .32, px + .32, py - .32, py + .32, z + 2, z + 8.5) for py in (-46.0, -84.0) for px in np.arange(-94.0, -49.0, 2.54)]
    out['ESP32'] = [('Erweiterung', (30, 36, 44), box(x - 31, x + 31, y - 27, y + 27, z - 1.6, z)), ('Leisten', (52, 58, 66), V(raster + [box(-98, -46, py - 1.27, py + 1.27, z, ob - 1.6) for py in (y - 11.4, y + 11.4)])),
                    ('ESP32-Platine', (18, 22, 28), box(-101, -45, y - 14, y + 14, ob - 1.6, ob)), ('Metall', (186, 194, 200), V([box(-65, -48, y - 9, y + 9, ob, ob + 3.2), box(-104, -96, y - 4, y + 4, ob, ob + 3.0)])), ('Stifte', (222, 186, 96), V(nadel))]
    x, y = INA; h = INA_B / 2; z = Z_OBEN; kx, ky, _ = messer_klemme(True); pins = [messer(n, z) for n in MESSER]
    out['Strom-Messer'] = [('Platine', (24, 78, 122), box(x - h, x + h, y - h, y + h, z - 1.6, z)), ('Chip', (34, 38, 44), box(x - 2.6, x + 2.6, y - 2.4, y + 2.4, z, z + 1.1) + V([box(q[0] - 1.27, q[0] + 1.27, q[1] - 1.27, q[1] + 1.27, z, z + 2.5) for q in pins])),
                           ('Stifte', (222, 186, 96), V([box(q[0] - .32, q[0] + .32, q[1] - .32, q[1] + .32, z + 2, z + 8.5) for q in pins])),
                           ('Klemme', (64, 150, 92), box(x + 2.93, x + h, y - 5.08, y + 5.08, z, z + 10.0) - V([box(x + h - 4.0, x + h + 1, q[1] - 1.7, q[1] + 1.7, z + 2.6, z + 6.4) + Manifold.cylinder(3, 1.6, 1.6, 20).translate((q[0], q[1], z + 9.0)) for q in (messer_klemme(True), messer_klemme(False))]))]
    grau, hebel = [], []
    for o, b_, a in KLEMMEN:
        g = box(WX - WL / 2, WX + WL / 2, o - b_ + .3, o - .3, ZB, ZB + 6.6) + box(WX - 1.0, WX + WL / 2, o - b_ + .3, o - .3, ZB, ZB + WH)
        for p in range(a):
            yy = klemme(KLEMMEN.index((o, b_, a)), p)[1]; g -= box(WX - WL / 2 - 1, WX - WL / 2 + 6, yy - 1.9, yy + 1.9, ZB + 2.0, ZB + 5.8); hebel.append(box(WX - 8.2, WX - 1.3, yy - 2.3, yy + 2.3, ZB + 6.5, ZB + WH))
        grau.append(g)
    out['Wago'] = [('Gehäuse', (214, 222, 226), V(grau)), ('Hebel', (240, 132, 40), V(hebel))]
    b_ = box(BU_X - 7, BU_X + 7, BU_Y - 4.0, BU_Y + 14, ZB, ZB + 11) - Manifold.cylinder(9, 2.9, 2.9, 32).rotate((-90, 0, 0)).translate((BU_X, BU_Y + 6, ZB + 5.5))
    g_ = box(BU_X - 5.5, BU_X + 5.5, BU_Y - 14, BU_Y - 4.01, ZB, ZB + 10) - V([box(BU_X + s * 2.54 - 1.7, BU_X + s * 2.54 + 1.7, BU_Y - 15, BU_Y - 9, ZB + 3.2, ZB + 6.8) for s in (1, -1)])
    out['Buchse'] = [('Buchse', (28, 32, 38), b_), ('Klemme', (64, 150, 92), g_)]
    return out


# ------------------------------------------------------------------ Motor-Kabel
hd = lambda: json.load(open(os.path.join(os.path.dirname(HIER), 'web', 'hand_daten.json'), encoding='utf-8'))['motoren']      # noqa: E731
def nabe_plaetze(n=22, r=12.0): return np.array([[r * math.sqrt((j + .5) / n) * f(j * 2.39996) for f in (math.cos, math.sin)] for j in range(n)])


AUSSEN, AUSSEN_XY = 2, (31.0, 32.0)      # Motor 02: seine Steckstelle faellt auf den letzten Halter rechts. Im Kanal ist sie zu dick, sie liegt aussen neben dem Kabel-Schlitz


def motor_wege(I, MODS):
    """24 Wege vom Motor zum Stecker auf der Platine"""
    seiten = dict(links=[], rechts=[], oben=[]); W = {}
    for i, m in enumerate(MODS): seiten['rechts' if m['seite'] == 'unten' else m['seite']].append(i)
    for s in seiten: seiten[s].sort(key=lambda i: -(np.asarray(MODS[i]['M'])[2, 3] + (24 if MODS[i]['seite'] == 'rechts' else -24)))               # wer zuerst in den Kanal kommt, liegt am tiefsten
    ring = lambda s: [np.asarray(MODS[i]['M']) for i in seiten[s] if MODS[i]['seite'] == s]                                                       # noqa: E731
    ell = {}                                                                        # Platz im Durchgang am Ellbogen
    for s, L in seiten.items():
        for k, i in enumerate(L): a, b = k % 3, k // 3; ell[i] = (np.array([(-1 if s == 'links' else 1), 18.9 + 1.45 * b, 95.7 + 1.5 * a]) if s != 'oben' else np.array([-3.0 - 3.0 * k, -21.0, 97.4]))
    # Platz in der Nabe: kurze Wege, und wer nach vorn (A) muss, liegt vorn
    N = nabe_plaetze(); hin = np.array([[ell[i][0] * 9 if MODS[i]['seite'] != 'oben' else -3.0, (-9 if i < 12 else 9)] for i in range(22)])
    zi, sp = linear_sum_assignment(((hin[:, None] - N[None]) ** 2).sum(2)); nab = {i: N[j] for i, j in zip(zi, sp)}
    # Platz im Riegel: 2 Lagen, von links nach rechts wie die Stecker auf der Platine
    rie = {}
    for k, L in ((0, range(12)), (1, range(12, 22))):
        spalten = len(L) // 2; ziel = sorted(L, key=lambda i: pca(k, kanal_x(i % 12 + 1), 0)[0])
        for n, i in enumerate(ziel): rie[i] = ((n // 2 - (spalten - 1) / 2) * KABEL[0], 19.75 - 1.3 * (n % 2))
    for s, L in seiten.items():
        for k, i in enumerate(L):
            M = np.asarray(MODS[i]['M']); f = lambda x, y, z: (M @ [x, y, z, 1])[:3]; eig = MODS[i]['seite']                                        # noqa: E731
            hinten = I['SG90 #%d' % (i + 1)]['m'].transform(np.linalg.inv(M)[:3]).bounding_box()[0]; n = len(L)
            zl = (10.2 - 9.6 * k / 10) if s == 'rechts' else 8.5 - 1.5 * k; yl = -8.8 + (.95 if k % 2 else -.95) * (s == 'rechts')
            P = [f(hinten, 0, .8), f(-24.0, 0, .8)]
            def im_kanal(Q, x): return (Q @ [x, yl, zl, 1])[:3]
            if eig == 'unten':
                P += [f(-26.0, 1.2, .8)]; z = P[-1][2]
                if i + 1 != 22: P += [np.array([30.3, 32.2, z]), np.array([30.3, 28.0, z - 1.5])]
            else: P += [f(-25.3, -4.0, .9), f(-24.0, -8.6, 1.2)]
            for Q in ring(s):                                                       # durch jeden Halter, der noch kommt
                x_vorn, x_hinten = (-28.5, 12.0) if s == 'rechts' else (14.0, -26.0)
                for x in (x_vorn, x_hinten):
                    p = im_kanal(Q, x)
                    if i + 1 == AUSSEN and p[2] < 140.0: continue
                    if p[2] < P[-1][2] - (3.0 if s == 'rechts' else 5.0) and not (i + 1 == 22): P.append(p)
            if i + 1 == AUSSEN: P += [np.array([*AUSSEN_XY, 139.0]), np.array([*AUSSEN_XY, 101.0])]
            e = ell[i]; ne = nab[i]
            if s == 'oben': P += [np.array([e[0], P[-1][1], 100.0]), e, np.array([ne[0], -13.0, 95.6])]
            else:
                w = e[0]; P += [np.array([w * 30.5, e[1], e[2]]), np.array([w * 13.0, e[1], e[2]]), np.array([ne[0] * .6 + w * 5, max(ne[1], 0) * .3 + 8.0, 95.5])]
            v = -1 if i < 12 else 1; rx, rz = rie[i]
            P += [np.array([ne[0], ne[1], 89.0]), np.array([ne[0], ne[1], 27.0]), np.array([rx * .8, v * 11.0, rz]), np.array([rx, v * 17.5, rz]), np.array([rx, v * 30.0, rz])]
            W[i + 1] = P + stecker_weg(i)
    for nr, sx in ((23, 1), (24, -1)):
        W[nr] = [np.array(p, float) for p in ((sx * 82.0, 0, 60), (sx * 89.0, 0, 60), (sx * 97.5, 12, 58), (sx * 97.5, 40, 57), *(((90, 45, 34), (66, 43.0, 25.0)) if sx > 0 else ((-90, 41, 40), (-66, 38.6, 30), (-30, 38.4, 19.5), (-22, 38.4, 17.2), (-7, 38.2, 17.0), (2, 38.0, 15.3), (27, 38.0, 14.6))))] + stecker_weg(nr - 1)      # 24 laeuft ueber den Strom-Messer hinweg
    return {nr: glatt(P, 5.0) for nr, P in W.items()}, dict(nabe=nab, riegel=rie, ell=ell, seiten=seiten)


def stecker_weg(i):
    k = i // 12; c = i % 12 + 1; x = pca(k, kanal_x(c), 0)[0]; v = -1 if k == 0 else 1; y = pca(k, 0, Y_PLUS)[1]
    return [np.array([x, v * 39.0, 18.6 if abs(x) < 25 else 16.0]), np.array([x, v * 43.5, 33.0]), np.array([x, y, 33.0]), np.array([x, y, Z_OBEN + 2.5 + STECKER[2]])]


# ------------------------------------------------------------------ Strom und Daten
ROT, SCHWARZ = (226, 62, 52), (58, 64, 72); DATEN_FARBE = {'VCC': (240, 146, 50), 'GND': SCHWARZ, 'SDA': (64, 132, 232), 'SCL': (236, 202, 64), 'OE': (76, 176, 98)}


def feste():
    """Strom und Daten: Liste dict(id, art, von, nach, was, farbe, P, extra)"""
    L = []; a3 = lambda *p: np.array(p, float)                                       # noqa: E731
    def k(id_, art, von, nach, was, farbe, P, lose=0): L.append(dict(id=id_, art=art, von=von, nach=nach, was=was, farbe=farbe, P=glatt(P, 6.0), lose=lose))
    def raus(n, p, x): q = klemme(n, p); return [q, a3(x, q[1], q[2])]
    bu = lambda s: [a3(BU_X + s * 2.54, 57.0, 8.3), a3(BU_X + s * 2.54, 68.0, 8.3)]                                                                  # noqa: E731
    sch = lambda s: a3(SCH[0] + s * 4.0, SCH[1], SCH[2])                                                                                              # noqa: E731
    k('s1', 'strom', 'Strom-Buchse, Plus', 'Klemme 1', 'Plus vom Netzteil', ROT, bu(1)[::-1] + [a3(70, 50, 8)] + raus(0, 0, 69)[::-1])
    k('s2', 'strom', 'Klemme 1', 'Kippschalter', 'Plus zum Schalter', ROT, raus(0, 1, 65) + [a3(60, 40, 18), a3(56, 62, 41), a3(30, 62, 43), sch(1) + a3(0, -7, 2), sch(1)], 1)
    k('s3', 'strom', 'Kippschalter', 'Strom-Messer, Vin+', 'Plus vom Schalter zum Messer', ROT, [sch(-1), sch(-1) + a3(0, -8, 2), a3(6, 60, 42), a3(-20, 58, 40), a3(-34, 52, 27), a3(-42, 48.54, 14.4), messer_klemme(True)], 1)
    k('s11', 'strom', 'Strom-Messer, Vin−', 'Klemme 2', 'Plus für die Motoren, gemessen', ROT, [messer_klemme(False), a3(-46, 43.46, 14.4), a3(-34, 41, 10), a3(-24, 30.3, 5.0), a3(43, 30.3, 5.0), a3(51, 28.6, 9.5), a3(60, 22, 10.2), a3(64, 12, 12.6), a3(66.5, 9.2, 12.8), a3(72, 9.2, 7.6), klemme(1, 0)])
    k('s4', 'strom', 'Klemme 2', 'Platine A, V+', 'Motor-Strom für 01 bis 12', ROT, raus(1, 1, 69) + [a3(70.5, -40, 9), a3(70, -74, 14), a3(40, -76, 16)] + [schraube_pca(0, True) + a3(0, -6, 1), schraube_pca(0, True) + a3(0, 2, 0)])
    k('s5', 'strom', 'Klemme 2', 'Platine B, V+', 'Motor-Strom für 13 bis 24', ROT, raus(1, 2, 63) + [a3(56, 24, 14), a3(54, 60, 21), a3(47, 77, 21), a3(30, 78, 16)] + [schraube_pca(1, True) + a3(0, 7, 0), schraube_pca(1, True) + a3(0, -2, 0)])
    k('s6', 'strom', 'Strom-Buchse, Minus', 'Klemme 3', 'Masse vom Netzteil', SCHWARZ, bu(-1)[::-1] + [a3(66, 51, 11), a3(66, 30, 12)] + raus(2, 0, 66)[::-1])
    k('s7', 'strom', 'Klemme 3', 'Platine A, GND', 'Masse für 01 bis 12', SCHWARZ, raus(2, 3, 69) + [a3(67, -45, 13), a3(66, -76, 18), a3(40, -77, 20)] + [schraube_pca(0, False) + a3(0, -6, 3), schraube_pca(0, False) + a3(0, 2, 0)])
    k('s8', 'strom', 'Klemme 3', 'Platine B, GND', 'Masse für 13 bis 24', SCHWARZ, raus(2, 1, 60) + [a3(52, 14, 13), a3(51, 40, 14), a3(51, 60, 24), a3(43, 76, 24), a3(26, 80, 18)] + [schraube_pca(1, False) + a3(0, 7, 2), schraube_pca(1, False) + a3(0, -2, 0)])
    ew = lambda n, q, y, z: raus(n, q, 66) + [a3(52, y, z), a3(-28, y, z), a3(-34, -30, z), a3(-36, -42, 26)] + [esp('5V' if n == 0 else 'GND') + a3(0, 0, 19), esp('5V' if n == 0 else 'GND') + a3(0, 0, 13)]      # noqa: E731
    k('s9', 'strom', 'Klemme 1', 'ESP32, 5V', 'Strom für den ESP32', ROT, ew(0, 2, 3.0, 6.2))
    k('s10', 'strom', 'Klemme 3', 'ESP32, GND', 'Masse für den ESP32', SCHWARZ, ew(2, 2, -3.0, 6.2))
    for nr, (n, p) in enumerate((('VCC', '3V3'), ('GND', 'GND 2'), ('SDA', '33'), ('SCL', '32'), ('OE', '13'))):
        q, d = leiste(0, 1, n); s = esp(p); was = {'VCC': 'Strom für den Chip, 3,3 V', 'GND': 'Masse', 'SDA': 'Daten', 'SCL': 'Takt', 'OE': 'Stopp-Leitung'}[n]
        k('d%d' % (nr + 1), 'daten', 'ESP32, ' + ('Pin ' if p.isdigit() else '') + p.split(' ')[0], 'Platine A, ' + n, was, DATEN_FARBE[n], [s + a3(0, 0, 14), s + a3(0, 0, 18 + nr * 1.6), a3(-41 + nr, -47 - nr, 29 + nr * 1.6), q + d * 24 + a3(0, 0, 4), q + d * 15])
    for nr, n in enumerate(('VCC', 'GND', 'SDA', 'SCL', 'OE')):
        q, d = leiste(0, -1, n); q2, d2 = leiste(1, 1, n); was = {'VCC': 'Strom für den Chip, 3,3 V', 'GND': 'Masse', 'SDA': 'Daten', 'SCL': 'Takt', 'OE': 'Stopp-Leitung'}[n]; j = LEISTE.index(n)
        k('d%d' % (nr + 6), 'daten', 'Platine A, ' + n, 'Platine B, ' + n, was, DATEN_FARBE[n], [q + d * 15, a3(66.5 - 1.5 * j, q[1] + 4, 7), a3(66.5 - 1.5 * j, -32, 5.2), a3(61.0 - 1.6 * j, -22, 5.2), a3(61.0 - 1.6 * j, 38, 5.2), a3(66 - 1.0 * j, q2[1] - 6, 8), q2 + d2 * 15])
    for nr, n in enumerate(('VCC', 'GND', 'SDA', 'SCL')):                                # Strom-Messer an die freie linke Leiste von Platine B
        p, d = leiste(1, -1, n); s = messer(n, Z_OBEN + 16.5); was = {'VCC': 'Strom für den Chip, 3,3 V', 'GND': 'Masse', 'SDA': 'Daten', 'SCL': 'Takt'}[n]
        k('d%d' % (nr + 11), 'daten', 'Platine B, ' + n, 'Strom-Messer, ' + n, was, DATEN_FARBE[n], [p + d * 15, p + d * 21 + a3(0, 0, 2), a3(-44, p[1] - 1, 26 + nr), a3(-54, (p[1] + s[1]) / 2, 34 + 2.2 * nr), s + a3(0, 0, 9 + nr * 1.8), s])
    for nr, (ex, ey) in enumerate(((24.0, -86.0), (3.0, 82.0))):
        v = -1 if nr == 0 else 1; ez = 17.27
        for plus in (True, False):
            t = schraube_pca(nr, plus); s = 1 if nr == 0 else -1
            k('e%d%s' % (nr + 1, '+' if plus else '-'), 'elko', 'Elko %s, %s' % ('AB'[nr], 'langes Bein, Plus' if plus else 'heller Streifen, Minus'), 'Platine %s, %s' % ('AB'[nr], 'V+' if plus else 'GND'), 'fängt Strom-Spitzen ab',
              ROT if plus else SCHWARZ, [a3(ex, ey + (1.2 if plus else -1.2), ez), a3(ex - s * 3, ey + (1.2 if plus else -1.2), ez), t + a3(0, v * 6, 2.5), t + a3(0, -v * 2, .6)])
    return L


# Buch-Lage beim Stecken: die Haube liegt auf der Vorderwand, die Bodenplatte liegt davor. Abstand zweier Punkte in dieser Lage
def buch(boden, haube): return float(np.linalg.norm(np.array([boden[0], -(boden[1] + 100), boden[2]]) - np.array([haube[0], haube[2], haube[1] + 100])))


def alle(I=None, MODS=None):
    """Alle Kabel mit Laenge zum Zuschneiden (mm, bei Motor-Kabeln: Weg)"""
    I = I or laden(); MODS = MODS or seile()[1]; mw, plan = motor_wege(I, MODS); L = feste()
    for k in L:
        l = lang(k['P'])
        if k['lose']: a, b = (k['P'][0], k['P'][-1]) if k['id'] == 's2' else (k['P'][-1], k['P'][0]); l = max(l, buch(a, b) * 1.12)             # a = Ende auf der Bodenplatte, b = Ende am Schalter
        k['weg'] = lang(k['P']); k['l'] = int(math.ceil((l + 25) / 10) * 10) if k['art'] != 'elko' else None
    for nr, P in sorted(mw.items()):
        m = hd()[nr - 1]; k = nr - 1; L.append(dict(id='m%02d' % nr, art='motor', nr=nr, platine=m['platine'], platz=m['stecker'], P=P, weg=lang(P), farbe=(255, 150, 70) if k < 12 else (150, 130, 255)))
        assert (m['platine'], m['stecker']) == ('AB'[k // 12], k % 12 + 1), m
    return L, plan


def ende_stecker(k):
    """Stecker-Gehaeuse an den Enden (Koerper zum Zeichnen)"""
    if k['art'] == 'motor': e = k['P'][-1]; return [box(e[0] - STECKER[1] / 2 + .08, e[0] + STECKER[1] / 2 - .08, e[1] - STECKER[0] / 2, e[1] + STECKER[0] / 2, e[2] - STECKER[2], e[2])]
    if k['art'] != 'daten' and not k['nach'].startswith('ESP32'): return []
    out = []
    for e in ([k['P'][0], k['P'][-1]] if k['art'] == 'daten' else [k['P'][-1]]):
        if e[2] > 15: out.append(box(e[0] - 1.22, e[0] + 1.22, e[1] - 1.22, e[1] + 1.22, e[2] - 14, e[2] + .3))
        else: n = min((leiste(p, s, x) for p in (0, 1) for s in (1, -1) for x in LEISTE), key=lambda q: np.linalg.norm(q[0] + q[1] * 15 - e)); a, b = sorted((n[0][0] + n[1][0] * 1.3, e[0])); out.append(box(a, b, e[1] - 1.22, e[1] + 1.22, e[2] - 1.22, e[2] + 1.22))
    return out


# ------------------------------------------------------------------ Daten fuer die App
KURZ = {'Strom-Buchse, Plus': 'Buchse +', 'Strom-Buchse, Minus': 'Buchse −', 'Kippschalter': 'Schalter', **{'Strom-Messer, ' + n: 'Messer: ' + n for n in ('Vin+', 'Vin−', 'VCC', 'GND', 'SDA', 'SCL')}}
def kurz(t): return KURZ.get(t) or (t.replace('Platine ', '').replace(', ', ': ') if t.startswith('Platine') else t[7:] if ', Pin' in t else t.replace(', ', ': ') if t.startswith('ESP32') else t.split(',')[0])
HINWEIS = {'s2': ['Es geht hoch zum Schalter in der Haube und ist lang genug, um den Boden aufzuklappen. Solange die Haube fehlt, liegt der Schalter lose daneben.'], 's4': ['Klemme es zusammen mit dem langen Bein vom Elko in dieselbe Schraube.'], 's7': ['Klemme es zusammen mit dem Bein am hellen Streifen vom Elko in dieselbe Schraube.'],
           's9': ['Nimm eine Steckbrücke mit 30 cm. Schneide ein Ende ab und stecke den blanken Draht in die Klemme.', 'Zum Aufspielen vom Programm: erst dieses Kabel abziehen, dann das USB-Kabel anstecken.'],
           's10': ['Nimm eine Steckbrücke mit 30 cm. Schneide ein Ende ab und stecke den blanken Draht in die Klemme.'],
           'd5': ['OE ist der Not-Aus für alle Motoren. Hier kommt später noch ein Widerstand nach 3,3 V dazu, damit beim Einschalten nichts zuckt.']}
HINWEIS.update(s3=HINWEIS['s2'], s5=HINWEIS['s4'], s8=HINWEIS['s7'], s11=['Der Strom-Messer sitzt zwischen Schalter und Klemme 2. So geht der Strom aller 24 Motoren durch ihn hindurch.'])
VOLL = ['Bodenplatte', 'Bügel Buchse', 'Bügel Wago', 'PCA9685 1', 'PCA9685 2', 'Strom-Messer', 'ESP32', 'Buchse', 'Wago', 'Elko 1', 'Elko 2', 'Schalter'] + ['Halte-Lasche #%d' % i for i in range(1, 9)]
GLAS = ['Haube'] + [n + ' #%d' % i for n in ('Zahnrad-Schutz', 'Kabel-Riegel', 'SG90 Sockel') for i in (1, 2)]
GLAS_ARM = ['Drehplatte', 'Hauptrad', 'Viereck-Achse', 'Achsen-Deckel'] + [n + ' #%d' % i for n in ('Servo-Halter', 'SG90') for i in range(1, 23)]


def stelle(k):
    """Wo liegt die Steckstelle Motor-Kabel / Verlaengerung?"""
    z = zone(bei(k['P'], SG_LANG)); eng = 'Riegel' in {zone(bei(k['P'], s)) for s in range(236, 265)}
    if k['nr'] > 22: return 'Im Sockel, neben dem Motor.'
    if k['nr'] == AUSSEN: return 'Außen am letzten Motor-Halter rechts, neben dem Kabel-Schlitz. Im Schlitz ist kein Platz für den Stecker.'
    if z == 'Knick am Ellbogen': return 'Flach unter der Achse, kurz bevor das Kabel ins Rohr geht.'
    if eng: return 'Im Rohr vom Drehteller, ganz unten. Sie darf nicht unter dem Kabel-Riegel liegen.'
    return 'Im Rohr vom Drehteller.' if z == 'Nabe' else 'Unten im Sockel, hinter dem Kabel-Riegel.'


def fuer_app(I, MODS, ablegen, duenn, schoen):
    """Liste fuer web/bau_daten.json: g = Sorte (s Strom, d Daten, m Motoren), p = Linien in bau_netze.bin, f = Farben, s = Stecker-Kloetze, e = Schilder an beiden Enden"""
    L, _ = alle(I, MODS); out = []; hexa = lambda f: f[0] << 16 | f[1] << 8 | f[2]                                                                    # noqa: E731
    def linie(P): r = duenn(P, .06).astype(np.float32); return [ablegen(r), len(r)]
    for k in L:
        st = [[round(float(v), 1) for v in b.bounding_box()] for b in ende_stecker(k)]; d = dict(id=k['id'], f=[hexa(k['farbe'])], p=[linie(k['P'])], r={'motor': .75, 'daten': .7, 'elko': .45}.get(k['art'], 1.35))
        if st: d['s'] = st
        if k['art'] == 'motor':
            m = hd()[k['nr'] - 1]; d['teil'] = 'SG90 #%d' % k['nr'] if k['nr'] < 23 else 'SG90 Sockel #%d' % (k['nr'] - 22); d.update(g='m', m=k['nr'], n=schoen(m['bewegung']), von='Motor %02d' % k['nr'], nach='Platine %s, Platz %d' % (k['platine'], k['platz']), e=['Motor %02d' % k['nr'], '%s: Platz %d' % (k['platine'], k['platz'])], l=int(round(k['weg'] / 10)), o=stelle(k),
                                             w='durch eine Öse in der Haube, nach hinten' if k['nr'] > 22 else 'durch das Rohr, dann nach ' + ('vorn' if k['nr'] <= 12 else 'hinten'))
            d['j'] = linie(np.array([bei(k['P'], s) for s in np.arange(SG_LANG - 14, SG_LANG + 14.1, 2)])) if k['weg'] > SG_LANG + 40 else None
            i = next((j for j, p in enumerate(duenn(k['P'], .06)) if p[2] < 24 and abs(p[1]) > 28), None) if k['nr'] <= 22 else None
            if i: d['k'] = i                                                     # bis hier liegt das Kabel, bevor die Bodenplatte dran ist
            d = {a: b for a, b in d.items() if b is not None}
        elif k['art'] == 'elko' and k['id'].endswith('-'):
            out[-1]['p'] += d['p']; out[-1]['f'] += d['f']; continue
        elif k['art'] == 'elko':
            a = k['id'][1] == '1'; d.update(id=k['id'][:-1], teil='Elko %s' % k['id'][1], g='s', n='Elko für Platine ' + ('A' if a else 'B'), von='Elko', nach='Platine %s, V+ und GND' % ('A' if a else 'B'), e=['Elko', ('A' if a else 'B') + ': V+ und GND'], t=['Das lange Bein gehört an V+, das Bein am hellen Streifen an GND. Falsch herum kann er platzen.'])
        else:
            d.update(g='s' if k['art'] == 'strom' else 'd', n=k['was'], von=k['von'], nach=k['nach'], e=[kurz(k['von']), kurz(k['nach'])], l=int(k['l'] / 10))
            if k['id'] in HINWEIS: d['t'] = HINWEIS[k['id']]
        out.append(d)
    return out


# ------------------------------------------------------------------ Pruefung
def strang(P, r):
    P = P[np.r_[True, np.linalg.norm(np.diff(P, axis=0), axis=1) > .05]]; kugel = Manifold.sphere(r, 8); K = [kugel.translate(tuple(p)) for p in P]
    return V([Manifold.batch_hull([a, b]) for a, b in zip(K[:-1], K[1:])])


def _stoss(a):
    import kabel as K
    i, = a; L, _ = K.alle(K._I(), K._MODS()); k = L[i]; I = K._I(); r = {'motor': R_SERVO, 'daten': R_DATEN}.get(k['art'], R_STROM if k['art'] == 'strom' else .4)
    P = k['P']; l = lang(P); weg0, weg1 = {'motor': (1.5, 1.0), 'daten': (1, 1), 'strom': (8, 8), 'elko': (1.0, 4.0)}[k['art']]
    if k['nach'].startswith('ESP32') if 'nach' in k else False: weg1 = 1
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; Q = np.vstack([bei(P, weg0), P[(s > weg0 + .1) & (s < l - weg1 - .1)], bei(P, l - weg1)])
    m = strang(Q, r); b = np.array(m.bounding_box()); mo = K.modelle(); out = []
    for n, x in I.items():
        c = np.array(x['m'].bounding_box())
        if (c[:3] > b[3:]).any() or (c[3:] < b[:3]).any() or n in ('Haut-Manschette (Stoff)',): continue
        for t in ([q[2] for q in mo[n]] if n in mo else [x['m']]):
            v = m ^ t; vo = v.volume()
            if vo > .3: out.append((n, round(vo, 1), np.round(np.mean(np.array(v.bounding_box()).reshape(2, 3), 0), 1).tolist()))
    return k['id'], out


_C = {}
def _I(): return _C.setdefault('I', None) or _C.__setitem__('I', laden()) or _C['I']
def _MODS(): return _C.setdefault('M', None) or _C.__setitem__('M', seile()[1]) or _C['M']
def zone(p):
    x, y, z = p
    return 'Kanal im Arm' if z > 101 else 'Knick am Ellbogen' if z > 93 else 'Nabe' if z > 24 and math.hypot(x, y) < 18 else 'Riegel' if 17 < abs(y) < 29 and z < 24 and abs(x) < 26 else 'Sockel'


def pruefen():
    from concurrent.futures import ProcessPoolExecutor
    L, plan = alle(_I(), _MODS()); gut = True
    def zeile(t, w, ok):
        nonlocal gut
        gut &= bool(ok); print('%-86s %-34s %s' % (t, w, 'ok' if ok else 'FEHLER'), flush=True)
    with ProcessPoolExecutor(5) as p: st = [r for r in p.map(_stoss, [(i,) for i in range(len(L))], chunksize=3) if r[1]]
    # Schaltung: Netze zusammenfassen. Schalter und Strom-Messer trennen (Vin+ und Vin−), die Elkos zaehlen nicht als Verbindung
    netz = {}; wurzel = lambda a: a if netz.setdefault(a, a) == a else wurzel(netz[a])                                                                  # noqa: E731
    for k in L:
        if k['art'] in ('strom', 'daten'): netz[wurzel(k['von'] + (' (aus)' if k['von'] == 'Kippschalter' else ''))] = wurzel(k['nach'])
    for p in 'AB': netz[wurzel('Platine %s, GND' % p)] = wurzel('Klemme 3')
    netz[wurzel('ESP32, GND')] = wurzel('Klemme 3'); n = {w: {a for a in netz if wurzel(a) == wurzel(w)} for w in ('Klemme 1', 'Strom-Messer, Vin+', 'Klemme 2', 'Klemme 3', 'ESP32, 3V3', 'ESP32, Pin 33', 'ESP32, Pin 32', 'ESP32, Pin 13')}
    soll = {'Klemme 1': {'Klemme 1', 'Strom-Buchse, Plus', 'Kippschalter', 'ESP32, 5V'}, 'Strom-Messer, Vin+': {'Strom-Messer, Vin+', 'Kippschalter (aus)'}, 'Klemme 2': {'Klemme 2', 'Strom-Messer, Vin−', 'Platine A, V+', 'Platine B, V+'},
            'Klemme 3': {'Klemme 3', 'Strom-Buchse, Minus', 'ESP32, GND', 'Platine A, GND', 'Platine B, GND', 'Strom-Messer, GND'},
            **{'ESP32, ' + e: {'ESP32, ' + e, 'Platine A, ' + p, 'Platine B, ' + p} | ({'Strom-Messer, ' + p} if p != 'OE' else set()) for e, p in (('3V3', 'VCC'), ('Pin 33', 'SDA'), ('Pin 32', 'SCL'), ('Pin 13', 'OE'))}}
    falsch = {w: n[w] ^ soll[w] for w in soll if n[w] != soll[w]}; zeile('Schaltung: 8 getrennte Netze, kein Kurzschluss, nichts fehlt', str(falsch or 'stimmt'), not falsch)
    zahl = {i + 1: sum(k[e] == 'Klemme %d' % (i + 1) for k in L if k['art'] == 'strom' for e in ('von', 'nach')) for i in range(3)}; zeile('Draehte je Klemme (Plaetze %s)' % [a for _, _, a in KLEMMEN], str(zahl), all(zahl[i + 1] <= a for i, (_, _, a) in enumerate(KLEMMEN)))
    pl = [(k['platine'], k['platz']) for k in L if k['art'] == 'motor']; zeile('24 Motoren, jeder Platz nur einmal', str(len(set(pl))), len(pl) == len(set(pl)) == 24)
    zeile('%d Kabel stossen nirgends an' % len(L), '%d mit Beruehrung' % len(st), not st)
    for i, o in st: print('     ', i, o[:5])
    fl = KABEL[0] * KABEL[1]; loch = math.pi * 15 ** 2; st_mehr = STECKER[0] * STECKER[1] - fl; M = [k for k in L if k['art'] == 'motor' and k['nr'] <= 22]
    wo = {}
    for k in M:
        z = [zone(bei(k['P'], s)) for s in np.linspace(SG_LANG - STECKER[2], SG_LANG + STECKER[2], 15)]; k['stelle'] = max(set(z), key=z.count); wo.setdefault(k['stelle'], []).append(k['nr'])
        k['zonen'] = [n for n in dict.fromkeys(z)]; k['nabe_s'] = [s for s in np.arange(0, k['weg'], 1.0) if zone(bei(k['P'], s)) == 'Nabe']
    zeile('22 Kabel in der Nabe (Loch 30 mm), Flaeche gefuellt', '%.0f %%' % (100 * 22 * fl / loch), 22 * fl / loch < .4)
    zeile('Letzter Stecker geht noch hindurch: 21 Kabel und 1 Stecker, Flaeche', '%.0f %%' % (100 * (22 * fl + st_mehr) / loch), (22 * fl + st_mehr) / loch < .5)
    # Steckstelle = Stecker + Buchse, zusammen 28 mm lang und steif
    b, d = STECKER[0] / 2 + .2, STECKER[1] / 2 + .2; I = _I(); p = bei([k['P'] for k in M if k['nr'] == AUSSEN][0], SG_LANG)
    K_ = {AUSSEN: box(p[0] - b, p[0] + b, p[1] - d, p[1] + d, p[2] - STECKER[2], p[2] + STECKER[2]), 1: box(-11.2, -2.9, -9, 19, 96.6, 99.7), 4: box(2.9, 11.2, -9, 19, 96.6, 99.7)}      # 01 und 04 liegen flach unter der Achse
    zeile('Steckstelle 02 liegt gerade neben dem Schlitz', '%s' % np.round(p, 1), np.allclose(p[:2], AUSSEN_XY, atol=.3) and lang(np.array([bei([k['P'] for k in M if k['nr'] == 2][0], s) for s in (236, 264)])) > 26.5)
    for n, k_ in K_.items():
        o = {t: round((k_ ^ x['m']).volume(), 2) for t, x in I.items() if (k_ ^ x['m']).volume() > .01}; zeile('Steckstelle %02d stoesst nirgends an' % n, str(o or 'frei'), not o)
    lie = [k for k in M if 'Knick am Ellbogen' in k['zonen'] and k['nr'] != AUSSEN]; zeile('Nur 01 und 04 liegen am Ellbogen', str([k['nr'] for k in lie]), {k['nr'] for k in lie} == {1, 4})
    raum = box(-14, 14, -20, 24, 94.7, 100.1); weg_ = sum(sum(1 for s in np.arange(0, k['weg'], .5) if abs((q := bei(k['P'], s))[0]) < 14 and -20 < q[1] < 24 and 94.7 < q[2] < 100.1) * .5 for k in M) * fl + 2 * 28 * st_mehr
    zeile('Raum unter der Achse (28 x 44 x 5,4 mm) gefuellt', '%.0f %%' % (100 * weg_ / raum.volume()), weg_ / raum.volume() < .7)
    hoch = [sum(1 for k in M if any(abs(bei(k['P'], s)[2] - z) < 1 and math.hypot(*bei(k['P'], s)[:2]) < 15 for s in np.arange(SG_LANG - 14, SG_LANG + 14.1, 1))) for z in range(26, 92, 3)]
    zeile('Hoechstens so viele Steckstellen in der Nabe auf gleicher Hoehe', '%d, gefuellt %.0f %%' % (max(hoch), 100 * (22 * fl + max(hoch) * st_mehr) / loch), (22 * fl + max(hoch) * st_mehr) / loch < .4)
    leer = box(-116, 116, -96, 96, 3.4, 60)
    for n, x in I.items():
        if x['m'].bounding_box()[2] < 60: leer -= x['m']
    rest = sum((SG_LANG + VERL - k['weg']) * fl for k in L if k['art'] == 'motor') / 1000; zeile('Uebrige Kabel-Laenge passt lose in den Sockel (cm³ Kabel / frei)', '%.0f / %.0f' % (rest, leer.volume() / 1000), rest * 8 < leer.volume() / 1000)
    print('  Steckstelle Motor-Kabel / Verlaengerung liegt bei gestrecktem Kabel:', wo)
    for k in M: print('   %02d Weg %3.0f mm, Rest %3.0f mm, Steckstelle: %s (Nabe von %.0f bis %.0f)' % (k['nr'], k['weg'], SG_LANG + VERL - k['weg'], ' + '.join(k['zonen']), k['nabe_s'][0], k['nabe_s'][-1]))
    for k in M: print('   %02d' % k['nr'], stelle(k))
    print('  Strom:', {k['id']: k['l'] for k in L if k['art'] == 'strom'}, 'rot %.2f m, schwarz %.2f m' % tuple(sum(k['l'] for k in L if k['art'] == 'strom' and k['farbe'] == f) / 1000 for f in (ROT, SCHWARZ)))
    print('  Daten:', {k['id']: k['l'] for k in L if k['art'] == 'daten'})
    print('Kabel:', 'ALLES OK' if gut else 'FEHLER'); return gut


if __name__ == '__main__': sys.exit(not pruefen())
