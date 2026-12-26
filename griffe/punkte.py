"""Oberflaeche der Hand als Punkte (Ort, Richtung, weich/hart) fuer griffe.cpp, dazu die Hebel der Seile je Gelenk.
python -X utf8 punkte.py <app-ordner> <ausgabe.bin> <hebel.h>"""
import json, sys, os, math, struct
import numpy as np
APP, OUT, HEB = sys.argv[1:4]; RASTER = 1.7
D = json.load(open(APP + '/web/hand_daten.json', encoding='utf-8')); B = open(APP + '/web/hand_netze.bin', 'rb').read(); Z = np.random.default_rng(5)
IDS = [g['id'] for g in D['glieder']]


def feld(g, X):
    """Abstand zur eigenen Oberflaeche an Punkten X (nur naechster Rasterpunkt, reicht zum Aussortieren)"""
    f = D['felder'][g]; n = np.array(f['n']); d = np.frombuffer(B, np.int8, int(n.prod()), f['d']).reshape(n[2], n[1], n[0]); k = np.rint((X - np.array(f['lo'])) / 2).astype(int); gut = np.all((k >= 0) & (k < n), axis=1); o = np.full(len(X), 6.0)
    o[gut] = d[k[gut, 2], k[gut, 1], k[gut, 0]] / 20; return o


out = {}
for m in D['netze']:
    g = m['glied']
    if g not in D['felder'] or m['ebene'] == 'technik': continue
    v = np.frombuffer(B, np.uint16, m['v'][1] * 3, m['v'][0]).reshape(-1, 3) * np.array(m['sk'] if isinstance(m['sk'], list) else [m['sk']] * 3) + np.array(m['lo']); t = np.frombuffer(B, np.uint16, m['i'][1], m['i'][0]).reshape(-1, 3)
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]; n = np.cross(b - a, c - a); fl = np.linalg.norm(n, axis=1) / 2; ok = fl > 1e-9; a, b, c, n, fl = a[ok], b[ok], c[ok], n[ok] / (2 * fl[ok][:, None]), fl[ok]
    k = Z.choice(len(fl), int(fl.sum() * 6) + 50, p=fl / fl.sum()); u, w = Z.random((2, len(k))); um = u + w > 1; u[um], w[um] = 1 - u[um], 1 - w[um]
    X = a[k] + u[:, None] * (b - a)[k] + w[:, None] * (c - a)[k]; N = n[k]; weich = m['name'] in ('Polster', 'pad')
    aussen = np.ones(len(X), bool) if weich else feld(g, X + 2.0 * N) >= 1.0; out.setdefault(g, []).append(np.c_[X, N, np.full(len(X), float(weich))][aussen])
with open(OUT, 'wb') as f:
    f.write(struct.pack('i', len(IDS)))
    for g in IDS:
        if g not in out: f.write(struct.pack('i', 0)); continue
        P = np.concatenate(out[g]); schl = np.floor(P[:, :3] / RASTER).astype(np.int64); s = (schl[:, 0] * 73856093) ^ (schl[:, 1] * 19349663) ^ (schl[:, 2] * 83492791); s = s * 2 + (P[:, 6] > 0); _, e = np.unique(s, return_index=True); P = P[np.sort(e)].astype(np.float32)
        f.write(struct.pack('i', len(P))); f.write(P.tobytes()); print(g, len(P), 'davon weich', int(P[:, 6].sum()), end=' | ')
print()
sys.dont_write_bytecode = True; K = os.path.dirname(APP) + '/konzept_c'; sys.path[:0] = [K, os.path.dirname(K)]
import hand_c as H, hand_form as F, hand_seil as S, daumen_c  # noqa: E402,F401
def hebel(g, bis):
    """Hebel (mm) des Beugeseils am Gelenk bei 0, 10, 20 ... Prozent von bis Grad"""
    w = [S.beuge_laenge(g, bis * i / 10) for i in range(11)]; h = [-(w[min(10, i + 1)] - w[max(0, i - 1)]) / math.radians(bis / 10 * (min(10, i + 1) - max(0, i - 1))) for i in range(11)]; return [round(x, 2) for x in h]
z = ['// Erzeugt von punkte.py: Hebel der Beugeseile in mm bei 0..100 % Beugung. Je Finger: unten (Seil A), unten (Seil B), Mitte (B), Spitze (B)', 'static const float HEBEL[5][4][11] = {']
for n in ('Zeige', 'Mittel', 'Ring', 'Klein'):
    m, G, zw = H.masse(n), F.gelenke(n), F.ziel(n); z.append('  {' + ', '.join('{' + ', '.join('%.2ff' % x for x in hebel(g, w)) + '}' for g, w in ((m['gA'], 90), (m['gB'], 90), (G[1], zw[1]), (G[2], zw[2]))) + '},   // ' + n)
m, G = H.masse('Daumen'), F.gelenke('Daumen'); z.append('  {' + ', '.join('{' + ', '.join('%.2ff' % x for x in hebel(g, w)) + '}' for g, w in ((m['gA'], F.DAUMEN_ZIEL[0]), (m['gB'], F.DAUMEN_ZIEL[0]), (G[1], F.DAUMEN_ZIEL[1]), (G[1], F.DAUMEN_ZIEL[1]))) + '},   // Daumen'); z.append('};')
open(HEB, 'w', encoding='utf-8').write('\n'.join(z) + '\n'); print('\n'.join(z))
