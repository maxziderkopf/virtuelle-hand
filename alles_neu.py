"""Bringt die ganze App auf den Stand der Konstruktion (konzept_c, fusion_c): virtuelle Hand, ESP32-Zahlen, Bauanleitung, Tests.
    python -X utf8 alles_neu.py            rechnet alles neu und prueft (ca. 3 Minuten), laedt nichts hoch
Meldet am Ende, ob sich etwas geaendert hat, ob der ESP32 neu bespielt werden muss und ob ein neues Teil in folge.py fehlt."""
import json, os, re, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
HIER = os.path.dirname(os.path.abspath(__file__)); BAU = os.path.join(HIER, 'zusammenbau'); T0 = time.time()
PY = [sys.executable, '-X', 'utf8']
lies = lambda f: open(os.path.join(HIER, f), 'rb').read() if os.path.isfile(os.path.join(HIER, f)) else b''      # noqa: E731


def lauf(name, *cmd, ordner=HIER, pflicht=True):
    r = subprocess.run(cmd, cwd=ordner, capture_output=True, text=True, encoding='utf-8', errors='replace')
    letzte = [z for z in (r.stdout + r.stderr).strip().splitlines() if z.strip()]
    print('%4.0f s  %-8s %-34s %s' % (time.time() - T0, 'ok' if not r.returncode else 'FEHLER', name, letzte[-1][:150] if letzte else 'keine Ausgabe, Code %#x' % (r.returncode & 0xffffffff)), flush=True)
    if r.returncode:
        print('\n'.join('          ' + z[:220] for z in letzte[-25:]))
        if pflicht: raise SystemExit('Abgebrochen bei: ' + name)
    return not r.returncode


def parallel(*jobs):
    with ThreadPoolExecutor(8) as p: return [f.result() for f in [p.submit(j) for j in jobs]]


def anleitung():
    lauf('Teile holen', *PY, 'teile.py', 'neu', ordner=BAU); lauf('Reihenfolge vollständig', *PY, 'folge.py', ordner=BAU)
    parallel(lambda: lauf('Kommt man überall dran', *PY, 'pruefen.py', ordner=BAU), lambda: lauf('Kabel passen überall durch', *PY, 'kabel.py', ordner=BAU))
    lauf('Blicke der Reparatur-Hilfe', *PY, 'reparatur.py', 'blicke', ordner=BAU); parallel(lambda: lauf('Daten der Anleitung', *PY, 'daten.py', ordner=BAU), lambda: lauf('Reparaturen gehen alle', *PY, 'reparatur.py', ordner=BAU))


def blicke():
    n = len(json.loads(lies('web/bau_daten.json'))['schritte']); k = 15; von = list(range(0, n, k)); alle = {}
    parallel(*[lambda a=a: lauf('Blickwinkel %d' % a, 'node', 'test_bauen.mjs', 'blicke', '%d-%d' % (a, min(a + k, n))) for a in von])
    for a in von:
        f = os.path.join(BAU, 'blicke_%d.json' % a); alle.update(json.load(open(f, encoding='utf-8'))); os.remove(f)
    json.dump(alle, open(os.path.join(BAU, 'blicke.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    lauf('Daten mit Blickwinkeln', *PY, 'daten.py', ordner=BAU)


def fassung():
    """Fassung hochzaehlen, wenn sich seit dem letzten Commit etwas geaendert hat und sie noch die alte ist."""
    git = lambda *a: subprocess.run(['git', *a], cwd=HIER, capture_output=True).stdout.decode('utf-8', 'replace')      # noqa: E731
    muster = re.compile(r'const FASSUNG = (\d+)'); alt = int(muster.search(git('show', 'HEAD:web/app.js'))[1]); jetzt = int(muster.search(lies('web/app.js').decode())[1])
    if git('status', '--porcelain', '--', 'web').strip() and jetzt == alt:
        for f in ('web/app.js', 'web/sw.js'):
            b = lies(f); open(os.path.join(HIER, f), 'wb').write(muster.sub('const FASSUNG = %d' % (alt + 1), b.decode('utf-8'), 1).encode('utf-8'))
        jetzt = alt + 1
    print('        Fassung %d (hochgeladen: %d)' % (jetzt, alt))


if __name__ == '__main__':
    vorher = ('web/hand_daten.json', 'web/hand_netze.bin', 'web/bau_daten.json', 'web/bau_netze.bin', 'esp32/roboterhand/handdaten.h')
    parallel(lambda: lauf('Virtuelle Hand', *PY, 'bau_daten.py'), anleitung)
    lauf('Zahlen für den ESP32', 'node', 'esp32/daten.mjs'); blicke(); fassung()
    gut = all(parallel(lambda: lauf('Test Rechenkern', 'node', 'test_kern.mjs', pflicht=False), lambda: lauf('Test Bauanleitung', 'node', 'test_bauen.mjs', 'test', pflicht=False), *[lambda t=t: lauf('Test Reparatur-Hilfe %d' % t, 'node', 'test_bauen.mjs', 'reptest', str(t), '3', pflicht=False) for t in range(3)],
                       lambda: lauf('Test Kamera', 'node', 'test_kamera.mjs', pflicht=False), *[lambda t=t: lauf('Test Gesten-Wechsel %d' % t, 'node', 'test_wechsel.mjs', str(t), pflicht=False) for t in (0, 3)],
                       *[lambda t=t: lauf('Test Greifen %d' % t, 'node', 'test_greifen.mjs', str(t), '3', pflicht=False) for t in range(3)]))                    # klemmt es hier nach einer Aenderung an Fingern oder Daumen: griffe/LIESMICH.md
    stand = subprocess.run(['git', 'diff', '--name-only', 'HEAD', '--', *vorher], cwd=HIER, capture_output=True).stdout.decode('utf-8', 'replace').split()        # gegen den hochgeladenen Stand, nicht gegen den letzten Lauf
    neu = [f for f in vorher if f in stand]; print('\nGeändert:', ', '.join(neu) or 'nichts')
    if 'esp32/roboterhand/handdaten.h' in neu: print('ESP32: Zahlen geändert, neu bespielen und test_esp.mjs laufen lassen.')
    print('ALLES OK' if gut else 'Tests melden FEHLER, bitte ansehen'); sys.exit(not gut)
