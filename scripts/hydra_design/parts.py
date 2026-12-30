"""Parts shared by the designs: the plated trunk of the ram and the banded quill of the crowned one."""
from pixels import *
import pixels
TRUNK=[(370,116,40),(412,92,42),(462,86,44),(504,116,46),(514,166,47),(496,214,50),(486,256,54)]
def tone(pts,seed=1,amp=2.5,cell=6): return rough(poly(pts),amp,cell,seed)
def trunk(A,rnd,SP=TRUNK,skip=0,shade=()):
    """Slate neck with belly rings and overlapping bone plates; skip leaves out the first plates and shade darkens the ones listed. Returns {pixel:(s,t)}."""
    N,L=neck(SP); M=set(N); at,LD=neck_pos(SP)
    nz=pixels._noise(5,8); nz2=pixels._noise(6,4)
    def body(q):
        s,t=N[q]; j=.12*nz(*q)+.06*nz2(*q)
        if t>.82+j: return 'a'
        if t>.42+j: return 'b' if s%13>3 else 'a'
        if t>.1+j: return 'e' if (s+6*t)%13>1.6 else 'b'
        if t>-.1+j: return 'b'
        return 'a'
    A.part(M,'b')
    for q in M: A.p[q]=body(q)
    for s in range(6,int(L),13):               # belly rings
        A.fill({q for q,(a,t) in N.items() if .12<t<.97 and abs(a-(s-5*(1-(t-.5)**2)))<.75},'o')
    # back plates: each one overlaps the next, with a broken spur
    ks=list(range(20,int(LD)+10,30))[skip:]
    for i,s in reversed(list(enumerate(ks,skip))):
        w=36; h=[.34,.42,.3,.46][i%4]
        P=[at(s,.0),at(s-5,-.3),at(s-4,-.7),at(s+3,-1.03)+(1,),at(s+14,-1.12),at(s+28,-1.06-h)+(1,),at(s+29,-1.0),at(s+w+2,-.7),at(s+w,-.3),at(s+w-9,.12)+(1,),at(s+12,.08)]
        m=rough(poly(P),1.1,5,i+3)
        A.part(m,'m',[(tone([at(s-6,.1),at(s-10,-.5),at(s+2,-1.2),at(s+16,-1.2),at(s+30,-1.6),at(s+24,-1.0),at(s+15,-.85),at(s+10,-.4),at(s+8,.1)],i,2),'s'),
         (tone([at(s+20,.2),at(s+25,-.3),at(s+26,-.75),at(s+27,-1.0),at(s+29,-1.6),at(s+44,-1.2),at(s+46,0),at(s+30,.3)],i+9,2),'d')])
        if i in shade:
            for q in m: A.p[q]={'s':'m','m':'d'}.get(A.p[q],A.p[q])
        c=[at(s+rnd.uniform(6,14),-.95),at(s+rnd.uniform(8,16),-.7),at(s+rnd.uniform(10,20),-.55),at(s+rnd.uniform(8,20),-.38)]
        A.fill(line(c,False),'o',m)
    return N
def quill(A,b,t,w,bend,far=False):
    """A thick spear-like quill: three broad rings, one lit side and one dark side."""
    n=14; C=[]
    for i in range(n+1):
        f=i/n; mx,my=(b[0]+t[0])/2+bend[0]*2,(b[1]+t[1])/2+bend[1]*2
        C.append(((1-f)**2*b[0]+2*f*(1-f)*mx+f*f*t[0],(1-f)**2*b[1]+2*f*(1-f)*my+f*f*t[1]))
    Lf,Rt=[],[]
    for i,(x,y) in enumerate(C):
        p,q=C[max(0,i-1)],C[min(n,i+1)]; L=math.dist(p,q); nx,ny=-(q[1]-p[1])/L,(q[0]-p[0])/L; r=w/2*(1-(i/n)**1.6)*(1+.25*math.sin(min(1,i/n*3)*math.pi))
        if nx+ny*.4>0: nx,ny=-nx,-ny
        Lf.append((x+nx*r,y+ny*r)); Rt.append((x-nx*r,y-ny*r))
    m=poly(Lf+Rt[::-1],False)|line(C,False); sh=poly([(x+.12*(u-x),y+.12*(v-y)) for (x,y),(u,v) in zip(C,Rt)]+[(u+(u-x),v+(v-y)) for (x,y),(u,v) in zip(C,Rt)][::-1],False)&m
    A.part(m,'m' if far else 's')
    for q in m:
        u=U(q); i=min(range(n+1),key=lambda k:math.dist(C[k],u)); f=i/n; ring=.16<f<.34 or .5<f<.66 or f>.86
        dark=q in sh
        A.p[q]=(('c' if ring else 'd') if dark else ('c' if ring else 'm')) if far else ((('R' if f>.86 else 'c') if ring else 'm') if dark else (('r' if f>.86 else 'l') if ring else 's'))
def along(P,f):
    q=spline(P,False); i=f*(len(q)-1); a=int(min(i,len(q)-2)); return q[a][0]+(q[a+1][0]-q[a][0])*(i-a),q[a][1]+(q[a+1][1]-q[a][1])*(i-a)
def teeth(A,P,n,up,size,back=False,f0=.02,f1=.9):
    """A row of shark teeth: broad triangles that lean back and shrink toward the corner of the mouth."""
    k=-1 if up else 1
    for i in reversed(range(n)):
        a,b=along(P,f0+(f1-f0)*i/n),along(P,f0+(f1-f0)*(i+1)/n); g=i/(n-1); h=size*(1-.55*g)*(.9 if i%3==1 else 1)
        tip=(a[0]*.4+b[0]*.6+1.5,(a[1]+b[1])/2+k*h); base=k*-5
        m=poly([(a[0]-.5,a[1]+base,1),(a[0]-.5,a[1]),tip,(b[0]+.5,b[1]),(b[0]+.5,b[1]+base,1)],False)
        A.part(m,'m' if back else 's',[(poly([(tip[0]-1.5,tip[1]+k*2),(b[0]-3,b[1]),(b[0]-3,b[1]+base),(b[0]+9,b[1]+base),(b[0]+9,b[1]+k*h)],False),'d' if back else 'm')])
