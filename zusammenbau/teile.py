"""Alle Einzelteile der Hand in Welt-Lage, geholt aus der echten Konstruktion (fusion_c/daten.py, konzept_c/sehnen_c.py).
Rechnen dauert ein paar Minuten, darum liegt das Ergebnis in roh/ (nicht im Repo). Neu holen: python teile.py neu"""
import os, pickle, subprocess, sys, time
import numpy as np
import manifold3d as md
from manifold3d import Manifold, Mesh
HIER = os.path.dirname(os.path.abspath(__file__))
OBEN = os.path.dirname(os.path.dirname(HIER))
ROH = os.path.join(HIER, 'roh')
GRUPPEN = ('sockel', 'unterarm', 'handgelenk', 'handflaeche', 'finger', 'daumen')


def hole_gruppe(g):
    sys.path.insert(0, os.path.join(OBEN, 'fusion_c'))
    import daten as Z
    Z.GRUPPEN[g]()
    out = []
    for d in Z.TEILE:
        me = d['m'].r.to_mesh()
        out.append(dict(ordner=d['ordner'], bauteil=d['bauteil'], name=d['name'], art=d['art'], farbe=d['farbe'], lagen=[l.tolist() for l in d['lagen']],
                        v=np.asarray(me.vert_properties)[:, :3].astype(np.float64), f=np.asarray(me.tri_verts).astype(np.int32)))
    pickle.dump(out, open(os.path.join(ROH, 'roh_%s.pkl' % g), 'wb'))


def hole_seile():
    sys.path[:0] = [os.path.join(OBEN, 'konzept_c'), OBEN, os.path.join(OBEN, 'konzept2')]
    import sehnen_c as SE, sockel_c as SO, unterarm_c as U
    m4 = lambda M: np.vstack([M, [0, 0, 0, 1]]) if np.asarray(M).shape == (3, 4) else np.asarray(M, float)
    MH = m4(SO.M_hand()); w = lambda Q: np.asarray(Q, float) @ MH[:3, :3].T + MH[:3, 3]
    lang = lambda Q: float(np.linalg.norm(np.diff(Q, axis=0), axis=1).sum())
    out = []
    for e in SE.alle():
        da = e['seil'] is not None
        d = dict(gruppe=e['gruppe'], name=e['name'], motor=e['modul'] + 1 if da else None, rohr=w(e['rohr']), seil=w(e['seil']) if da else None, lr=lang(e['rohr']), ls=lang(e['seil']) if da else 0.0)
        if e.get('huelse'): d['huelse'] = (w(e['huelse'][0]), MH[:3, :3] @ np.asarray(e['huelse'][1]))
        out.append(d)
    pickle.dump((out, [dict(seite=m['seite'], rolle=m['rolle'][0], M=MH @ m4(m['M'])) for m in U.lade()]), open(os.path.join(ROH, 'seile.pkl'), 'wb'))


def koerper(v, f):
    me = Mesh(np.asarray(v, np.float32), np.asarray(f, np.uint32)); m = Manifold(me)
    if m.status() != md.Error.NoError or m.is_empty(): me.merge(); m = Manifold(me)
    return m


def achse(m):
    """Schraube oder Mutter: Punkt auf der Achse, Richtung (vom Kopf zur Spitze), kleinste und groesste Hoehe, Radius."""
    me = m.to_mesh(); v, f = np.asarray(me.vert_properties)[:, :3], np.asarray(me.tri_verts)
    t = v[f]; n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); A = np.linalg.norm(n, axis=1); n = n / np.maximum(A, 1e-12)[:, None]
    schwer, k = (A[:, None] * t.mean(1)).sum(0) / A.sum(), []
    for i in np.argsort(-A)[:200]:                       # um die richtige Achse dreht sich die Form in sich selbst: kein Drall in den Normalen
        d = n[i]; w = t.mean(1) - schwer; w = w - np.outer(w @ d, d); k.append((np.abs(np.cross(w, n) @ d) @ A / A.sum(), i))
    d = n[min(k)[1]]; h = v @ d; r = v - np.outer(h, d); c = (r.max(0) + r.min(0)) / 2; rad = np.linalg.norm(r - c, axis=1)
    if rad[h > h.mean()].max() > rad[h < h.mean()].max() + 0.3: d, h = -d, -h
    return c, d, float(h.min()), float(h.max()), float(rad.max())


def laden():
    items = {}
    for g in GRUPPEN:
        for t in pickle.load(open(os.path.join(ROH, 'roh_%s.pkl' % g), 'rb')):
            m0 = koerper(t['v'], t['f'])
            if t['art'] == 'schraube':
                art = 'S' if t['name'] == 'Schrauben' else 'M'
                for n, c in enumerate(c for l in t['lagen'] for c in m0.transform(np.array(l)[:3]).decompose()):
                    p, a, h0, h1, r = achse(c)
                    items['%s|%s|%d' % (art, t['bauteil'], n)] = dict(satz=t['bauteil'], art=art, farbe=t['farbe'], m=c, p=p, a=a, h=(h0, h1), r=r)
                continue
            for i, l in enumerate(t['lagen']):
                l = np.array(l); nm = t['name'] + (' #%d' % (i + 1) if len(t['lagen']) > 1 else ''); assert nm not in items, nm
                items[nm] = dict(satz=t['bauteil'], art=t['art'], farbe=t['farbe'], m=m0.transform(l[:3]), m0=m0, form=t['name'], lage=l)
    return items


def seile(): return pickle.load(open(os.path.join(ROH, 'seile.pkl'), 'rb'))


if __name__ == '__main__':
    os.makedirs(ROH, exist_ok=True)
    if sys.argv[1] == 'neu':
        t = time.time(); ps = [subprocess.Popen([sys.executable, '-X', 'utf8', __file__, g]) for g in GRUPPEN + ('seile',)]
        assert not any([p.wait() for p in ps]); print('alle Teile geholt, %.0f s' % (time.time() - t))
    elif sys.argv[1] == 'seile': hole_seile()
    else: hole_gruppe(sys.argv[1])
