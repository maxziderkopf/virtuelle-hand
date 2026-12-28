"""Rechnet die Bau-Anleitung nach: Laesst sich jedes Teil einschieben? Kommt der Inbus an jede Schraube? Ergebnis: roh/ergebnis.pkl
Biegsames (Schlaeuche, Seile, Kabel, Stoff) wird hier nicht gerechnet.   Aufruf: python pruefen.py [alles]"""
import os, pickle, sys, time
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from teile import ROH
ACHSEN = [np.array(a, float) for a in ((0, 0, 1), (0, 0, -1), (1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0))]


def daumen_schwenk(I, grad):
    """Der ganze Daumen, um seine Schwenk-Achse gedreht (plus = zur Handflaeche, erlaubt sind -20 ... +50 Grad) -> (Teile, die sich drehen, Matrix)"""
    dreht = {k for k in I if k.startswith('Daumen') and k not in ('Daumen Fuß-Platte', 'Daumen Kappe vorn', 'Daumen Kappe hinten')} | {k for k, x in I.items() if any('(%s)' % n in x.get('satz', '') for n in ('Daumen Gelenke', 'Daumen seitlich', 'Schwenkteil'))}
    L = np.asarray(I['Daumen Schwenkteil']['lage']); o, a = L[:3, 3], L[:3, 2]; w = np.radians(grad); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]]); Q = np.eye(3) + np.sin(w) * K + (1 - np.cos(w)) * K @ K; return dreht, np.c_[Q, o - Q @ o]


def zug(nr):
    import folge as F, pruefer as P
    y = ZUEGE()[nr]; I = F.I; out = []
    vz = y.get('versetzt', {}); ohne = set(y.get('ohne', ()))
    da = [k for k in y['da'] if k not in ohne and not (y.get('schon') and k in y['ids'])]
    lage = lambda k: I[k]['m'].translate(tuple(vz[k])) if k in vz else I[k]['m']                      # noqa: E731
    fest = [(k, lage(k)) for k in da]
    if y.get('daumen'): dreht, Q = daumen_schwenk(I, y['daumen']); fest = [(k, m.transform(Q)) if k in dreht else (k, m) for k, m in fest]
    if not da or y.get('weich'): return [dict(ids=y['ids'], ok=True, d=None, v=0, v0=0, art='frei')]
    welt = P.Welt(fest)
    for gr in ([y['ids']] if y.get('zusammen') else [[k] for k in y['ids']]):
        k = gr[0]; x = I[k]; K = P.V([I[q]['m'] for q in gr]); e = dict(ids=gr, art=y['art']); w = welt
        if 'versatz' in y: K = K.translate(tuple(y['versatz']))
        if y['art'] == 'schraube':
            a = x['a'].copy(); p = x['p'] - x['p'] @ a * a + a * x['h'][0]
            if y.get('drehen'):                                                                     # Arm so weiterdrehen, dass die Schraube hinten (+y) liegt
                g = 90.0 - np.degrees(np.arctan2(-a[1], -a[0])); g = (g + 180) % 360 - 180
                mit = lambda q: not any(t in q for t in ('Haube', 'Schalter', 'Zahnrad-Schutz', 'Sockel-Motoren', 'Blech unten', 'Kugelring'))    # noqa: E731
                w = P.Welt([(q, m.rotate((0, 0, g)) if mit(q) else m) for q, m in fest]); K = K.rotate((0, 0, g))
                c, s = np.cos(np.radians(g)), np.sin(np.radians(g)); R = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]]); a, p = R @ a, R @ p
            d = np.asarray(y['d'][0], float) if 'd' in y else -a
            ok, v, wer, bei = P.frei_weg(K, w, d, y.get('weg', x['h'][1] - x['h'][0] + 4), 1.0); e.update(ok=ok, v=v, wer=wer, bei=bei, d=d)
            if y.get('werkzeug', 1):
                r = 1.75 if 'M4' in x['satz'] else 1.2 if 'Senkkopf' in x['satz'] else 1.5
                e['wz'] = P.werkzeug(p, -a, w, r); e['ok'] &= e['wz'][0] in ('gerade', 'kugel', 'winkel')
        elif 'posen' in y:
            c = y.get('punkt', F.mitte(k)); vs = [w.schnitt(P.pose(K, q, c))[0] for q in y['posen']]; e.update(ok=max(vs) <= y.get('grenze', 0.6), v=max(vs), wer=[], bei=0, d=np.asarray(y['zeig'], float))
        elif y.get('schwenk'):
            b = K.bounding_box(); e.update(ok=False, v=0, wer=[], bei=0, d=np.array([0, 0, 1.0]))
            for achse in ((1, 0, 0), (0, 1, 0)):
                for pt in ((b[0], b[1], b[2]), (b[3], b[4], b[2])):
                    weg = None if e['ok'] else P.flutung(K, w, pt, 14, grenze=1.0, schritt=1.0, achse=achse)
                    if weg: e.update(ok=True, posen=weg)
        else:
            cand = [np.asarray(d, float) for d in y.get('d', [])]
            if not cand and y['art'] == 'mutter': cand = [*P.rund(x['a'], 24), x['a'], -x['a']]
            if not cand:
                cand = list(ACHSEN)
                for q in (gr[0], gr[-1]):
                    if 'lage' in I[q]: R = np.asarray(I[q]['lage'])[:3, :3]; cand += [s * R[:, j] / np.linalg.norm(R[:, j]) for j in range(3) for s in (1, -1)]
            best = None
            for d in cand:
                ok, v, wer, bei = P.frei_weg(K, w, d, 14 if y['art'] == 'mutter' else 60, 0.6 if y['art'] == 'mutter' else 1.0)
                if best is None or (ok, -v) > (best[0], -best[1]): best = (ok, v, d, wer, bei)
                if ok: break
            e.update(zip(('ok', 'v', 'd', 'wer', 'bei'), best))
        e['v0'] = w.schnitt(K)[0]; out.append(e)
    return out


