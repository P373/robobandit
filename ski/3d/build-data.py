# Build the 3D Cranmore game's data: height grid (USGS 3DEP), trees (crowns read off the satellite imagery inside
# the forest that OpenStreetMap's trails leave), a ground texture, trails, lifts and buildings.
import numpy as np, json, math, struct
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
S='/tmp/claude-0/s/526775333369/scratchpad/'; OUT='/home/user/robobandit/ski/3d/data/'
T=json.load(open(S+'g3_trails.json')); lon0,lat0,KX,KY=T['lon0'],T['lat0'],T['KX'],T['KY']
dem=np.array(Image.open(S+'dl/dem2.tif')).astype(float); Hd,Wd=dem.shape
# region (lon, lat) and grid
LW,LE,LS,LN=-71.113,-71.079,44.045,44.067
E0,E1=(LW-lon0)*KX,(LE-lon0)*KX; N0,N1=(LS-lat0)*KY,(LN-lat0)*KY
G=4.0; NX=int((E1-E0)/G)+1; NZ=int((N1-N0)/G)+1
Ec,Nc=(E0+E1)/2,(N0+N1)/2
def demEN(E,N):  # dem2 covers lon -71.125..-71.065, lat 44.033..44.072
    c=(E/KX)/0.06*Wd-0.5; r=(0.039-N/KY)/0.039*Hd-0.5
    return nd.map_coordinates(dem,[r,c],order=1,mode='nearest')
jj,ii=np.mgrid[0:NZ,0:NX]
E=E0+ii*G; N=N1-jj*G           # row 0 is the north edge (z = -half)
H=demEN(E.ravel(),N.ravel()).reshape(NZ,NX)
H=nd.gaussian_filter(H,0.7)
hmin=float(H.min())
q=np.round((H-hmin)*20).astype(np.uint16)   # 5 cm steps
q.tofile(OUT+'height.bin')
print('grid',NX,NZ,'size m',round(E1-E0),round(N1-N0),'elev',round(hmin),round(H.max()))
X=lambda e: e-Ec; Z=lambda n: -(n-Nc)
# ---- rasters at 1 m for trail / open mask (in grid orientation: row 0 north)
R=1.0; RW=int((E1-E0)/R); RH=int((N1-N0)/R)
px=lambda e,n:((e-E0)/R,(N1-n)/R)
openm=Image.new('L',(RW,RH),0); dr=ImageDraw.Draw(openm)
glade=Image.new('L',(RW,RH),0); dg=ImageDraw.Draw(glade)
W={'novice':38,'easy':34,'intermediate':30,'advanced':26,'expert':24,'freestyle':22}
trails_out=[]
for t in T['trails']:
    w=W.get(t['d'],28)
    for ln in t['lines']:
        P=[px(e,n) for e,n in ln]
        (dg if t['g'] else dr).line(P,fill=255,width=int(w*(0.8 if t['g'] else 1)),joint='curve')
        for p in (P[0],P[-1]): (dg if t['g'] else dr).ellipse([p[0]-w/2,p[1]-w/2,p[0]+w/2,p[1]+w/2],fill=255)
        trails_out.append({'n':t['n'],'d':t['d'],'g':t['g'],'p':[[round(X(e),1),round(Z(n),1)] for e,n in ln]})
osm=json.load(open(S+'osm/cm.json'))['elements']; ext=json.load(open(S+'osm/extra.json'))['elements']
EN=lambda p:((p['lon']-lon0)*KX,(p['lat']-lat0)*KY)
lifts=[]
for e in osm:
    t=e['tags']
    if t.get('aerialway') in ('chair_lift','magic_carpet'):
        pts=[EN(p) for p in e['geometry']]
        hs=demEN(np.array([p[0] for p in pts]),np.array([p[1] for p in pts]))
        if hs[0]>hs[-1]: pts=pts[::-1]
        dr.line([px(*p) for p in pts],fill=255,width=14)
        nm={'Schneider Triple Chair':'Schneider Triple'}.get(t.get('name',''),t.get('name',''))
        lifts.append({'n':nm,'k':t['aerialway'],'p':[[round(X(a),1),round(Z(b),1)] for a,b in (pts[0],pts[-1])]})
blds=[]
for e in ext:
    t=e['tags']; P=[px(*EN(p)) for p in e['geometry']]
    if len(P)>2 and ('building' in t or t.get('amenity')=='parking'): dr.polygon(P,fill=255)
    if 'building' in t:
        xs=[X(EN(p)[0]) for p in e['geometry']]; zs=[Z(EN(p)[1]) for p in e['geometry']]
        blds.append({'n':t.get('name',''),'p':[[round(a,1),round(b,1)] for a,b in zip(xs,zs)]})
