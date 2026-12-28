"""Macht aus der Bau-Anleitung (folge.py + roh/ergebnis.pkl) die Daten fuer web/bauen.html: web/bau_daten.json und web/bau_netze.bin.
Die Netze sind absichtlich vergroebert (reicht zum Ansehen, nicht zum Drucken).   Aufruf: python daten.py"""
import json, math, os, pickle
import numpy as np
import folge as F
import kabel as KA
import reparatur as RE
from teile import ROH, HIER
WEB = os.path.join(os.path.dirname(HIER), 'web')
I, bin_ = F.I, bytearray()
ERG = pickle.load(open(os.path.join(ROH, 'ergebnis.pkl'), 'rb'))
BLICKE = json.load(open(os.path.join(HIER, 'blicke.json'), encoding='utf-8')) if os.path.exists(os.path.join(HIER, 'blicke.json')) else {}


def ablegen(a):
    while len(bin_) % 4: bin_.append(0)
    o = len(bin_); bin_.extend(a.tobytes()); return o


def netz(m):
    b = m.bounding_box(); gr = max(b[3] - b[0], b[4] - b[1], b[5] - b[2])
    m = m.simplify(0.07 if gr < 45 else 0.12 if gr < 110 else 0.2); me = m.to_mesh()
    v, f = np.asarray(me.vert_properties)[:, :3], np.asarray(me.tri_verts)
    f = f[np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1) > 1e-6]
    u, i = np.unique(f, return_inverse=True); v = v[u]; assert len(v) < 65536
    lo = v.min(0); sk = np.maximum(v.max(0) - lo, 1e-6) / 65535.0
    return dict(lo=[round(float(x), 4) for x in lo], sk=[float('%.7g' % x) for x in sk], v=[ablegen(np.round((v - lo) / sk).astype(np.uint16)), len(v)], i=[ablegen(i.reshape(-1).astype(np.uint16)), int(i.size)])


