# The view: the Presidentials, Mt Washington and the Mount Washington Valley round Cranmore, from USGS 3DEP (about
# Run after build-data.py (it adds the view's settings to world.json), in a folder holding far.tif and far.jpg.
# 60 m) and Esri World Imagery turned to winter: snow on the open ground and lakes, lilac-grey hardwoods, dark
# spruce, and the white alpine zone above treeline.
import numpy as np, json
from PIL import Image
from scipy import ndimage as nd
OUT='/home/user/robobandit/ski/3d/data/'
W,S,E,N=-71.47,43.86,-70.80,44.40
d=np.array(Image.open('far.tif')).astype(float)
NX,NZ=450,490
h=nd.zoom(d,(NZ/d.shape[0],NX/d.shape[1]),order=1)
np.round(h*2).clip(0,65535).astype('<u2').tofile(OUT+'far.bin')
img=np.array(Image.open('far.jpg').convert('RGB').resize((2048,2048),Image.BILINEAR)).astype(float)
L=img.mean(2); Ls=nd.gaussian_filter(L,1.0)
hh=nd.zoom(d,(2048/d.shape[0],2048/d.shape[1]),order=1)
g=img[...,1]-(img[...,0]+img[...,2])/2
rng=np.random.default_rng(3)
snow=np.array([240,243,250.]); hard=np.array([108,104,106.]); spruce=np.array([52,78,68.]); rock=np.array([150,150,158.])
loc=nd.gaussian_filter(Ls,60)                               # imagery tiles differ in brightness: compare locally
rel=Ls-loc
water=(img[...,2]>img[...,1]+4)&(Ls<loc-8)&(g<2)
openg=(rel>14)|((g< -2)&(rel>4))
forest=np.clip(1-nd.gaussian_filter(openg.astype(float),1.2)*1.4,0,1)
forest[nd.binary_dilation(water,iterations=1)]=0
con=np.clip((-rel-6)/14,0,1)*np.clip(g/6,0,1)
con=np.maximum(con, np.clip((hh-800)/400,0,1)*0.7)          # spruce and fir take over on the high slopes
col=snow*(1-forest[...,None])+(hard*(1-con[...,None])+spruce*con[...,None])*forest[...,None]
# (hardwoods in winter from above: grey-brown twigs over dark trunks and snow)
# the high country: spruce up the slopes, then krummholz and white above about 1,450 m
alp=np.clip((hh-1350)/180,0,1); col=col*(1-alp[...,None])+(snow*0.85+rock*0.15)*alp[...,None]
# a crown-scale mottle on the woods (dark gaps between lighter crowns), so from the mountain the hills read as forest
# like the trees on it, not as bare ground
mot=nd.gaussian_filter(rng.random(col.shape[:2]),0.7); mot=(mot-mot.mean())/mot.std()
col+= (mot[...,None]*16*forest[...,None]*(1-alp[...,None]))
col+= (rng.random(col.shape[:2])[...,None]-0.5)*10
Image.fromarray(col.clip(0,255).astype(np.uint8)).save(OUT+'far.webp',quality=80)
w=json.load(open(OUT+'world.json'))
w['far']={'bbox':[W,S,E,N],'nx':NX,'nz':NZ,'scale':0.5}
json.dump(w,open(OUT+'world.json','w'))
print('ok', h.max())