# every trail joins the network: a loose end more than 12 m from any other trail or lift station gets a cut
# through the trees to the nearest one (as the real ones do: a trail always runs out onto another or the base)
def dseg(p,a,b):
    dx,dz=b[0]-a[0],b[1]-a[1]; l2=dx*dx+dz*dz or 1; u=max(0,min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/l2)); q=(a[0]+dx*u,a[1]+dz*u); return math.hypot(p[0]-q[0],p[1]-q[1]),q
segs=[(i,a,b) for i,t in enumerate(trails_out) for a,b in zip(t['p'][:-1],t['p'][1:])]
stations=[tuple(l['p'][k]) for l in lifts for k in (0,1)]
links=[]
for i,t in enumerate(trails_out):
    for p in (t['p'][0],t['p'][-1]):
        best=(1e9,None)
        for j,a,b in segs:
            if j==i or trails_out[j]['n']==t['n']: continue
            d,q=dseg(p,a,b)
            if d<best[0]: best=(d,q)
        for q in stations:
            d=math.hypot(p[0]-q[0],p[1]-q[1])
            if d<best[0]: best=(d,q)
        if 12<best[0]<260:
            q=best[1]; e0,n0=p[0]+Ec,-p[1]+Nc; e1,n1=q[0]+Ec,-q[1]+Nc
            dr.line([px(e0,n0),px(e1,n1)],fill=255,width=18,joint='curve'); links.append((t['n'],round(best[0])))
print('links cut',len(links),links)
# summit clearing round the hut and top stations
openA=np.array(openm.filter(ImageFilter.MaxFilter(3)))>0
# ---- open ground read off the satellite photo: bright, smooth ground is open (the wide slopes, the base lawns),
# kept only where it touches a mapped trail or lift, so sunlit canopy deep in the woods stays forest
import scipy.ndimage as nd
_sat=np.array(Image.open(S+'z17/sat17.jpg').convert('RGB')).astype(float); _lum=_sat.mean(2)
_ls=nd.gaussian_filter(_lum,3); _var=np.log1p(nd.gaussian_filter((_lum-nd.gaussian_filter(_lum,1.5))**2,4))
_r,_g,_b=[nd.gaussian_filter(_sat[...,i],3) for i in range(3)]
_z=lambda a:(a-np.median(a))/np.std(a)
# open: brighter, smoother and less leafy-green than the canopy (dry summer grass counts as open)
_score=_z(_ls)-_z(_var)-0.4*_z(2*_g-_r-_b)
_op=nd.binary_closing(nd.binary_opening(_score>0.6,iterations=3),iterations=4)
_op=_op|(nd.binary_fill_holes(_op)&~nd.binary_opening(nd.binary_fill_holes(_op)&~_op,iterations=6))   # fill small holes
def _lonlat_px(lon,lat):
    n2=2**17; xt=(lon+180)/360*n2; yt=(1-np.log(np.tan(np.radians(lat))+1/np.cos(np.radians(lat)))/math.pi)/2*n2
    return (xt-39643)*256,(yt-47627)*256
_ce=E0+(np.arange(RW)+0.5)*R; _cn=N1-(np.arange(RH)+0.5)*R
_px,_=_lonlat_px(lon0+_ce/KX,lat0*np.ones(RW)); _,_py=_lonlat_px(lon0*np.ones(RH),lat0+_cn/KY)
_pxi=np.clip(_px.astype(int),0,_op.shape[1]-1); _pyi=np.clip(_py.astype(int),0,_op.shape[0]-1)
_in=((_px>=0)&(_px<_op.shape[1]))[None,:]&((_py>=0)&(_py<_op.shape[0]))[:,None]
photo=_op[_pyi[:,None],_pxi[None,:]]&_in
lab,nl=nd.label(photo)
near=nd.binary_dilation(openA,iterations=12)
sz=nd.sum(photo,lab,np.arange(1,nl+1)); touch=nd.maximum(near,lab,np.arange(1,nl+1))
good=np.zeros(nl+1,bool); good[1:]=(sz>1500)&(touch>0)
photo_open=good[lab]
# only inside the ski area: the outline round every trail and lift, a little wider
from scipy.spatial import ConvexHull
_pts=np.array([px(e,n) for t in T['trails'] for ln in t['lines'] for e,n in ln]+[px(l['p'][k][0]+Ec,-l['p'][k][1]+Nc) for l in lifts for k in (0,1)]+[px(a+Ec,-b+Nc) for bd in blds for a,b in bd['p']])
_hull=_pts[ConvexHull(_pts).vertices]
_hm=Image.new('L',(RW,RH),0); ImageDraw.Draw(_hm).polygon([tuple(p) for p in _hull],fill=255)
photo_open&=nd.binary_dilation(np.array(_hm)>0,iterations=30)
print('photo open: %.1f%% of the map, %d patches kept' % (photo_open.mean()*100, good.sum()))
openA=openA|photo_open
openm=Image.fromarray(np.maximum(np.array(openm),(photo_open*255).astype(np.uint8)))
gladeA=np.array(glade)>0
# ---- trees: crowns off the z17 imagery (origin z17 tile 39643, 47627; 256 px tiles)
sat=np.array(Image.open(S+'z17/sat17.jpg').convert('RGB')).astype(float)
z=17; n2=2**z
def lonlat_px(lon,lat):
    xt=(lon+180)/360*n2; yt=(1-np.log(np.tan(np.radians(lat))+1/np.cos(np.radians(lat)))/math.pi)/2*n2
    return (xt-39643)*256,(yt-47627)*256
