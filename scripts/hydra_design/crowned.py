"""Design 3: the crowned viper. Bronze scales with dark bands, a crown of banded quills, fangs too long for its mouth, a blind eye."""
from pixels import *
import pixels, random
pal=dict(o='#1d0717',c='#472420',p='#83502f',v='#b98546',s='#c1b8ac',m='#9f8d7c',d='#584841',r='#b03028',R='#5c161e',y='#bfd3cb',Y='#7f9a98',l='#6b3324')
setT(1.0,-14,8); A=Art(pal); rnd=random.Random(8)
def tone(pts,seed=1,amp=2.5,cell=6): return rough(poly(pts),amp,cell,seed)
DOWN={'v':'p','p':'c','c':'c','s':'m','m':'d'}
def snake(spec,seed,belly=1,far=False,band0=20):
    N,L=neck(spec); nz,n2=pixels._noise(seed,8),pixels._noise(seed+1,4); A.part(set(N),'p')
    for q,(s,t) in N.items():
        t*=belly; j=.10*nz(*q)+.05*n2(*q); u=s/7; k=math.floor(u); fv=(t*4.2+(k%2)*.5)%1-.5; edge=(u-k)>.92-2.2*fv*fv and (u-k)<1.18-2.2*fv*fv
        if t>.46:                                  # belly scutes
            f=(s+7*(1-(t-.6)**2))%11; col='o' if f<1.2 else ('m' if t<.74+j else 'd')
            if .52<t<.64+j and f>3: col='s'
            if t<.5: col='o'
        else:
            lit=-.52+j<t<.02+j
            col='v' if lit else ('p' if -.78+j<t<.3+j else 'c')
            if edge: col={'v':'p','p':'c','c':'o' if t>0 else 'c'}[col]
            b=(s-band0+4*math.sin(t*5)+5*nz(*q))%46
            if b<17: col=DOWN[col] if not edge else 'o' if col!='p' else 'c'
        if far: col=DOWN.get(col,col)
        A.p[q]=col
    return N
def quill(b,t,w,bend,far=False):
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
# coil behind, on the deck
snake([(400,300,33),(410,236,34),(442,212,35),(474,236,35),(484,300,35)],31,-1,True)
# crown, far row then near row
for t,b in (((316,34),(-6,6)),((350,6),(-7,2)),((390,-2),(3,0)),((432,8),(8,0)),((464,38),(8,-3))): quill((372,104),t,11,b,True)
# neck
SP=[(352,122,38),(392,122,41),(424,150,43),(424,194,45),(394,230,48),(366,262,52),(356,310,56)]
at,LD=neck_pos(SP)
for i,s in enumerate(range(70,int(LD)-30,30)):
    b=at(s,-.7); t=at(s+22,-1.62+.1*(i%2)); quill(b,t,12,(3,-3) if i<3 else (2,2))
N=snake(SP,12,1); M=set(N)
for t,b in (((330,22),(-9,5)),((370,4),(-6,0)),((412,8),(5,0)),((450,30),(9,-2)),((474,66),(8,-6)),((478,104),(3,-8))): quill((376,112),t,15,b)
# --- fangs behind the lips
def fang(b,t,w,bend,far=False,gum=True):
    up=t[1]<b[1]; mx,my=b[0]*.55+t[0]*.45+bend,b[1]*.55+t[1]*.45
    m=poly([(b[0]-w/2,b[1],1),(mx-w*.42,my),(t[0],t[1],1),(mx+w*.42,my),(b[0]+w/2,b[1],1)])
    A.part(m,'m' if far else 's',[(poly([(b[0]+w*.1,b[1]),(mx+w*.08,my),(t[0]+.6,t[1]),(t[0]+16,t[1]),(b[0]+16,b[1])],False),'d' if far else 'm')])
    if gum and not far:
        g=rough(poly([(b[0]-w*.72,b[1]+(4 if up else -4)),(b[0]-w*.6,b[1]-(3 if up else -3)),(b[0],b[1]+(1 if up else -1)),(b[0]+w*.6,b[1]-(3 if up else -3)),(b[0]+w*.74,b[1]+(4 if up else -4)),(b[0],b[1]+(6 if up else -6))]),.6,4,int(b[0]))
        A.part(g,'R',[(poly([(b[0]-w,b[1]-8),(b[0]-w*.1,b[1]-8),(b[0]-w*.1,b[1]+1),(b[0]-w,b[1]+1)],False),'r')])
