"""Laesst test_klemmen auf mehreren Kernen laufen und fasst zusammen.   python test_klemmen.py <test_klemmen.exe> <fahrt.txt> [Haende 320] [digital] [ohne] [saat=1]"""
import subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
exe, fahrt, *rest = sys.argv[1:]; haende = next((int(x) for x in rest if x.isdigit()), 320); saat = next((int(x[5:]) for x in rest if x.startswith('saat=')), 1); extra = [x for x in rest if x in ('digital', 'ohne')]; KERNE = 8
def lauf(s): return subprocess.run([exe, 'gesten', fahrt, str(s), str(haende // KERNE), *extra], capture_output=True, text=True, check=True).stdout.splitlines()
with ThreadPoolExecutor(KERNE) as p: D = np.array([[float(x) for x in z.split()] for t in p.map(lauf, range(saat, saat + KERNE)) for z in t])
hand, kl, gef, fal, tk, tr, gross, weg, fue, gem, stopp, hoch, h300, druck, ende, sperre, frueh, j0, j1, wer, nein = D.T
ohne, mit = kl == 0, kl > 0; pro = lambda m: 100 * m.mean() if len(m) else float('nan'); q = lambda x, p: np.quantile(x, p) if len(x) else float('nan')      # noqa: E731
print('%d Haende, %d Bewegungen (%d mit Klemmer)%s' % (haende, len(D), mit.sum(), ' ' + ' '.join(extra) if extra else ''))
print('OHNE Klemmer: gemeldet %d (%.3f %%), davon alle Signale aus %d; nachgefuehlt %.1f %%; hoechster Strom %.1f A, ueber 0,3 s %.1f A; Aufpasser hielt an %d' % (gem[ohne].sum(), pro(gem[ohne]), stopp[ohne].sum(), pro(fue[ohne] > 0), hoch[ohne].max(), h300[ohne].max(), sperre.sum()))
for name, m in (('mehr als 30 Grad fehlen', weg > 30), ('15 bis 30 Grad', (weg > 15) & (weg <= 30)), ('unter 15 Grad', weg <= 15)):
    m &= mit; g = gem[m] > 0; l = tr[m] >= 0
    print('MIT, %-24s %6d: gemeldet %6d = %.2f %%, richtiger Motor genannt %.2f %%, falscher dabei %.2f %%, alle Signale aus %.2f %%, Strom wieder normal %.2f %%' % (name, m.sum(), g.sum(), pro(g), pro(gef[m][g] > 0), pro(fal[m][g] > 0), pro(stopp[m]), pro(ende[m] < .1)))
l = mit & (tr >= 0) & (gross > .1); print('Zeit von Ruhe bis losgelassen (zog mehr als 0,1 A): Mitte %.2f s, 95 %% %.2f s, laengste %.2f s; nie losgelassen %d von %d' % (q(tr[l], .5) / 1000, q(tr[l], .95) / 1000, tr[l].max() / 1000 if l.any() else 0, (mit & (gross > .1) & (ende > .1)).sum(), (mit & (gross > .1)).sum()))
print('Rueckweg vom Aufpasser verweigert: %d-mal' % nein.sum())
print('Druck am Klemmer 4,7 s nach Ruhe (1 = volle Kraft): Mitte %.2f, 95 %% %.2f, groesster %.2f' % (q(druck[mit], .5), q(druck[mit], .95), druck[mit].max() if mit.any() else 0))