lum=sat.mean(2); lum_s=nd.gaussian_filter(lum,1.2)
rng=np.random.default_rng(7)
trees=[]
# candidate sites on a 3.2 m jittered grid; a crown sits where the imagery peaks nearby, conifers where it is darkest
step=4.6
gx=np.arange(E0+2,E1-2,step); gy=np.arange(N0+2,N1-2,step)
EE,NN=np.meshgrid(gx,gy); EE=EE+rng.uniform(-1.3,1.3,EE.shape); NN=NN+rng.uniform(-1.3,1.3,NN.shape)
EE=EE.ravel(); NN=NN.ravel()
c=((EE-E0)/R).astype(int).clip(0,RW-1); r=((N1-NN)/R).astype(int).clip(0,RH-1)
keep=~openA[r,c]
# glades: sparse trees
gl=gladeA[r,c]; keep&=~(gl & (rng.random(len(EE))<0.72))
EE,NN=EE[keep],NN[keep]
lon=lon0+EE/KX; lat=lat0+NN/KY
sx,sy=lonlat_px(lon,lat)
inside=(sx>=2)&(sy>=2)&(sx<sat.shape[1]-2)&(sy<sat.shape[0]-2)
L=np.full(len(EE),np.nan); L[inside]=nd.map_coordinates(lum_s,[sy[inside],sx[inside]],order=1)
dark=np.nanpercentile(L,22)
# where imagery is bright and flat inside the forest it's open ground (fields, lawns): thin those out
bright=np.nanpercentile(L,97)
kind=np.where(np.isnan(L),(rng.random(len(EE))<0.25).astype(int),(L<dark).astype(int))   # 1 conifer, 0 hardwood
k2=~(~np.isnan(L)&(L>bright)&(rng.random(len(EE))<0.8))
EE,NN,kind,L=EE[k2],NN[k2],kind[k2],L[k2]
# tree height: conifers 14-24 m, hardwoods 16-24, shorter near trail edges and at the summit
Hs=demEN(EE,NN)
h=np.where(kind==1,rng.uniform(13,23,len(EE)),rng.uniform(15,24,len(EE)))
top=Hs>Hs.max()-35; h[top]*=0.65
crown=np.where(kind==1,h*0.2,h*0.27)*rng.uniform(0.85,1.15,len(EE))
# packed: count (uint32), x and z in decimetres (int16 pairs), height in dm, crown in half-dm... (uint8 each), kind (uint8)
n=len(EE)
with open(OUT+'trees.bin','wb') as f:
    f.write(struct.pack('<I',n))
    f.write(np.stack([np.round(X(EE)*10),np.round(Z(NN)*10)],1).astype('<i2').tobytes())
    f.write(np.round(h*10).clip(0,255).astype(np.uint8).tobytes())
    f.write(np.round(crown*20).clip(0,255).astype(np.uint8).tobytes())
    f.write(kind.astype(np.uint8).tobytes())
arr=EE
print('trees',len(arr),'conifer share',round(float(kind.mean()),2))
# ---- ground texture: 2048 wide; trails groomed white, forest floor snow with shade under trees
TW=2048; TH=int(TW*RH/RW)
om=np.array(openm.resize((TW,TH),Image.BILINEAR)).astype(float)/255
gm=np.array(glade.resize((TW,TH),Image.BILINEAR)).astype(float)/255
noise=nd.gaussian_filter(rng.random((TH,TW)),1.2)
forest=np.clip(1-om,0,1)
col=np.zeros((TH,TW,3))
snow=np.array([246,248,252.]); floor=np.array([200,190,206.])
col=snow*om[...,None]+floor*(1-om[...,None])
col-= (noise[...,None]-0.5)*40*(1-om[...,None])
col=col*(1-0.04*gm[...,None])
Image.fromarray(col.clip(0,255).astype(np.uint8)).save(OUT+'ground.webp',quality=82)
# open mask at 2 m for the game (trees off, trail lookup) is the trail list itself
json.dump({'grid':{'nx':NX,'nz':NZ,'cell':G,'hmin':round(hmin,2),'scale':0.05},'size':[round(E1-E0,1),round(N1-N0,1)],
  'center':{'lon':lon0+Ec/KX,'lat':lat0+Nc/KY},'trails':trails_out,'lifts':lifts,'buildings':blds},open(OUT+'world.json','w'))
print('ok')
