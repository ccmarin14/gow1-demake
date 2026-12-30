"""Design 5, the sea serpent: one head, a single piece with its neck. Sea green back, pale belly shields, shark teeth, pearl blue eye."""
from pixels import *
from parts import teeth, tone
import pixels
pal=dict(o='#1d0717',a='#1a474b',b='#2d736c',e='#5aa68f',S='#c3cda9',M='#8fa98d',D='#55776d',f='#2c5a78',g='#1b3a55',
         s='#d6cfbd',m='#9f8d7c',d='#584841',r='#b03028',R='#5c161e',y='#d6e8f2',Y='#86a9c4')
LIGHT=(-.45,-.89)
def serpent(f,deg,at,body,seed=1,gape=0,fins=(120,400)):
    """One head and its neck. at: pixel of the jaw hinge; body: (x,y,r) in pixels from the nape down; gape opens the jaw (degrees)."""
    A=Art(pal); head=lambda: setTilt(f,deg,(0,0),at)
    head(); nape=[T((30,-15))+(33*f,),T((52,-19))+(34*f,)]
    setT(1,0,0); SP=nape+body; N,L=neck(SP,True); M=set(N); at_s,LD=neck_pos(SP)
    nz,n2=pixels._noise(seed,9),pixels._noise(seed+1,4)
    # --- a low sail along the back; it starts well below the head
    s0,s1=fins; ks=list(range(s0,int(min(s1,LD-4)),29))
    h=[(.6+.14*(i%2))*min(1,.45+i*.3,.35+(s1-s0-29*i)*.012) for i in range(len(ks))]; tip=[at_s(s+25,-1-k)for s,k in zip(ks,h)]
    for i in reversed(range(len(ks)-1)):
        s,n=ks[i],ks[i+1]; web=at_s(n+13,-1-h[i+1]*.3)
        m=poly([at_s(s-4,-.8),at_s(s+1,-1.02),at_s(s+13,-1-h[i]*.62),tip[i]+(1,),web,tip[i+1]+(1,),at_s(n+4,-.8)]); A.part(m,'f')
        A.fill(tone([at_s(s+22,-.7),at_s(s+24,-1-h[i]*.4),at_s(s+31,-1-h[i]*1.1),at_s(n+22,-1.3-h[i+1]),at_s(n+6,-.7)],i,1.2),'g',m)
        A.fill(line([at_s(s,-.95),at_s(s+12,-1-h[i]*.5),tip[i]]),'e',m)
    # --- neck: flat bands, belly shields on the inner side
    A.part(M,'b')
    for q,(s,t,tx,ty) in N.items():
        j=.13*nz(*q)+.07*n2(*q); v=t*(-ty*LIGHT[0]+tx*LIGHT[1])+j
        if t>.2:                                      # belly
            u=(s-9*(1-((t-.62)/.42)**2))%15
            c='o' if t<.25 or u<1.15 else 'S' if v>-.05 and u>3 else 'M' if v>-.62 else 'D'
            if u<2.6 and c=='S': c='M'
            if t<.36 and c=='S': c='M'
        else:
            c='e' if v>.42 else 'b' if v>-.3 else 'a'
            k=math.floor(s/7); x=(t*5.2+(k%2)*.5)%1-.5; edge=.9-2*x*x<s/7-k<1.12-2*x*x
            if edge and n2(q[0]*.4,q[1]*.4)>(.12 if c=='e' else -.25): c={'e':'b','b':'a','a':'a'}[c]
        A.p[q]=c
    head()
    # --- mouth and lower jaw
    c,sn=math.cos(math.radians(gape)),math.sin(math.radians(gape))
    J=lambda P:[(x*c+y*sn,-x*sn+y*c)+tuple(k) for x,y,*k in P]      # turn around the hinge
    LO=J([(-78,34),(-64,34),(-48,32),(-32,27),(-18,20),(-8,13)])
    UP=[(-94,9),(-82,6),(-70,4),(-57,3),(-42,5),(-24,8),(-8,10)]
    mouth=poly([(-90,-4),(-50,-4),(-10,0),(4,10),(-6,22)]+J([(-30,32),(-60,40),(-78,40)]))
    A.part(mouth,'R',[(tone([(-60,-6),(-10,-4),(2,10),(-10,24)]+J([(-34,34),(-50,32)]),2,1.5),'o')])
    tongue=J([(-14,18),(-34,22),(-52,22),(-64,17,1),(-54,29),(-34,34),(-14,28)]); A.part(poly(tongue)&mouth,'r')
    teeth(A,[(x+5,y) for x,y in UP],7,False,13,True); teeth(A,[(x+5,y) for x,y in LO],6,True,12,True)
    teeth(A,UP,8,False,17); teeth(A,LO,7,True,16)
    jaw=rough(poly(J([(-88,31,1),(-78,35),(-62,36),(-46,34),(-30,29),(-16,21),(-4,10)])+[(8,2),(30,8),(34,22)]+J([(14,40),(-8,47),(-34,54),(-62,57),(-80,55),(-92,44,1)])),.9,5,4)
    A.fill(border(jaw)-M,'o'); A.fill(jaw,'b')
    under=rough(poly(J([(-92,44),(-74,45),(-50,46),(-28,42),(-8,33),(6,22)])+[(20,12),(40,14),(44,40)]+J([(10,60),(-40,66),(-96,60)])),1.2,5,6)&jaw
    A.fill(under,'M'); A.fill(tone(J([(-90,43),(-70,45),(-46,46),(-24,41),(-4,30),(2,38),(-26,49),(-56,52),(-84,49)]),5,1.2),'S',under)
    A.fill(tone(J([(-60,56),(-34,50),(-8,42),(8,30)])+[(24,18),(50,12),(50,50)]+J([(0,60),(-50,70)]),7,1.2),'D',under)
    A.fill({q for q in under if (q[0],q[1]-1) in jaw-under},'o')
    A.fill(tone(J([(-88,30),(-60,35),(-34,31),(-12,19),(-14,25),(-36,36),(-62,40),(-86,36)]),3,1),'e',jaw-under)
    for x,y in((-66,46),(-50,47),(-34,44),(-19,39),(-5,32),(6,24),(16,15)): A.fill(line(J([(x,y),(x+2,y+8),(x+9,y+22)])),'o',under)
    A.fill({(x,y) for x,y in jaw if (x,y-1) not in jaw and (x,y-1) not in M},'r',jaw-poly([(-4,-20),(60,-20),(60,60),(6,60)],False))
    far=poly([(-32,-40),(-20,-54),(-4,-62),(12,-67,1),(4,-56),(-8,-42)]); A.part(far,'D',[(poly([(-34,-40),(-22,-58),(14,-70),(-4,-56),(-20,-44)]),'M')])
    # --- upper head, poured into the neck: no outline where they meet
    H=[(-97,12,1),(-105,1),(-105,-12,1),(-93,-20),(-80,-21),(-68,-19),(-60,-26,1),(-44,-36),(-26,-45),(-8,-50,1),(20,-48),(48,-49),(62,-40),(60,-14),(40,2),(18,16),(4,18,1),(-8,11),(-24,8),(-42,5),(-58,3),(-72,5),(-84,8)]
    hd=rough(poly(H),.9,5,6); A.fill(border(hd)-M,'o'); A.fill(hd,'b')
    A.fill(tone([(-110,-8),(-100,-24),(-66,-29),(-28,-47),(0,-54),(70,-54),(66,-36),(30,-36),(4,-34),(-10,-26),(-40,-14),(-66,-13),(-88,-12),(-100,-4)],2,1.8),'e',hd)
    A.fill(tone([(-70,-2),(-44,-4),(-20,-4),(2,-10),(14,-22),(30,-14),(44,4),(20,24),(-4,16),(-40,10),(-72,8)],5,2),'a',hd)
    A.fill(line([(-92,7),(-72,3),(-58,2),(-42,4),(-24,7),(-8,10),(2,16)]),'r',hd)
    for r in range(4):                                # scales of the cheek, the same mark as on the neck
        for k in range(4):
            x=2+k*13+(r%2)*6.5; y=-32+r*11
            if x<46: A.fill(line([(x-5,y-1),(x-1,y+3),(x+2,y+3),(x+6,y-1)]),'a' if r<2 else 'o',hd)
    for x in(0,1,2): A.fill(line([(-70+x*11,-21-x*3.5),(-66+x*11,-15-x*3),(-68+x*11,-9-x*2)]),'b',hd)
    A.fill(stroke([(-99,-11),(-94,-15),(-88,-13)],[1.2,3.6,1.2]),'o',hd)          # nostril
    for x in(0,1,2): A.fill(stroke([(27+x*9,-20+x),(23+x*9,-8+x),(27+x*8,2-x*4)],[1,2.4,1]),'o',hd)      # gills
    # --- eye: the slanted shape of the ram, in pearl blue
    A.fill(rough(poly([(-60,-7,1),(-46,-18),(-26,-29),(-9,-35,1),(-9,-25),(-20,-14),(-36,-7),(-50,-5)]),.6,4,3),'o')
    A.fill(poly([(-52,-9,1),(-40,-17),(-25,-25),(-14,-28),(-16,-22),(-26,-15),(-39,-9)]),'Y')
    A.fill(poly([(-45,-11,1),(-35,-18),(-24,-24),(-18,-25),(-22,-20),(-31,-15),(-38,-11)]),'y')
    A.fill(poly([(-31,-26),(-27,-28),(-29,-7),(-33,-7)],False),'o')
    hn=poly([(-14,-50),(-2,-58),(14,-63),(34,-66,1),(20,-56),(8,-47),(-3,-39),(-12,-42)]); A.part(hn,'M',[(poly([(-18,-50),(-4,-61),(14,-66),(36,-68),(18,-60),(4,-53),(-10,-46)]),'S')])
    for x in(-3,5,13): A.fill(line([(x-3,-62),(x+1,-52),(x+5,-42)]),'D',hn)
    # --- brow: a hard ridge that falls over the eye and ends in a short horn lying on the skull
    br=rough(poly([(-71,-4,1),(-68,-18),(-56,-29),(-34,-41),(-10,-53),(4,-45,1),(-6,-34),(-26,-27),(-44,-17),(-58,-7)]),.8,5,3)
    side=border(br)
    A.part(br,'b',[(tone([(-74,-4),(-70,-22),(-54,-35),(-8,-58),(-2,-48),(-28,-37),(-48,-27),(-64,-12)],2,1),'e'),(tone([(-62,-4),(-44,-14),(-24,-24),(2,-34),(2,-44),(-24,-31),(-46,-20)],4,1),'a')])
    A.fill({q for q in side if U(q)[1]>-24 and U(q)[0]<-60},'a',hd)
    A.clean('yYsr',5)
    return A
if __name__=='__main__':
    A=serpent(1.04,7,(270,124),[(356,84,36),(398,94,39),(416,138,41),(400,186,44),(374,234,48),(382,310,54)],11,2,(128,240))
    A.image().save(OUT/'d5.png')
