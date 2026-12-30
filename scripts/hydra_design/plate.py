"""The plate with the three designs next to Kratos, on a flat ground and on the real stage."""
from pixels import *
from PIL import ImageFont
F='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
D=[(1,165,'LA MORENA','Cabeza abombada, ojo hundido, piel ciruela con manchas de hueso. Erguida, boca abierta.'),
   (2,90,'EL ARIETE','Cráneo de placas de hueso con proa, cuchillas en vez de dientes. Embiste bajo.'),
   (3,130,'LA CORONADA','Víbora de bronce, corona de púas, colmillos que no caben en la boca, ojo ciego.')]
D4=(4,90,'LA MEZCLA','Cuerpo del 2, cabeza y corona del 3 más chicas, pico de proa, dientes de tiburón, ojo azul perlado.')
D5=(5,90,'LA SERPIENTE MARINA','Cabeza y cuello de una pieza, verde azulado, vientre claro, dientes de tiburón, ojo azul perlado.')
D6=(6,190,'LA HIDRA DE LA IMAGEN','Calcada de la imagen de Cristian. Solo cambian el color, verde azulado, y el ojo, azul perlado claro.')
K=3; BAR=74
def frame(n,kx,stage):
    im=Image.open(OUT/f'd{n}.png').convert('RGBA'); s=scene(im,kx)
    if stage:
        b=Image.open(ROOT/'public/assets/environment/egeo-fondo.png').convert('RGBA'); b.alpha_composite(im); k=Image.open(KR).convert('RGBA'); b.alpha_composite(k,(kx-32,258-56)); s=b
    return s.convert('RGB')
def title(d,y,n,name,txt):
    d.text((20,y+8),str(n),font=ImageFont.truetype(F,50),fill=(226,194,106)); d.text((74,y+10),name,font=ImageFont.truetype(F,26),fill=(236,230,220)); d.text((74,y+42),txt,font=ImageFont.truetype(F,20),fill=(170,160,150))
def plate(out,stage,D=D,zoom=None):
    """One band per design at 3x; zoom adds a closer look (at 6x) of that box of the last design."""
    h=(H*K+BAR)*len(D)+18*(len(D)-1)+(18+(zoom[3]-zoom[1])*6 if zoom else 0)
    P=Image.new('RGB',(W*K,h),(18,14,20)); d=ImageDraw.Draw(P); y=0
    for n,kx,name,txt in D:
        s=frame(n,kx,stage); title(d,y,n,name,txt)
        P.paste(s.resize((W*K,H*K),0),(0,y+BAR)); y+=H*K+BAR+18
    if zoom: P.paste(s.crop(zoom).resize(((zoom[2]-zoom[0])*6,(zoom[3]-zoom[1])*6),0),(0,y))
    P.save(OUT/out,optimize=True); print(out,P.size)
def compare(out):
    """Design 6 with Kratos, on the flat ground and on the ship, and next to Cristian's picture at the same size and facing the same way."""
    n,kx,name,txt=D6; G=18; h=1060; w=(W*K-G)//2; Y=[0,BAR,BAR+H*K+G]; y2=Y[2]+H*K+G
    P=Image.new('RGB',(W*K,y2+50+h),(18,14,20)); d=ImageDraw.Draw(P); title(d,0,n,name,txt)
    P.paste(frame(n,kx,False).resize((W*K,H*K),0),(0,Y[1])); P.paste(frame(n,kx,True).resize((W*K,H*K),0),(0,Y[2]))
    r=Image.open(OUT/'referencia-hidra-cristian.jpg').convert('RGB').crop((0,459,312,924)); P.paste(r.resize((w,h),Image.LANCZOS),(0,y2+50))
    a=frame(n,-99,False).transpose(Image.FLIP_LEFT_RIGHT).crop((30,5,208,270)); P.paste(a.resize((w,h),0),(w+G,y2+50))
    f=ImageFont.truetype(F,22)
    d.text((20,y2+10),'Imagen de Cristian',font=f,fill=(236,230,220)); d.text((w+G+20,y2+10),'La del juego, girada para comparar',font=f,fill=(236,230,220))
    P.save(OUT/out,optimize=True); print(out,P.size)
if __name__=='__main__':
    plate('hidra-diseno-lamina.png',False); plate('hidra-diseno-en-escena.png',True)
    plate('hidra-mezcla-lamina.png',False,[D4],(142,48,382,224)); plate('hidra-mezcla-en-el-barco.png',True,[D4])
    plate('hidra-serpiente-lamina.png',False,[D5],(150,40,390,216)); plate('hidra-serpiente-en-el-barco.png',True,[D5])
    compare('hidra-referencia-lamina.png'); plate('hidra-referencia-en-el-barco.png',True,[D6])
