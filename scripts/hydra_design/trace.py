"""Design 6: redraws the middle head of the reference picture at the game's pixel size. Run: python3 trace.py <reference.jpg>
Shapes come from trace_parts.py; the picture only says where each shape is light or dark. The result is the text grid reference.txt,
which is the source of the design (reference.py turns it into the PNG)."""
import sys
from pixels import *
from PIL import ImageFilter
import trace_parts as t
F,OX,OY=.19,30,-6                     # design units (3x crop) to pixels
def main(path):
    ref=Image.open(path).convert('RGB').crop((0,440,360,1070)).convert('L').filter(ImageFilter.GaussianBlur(1.3)); L=ref.load()
    def lum(q):
        x,y=U(q); x,y=int(x/3),int(y/3)
        return L[max(0,min(359,x)),max(0,min(629,y))]
    setT(F,OX,OY); A=Art({})
    def ramp(m,steps):
        """steps: ((limit, letter), ...) from dark to light."""
        for q in m:
            v=lum(q)
            for k,c in steps:
                if v<k: A.fill({q},c); break
    def part(P,steps,out=True,clip=None):
        m=poly(P)
        if clip: m-=clip
        if out: A.fill(border(m)-(clip or set()),'o')
        ramp(m,steps); return m
    FIN=((62,'g'),(92,'f'),(999,'h')); SKIN=((42,'a'),(76,'b'),(999,'e'))
    FACE=((36,'a'),(68,'b'),(98,'e'),(124,'M'),(999,'S')); BONE=((52,'b'),(78,'e'),(112,'M'),(999,'S')); BELLY=((64,'D'),(84,'M'),(999,'S'))
    for P in t.FINS: part(P,FIN)
    for P in t.CREST: part(P,((50,'b'),(80,'D'),(112,'M'),(999,'S')))
    fins=dict(A.p); neck_=spline(t.BACK,False)+spline(t.FRONT,False)[::-1]; body=poly([(x,y,1) for x,y in neck_])
    A.fill(border(body),'o'); ramp(body,SKIN)
    A.fill({q for q in body if U(q)[0]<230 and 690<U(q)[1]<960 and A.p[q] in 'eb' and U(q)[0]<150+max(0,U(q)[1]-760)*.6},'a')      # light of the head behind, not of this neck
    belly=poly([(x,y,1) for x,y in spline(t.DIVIDE,False)+spline(t.FRONT,False)[::-1]])&body
    ramp(belly,BELLY)
    for P in t.SCUTES: A.fill(line(P),'c',belly)
    A.fill({q for q in belly if any((q[0]+a,q[1]+b) in body-belly for a,b in((1,0),(-1,0),(0,1),(0,-1)))},'a')
    A.clean('oa',14); A.p.update({q:c for q,c in fins.items() if q not in body and q not in border(body)})
    # head
    jaw=poly(t.JAW); sk=poly(t.SKULL); A.fill(border(jaw),'o'); ramp(jaw,BONE)
    A.fill(border(sk)-body-jaw,'o'); ramp(sk-jaw,FACE)
    for P in(t.HORN1,t.HORN3,t.HORN2):
        m=poly(P); edge=border(m); A.fill({q for q in edge if q not in sk or U(q)[1]>U((q[0],q[1]))[1]},'o'); A.fill(edge&sk,'a'); ramp(m,BONE)
    mo=poly(t.MOUTH); A.fill(border(mo),'R'); A.fill({q for q in border(mo) if q not in sk and q not in jaw},'o'); A.fill(mo,'o'); to=poly(t.TONGUE)&mo; ramp(to,((44,'R'),(999,'r')))
    for cx,cy,w,h,lean,d in t.TEETH:
        x,y=T((cx,cy)); m=set()
        for i in range(h):
            n=max(1,round(w*(1-i/h)+.2)); x0=round(x-w/2+lean*i/h+(w-n)/2); m|={(x0+k,round(y)+d*i) for k in range(n)}
        A.fill(border(m)-sk-jaw,'o'); A.fill(m,'t')
    A.fill(poly(t.SOCKET),'o'); e=poly(t.EYE); A.fill(e,'Y'); A.fill({q for q in e if all((q[0]+a,q[1]+b) in e for a,b in((1,0),(-1,0),(0,1),(0,-1)))},'y'); A.fill(poly(t.NOSTRIL),'o')
    A.clean('yYtrRo',4)
    rows=[''.join(A.p.get((W-1-x,y),'.') for x in range(W)) for y in range(H)]      # turned to face Kratos
    (Path(__file__).parent/'reference.txt').write_text('\n'.join(rows)+'\n')
main(sys.argv[1])