def wieder_auf():
    """Fertige Hand, nur die Handrücken-Schalen ab: Gehen die 4 Deckel-Schrauben heraus, ohne den Daumen abzubauen?"""
    import folge as F, pruefer as P
    I = F.I; ab = [k for k in F.DA['arm'] if 'Handrücken-Schale' in k or ('satz' in I[k] and '(Handrücken-Schalen)' in I[k]['satz'] and I[k]['art'] == 'S')]
    los = [k for k in F.DA['arm'] if 'satz' in I[k] and '(Deckel)' in I[k]['satz'] and F.kurz8(k) and I[k]['art'] == 'S']; assert len(los) == 4, los
    welt = P.Welt([(k, I[k]['m']) for k in F.DA['arm'] if k not in ab + los]); zu = []
    for k in los:
        x = I[k]; a = x['a']; p = x['p'] - x['p'] @ a * a + a * x['h'][0]
        frei = P.frei_weg(x['m'], welt, -a, 45, 1.0); wz = P.werkzeug(p, -a, welt, 1.5)
        if not frei[0] or wz[0] == 'zu': zu.append((k, frei[2][:2], wz[0]))
    return zu


_Z = []
def ZUEGE():
    import folge as F
    if not _Z:
        for s in F.SCHRITTE:
            for t in (s.get('varianten') or [s]): _Z.extend(t['zuege'])
    return _Z


if __name__ == '__main__':
    t = time.time(); Z = ZUEGE(); import folge as F
    teuer = sorted(range(len(Z)), key=lambda i: -len(Z[i]['da']) * len(Z[i]['ids']))
    with ProcessPoolExecutor(8) as p: erg = dict(zip(teuer, p.map(zug, teuer, chunksize=3)))
    pickle.dump([erg[i] for i in range(len(Z))], open(os.path.join(ROH, 'ergebnis.pkl'), 'wb'))
    name = {}
    for s in F.SCHRITTE:
        for v in (s.get('varianten') or [s]):
            for y in v['zuege']: name[id(y)] = s['titel']
    alle = [(Z[i], e) for i in range(len(Z)) for e in erg[i]]; schlecht = [(y, e) for y, e in alle if not e['ok']]
    wz = [e['wz'][0] for _, e in alle if 'wz' in e]
    print('%d Handgriffe geprueft: %d frei, %d FEHLER | Schrauben: %s | %.0f s' % (len(alle), len(alle) - len(schlecht), len(schlecht), {k: wz.count(k) for k in sorted(set(wz))}, time.time() - t))
    for y, e in alle:
        krumm = 'wz' in e and e['wz'][0] != 'gerade'
        if not e['ok'] or krumm or e['v0'] > 1.0:
            print('  %-7s %-28s %-60s weg %.1f bei %s, Start %.1f %s %s' % ('FEHLER' if not e['ok'] else 'Hinweis', name[id(y)][:28], e['ids'][0][:60], e['v'], e.get('bei'), e['v0'], '%s %s' % e['wz'][:2] if 'wz' in e else '',
                  [(a[:24], round(b, 1)) for a, b in (e.get('wer') or (e['wz'][2] if 'wz' in e else []))][:3]))
    zu = wieder_auf(); print('Hand wieder öffnen, Daumen bleibt dran: %s' % ('geht' if not zu else 'FEHLER ' + str(zu)))
    sys.exit(bool(schlecht or zu))
