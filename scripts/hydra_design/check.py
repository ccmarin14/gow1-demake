"""Checks of the designs: hard alpha, number of colours, closed dark outline."""
from pixels import *
from collections import Counter
for n in(1,2,3,4,5,6):
    im=Image.open(OUT/f'd{n}.png'); px=im.load(); c=Counter(); 
    for y in range(270):
        for x in range(480): c[px[x,y]]+=1
    al={k[3] for k in c}; cols=[k for k in c if k[3]]
    bad=0; o=(0x1d,7,0x17,255)
    for y in range(1,269):
        for x in range(1,479):
            if px[x,y][3] and px[x,y]!=o and any(not px[x+a,y+b][3] for a,b in((1,0),(-1,0),(0,1),(0,-1))): bad+=1
    print(n,'alpha',al,'colours',len(cols),'edge pixels without outline',bad,im.getbbox())
