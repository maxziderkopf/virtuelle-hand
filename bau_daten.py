"""Baut die Daten der virtuellen Hand aus der echten Konstruktion (web/hand_daten.json + web/hand_netze.bin).
- Netze: jedes Teil in der Null-Stellung im Welt-Rahmen (Tisch z 0, Arm steht senkrecht), vereinfacht.
- Gelenke: Punkt + Achse in der Null-Stellung. Ein Teil steht bei G = G_Eltern * Dreh(Punkt, Achse, Winkel).
- Abstands-Felder (2 mm Raster) und Pruef-Punkte je Teil fuer den Zusammenstoss-Waechter.
- Motor-Tabelle aus konzept_c/steuer_tabelle.py.   Aufruf: python bau_daten.py"""
import json, math, os, sys, time
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
import fast_simplification as fs

HIER = os.path.dirname(os.path.abspath(__file__))
OBEN = os.path.dirname(HIER)
sys.path[:0] = [os.path.join(OBEN, 'konzept_c'), OBEN, os.path.join(OBEN, 'konzept2')]
import hand_c as H, hand_bau as B, hand_form as F, handflaeche_c as P, handgelenk_c as HG, daumen_c as D, sockel_c as SO, unterarm_c as U, achse_c as AX   # noqa: E402
import steuer_tabelle as ST   # noqa: E402

m4 = lambda M: np.vstack([M, [0, 0, 0, 1]]) if np.asarray(M).shape == (3, 4) else np.asarray(M, float)      # noqa: E731
MH = m4(SO.M_hand())
H2X = np.diag([-1.0, 1.0, -1.0, 1.0])
FINGER = ('Zeige', 'Mittel', 'Ring', 'Klein')
GLIED = (95.0, 80.0)


def rz(g):
    w = math.radians(g); c, s = math.cos(w), math.sin(w)
    return np.array([[c, -s, 0, 0], [s, c, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]], float)


# Bewegungen: id -> (Name, von, bis, Einheit, Motor-Name in der Steuer-Tabelle)
BEW = {'dreh': ('Unterarm drehen', -90, 90, '°'), 'hgb': ('Handgelenk beugen', -HG.NUTZ, HG.NUTZ, '°'), 'hgs': ('Handgelenk seitlich', -25, 25, '°'), 'wo': ('Handfläche wölben', 0, 20, '°')}
for n in FINGER:
    a = {'Zeige': 'Zeigefinger', 'Mittel': 'Mittelfinger', 'Ring': 'Ringfinger', 'Klein': 'Kleiner Finger'}[n]
    BEW[n + '_g'] = (a + ' unten beugen', 0, 90, '°')
    BEW[n + '_v'] = (a + ' vorn beugen', 0, 100, '%')
    BEW[n + '_s'] = (a + ' seitlich', *H.SPREIZ[n], '°')
BEW.update(D_sw=('Daumen schwenken', *D.PSI, '°'), D_ro=('Daumen rollen', *D.RHO, '°'), D_s=('Daumen seitlich', -20, 20, '°'),
           D_g=('Daumen unten beugen', 0, 60, '°'), D_v=('Daumen Spitze beugen', 0, 80, '°'))


def lagen(q):
    """Lage jedes Gliedes im Welt-Rahmen (nicht relativ) fuer die Bewegungen q (fehlende = 0). Das ist die Wahrheit, gegen die die App geprueft wird."""
    g = lambda k: float(q.get(k, 0.0))              # noqa: E731
    A = rz(g('dreh')) @ MH
    KR, HA = A @ m4(HG.m_ring(g('hgb'))), A @ m4(HG.m_hand(g('hgb'), g('hgs')))
    h = HA @ H2X
    out = {'sockel': np.eye(4), 'arm': A, 'kreuz': KR, 'hand': h, 'wurzel': HA, 'klappe': h @ m4(P.M_klappe(g('wo')))}
    for n in FINGER:
        Ms = h @ m4(P.M_finger(n, g('wo'))) @ H.M_spreiz(n, g(n + '_s'))
        v = g(n + '_v') / 100.0
        Mg = B.lage(n, (g(n + '_g'), v * GLIED[0], v * GLIED[1]))
        out[n + '_t'] = Ms
        for k in range(3):
            out['%s_%d' % (n, k)] = Ms @ Mg[k]
    L = D.M_lagen((g('D_sw'), g('D_ro'), g('D_s'), g('D_g'), g('D_v')))
    out.update(fuss=h @ L['platte'], D_sch=h @ L['schwenk'], D_m=h @ L['mittel'], D_t=h @ L['traeger'], D_0=h @ L['g0'], D_1=h @ L['g1'])
    return out


