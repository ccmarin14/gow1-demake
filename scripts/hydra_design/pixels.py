"""Hand-placed pixel art helper: flat masks at native size, no antialias, no gradients."""
from PIL import Image, ImageDraw
import math
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/tmp/hidra-diseno'
OUT.mkdir(parents=True,exist_ok=True)
W,H=480,270
FX=[1,0,0,0]
def setT(f,ox,oy): FX[:]=[f,ox,oy,0]
def setTilt(f,deg,pivot,at):
    """Scale and turn the design points around pivot, which lands on the pixel at. A positive angle lowers the left side."""
    a=math.radians(deg); c,s=math.cos(a),math.sin(a); x,y=pivot
    FX[:]=[f,at[0]-f*(c*x+s*y),at[1]-f*(c*y-s*x),a]
def T(p):
    x,y=p[0],p[1]
    if FX[3]: c,s=math.cos(FX[3]),math.sin(FX[3]); x,y=c*x+s*y,c*y-s*x
    return (x*FX[0]+FX[1],y*FX[0]+FX[2])+tuple(p[2:])
def U(p):
    x,y=(p[0]-FX[1])/FX[0],(p[1]-FX[2])/FX[0]
    if FX[3]: c,s=math.cos(FX[3]),math.sin(FX[3]); x,y=c*x-s*y,c*y+s*x
    return (x,y)
def spline(pts,closed=True,n=10):
    """Catmull-Rom through pts; a third element marks a sharp corner."""
    P=[(p[0],p[1]) for p in pts]; K=[len(p)>2 for p in pts]; N=len(P); out=[]
    for i in range(N if closed else N-1):
        p1,p2=P[i],P[(i+1)%N]
        p0=P[i-1] if (closed or i>0) else p1
        p3=P[(i+2)%N] if (closed or i+2<N) else p2
        if K[i]: p0=p1
        if K[(i+1)%N]: p3=p2
        for k in range(n):
            t=k/n;t2=t*t;t3=t2*t
            out.append(tuple(.5*(2*p1[a]+(p2[a]-p0[a])*t+(2*p0[a]-5*p1[a]+4*p2[a]-p3[a])*t2+(3*p1[a]-p0[a]-3*p2[a]+p3[a])*t3) for a in(0,1)))
    if not closed: out.append(P[-1])
    return out
def poly(pts,smooth=True):
    pts=[T(p) for p in pts]
    q=spline(pts) if smooth else [(p[0],p[1]) for p in pts]
    S=4; im=Image.new('L',(W*S,H*S)); ImageDraw.Draw(im).polygon([(x*S,y*S) for x,y in q],fill=255)
    im=im.resize((W,H),Image.BOX); px=im.load(); b=im.getbbox()
    if not b: return set()
    return {(x,y) for y in range(b[1],b[3]) for x in range(b[0],b[2]) if px[x,y]>=128}
def line(pts,smooth=True):
    pts=[T(p) for p in pts]
    q=spline(pts,False) if smooth else [(p[0],p[1]) for p in pts]
    out=[]
    for (x0,y0),(x1,y1) in zip(q,q[1:]):
        n=max(1,int(max(abs(x1-x0),abs(y1-y0))*2))
        for k in range(n+1):
            c=(round(x0+(x1-x0)*k/n),round(y0+(y1-y0)*k/n))
            if not out or out[-1]!=c: out.append(c)
    r=[]                                  # drop the elbows of the staircase
    for i,c in enumerate(out):
        if r and i+1<len(out):
            a,b=r[-1],out[i+1]
            if abs(a[0]-b[0])==1 and abs(a[1]-b[1])==1 and (c[0]==a[0] or c[1]==a[1]): continue
        r.append(c)
    return set(r)
def stroke(pts,w):
    """Tapered stroke: w is a list of widths along the points."""
    q=spline([T(p) for p in pts],False); N=len(q); out=line(pts); w=[a*FX[0]**.7 for a in w]
    for i,(x,y) in enumerate(q):
        f=i/(N-1)*(len(w)-1); a=int(f); r=(w[a]+(w[min(a+1,len(w)-1)]-w[a])*(f-a))/2
        for yy in range(int(y-r)-1,int(y+r)+2):
            for xx in range(int(x-r)-1,int(x+r)+2):
                if (xx-x)**2+(yy-y)**2<=max(.3,r*r): out.add((xx,yy))
    return out
def border(m):
    return {(x+dx,y+dy) for x,y in m for dx,dy in((1,0),(-1,0),(0,1),(0,-1))}-m
