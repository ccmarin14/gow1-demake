"""The plate with the three designs next to Kratos, on a flat ground and on the real stage."""
from pixels import *
from PIL import ImageFont
F='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
D=[(1,165,'LA MORENA','Cabeza abombada, ojo hundido, piel ciruela con manchas de hueso. Erguida, boca abierta.'),
   (2,90,'EL ARIETE','Cráneo de placas de hueso con proa, cuchillas en vez de dientes. Embiste bajo.'),
   (3,130,'LA CORONADA','Víbora de bronce, corona de púas, colmillos que no caben en la boca, ojo ciego.')]
K=3; BAR=74
def plate(out,stage):
    P=Image.new('RGB',(W*K,(H*K+BAR)*3+18*2),(18,14,20)); d=ImageDraw.Draw(P); y=0
    for n,kx,name,txt in D:
        im=Image.open(OUT/f'd{n}.png').convert('RGBA'); s=scene(im,kx)
        if stage:
            b=Image.open(ROOT/'public/assets/environment/egeo-fondo.png').convert('RGBA'); b.alpha_composite(im); k=Image.open(KR).convert('RGBA'); b.alpha_composite(k,(kx-32,258-56)); s=b
        d.text((20,y+8),str(n),font=ImageFont.truetype(F,50),fill=(226,194,106)); d.text((74,y+10),name,font=ImageFont.truetype(F,26),fill=(236,230,220)); d.text((74,y+42),txt,font=ImageFont.truetype(F,20),fill=(170,160,150))
        P.paste(s.convert('RGB').resize((W*K,H*K),0),(0,y+BAR)); y+=H*K+BAR+18
    P.save(OUT/out,optimize=True); print(out,P.size)
plate('hidra-diseno-lamina.png',False); plate('hidra-diseno-en-escena.png',True)
