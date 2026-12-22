"""Procedural walnut texture for the desk. usage: python desk_texture.py <out.webp>"""
import numpy as np, sys
from PIL import Image
r=np.random.default_rng(3); H,W=560,1536
def n(h,w): return np.asarray(Image.fromarray((r.random((h,w))*255).astype('u1')).resize((W,H),Image.BICUBIC),dtype='f4')/255
warp=n(6,8)*60+n(14,10)*14; y=np.arange(H)[:,None]+warp
rings=.5+.5*np.sin(y*.16+n(5,5)*6); fine=n(H,60)*.6+n(H//2,24)*.4
t=np.clip(.38*rings+.42*fine+.2*n(9,5),0,1)[...,None]
im=np.array([98,64,41])*(1-t)+np.array([150,106,72])*t
Image.fromarray(np.clip(im,0,255).astype('u1')).save(sys.argv[1],quality=82)