# Glied -> (Eltern, [(Bewegung, Faktor)])
KETTE = {'sockel': (None, []), 'arm': ('sockel', [('dreh', 1.0)]), 'kreuz': ('arm', [('hgb', 1.0)]), 'hand': ('kreuz', [('hgs', 1.0)]), 'klappe': ('hand', [('wo', 1.0)])}
for n in FINGER:
    KETTE[n + '_t'] = ('klappe' if n in P.KLAPPE else 'hand', [(n + '_s', 1.0)])
    KETTE[n + '_0'] = (n + '_t', [(n + '_g', 1.0)])
    KETTE[n + '_1'] = (n + '_0', [(n + '_v', GLIED[0] / 100)])
    KETTE[n + '_2'] = (n + '_1', [(n + '_v', GLIED[1] / 100)])
KETTE.update(D_sch=('hand', [('D_sw', 1.0)]), D_m=('D_sch', [('D_ro', 1.0)]), D_t=('D_m', [('D_s', 1.0)]), D_0=('D_t', [('D_g', 1.0)]), D_1=('D_0', [('D_v', 1.0)]))


def achse(glied, bew, faktor):
    """Punkt und Achse (Null-Stellung, Welt) aus zwei Lagen: relative Bewegung zum Eltern-Glied."""
    w = 10.0
    L0, L1 = lagen({}), lagen({bew: w})
    el = KETTE[glied][0]
    # G = L1 * L0^-1 im Welt-Rahmen; Anteil der Eltern abziehen
    G = lambda k: L1[k] @ np.linalg.inv(L0[k])      # noqa: E731
    R = np.linalg.inv(G(el)) @ G(glied)
    ang = math.degrees(math.acos(max(-1, min(1, (np.trace(R[:3, :3]) - 1) / 2))))
    a = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]]); a /= np.linalg.norm(a)
    assert abs(ang - w * faktor) < 1e-6, (glied, ang, w * faktor)
    p = np.linalg.lstsq(np.eye(3) - R[:3, :3], R[:3, 3], rcond=None)[0]
    return p, a


def teile():
    """[(Glied, Name, Manifold in Welt/Null, Farbe, Ebene, Ziel-Dreiecke)]   Ebene: haut (ausblendbar), technik (nur ohne Haut), immer"""
    L = lagen({})
    out = []
    tf = lambda m, M: m.transform(np.asarray(M)[:3])        # noqa: E731
    add = lambda g, n, m, M, f, e, z: out.append((g, n, tf(m, M), [int(x) for x in f], e, z))       # noqa: E731
    HAUT, KN = (232, 200, 172), (236, 204, 176)
    S = SO.teile()
    add('sockel', 'Haube', S['Haube'], np.eye(4), (58, 66, 78), 'immer', 1800)
    add('arm', 'Drehplatte', S['Drehplatte'], np.eye(4), (120, 150, 190), 'immer', 1200)
    T = AX.teile()
    for k in AX.HAUT:
        add('arm', k, T[k], MH, HAUT, 'haut', 3000)
    add('arm', 'Vorderrohr', T['Vorderrohr'], MH, HAUT, 'immer', 3500)
    add('arm', 'Viereck-Achse', T['Achse'], MH, (120, 150, 190), 'technik', 1800)
    add('kreuz', 'Kreuz', HG.kreuz(), MH, (242, 168, 55), 'immer', 2500)
    add('hand', 'Handwurzel', HG.handwurzel(), MH, (150, 190, 232), 'immer', 2500)
    add('manschette', 'Manschette', HG.manschette(), MH, (196, 150, 118), 'haut', 2500)
    PT = P.teile()
    for k, m in PT.items():
        gl = 'hand' if k.endswith('_h') else 'klappe'
        add(gl, k, m, L[gl], P.FBH[k], 'immer', 2600)
    for n in FINGER:
        FT = H.teile(n)
        add(n + '_t', 'Träger', FT['traeger'], L[n + '_t'], (40, 150, 220), 'immer', 1600)
        for k in range(3):
            add('%s_%d' % (n, k), 'Glied', FT['g%d' % k], L['%s_%d' % (n, k)], KN if k != 1 else (222, 186, 154), 'immer', 2000)
        add(n + '_2', 'Polster', FT['pad'], L[n + '_2'], (70, 72, 80), 'immer', 500)
    DT = D.teile()
    for k, g in (('platte', 'fuss'), ('kappe_v', 'fuss'), ('kappe_h', 'fuss')):
        add('hand', k, DT[k], L['fuss'], D.FD[k], 'immer', 1500)
    for k, g in (('schwenk', 'D_sch'), ('mittel', 'D_m'), ('traeger', 'D_t'), ('g0', 'D_0'), ('g1', 'D_1'), ('pad', 'D_1')):
        add(g, k, DT[k], L[g], D.FD[k], 'immer', 500 if k == 'pad' else 2000)
    return out