for b,t,w,k in(((246,170),(244,120),6,-3),((272,172),(272,126),6,-3),((236,150),(246,196),6,-2),((268,152),(278,198),6,-2),((300,152),(306,184),5,-1)): fang(b,t,w,k,True)
# --- lower jaw
jaw=rough(poly([(214,158,1),(209,168),(218,181),(240,190),(276,194),(316,194),(350,186),(376,170),(384,146),(350,150),(300,160),(250,162)]),1,5,4)
A.part(jaw,'p',[(tone([(208,160),(214,172),(240,178),(290,180),(336,174),(370,156),(380,140),(300,150)],3),'v'),(tone([(208,174),(224,182),(250,187),(300,189),(346,180),(390,150),(390,204),(210,204)],7,2.5),'m'),(tone([(216,186),(250,191),(304,193),(350,184),(390,160),(390,206),(210,206)],8,2),'d')])
for x in range(226,372,13): A.fill(line([(x+2,180-(x>320)*(x-320)*.2),(x,186-(x>320)*(x-320)*.25),(x+4,198)]),'o',jaw)
A.fill(stroke([(212,164),(250,170),(300,168),(346,158)],[1,2.2,2.6,2]),'o',jaw)
# barbels
for b,m1,t in(((228,186),(222,204),(230,224)),((246,191),(244,212),(256,232)),((268,194),(270,210),(264,222))): A.part(stroke([b,m1,t],[3,2.2,1]),'R')
# --- head
head=rough(poly([(203,150,1),(202,140),(214,128),(236,118),(258,108),(274,94),(290,82,1),(312,82),(340,78),(368,84),(388,100),(396,124),(394,146),(384,164,1),(370,166),(352,158),(330,158),(296,160),(256,161),(222,158)]),1,5,6)
A.part(head,'p',[
 (tone([(198,150),(204,136),(222,126),(246,116),(268,102),(290,84),(312,82),(342,80),(364,88),(352,98),(326,94),(312,104),(318,122),(300,132),(276,130),(252,134),(228,142),(212,146)],2),'v'),
 (tone([(200,156),(224,150),(262,150),(300,150),(326,142),(344,128),(356,142),(372,134),(376,110),(372,88),(400,96),(404,170),(340,170),(220,166)],5,3),'c')])
# large head shields and scale rows on the cheek
for p in([(236,119),(244,128),(240,140),(246,152)],[(262,106),(268,118),(262,130)],[(216,130),(222,140),(218,152)],[(262,130),(268,142),(264,154)],[(286,136),(292,146),(288,156)]): A.fill(line(p),'c',head)
for r in range(7):
    for c in range(8):
        x=316+c*10+(r%2)*5; y=94+r*9.5
        if (x-300)*.35+84<y+18 and x<394: A.fill(line([(x-4,y-1),(x-1,y+3),(x+3,y+3),(x+6,y-1)]),'c' if y<132 and x<368 else 'o',head)
# dark mask through the eye
A.fill(tone([(232,132),(262,116),(292,104),(324,102),(356,112),(390,118),(392,134),(356,128),(322,124),(292,126),(262,132)],9,2.5),'c',head)
# lip line, falling at the corner
A.fill(stroke([(203,151),(230,157),(270,157),(312,154),(344,154),(364,166)],[1,2,2.4,2.6,3,1]),'o')
A.fill(stroke([(206,148),(232,154),(270,154),(312,151),(342,150)],[.8,1.6,1.8,1.8,.8]),'v',head)
# eye: blind, pale, under a horned brow
A.fill(rough(poly([(266,120,1),(284,108),(306,97),(322,96),(318,110),(302,119),(282,123)]),.8,4,2),'o')
A.fill(poly([(278,117,1),(290,109),(306,102),(313,103),(309,110),(298,115),(286,119)]),'Y'); A.fill(poly([(281,116),(291,109),(305,103),(309,104),(303,109),(292,113)]),'y'); A.fill(poly([(297,105),(300,105),(298,117),(295,117)],False),'o')
br=rough(poly([(252,120,1),(258,108),(276,94),(296,84),(318,74,1),(342,64,1),(328,84),(312,95),(290,102),(270,112)]),1,5,3)
A.part(br,'p',[(tone([(252,116),(260,104),(278,91),(298,81),(342,62),(326,78),(300,90),(276,101)],2,1),'v'),(poly([(318,74),(342,60),(330,84),(320,88)]),'s'),(poly([(328,76),(344,62),(332,88),(322,92)]),'m')])
A.fill(stroke([(212,138),(218,134),(224,137)],[1.4,3.4,1]),'o',head)      # nostril
A.fill(line([(300,126),(312,134),(308,146)]),'o',head); A.fill(line([(346,84),(356,96),(352,108)]),'c',head)
# --- fangs outside the lips: the lower ones pass the snout and the brow
for b,t,w,k in(((220,156),(240,212),12,-7),((252,159),(274,224),14,-8),((284,159),(302,206),11,-5),((312,157),(324,188),8,-3),((336,157),(343,179),6,-1)): fang(b,t,w,k)
for b,t,w,k in(((234,171),(230,88),14,-13),((268,174),(272,108),12,-10),((299,174),(300,134),9,-6),((324,171),(325,144),7,-4)): fang(b,t,w,k)
# broken harpoon in the neck, with its rope
at2=at
A.part(stroke([(418,176),(452,150),(474,130)],[5,5,5]),'c',[(stroke([(417,174),(451,148),(473,128)],[2,2,2]),'p')])
A.part(poly([(406,186,1),(412,174),(424,166),(430,174),(420,184)],False),'d',[(poly([(406,186),(412,174),(424,166),(426,169)],False),'m')])
A.fill(stroke([(410,186),(404,196),(406,206),(401,218)],[5,3,2.4,1]),'R',M); A.fill(stroke([(414,186),(412,196),(410,204)],[3,2,1]),'R',M)
for k in(0,4,8): A.fill(stroke([(438+k,152-k*.8),(445+k,162-k*.8)],[1.6,1.6]),'m')
A.part(stroke([(446,160),(452,184),(446,206),(454,222)],[2.4,2.2,2.2,1.4]),'m')
A.clean('yY',3)
if __name__=='__main__': A.image().save(OUT/'d3.png')
