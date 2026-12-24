"""Prueft einen Zusammenbau: jedes neue Teil muss sich gerade einschieben lassen, jede Schraube mit dem Inbus erreichbar sein."""
import math, numpy as np
from manifold3d import Manifold, OpType
def V(l): l=[x for x in l if not x.is_empty()]; return Manifold.batch_boolean(l,OpType.Add) if len(l)>1 else (l[0] if l else Manifold())
def box(m): b=m.bounding_box(); return np.array(b[:3]),np.array(b[3:])
def beruehrt(a,b,r=0.0): return bool(np.all(a[0]-r<=b[1]) and np.all(b[0]-r<=a[1]))
class Welt:
    """fest: Liste (name, Manifold)."""
    def __init__(s,fest): s.f=[(n,m,box(m)) for n,m in fest]
    def schnitt(s,m,grenze=1e9,aus=()):
        b=box(m); v=0; wer=[]
        for n,k,kb in s.f:
            if n in aus or not beruehrt(b,kb): continue
            x=(m^k).volume()
            if x>0.02: v+=x; wer.append((n,x))
            if v>grenze: break
        return v,wer
def stufen(L): 
    t=[0.35,0.8,1.5,2.4,3.5,5,6.5,8,10,12,14.5,17,20]
    while t[-1]<L: t.append(t[-1]+max(3.0,t[-1]*0.15))
    return [x for x in t if x<=L]
def frei_weg(m,welt,d,L,toleranz):
    d=np.asarray(d,float); d=d/np.linalg.norm(d); v0,_=welt.schnitt(m); schlimm=0; wer=[]; bei=0
    for t in stufen(L):
        v,w=welt.schnitt(m.translate(tuple(d*t)),grenze=v0+toleranz*4)
        if v-v0>schlimm: schlimm=v-v0; wer=w; bei=t
        if v-v0>toleranz: return False,schlimm,wer,bei
    return True,schlimm,wer,bei
def senkrecht(a):
    a=np.asarray(a,float); u=np.cross(a,[0,0,1.0] if abs(a[2])<0.9 else [1.0,0,0]); u/=np.linalg.norm(u); return u,np.cross(a,u)
def rund(a,n=24):
    u,v=senkrecht(a); return [math.cos(w)*u+math.sin(w)*v for w in np.linspace(0,2*math.pi,n,endpoint=False)]
def stab(p,d,L,r,n=16):
    d=np.asarray(d,float); u,v=senkrecht(d); M=np.stack([u,np.cross(d,u),d,np.asarray(p,float)],1)
    return Manifold.cylinder(L,r,r,n).transform(M)
def werkzeug(kopf,aus,welt,r,ausser=()):
    """kopf: Punkt an der Kopf-Aussenseite, aus: Richtung vom Kopf weg. -> (art, Zahl): gerade | kugel (Neigung) | winkel (freier Schwenk) | zu"""
    g=stab(kopf+aus*0.05,aus,60.0,r); v,w=welt.schnitt(g,aus=ausser)
    if v<0.3: return 'gerade',0,[]
    blick=w
    for neig in (10,15,20,25):
        for q in rund(aus,24):
            d=aus*math.cos(math.radians(neig))+q*math.sin(math.radians(neig))
            if welt.schnitt(stab(kopf+aus*0.9,d,60.0,r),grenze=0.3,aus=ausser)[0]<0.3: return 'kugel',neig,blick
    best=0
    for kurz in (18.0,):                                              # Winkelschluessel: kurzer Schenkel im Kopf, langer schwenkt
        if welt.schnitt(stab(kopf+aus*0.05,aus,kurz,r),grenze=0.3,aus=ausser)[0]>=0.3: continue
        fr=[welt.schnitt(stab(kopf+aus*(kurz-r),q,50.0,r),grenze=0.3,aus=ausser)[0]<0.3 for q in rund(aus,72)]
        n=0
        for f in fr+fr: n=n+1 if f else 0; best=max(best,min(n,72))
    if best*5>=60: return 'winkel',best*5,blick
    if best: return 'winkel?',best*5,blick
    return 'zu',0,blick


def pose(m, p, punkt):
    """p = (dx, dy, dz, Kippung um x in Grad) um den Punkt"""
    c = np.asarray(punkt, float)
    if p[3]: m = m.translate(tuple(-c)).rotate((p[3], 0, 0)).translate(tuple(c))
    return m.translate(tuple(float(q) for q in p[:3]))


def flutung(m, welt, punkt, ziel, grenze=0.6, schritt=0.5, bereich=((-6, 6), (-12, 12), (-1, 16)), kipp=tuple(range(-45, 46, 5)), achse=(1, 0, 0), max_n=4000):
    """Sucht einen gekippten Weg nach oben (z >= ziel). Liste der Posen oder None."""
    import heapq
    c = np.asarray(punkt, float); st = (0, 0, 0, kipp.index(0)); vor = {st: None}; h = [(0, st)]; n = 0
    def k_(p):
        q = m.translate(tuple(-c)).rotate(tuple(kipp[p[3]] * np.array(achse, float))).translate(tuple(c)); return q.translate(tuple(schritt * np.array(p[:3], float)))
    while h and n < max_n:
        _, p = heapq.heappop(h)
        if p[2] * schritt >= ziel:
            w = []
            while p: w.append(tuple(schritt * q for q in p[:3]) + (kipp[p[3]],)); p = vor[p]
            return w[::-1]
        for d in ((0, 0, 1, 0), (0, 1, 0, 0), (0, -1, 0, 0), (1, 0, 0, 0), (-1, 0, 0, 0), (0, 0, -1, 0), (0, 0, 0, 1), (0, 0, 0, -1)):
            q = tuple(a + b for a, b in zip(p, d))
            if q in vor or not 0 <= q[3] < len(kipp) or any(not b[0] <= q[i] * schritt <= b[1] for i, b in enumerate(bereich)): continue
            n += 1; vor[q] = p
            if welt.schnitt(k_(q), grenze=grenze)[0] < grenze: heapq.heappush(h, (-q[2] * schritt + .05 * (abs(q[0]) + abs(q[1]) + abs(q[3] - st[3])), q))
    return None