class Art:
    def __init__(s,pal): s.p={}; s.pal=pal
    def fill(s,m,c,clip=None):
        for q in (m if clip is None else m&clip):
            if 0<=q[0]<W and 0<=q[1]<H: s.p[q]=c
    def part(s,m,c,tones=(),out='o'):
        """A part: flat base, hard tone shapes clipped to it, and a 1 px dark outline."""
        s.fill(border(m),out); s.fill(m,c)
        for t,k in tones: s.fill(t,k,m)
        return m
    def clean(s,keep='',mn=3):
        """Remove specks: a colour island under mn pixels takes the colour around it."""
        seen=set()
        for q in list(s.p):
            if q in seen: continue
            c=s.p[q]; st=[q]; isl={q}
            while st:
                x,y=st.pop()
                for d in((1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,-1),(1,-1),(-1,1)):
                    n=(x+d[0],y+d[1])
                    if n not in isl and s.p.get(n)==c: isl.add(n); st.append(n)
            seen|=isl
            if len(isl)<mn and c not in keep:
                cnt={}
                for x,y in border(isl):
                    k=s.p.get((x,y))
                    if k: cnt[k]=cnt.get(k,0)+1
                if cnt:
                    k=max(cnt,key=cnt.get)
                    for i in isl: s.p[i]=k
    def image(s):
        im=Image.new('RGBA',(W,H)); px=im.load()
        for (x,y),c in s.p.items():
            if not (0<=x<W and 0<=y<H): continue
            h=s.pal[c]; px[x,y]=(int(h[1:3],16),int(h[3:5],16),int(h[5:7],16),255)
        return im
def neck(spec,full=False):
    """spec: (x,y,r); full adds the direction of travel to each pixel. Returns {pixel:(s,t)}: s along the body, t across (-1 left side of travel .. 1)."""
    spec=[T((a,b))+(r*FX[0],) for a,b,r in spec]; q=spline([(a,b) for a,b,_ in spec],False,96 if full else 24); N=len(q); n=len(spec)-1
    S=[0]
    for a,b in zip(q,q[1:]): S.append(S[-1]+math.dist(a,b))
    R=[]
    for i in range(N):
        f=i/(N-1)*n; a=min(int(f),n-1); u=f-a; u=u*u*(3-2*u); R.append(spec[a][2]*(1-u)+spec[a+1][2]*u)
    best={}
    for i,(x,y) in enumerate(q):
        a=q[max(0,i-1)]; b=q[min(N-1,i+1)]; L=math.dist(a,b) or 1; tx,ty=(b[0]-a[0])/L,(b[1]-a[1])/L; r=R[i]
        for yy in range(max(0,int(y-r)),min(H,int(y+r)+2)):
            for xx in range(max(0,int(x-r)),min(W,int(x+r)+2)):
                dx,dy=xx-x,yy-y; d=dx*dx+dy*dy
                if d>r*r: continue
                k=d/(r*r)
                o=best.get((xx,yy))
                if o is None or k<o[0]:
                    best[(xx,yy)]=(k,S[i]+dx*tx+dy*ty,(dx*-ty+dy*tx)/r,tx,ty)
    return {p:v[1:] if full else v[1:3] for p,v in best.items()},S[-1]
KR=ROOT/'public/assets/characters/kratos-idle-00.png'
def neck_pos(spec):
    """Point of the body, in design units, at s along and t across (|t|>1 is outside the skin)."""
    q=spline([(a,b) for a,b,_ in spec],False,24); N=len(q); n=len(spec)-1; S=[0]
    for a,b in zip(q,q[1:]): S.append(S[-1]+math.dist(a,b))
    def at(s,t):
        i=min(range(N),key=lambda k:abs(S[k]-s)); a=q[max(0,i-1)]; b=q[min(N-1,i+1)]; L=math.dist(a,b) or 1
        tx,ty=(b[0]-a[0])/L,(b[1]-a[1])/L; f=i/(N-1)*n; k=min(int(f),n-1); u=f-k; u=u*u*(3-2*u)
        r=spec[k][2]*(1-u)+spec[k+1][2]*u; e=s-S[i]
        return (q[i][0]-ty*r*t+tx*e,q[i][1]+tx*r*t+ty*e)
    return at,S[-1]
def scene(im,kx=165,ground=258,bg=(74,86,98)):
    a=Image.new('RGBA',(W,H),bg+(255,)); a.alpha_composite(im)
    k=Image.open(KR).convert('RGBA'); a.alpha_composite(k,(kx-32,ground-56)); return a
import random as _r
def _noise(seed,cell):
    g={}
    def f(x,y):
        i,j=x/cell,y/cell; a,b=math.floor(i),math.floor(j); u,v=i-a,j-b
        def h(p,q):
            if (p,q) not in g: g[(p,q)]=_r.Random(seed*7919+p*104729+q*1299709).uniform(-1,1)
            return g[(p,q)]
        u=u*u*(3-2*u); v=v*v*(3-2*v)
        return (h(a,b)*(1-u)+h(a+1,b)*u)*(1-v)+(h(a,b+1)*(1-u)+h(a+1,b+1)*u)*v
    return f
def rough(m,amp=3,cell=6,seed=1):
    """Break a smooth edge into irregular pixel clusters."""
    fx,fy=_noise(seed,cell),_noise(seed+50,cell); out=set()
    if not m: return out
    xs=[p[0] for p in m]; ys=[p[1] for p in m]; k=int(amp)+1
    for y in range(min(ys)-k,max(ys)+k+1):
        for x in range(min(xs)-k,max(xs)+k+1):
            if (round(x+fx(x,y)*amp),round(y+fy(x,y)*amp)) in m: out.add((x,y))
    return out
def fold(A,pts,w,clip,dark='c',light=None,dy=1,dx=0):
    """A skin crease: tapered dark stroke, with a lit lip beside it."""
    m=stroke(pts,w)
    if light: A.fill({(x+dx,y+dy) for x,y in m}|{(x+dx,y+dy*2) for x,y in m},light,clip)
    A.fill(m,dark,clip)
