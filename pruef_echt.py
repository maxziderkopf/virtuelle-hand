"""Prueft die Bewegungen der App mit den echten Koerpern: Daumen gegen Handflaeche/Finger, Nachbar-Finger. Eingabe: spur_*.json (aus test_kern.mjs <geste>).
Aufruf: python pruef_echt.py <spur.json> [jede n-te Stellung]   Ausgabe: groesste Ueberschneidung (mm3) und tiefste Stelle"""
import json, sys
import numpy as np
from bau_daten import lagen, H, P, D, FINGER, B
sp = json.load(open(sys.argv[1]))[::int(sys.argv[2]) if len(sys.argv) > 2 else 1]
PT, DT = P.teile(), D.teile()
K = {'hand': [PT[k] for k in PT if k.endswith('_h')], 'klappe': [PT[k] for k in PT if k.endswith('_k')]}
for n in FINGER:
    T = H.teile(n)
    K.update({n + '_t': [T['traeger']], n + '_0': [T['g0']], n + '_1': [T['g1']], n + '_2': [T['g2'], T['pad']]})
K.update(D_m=[DT['mittel']], D_t=[DT['traeger']], D_0=[DT['g0']], D_1=[DT['g1'], DT['pad']])
fg = [n + k for n in FINGER for k in ('_t', '_0', '_1', '_2')]
paare = [(d, o) for d in ('D_m', 'D_t', 'D_0', 'D_1') for o in ['hand', 'klappe'] + fg] + [(FINGER[i] + a, FINGER[i + 1] + b) for i in range(3) for a in ('_t', '_0', '_1', '_2') for b in ('_t', '_0', '_1', '_2')]
schlimm = {}
for q in sp:
    L = lagen(q)
    W = {g: [m.transform(L[g][:3]) for m in ms] for g, ms in K.items()}
    bb = {g: np.array([m.bounding_box() for m in ms]) for g, ms in W.items()}
    lo, hi = {g: b[:, :3].min(0) for g, b in bb.items()}, {g: b[:, 3:].max(0) for g, b in bb.items()}
    for a, b in paare:
        if (lo[a] > hi[b]).any() or (lo[b] > hi[a]).any():
            continue
        for x in W[a]:
            for y in W[b]:
                s = x ^ y
                if s.volume() > 0.01:
                    v = s.volume(); tief = 2 * v / max(s.surface_area(), 1e-9)
                    if v > schlimm.get((a, b), (0, 0, None))[0]:
                        schlimm[(a, b)] = (v, tief, {k: round(w, 1) for k, w in q.items() if k[0] == 'D' or k.startswith((a[:3], b[:3]))})
print(sys.argv[1].split('_')[-1], len(sp), 'Stellungen:', 'keine Ueberschneidung' if not schlimm else '')
for k, v in sorted(schlimm.items(), key=lambda t: -t[1][0])[:6]:
    print('   %s/%s  %.2f mm3, Dicke ca. %.2f mm  %s' % (*k, v[0], v[1], v[2]))
