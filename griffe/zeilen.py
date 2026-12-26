"""Macht aus den gefundenen Griffen die Zeilen fuer halten.exe: Griff + Befehl, der weiter zudrueckt. zeilen.py <mehr Grad> <datei.jsonl[:nr]> ..."""
import json,sys
mehr=float(sys.argv[1]); M=dict(dreh=(-90,90),hgb=(-50,50),hgs=(-25,25),wo=(0,20),D_sw=(-20,50),D_ro=(-78,78),D_s=(-20,20),D_g=(0,60),D_v=(0,80))
for n in('Zeige','Mittel','Ring','Klein'): M[n+'_g']=(0,90); M[n+'_v']=(0,100)
M.update(Zeige_s=(-3,15),Mittel_s=(-10,10),Ring_s=(-12,3),Klein_s=(-20,3))
def zeile(d,mehr=mehr):
    q=d['q']; r=dict(q)
    for k in q:
        if k[-2:] in('_g','_v'): r[k]=min(M[k][1],q[k]+mehr)
    r.update(d.get('druck',{})); u=d.get('u') or [0,0,1]
    return ' '.join([d['ding']]+['%.3f'%x for x in d['c']+u]+['%.2f'%q[k] for k in q]+['%.2f'%r[k] for k in q])
if __name__=='__main__':
    for a in sys.argv[2:]:
        f,_,nr=a.rpartition(':') if a.rpartition(':')[2].isdigit() else (a,'',''); L=sorted((json.loads(z) for z in open(f)),key=lambda d:-d['note'])
        for d in (L if not nr else [L[int(nr)]]): print(zeile(d))
