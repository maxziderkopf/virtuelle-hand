"""Sammelt die ausgewaehlten Griffe zu griffe.json.  sammle.py <ordner mit <ding>.jsonl, weg_<ding>.jsonl, wert_<ding>.json> <ziel>"""
import json,sys
o,ziel=sys.argv[1:3]; P=json.load(open('profile.json',encoding='utf-8')); G={}
for d in('ball','flasche','becher','stift','ei','apfel'):
    g=json.loads(open(f'{o}/{d}.jsonl').readline()); w=json.loads(open(f'{o}/weg_{d}.jsonl').readline()); h=json.loads(open(f'{o}/wert_{d}.json').readline()); p=P[d]
    x=min(h['normal']['g'],h['wenig Haftung']['g'],h['weiche Seile']['g']); stufe=50 if x>=200 else 10 if x>=40 else 5
    G[d]=dict(gewicht=h['gewicht'],haelt=int(x//stufe*stufe),c=g['c'],u=g['u'],von=w['von'],vor=w['vor'],zu=g['q'],druck=g['druck'],rechnung=h)
    if isinstance(p,dict) and p.get('r') or not isinstance(p,(dict,list)): G[d]['r']=p['r'] if isinstance(p,dict) else p
    else: G[d]['umriss']=p['p'] if isinstance(p,dict) else p
json.dump(G,open(ziel,'w',encoding='utf-8'),indent=1,ensure_ascii=False); print({k:(v['gewicht'],v['haelt']) for k,v in G.items()})
