"""Schreibt web/griffe.js aus griffe/griffe.json (die sechs ausgewaehlten Griffe).   python -X utf8 griffe/griffe_js.py
Die Griffe selbst suchen und pruefen griffe.cpp und halten.cpp, siehe griffe/LIESMICH.md."""
import json, os
HIER = os.path.dirname(os.path.abspath(__file__))
TEXT = dict(
    ball=('Ball', 'den Ball', ['ball', 'tennisball', 'kugel']),
    flasche=('Flasche', 'die leere Flasche', ['flasche', 'wasserflasche', 'trinkflasche']),
    becher=('Becher', 'den Becher', ['becher', 'pappbecher', 'trinkbecher']),
    stift=('Stift', 'den Stift', ['stift', 'bleistift', 'kuli', 'kugelschreiber']),
    ei=('Ei', 'das Ei', ['ei', 'hühnerei']),
    apfel=('Apfel', 'den Apfel', ['apfel']))
rund = lambda x, n=1: (lambda y: int(y) if y == int(y) else y)(round(x, n) + 0.0)
q = lambda d: '{ ' + ', '.join(f'{k}: {rund(v)}' for k, v in d.items() if k not in ('dreh', 'hgb', 'hgs')) + ' }'
v = lambda a, n: '[' + ', '.join(str(rund(x, n)) for x in a) + ']'


def schreibe(quelle, ziel):
    G = json.load(open(quelle, encoding='utf-8')); Z = []
    for id, (name, wen, worte) in TEXT.items():
        g = G[id]; form = f"r: {rund(g['r'])}" if g.get('r') else f"umriss: [{', '.join(v(p, 1) for p in g['umriss'])}]"
        Z += [f"  {id}: {{ name: '{name}', wen: '{wen}', worte: {json.dumps(worte, ensure_ascii=False)}, gewicht: {rund(g['gewicht'])}, haelt: {g['haelt']},",
              f"    {form},", f"    c: {v(g['c'], 1)}, u: {v(g['u'], 4)}, von: {v(g['von'], 3)},",
              f"    vor: {q(g['vor'])},", f"    zu: {q(g['zu'])},", f"    druck: {q(g['druck'])} }},"]
    text = f'''// Fertige Griffe fuer sechs Dinge. Erzeugt von griffe/griffe_js.py, nicht von Hand aendern.
// Laengen in mm in der Null-Stellung der Hand (z nach oben, Handflaeche nach -y, Daumen auf der +x-Seite), Gewichte in g, Winkel wie in kern.js.
// c: Mitte des Dings, u: seine Achse, von: aus dieser Richtung kommt es in die Hand. r: Kugel, umriss: [Abstand von der Achse, Hoehe].
// vor: offene Hand davor, zu: die Finger beruehren es gerade, druck: so weit ziehen die Motoren, damit es fest sitzt.
// haelt: so viel Gramm haelt der Griff gerechnet auch bei schraeger Hand, mit wenig Haftung oder weichen Seilen (nicht gemessen).
export const GRIFFE = {{
{chr(10).join(Z)}
}};
'''
    open(ziel, 'w', encoding='utf-8', newline='\n').write(text); return text


if __name__ == '__main__':
    print(len(schreibe(HIER + '/griffe.json', HIER + '/../web/griffe.js')), 'Zeichen')