def raster(ms, lo, nf, fein):
    """Voxel (z, y, x): voll, wo ein Koerper ist."""
    voll = np.zeros((nf[2], nf[1], nf[0]), bool)
    for iz in range(nf[2]):
        z = lo[2] + iz * fein + 0.013
        for m in ms:
            b = m.bounding_box()
            if not b[2] < z < b[5]:
                continue
            lage = np.zeros((nf[1], nf[0]), bool)
            for poly in m.slice(z).to_polygons():
                im = Image.new('1', (int(nf[0]), int(nf[1])))
                ImageDraw.Draw(im).polygon([((x - lo[0]) / fein, (y - lo[1]) / fein) for x, y in poly], fill=1)
                lage ^= np.array(im)
            voll[iz] |= lage
    return voll


def zugemacht(voll, fein, r=2.0):
    """Seil-Kanaele und Schraubenloecher (bis 2 r breit) fuellen, dann Hohlraeume."""
    d = ndimage.distance_transform_edt(~voll) * fein
    return ndimage.binary_fill_holes(voll | (ndimage.distance_transform_edt(d <= r) * fein > r))


def sichtbar(m, v, f):
    """Dreiecke weg, die tief in Kanaelen und Bohrungen liegen (von aussen nie zu sehen)."""
    b = np.array(m.bounding_box()); gr = b[3:] - b[:3]
    fein = 0.5 if gr.max() < 75 else 1.0
    lo = b[:3] - 4.0
    nf = np.ceil((gr + 8.0) / fein).astype(int) + 1
    tief = ndimage.distance_transform_edt(zugemacht(raster([m], lo, nf, fein), fein, 2.0 if fein < 1 else 3.0)) * fein
    c = np.round((v[f].mean(1) - lo) / fein).astype(int)
    return f[tief[c[:, 2], c[:, 1], c[:, 0]] < 2.5]


def netz(m, ziel, innen_weg=True):
    """Netz fuer die Anzeige: hoechstens 0,06 mm neben der echten Form (gerade Flaechen bleiben gerade), unsichtbare Innenflaechen weg."""
    m = m.simplify(0.06)
    me = m.to_mesh()
    v, f = np.asarray(me.vert_properties)[:, :3].astype(np.float32), np.asarray(me.tri_verts).astype(np.int32)
    if innen_weg and len(f) > 1000:
        f = sichtbar(m, v, f)
    ok = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1) > 1e-6
    f = f[ok]
    u, inv = np.unique(f, return_inverse=True)
    return v[u], inv.reshape(-1, 3)


# ------------------------------------------------------------------ Abstands-Felder
FEIN, GROB, RAND = 0.5, 2.0, 6.0


def feld(ms):
    """Vorzeichen-Abstand (mm, innen negativ) auf GROB-Raster und Pruef-Punkte auf der Oberflaeche. Kleine Loecher gelten als voll."""
    bb = np.array([m.bounding_box() for m in ms])
    lo, hi = bb[:, :3].min(0) - RAND, bb[:, 3:].max(0) + RAND
    n = np.ceil((hi - lo) / GROB).astype(int) + 1
    k = int(GROB / FEIN)
    nf = (n - 1) * k + 1
    voll = zugemacht(raster(ms, lo, nf, FEIN), FEIN)
    sd = (ndimage.distance_transform_edt(~voll) - ndimage.distance_transform_edt(voll)) * FEIN
    sd += np.where(voll, 0.25, -0.25)
    g = sd[::k, ::k, ::k]
    schale = np.argwhere(voll & (sd > -0.3))
    pkt = lo + schale[:, ::-1] * FEIN
    return lo, n, g, pkt