def duenn(P, tol=0.12):
    """Punkte weglassen, die weniger als tol neben der geraden Linie liegen."""
    P = np.asarray(P, float); bleib = np.zeros(len(P), bool); bleib[[0, -1]] = True; st = [(0, len(P) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2: continue
        d = P[b] - P[a]; l = np.linalg.norm(d); q = P[a + 1:b] - P[a]
        h = np.linalg.norm(q, axis=1) if l < 1e-9 else np.linalg.norm(q - np.outer(np.clip(q @ d / l / l, 0, 1), d), axis=1)
        k = int(h.argmax())
        if h[k] > tol: k += a + 1; bleib[k] = True; st += [(a, k), (k, b)]
    return P[bleib]


# ------------------------------------------------------------------ Namen
UM = {'SG90 Sockel': 'Motor SG90 (Sockel)', 'SG90': 'Motor SG90', 'Servo-Horn': 'Kreuz-Hebel', 'Seilscheibe': 'Rolle', 'Seilscheibe groß': 'Rolle mit G', 'Spann-Schlitten': 'Schlitten', 'Servo-Halter': 'Motor-Halter', 'PCA9685 1': 'Platine A (PCA9685)',
      'PCA9685 2': 'Platine B (PCA9685)', 'Wago': 'Hebel-Klemmen (Wago)', 'Buchse': 'Strom-Buchse', 'Elko 1': 'Elko 1000 µF', 'Elko 2': 'Elko 1000 µF', 'Schalter': 'Kippschalter', 'Drehteller Blech oben': 'Drehteller: oberes Blech',
      'Drehteller Blech unten': 'Drehteller: unteres Blech', 'Drehteller Kugelring': 'Drehteller: Kugelring', 'Haut-Manschette (Stoff)': 'Stoff-Ärmling', 'Kabelbinder Unterarm': 'Kabelbinder', 'Kabelbinder Handwurzel': 'Kabelbinder',
      'Hauptrad': 'Großes Zahnrad', 'Servo-Rad': 'Kleines Zahnrad', 'Haube': 'Sockel-Haube'}
UM.update({'Haut ' + a: 'Schale ' + a for a in ('oben vorn', 'oben hinten', 'unten vorn', 'unten hinten')})
name = lambda k: UM.get(I[k]['form'], I[k]['form'])                                    # noqa: E731

# ------------------------------------------------------------------ Teile, Schrauben, Muttern
formen, teile, typen, nr, details = {}, [], {}, {}, {}
GENAU = KA.modelle()                                                                      # Platinen, Klemmen, Buchse: genauer als die Platzhalter der Konstruktion
fl = lambda v, n=3: [round(float(x), n) + 0.0 for x in np.ravel(v)]                      # noqa: E731
for k, x in I.items():
    if 'lage' in x:
        if k in GENAU:
            heim = lambda m, L=np.linalg.inv(np.vstack([np.asarray(x['lage'])[:3], [0, 0, 0, 1]]))[:3]: m.transform(L)      # noqa: E731
            formen[x['form']] = dict(farbe=[int(q) for q in x['farbe'][:3]], **netz(heim(KA.V([m for _, _, m in GENAU[k]]))))
            details[len(teile)] = []
            for n_, f_, m_ in GENAU[k]: formen[k + '|' + n_] = dict(farbe=list(f_), **netz(heim(m_))); details[len(teile)].append(len(formen) - 1)
        if x['form'] not in formen: formen[x['form']] = dict(farbe=[int(q) for q in x['farbe'][:3]], **netz(x['m0']))
        nr[k] = len(teile); teile.append(dict(f=list(formen).index(x['form']), m=fl(x['lage'][:3], 4), n=name(k), art=x['art'])); continue
    s = x['satz']; a, p = x['a'], x['p'] - x['p'] @ x['a'] * x['a'] + x['a'] * x['h'][0]; h = x['h'][1] - x['h'][0]
    m4 = 'M4' in s
    if x['art'] == 'S':
        mass = s.split('× ')[1].split(' +')[0]; senk = 'Senkkopf' in mass; t = ('Schraube ' + mass, 'senk' if senk else 'zyl', 4 if m4 else 3, round(h, 2))
        soll = int(mass.split('×')[1].split(' ')[0]); assert abs(h - soll - (0 if senk else 4 if m4 else 3)) < 0.35, (s, h)
        assert abs(x['r'] - (3.0 if senk else 3.5 if m4 else 2.75)) < 0.3, (s, x['r'])
    else:
        t = (('Stoppmutter ' if 'Stopp' in s else 'Mutter ') + ('M4' if m4 else 'M3'), 'mutter', 4 if m4 else 3, round(h, 2))
        assert (3.0 < h < 5.2 if 'Stopp' in s else 1.9 < h < 3.3) and abs(x['r'] - (7.0 if m4 else 5.5) / math.sqrt(3)) < 0.35, (s, h, x['r'])
    typen.setdefault(t, len(typen))
    v = np.asarray(x['m'].to_mesh().vert_properties)[:, :3] - p; v = v - np.outer(v @ a, a); q = v[np.linalg.norm(v, axis=1).argmax()]; q = q / np.linalg.norm(q)      # Ecke der Mutter
    nr[k] = len(teile); teile.append(dict(t=typen[t], p=fl(p), a=fl(a, 4), q=fl(q, 4)))

typen.setdefault(RE.KREUZ, len(typen))                                                   # nur fuer die Reparatur-Hilfe: kleine Schraube in der Mitte der Rolle, steht nicht in der Bauanleitung
for k, x in RE.MITTE.items(): nr[k] = len(teile); teile.append(dict(t=typen[RE.KREUZ], p=fl(x['p']), a=fl(x['a'], 4), q=fl(x['q'], 4)))

# ------------------------------------------------------------------ Seile
seile = []
paar = {}
for s in F.SEILE:
    d = dict(g=F.LANG.get(s['gruppe'], {'D': 'Daumen', 'W': 'Handfläche', 'HG': 'Handgelenk'}.get(s['gruppe'])), n=s['name'], lr=round(s['lr']))
    r = duenn(s['rohr']).astype(np.float32); d['r'] = [ablegen(r), len(r)]
    if s['motor']:
        c, k, j = RE.rolle_punkte(len(seile)); w = np.asarray(s['seil'], float); vorn = max((np.asarray(s['rohr'][e], float) for e in (0, -1)), key=lambda e: np.linalg.norm(e - w[0])); t = int(np.linalg.norm(w - vorn, axis=1).argmin())
        st = [duenn(w[a:b + 1]) for a, b in ((0, c), (c, k), (k, j), (j, t), (t, len(w) - 1))]                     # feste Punkte: Loch, Ende auf der Rolle, Schlauch-Ende am Motor und an der Hand
        q = np.vstack([st[0]] + [x[1:] for x in st[1:]]).astype(np.float32); d['o'] = [int(x) for x in np.cumsum([len(x) - 1 for x in st[:4]])]; d.update(m=s['motor'], ls=int(math.ceil((s['ls'] + 100) / 10) * 10), s=[ablegen(q), len(q)], b=paar.setdefault(s['motor'], 0)); paar[s['motor']] += 1
        if 'huelse' in s: d['h'] = fl(s['huelse'][0], 2) + fl(s['huelse'][1], 4)
    seile.append(d)

# ------------------------------------------------------------------ Schritte
hd = json.load(open(os.path.join(WEB, 'hand_daten.json'), encoding='utf-8'))
import re
schoen = lambda n: re.sub(r'^(Zeige|Mittel|Ring) ', r'\1finger ', re.sub('^Klein ', 'Kleiner Finger ', n.replace('flaeche', 'fläche').replace('woelben', 'wölben')))      # noqa: E731
motoren = [dict(n=schoen(m['bewegung']), w=m['einbau_grad'], s=m['platine'] + ' ' + str(m['stecker'])) for m in hd['motoren']]
for m, x in zip(motoren, F.MODS): m['seite'] = x['seite']
FEST = {}                                                                                 # Baugruppen, die am Tisch gedreht liegen: Welt -> Tisch
for i in range(1, 23): FEST['mod%d' % i] = FEST['rad%d' % i] = FEST['schl%d' % i] = np.linalg.inv(F.MODS[i - 1]['M'])[:3, :3]
R = np.asarray(I['Daumen Grundglied']['lage'])[:3, :3]; R = R / np.linalg.norm(R, axis=0); R = np.stack([-R[:, 0], R[:, 2], R[:, 1]])                  # Spitze nach oben
if np.linalg.det(R) < 0: R[0] *= -1
FEST.update(d1=R, d2=R, d3=R)
zug_nr = 0; alle_zuege = []; SCHLUESSEL = {'gerade': '', 'kugel': 'kugel', 'winkel': 'winkel'}


def einer(s):
    global zug_nr
    out, neu, wz = [], [], set()
    for y in s['zuege']:
        erg = ERG[zug_nr]; zug_nr += 1; d = {}; assert all(e['ok'] for e in erg)
        for e in erg:
            for k in e['ids']: d[k] = e.get('d')
            if 'wz' in e:
                sz = I[e['ids'][0]]['satz']; wz.add(('3' if 'M4' in sz else '2' if 'Senkkopf' in sz else '2,5') + SCHLUESSEL[e['wz'][0]])
        ri = [None if d[k] is None else fl(d[k], 3) for k in y['ids']]
        if y['art'] == 'teil':
            b = np.array([I[k]['m'].bounding_box() for k in y['ids']]); gr = float((b[:, 3:].max(0) - b[:, :3].min(0)).max()) if y.get('gruppe') or y.get('zusammen') else float((b[:, 3:] - b[:, :3]).max()); w = min(110.0, max(28.0, gr * 0.7))
        elif y['art'] == 'mutter': w = 18.0
        else: w = max(I[k]['h'][1] - I[k]['h'][0] for k in y['ids']) + 14
        q = dict(n=[nr[k] for k in y['ids']], w=round(w)); q['d'] = ri[0] if all(r == ri[0] for r in ri) else ri
        if y.get('gruppe') and not all(k in neu for k in y['ids']): q['alt'] = alt_name(y['quelle'])
        if y.get('schon'): q['schon'] = 1
        if y['art'] == 'schraube' and y.get('drehen'): q['drehen'] = 1
        out.append(q); neu += y['ids']
    bg = s.get('bg') or s['zuege'][-1]['bg']
    da = next((y['da'] for y in s['zuege'] if y['bg'] == bg), None)
    r = dict(z=out, bg=bg, da=len(da) if da is not None else STAND.get(bg, 0))
    assert [nr[k] for k in F.DA[bg][:r['da']]] is not None
    for y in s['zuege']: STAND[y['bg']] = max(STAND.get(y['bg'], 0), len(set(y['da']) | set(y['ids'])))
    if bg in FEST: r['dreh'] = fl(FEST[bg], 4)
    if wz: r['wz'] = sorted(wz)
    return r


GRUPPE = dict(rohr='Vorderrohr mit Muttern', dreh='Drehplatte mit Muttern', haube='Haube, vorbereitet', hand='Die offene Hand', deck_Haupt='Großer Hand-Deckel (Haupt)', deck_Klappe='Kleiner Hand-Deckel (Klappe)', d1='Daumen-Spitze',
              d2='Daumen vorn', d3='Der Daumen', daumen='Der ganze Daumen', boden='Bodenplatte mit Elektronik')
def alt_name(q):
    if q in GRUPPE: return GRUPPE[q]
    if q.startswith('mod'): return 'Motor-Modul %02d vom Tisch' % int(q[3:])
    if q.startswith('rad'): return 'Rolle mit Kreuz-Hebel'
    a, n = q.split('_'); return dict(s=F.LANG[n] + ', Spitze', f=F.LANG[n] + ' ohne Träger', t=F.LANG[n], h='')[a]


kabel = [{**k, 'teil': nr[k['teil']]} if 'teil' in k else k for k in KA.fuer_app(I, F.MODS, ablegen, duenn, schoen)]; K_NR = {k['id']: i for i, k in enumerate(kabel)}
STAND, schritte = {}, []
for j, s in enumerate(F.SCHRITTE):
    q = dict(k=s['kap'], titel=s['titel'], text=s['text'])
    if s['tipp']: q['tipp'] = s['tipp']
    for k in ('motor', 'schlauch', 'seil', 'ohne_kurz', 'app', 'bild'):
        if s.get(k): q[k] = s[k]
    if 'seile' in s: q['seile'] = [i for i in s['seile'] if not (s.get('ohne_kurz') and F.SEILE[i]['motor'] is None)]
    if s.get('varianten'): q['varianten'] = [dict(nr=v['nr'], **einer(v)) for v in s['varianten']]
    else: q.update(einer(s))
    if s.get('zeig'): q['z'] = [dict(n=[nr[k] for k in s['zeig']], w=0, d=None, schon=1)]          # nur hervorheben, nichts einbauen
    if s.get('kabel'): q['kabel'] = [i for i, k in enumerate(kabel) if s['kabel'](k)]
    if s.get('kurz'): q['kurz'] = 1                                                       # Kabel nur bis zum Riegel zeigen
    b = dict(r=list(s['blick'])) if s.get('blick') else BLICKE.get(s['titel'])                # von Hand gesetzt oder ausgesucht
    if b: q['blick'] = b
    schritte.append(q)
assert zug_nr == len(ERG)
wo_neu = {}                                                                               # Teil -> Schritt, in dem es eingebaut wird: von dort kommt der Blick fuer die Reparatur-Hilfe
for q in schritte:
    for v in q.get('varianten', [q]):
        for z in v['z']:
            for i in z['n']:
                if not z.get('schon') and v['bg'] == 'arm': wo_neu.setdefault(i, q)
rep = RE.fuer_app(nr, fl, K_NR, lambda k: k and (wo_neu.get(nr[k], {}).get('blick') or {}).get('r'))
D = dict(kapitel=F.KAPITEL, schritte=schritte, gruppen={k: [nr[q] for q in v] for k, v in F.DA.items()}, formen=list(formen.values()), teile=[{**t, 'n': schoen(t['n'])} if 'n' in t else t for t in teile],
         typen=[dict(n=t[0], k=t[1], d=t[2], l=t[3]) for t in typen], seile=seile, motoren=motoren,
         kabel=kabel, rep=rep, details=details, kabelteile=[[nr[k] for k in l] for l in (KA.VOLL, KA.GLAS, KA.GLAS_ARM)])
json.dump(D, open(os.path.join(WEB, 'bau_daten.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
open(os.path.join(WEB, 'bau_netze.bin'), 'wb').write(bytes(bin_))
print('%d Schritte, %d Formen, %d Dreiecke, %d Schrauben-Sorten | bau_daten.json %.0f kB, bau_netze.bin %.2f MB' % (len(schritte), len(formen), sum(f['i'][1] for f in formen.values()) // 3, len(typen), os.path.getsize(os.path.join(WEB, 'bau_daten.json')) / 1e3, len(bin_) / 1e6))
gross = sorted(formen.items(), key=lambda f: -f[1]['i'][1])[:12]; print([(k, f['i'][1] // 3) for k, f in gross]); print([t[0] + ' h%.1f' % t[3] for t in typen])
