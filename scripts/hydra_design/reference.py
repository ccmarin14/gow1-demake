"""Design 6: the hydra of Cristian's reference picture, one head with its neck, in sea green and with a pearl blue eye. Source: reference.txt."""
from pixels import *
pal=dict(o='#1d0717',a='#1a4246',b='#2a6c66',e='#4a9080',c='#2f4f4c',S='#c3cda9',M='#8fa98d',D='#55776d',
         g='#1b4a5c',f='#2b7285',h='#4f9fa6',t='#e6e2d2',r='#a03244',R='#5c161e',y='#d6e8f2',Y='#86a9c4')
def art():
    A=Art(pal)
    for y,row in enumerate((Path(__file__).parent/'reference.txt').read_text().split('\n')):
        for x,c in enumerate(row):
            if c!='.': A.p[(x,y)]=c
    return A
if __name__=='__main__': art().image().save(OUT/'d6.png')