def verteilt(p, abstand):
    """Punkte so ausduennen, dass sie mindestens 'abstand' auseinander liegen (gierig, Zellen)."""
    rng = np.random.default_rng(1)
    p = p[rng.permutation(len(p))]
    out, zellen = [], {}
    for q in p:
        c = tuple((q // abstand).astype(int))
        nah = [r for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1) for r in zellen.get((c[0] + dx, c[1] + dy, c[2] + dz), ())]
        if all(np.dot(q - r, q - r) >= abstand ** 2 for r in nah):
            out.append(q); zellen.setdefault(c, []).append(q)
    return np.array(out)


def main():
    t0 = time.time()
    T = teile()
    print('Teile', len(T), '%.0f s' % (time.time() - t0), flush=True)
    roh, netze = bytearray(), []

    def anhaengen(a):
        while len(roh) % 4:
            roh.append(0)
        o = len(roh); roh.extend(a.tobytes()); return o
    for gl, nm, m, f, e, z in T:
        v, t = netz(m, z, nm not in AX.HAUT + ('Manschette',) if isinstance(AX.HAUT, tuple) else nm not in list(AX.HAUT) + ['Manschette'])
        lo, hi = v.min(0), v.max(0)
        sk = float((hi - lo).max() / 65000)
        q = np.round((v - lo) / sk).astype(np.uint16)
        assert len(v) < 65536
        print('  %-11s %-14s %6d Dreiecke' % (gl, nm[:14], len(t)), flush=True)
        netze.append(dict(glied=gl, name=nm, farbe=f, ebene=e, lo=[round(float(x), 4) for x in lo], sk=sk, v=[anhaengen(q), len(v)], i=[anhaengen(t.astype(np.uint16)), int(t.size)]))
    # Motor-Bausteine (22 mal gleich, nur 4 Rollen haben eine flachere Rille) im Modul-Rahmen
    Lm = U.modul_lokal()
    mods = [(MH @ m4(m['M'])).round(5).tolist() for m in U.lade()]
    for nm, k, f, z in (('SG90', 'Servo', (40, 90, 200), 300), ('Halter', 'Halter', (92, 100, 116), 900), ('Scheibe', 'Scheibe', (242, 168, 55), 700), ('ScheibeG', 'ScheibeG', (242, 168, 55), 700)):
        v, t = netz(Lm[k], z)
        lo, sk = v.min(0), float((v.max(0) - v.min(0)).max() / 65000)
        netze.append(dict(glied='motor', name=nm, farbe=list(f), ebene='technik', lo=[float(x) for x in lo], sk=sk,
                          v=[anhaengen(np.round((v - lo) / sk).astype(np.uint16)), len(v)], i=[anhaengen(t.astype(np.uint16)), int(t.size)]))
        if nm.startswith('Scheibe'):
            netze[-1]['nur'] = [i for i, m in enumerate(U.lade()) if (U.r_rille(m['rolle'][0]) > U.R_RILLE) == (nm == 'ScheibeG')]
    # Gelenke
    glieder = []
    for g, (el, bs) in KETTE.items():
        e = dict(id=g, eltern=el)
        if bs:
            p, a = achse(g, *bs[0])
            e.update(bew=bs[0][0], faktor=bs[0][1], p=p.round(6).tolist(), a=a.round(9).tolist())
        glieder.append(e)
    # Felder
    print('Netze %.2f MB, %d Dreiecke, %.0f s' % (len(roh) / 1e6, sum(x['i'][1] for x in netze) // 3, time.time() - t0), flush=True)
    felder = {}
    for g in KETTE:
        if g in ('sockel', 'arm', 'kreuz', 'D_sch'):
            continue
        ms = [m for gl, nm, m, f, e, z in T if gl == g and nm not in ('platte', 'kappe_v', 'kappe_h', 'Handwurzel')]
        lo, n, sd, pkt = feld(ms)
        sd8 = np.clip(np.round(sd * 20), -127, 127).astype(np.int8)
        q = verteilt(pkt, 3.2 if g not in ('hand', 'klappe') else 6.0)
        felder[g] = dict(lo=lo.round(4).tolist(), n=[int(x) for x in n], d=anhaengen(sd8), p=[anhaengen(q.astype(np.float32)), len(q)])
    print('mit Feldern %.2f MB, %.0f s' % (len(roh) / 1e6, time.time() - t0), flush=True)
    posen = {k: [float(x) for x in v[0]] + [v[2] if isinstance(v[2], (list, tuple)) else 0] for k, v in D.POSEN.items()}
    dat = dict(stand='2026-12-23', bewegungen=[dict(id=k, name=v[0], von=v[1], bis=v[2], einheit=v[3]) for k, v in BEW.items()], glieder=glieder, netze=netze,
               felder=felder, raster=GROB, module=mods, motoren=ST.tabelle(), daumen_posen=posen,
               gelenk=[float(HG.XC), float(HG.YG), float(HG.ZC)], MH=MH.tolist())
    web = os.path.join(HIER, 'web')
    json.dump(dat, open(os.path.join(web, 'hand_daten.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    open(os.path.join(web, 'hand_netze.bin'), 'wb').write(roh)
    # Pruef-Stellungen fuer den Test der App
    rng = np.random.default_rng(7)
    pr = []
    for _ in range(40):
        q = {k: round(float(rng.uniform(v[1], v[2])), 3) for k, v in BEW.items()}
        L0, L1 = lagen({}), lagen(q)
        pr.append(dict(q=q, G={g: (L1[g] @ np.linalg.inv(L0[g])).round(6).tolist() for g in KETTE}))
    json.dump(pr, open(os.path.join(HIER, 'pruef_posen.json'), 'w'))
    print('fertig %.0f s' % (time.time() - t0))


if __name__ == '__main__':
    main()
