# Build the 3D Cranmore game's data: height grid (USGS 3DEP), trees (crowns read off the satellite imagery inside
# the forest that OpenStreetMap's trails leave), a ground texture, trails, lifts and buildings.
import numpy as np, json, math, struct
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
import os
# inputs in source/ (see source/README.md; the imagery is fetched by source/fetch-sources.sh), outputs in data/
HERE=os.path.dirname(os.path.abspath(__file__)); S=HERE+'/source/'; OUT=HERE+'/data/'
T=json.load(open(S+'trails-traced.json')); lon0,lat0,KX,KY=T['lon0'],T['lat0'],T['KX'],T['KY']
# the stretch of Easy Street OpenStreetMap leaves out: the summit road from the top of its first part round to the
# start of its second, traced off the imagery (it shows as a wide graded road curving east then south)
T['trails'].append({'n':'Easy Street','d':'easy','g':False,'lines':[[((lo-lon0)*KX,(la-lat0)*KY) for lo,la in [(-71.090426,44.057558),(-71.090105,44.057577),(-71.089729,44.0575),(-71.089354,44.057346),(-71.088978,44.057153),(-71.088603,44.056922),(-71.088334,44.056748),(-71.088173,44.056652)]]]})
# trail review (reviewed on the aerial photo): Easy Street runs on past the foot of Gibson Chutes all the way down to
# Beginner's Luck; OpenStreetMap labels that lower run Gibson and Lower Gibson
for t in T['trails']:
    if t['n'] in ('Gibson','Lower Gibson'): t['n']='Easy Street'
# trail review, round 2. North Slope and Morton's 60 share one wide slope: Morton's 60, the terrain park, down its
# left (south) side, and North Slope the rest of it, so North Slope moves in off the north tree line where they run
# side by side. Tschol's Terrain Garden hugs the left (south-west) side of the wide lower trail, and Lower Beginner's
# Luck keeps the right. Red Pine Glades weaves through the trees to the right (north) of where OSM draws it.
import math as _m
def _blend(lines, f):
    return [[f(E,N) for E,N in L] for L in lines]
def _ramp(v, a, b):   # 0 outside [a-20, b+20], 1 inside [a, b]
    return max(0.0, min(1.0, (v-(a-20))/20, ((b+20)-v)/20))
for t in T['trails']:
    if t['n']=="Morton's 60":
        t['lines']=_blend(t['lines'], lambda E,N: (E, 2683.0))
    elif t['n']=='North Slope':
        t['lines']=_blend(t['lines'], lambda E,N: (E, N+(2716.0-N)*_ramp(E,1460,1825)))
    elif t['n'] in ("Tschol's Terrain Garden","Lower Beginner's Luck"):
        ux,uy=-0.823,0.567; lx,ly=-uy,ux   # downhill unit vector (to the north-west), and its left (south-west)
        off=8.0   # + to the left
        if t['n'].startswith('Tschol'):
            t['lines']=_blend(t['lines'], lambda E,N: (E+lx*off, N+ly*off))
        else:   # only along the stretch it shares with the park
            t['lines']=_blend(t['lines'], lambda E,N: (E-lx*7.0*_ramp(E,1400,1575), N-ly*7.0*_ramp(E,1400,1575)))
    elif t['n']=='Red Pine Glades':
        t['lines']=[[(2602.7,2733.8),(2586,2724),(2568,2716),(2550,2712),(2532,2719),(2514,2713),(2496,2706),(2478,2712),(2460,2703),(2442,2694),(2428,2684),(2416,2672),(2413.4,2661.9)]]
dem=np.array(Image.open(S+'dl/dem2.tif')).astype(float); Hd,Wd=dem.shape
# region (lon, lat) and grid
LW,LE,LS,LN=-71.122,-71.070,44.045,44.067
E0,E1=(LW-lon0)*KX,(LE-lon0)*KX; N0,N1=(LS-lat0)*KY,(LN-lat0)*KY
G=4.0; NX=int((E1-E0)/G)+1; NZ=int((N1-N0)/G)+1
Ec,Nc=(E0+E1)/2,(N0+N1)/2
def demEN(E,N):  # dem2 (GeoTIFF, 4e-5 degree pixels, origin -71.125 E, 44.0785 N) covers lat 44.0265..44.0785
    c=(E/KX)/4e-5-0.5; r=(44.0785-(lat0+N/KY))/4e-5-0.5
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
PYL={e['id']:e['tags'].get('aerialway') for e in json.load(open(S+'osm/pylons.json'))['elements']}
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
        # the towers where they stand (OpenStreetMap's aerialway=pylon nodes on the line), bottom to top
        tw=[EN(p) for nid,p in zip(e['nodes'],e['geometry']) if PYL.get(nid)=='pylon']
        if hs[0]>hs[-1]: tw=tw[::-1]
        lifts.append({'n':nm,'k':t['aerialway'],'p':[[round(X(a),1),round(Z(b),1)] for a,b in (pts[0],pts[-1])],'towers':[[round(X(a),1),round(Z(b),1)] for a,b in tw]})
blds=[]; _park=Image.new('L',(RW,RH),0); _dp=ImageDraw.Draw(_park)
for e in ext:
    t=e['tags']; P=[px(*EN(p)) for p in e['geometry']]
    if len(P)>2 and ('building' in t or t.get('amenity')=='parking'): dr.polygon(P,fill=255)
    if len(P)>2 and t.get('amenity')=='parking': _dp.polygon(P,fill=255)
    if 'building' in t:
        xs=[X(EN(p)[0]) for p in e['geometry']]; zs=[Z(EN(p)[1]) for p in e['geometry']]
        blds.append({'n':t.get('name',''),'p':[[round(a,1),round(b,1)] for a,b in zip(xs,zs)]})
# the roads (OpenStreetMap): ploughed, so grey, and clear of trees; the access roads and car parks round the base
_RW={'trunk':11,'primary':10,'secondary':9,'tertiary':8,'unclassified':7,'residential':7,'service':5}
try: _roads=json.load(open(S+'osm/roads.json'))['elements']
except Exception: _roads=[]
for e in _roads:
    w=_RW.get(e.get('tags',{}).get('highway'))
    if not w or 'geometry' not in e or e['tags'].get('service') in ('driveway',): continue
    P=[px(*EN(p)) for p in e['geometry']]
    if len(P)>1: dr.line(P,fill=255,width=w,joint='curve'); _dp.line(P,fill=255,width=max(3,w-2),joint='curve')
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
            if j==i: continue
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
    return (xt-39641)*256,(yt-47626)*256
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
# ---- trees: crowns off the z17 imagery (origin z17 tile 39641, 47626; 256 px tiles)
sat=np.array(Image.open(S+'z17/sat17.jpg').convert('RGB')).astype(float)
z=17; n2=2**z
def lonlat_px(lon,lat):
    xt=(lon+180)/360*n2; yt=(1-np.log(np.tan(np.radians(lat))+1/np.cos(np.radians(lat)))/math.pi)/2*n2
    return (xt-39641)*256,(yt-47626)*256
lum=sat.mean(2)
rng=np.random.default_rng(7)
# 1. crowns: every crown top is a local peak of brightness in the z17 imagery (0.86 m a pixel; a crown spans 7-14
#    pixels), kept only inside the forest
ls=nd.gaussian_filter(lum,1.6)
pk=(ls>=nd.maximum_filter(ls,size=5)-1e-6)&(ls>nd.gaussian_filter(ls,5)+0.5)
py,pxx=np.nonzero(pk)
# 2. conifer or hardwood: in leaf-on imagery a conifer crown is darker than the canopy round it, and bluer, less
#    yellow-green; scored against the neighbourhood so tiles of different brightness agree
loc=nd.gaussian_filter(lum,40); rel=nd.gaussian_filter(lum,2.5)-loc
r_,g_,b_=[nd.gaussian_filter(sat[...,k],2.5) for k in range(3)]; Lm=(r_+g_+b_)/3+1
zf=lambda a:(a-np.median(a))/a.std()
cscore=-zf(rel[py,pxx])+0.6*zf((b_/Lm)[py,pxx])-0.4*zf(((g_-r_)/Lm)[py,pxx])
isCon=cscore>np.percentile(cscore,72)
def px2EN(sx,sy):
    xt=39641+sx/256; yt=47626+sy/256
    lon=xt/n2*360-180; lat=np.degrees(np.arctan(np.sinh(np.pi*(1-2*yt/n2))))
    return (lon-lon0)*KX,(lat-lat0)*KY
EE,NN=px2EN(pxx+rng.uniform(-0.4,0.4,len(pxx)),py+rng.uniform(-0.4,0.4,len(py)))
CON=isCon.astype(int); UNDER=np.zeros(len(EE),bool)
# 3. the understory: smaller trees between the crowns (a real stand has two or three stems under each crown you
#    can see from above), taking the nearest crown's type
ue=E0+rng.uniform(0,E1-E0,260000); un=N0+rng.uniform(0,N1-N0,260000)
from scipy.spatial import cKDTree
kd=cKDTree(np.stack([EE,NN],1)); dd,ii=kd.query(np.stack([ue,un],1))
ok=(dd>2.2)&(dd<9)
ue,un,ii=ue[ok],un[ok],ii[ok]
EE=np.concatenate([EE,ue]); NN=np.concatenate([NN,un]); CON=np.concatenate([CON,CON[ii]]); UNDER=np.concatenate([UNDER,np.ones(len(ue),bool)])
# outside the imagery: a plain jittered grid, a quarter conifers
gx=np.arange(E0+2,E1-2,4.6); gy=np.arange(N0+2,N1-2,4.6); GE,GN=np.meshgrid(gx,gy); GE=GE.ravel()+rng.uniform(-1.3,1.3,GE.size); GN=GN.ravel()+rng.uniform(-1.3,1.3,GN.size)
sxg,syg=lonlat_px(lon0+GE/KX,lat0+GN/KY); outside=~((sxg>=0)&(syg>=0)&(sxg<sat.shape[1])&(syg<sat.shape[0]))
EE=np.concatenate([EE,GE[outside]]); NN=np.concatenate([NN,GN[outside]]); CON=np.concatenate([CON,(rng.random(outside.sum())<0.25).astype(int)]); UNDER=np.concatenate([UNDER,np.zeros(outside.sum(),bool)])
# not on trails, lifts, buildings or open ground; thinned in the glades
inR=(EE>E0+1)&(EE<E1-1)&(NN>N0+1)&(NN<N1-1)
c=((EE-E0)/R).astype(int).clip(0,RW-1); r=((N1-NN)/R).astype(int).clip(0,RH-1)
keep=inR&~openA[r,c]
gl=gladeA[r,c]; keep&=~(gl&(rng.random(len(EE))<0.72))
EE,NN,CON,UNDER=EE[keep],NN[keep],CON[keep],UNDER[keep]
# 3b. forest the photo couldn't read (bright, even ground near the summit where few crowns stand out): any 6 m
#     patch of forest ground with no tree gets a few, so the woods don't stop short of the top
_C=6.0; _nx=int((E1-E0)/_C)+1; _nz=int((N1-N0)/_C)+1
_occ=np.zeros((_nz,_nx),bool); _occ[((NN-N0)/_C).astype(int).clip(0,_nz-1),((EE-E0)/_C).astype(int).clip(0,_nx-1)]=True
_jz,_jx=np.nonzero(~_occ)
_fe=np.repeat(E0+(_jx+0.5)*_C,2)+rng.uniform(-2.8,2.8,len(_jx)*2); _fn=np.repeat(N0+(_jz+0.5)*_C,2)+rng.uniform(-2.8,2.8,len(_jz)*2)
_in=(_fe>E0+1)&(_fe<E1-1)&(_fn>N0+1)&(_fn<N1-1)
_c=((_fe-E0)/R).astype(int).clip(0,RW-1); _r=((N1-_fn)/R).astype(int).clip(0,RH-1)
# only well inside the forest: 8 m clear of any open ground, so trail edges keep their shape
_openW=nd.binary_dilation(openA,iterations=8)
_k=_in&~_openW[_r,_c]&~(gladeA[_r,_c]&(rng.random(len(_fe))<0.72))
_fe,_fn=_fe[_k],_fn[_k]
print('forest filled where the photo showed no crowns:',len(_fe))
EE=np.concatenate([EE,_fe]); NN=np.concatenate([NN,_fn]); CON=np.concatenate([CON,(rng.random(len(_fe))<0.5).astype(int)]); UNDER=np.concatenate([UNDER,np.zeros(len(_fe),bool)])
# 4. species, as these hills grow them (northern hardwood forest of the White Mountains' foothills): sugar and red
#    maple with red oak on the warm lower slopes, beech (its dead leaves hang on, tan, all winter) and yellow and
#    paper birch up high; white pine over the low woods, hemlock in the cool north- and east-facing hollows, red pine
#    on the dry south-facing ledges, red spruce and balsam fir taking over on the ridge
Hs=demEN(EE,NN); elev=Hs  # metres above sea level
gy_,gx_=np.gradient(H,G)  # grid rows run south: north-facing where height rises to the south
hi=((N1-NN)/G).astype(int).clip(0,NZ-1); hj=((EE-E0)/G).astype(int).clip(0,NX-1)
north=np.clip(gy_[hi,hj]*4,-1,1); east=np.clip(-gx_[hi,hj]*4,-1,1); steep=np.hypot(gy_[hi,hj],gx_[hi,hj])
u=rng.random(len(EE)); kind=np.zeros(len(EE),np.uint8)
# codes: 0 maple/oak, 1 spruce/fir, 2 white pine, 3 hemlock, 4 birch, 5 beech, 6 red pine
high=elev>440; cool=(north+0.5*east)>0.25; warm=~cool&(north<-0.15)
con=CON==1
def pick(mask,opts):
    acc=np.zeros(len(EE)); lo=np.zeros(len(EE))
    for k,p in opts:
        m=mask&(u>=lo)&(u<lo+p); kind[m]=k; lo=lo+p
pick(con&high,[(1,0.7),(3,0.15),(2,0.15)])
pick(con&~high&cool,[(3,0.55),(2,0.3),(1,0.15)])
pick(con&~high&warm&(steep>0.35),[(6,0.45),(2,0.4),(3,0.15)])
pick(con&~high&~cool&~(warm&(steep>0.35)),[(2,0.6),(3,0.25),(6,0.15)])
pick(~con&(elev>400),[(4,0.35),(5,0.25),(0,0.4)])
pick(~con&(elev<=400),[(0,0.55),(5,0.3),(4,0.15)])
HR={0:(16,24),1:(12,20),2:(21,30),3:(15,23),4:(12,19),5:(14,20),6:(16,23)}
CR={0:0.27,1:0.17,2:0.27,3:0.22,4:0.22,5:0.28,6:0.2}
h=np.array([rng.uniform(*HR[k]) for k in kind])
h[UNDER]*=rng.uniform(0.45,0.7,UNDER.sum())
top=Hs>Hs.max()-35; h[top]*=0.7
crown=np.array([CR[k] for k in kind])*h*rng.uniform(0.85,1.15,len(EE))
names=['maple/oak','spruce/fir','white pine','hemlock','birch','beech','red pine']
print('trees',len(EE),'crowns seen',int((~UNDER).sum()),'shares',{names[k]:round(float((kind==k).mean()),3) for k in range(7)})
# packed: count (uint32), x and z in decimetres (int16 pairs), height in dm, crown in half-dm... (uint8 each), kind (uint8)
n=len(EE)
with open(OUT+'trees.bin','wb') as f:
    f.write(struct.pack('<I',n))
    f.write(np.stack([np.round(X(EE)*10),np.round(Z(NN)*10)],1).astype('<i2').tobytes())
    f.write(np.round(h*10).clip(0,255).astype(np.uint8).tobytes())
    f.write(np.round(crown*20).clip(0,255).astype(np.uint8).tobytes())
    f.write(kind.astype(np.uint8).tobytes())
# ---- ground texture: 2048 wide; trails groomed white, forest floor snow with shade under trees
TW=3072; TH=int(TW*RH/RW)
om=np.array(openm.resize((TW,TH),Image.BILINEAR)).astype(float)/255
gm=np.array(glade.resize((TW,TH),Image.BILINEAR)).astype(float)/255
noise=nd.gaussian_filter(rng.random((TH,TW)),1.2)
forest=np.clip(1-om,0,1)
col=np.zeros((TH,TW,3))
snow=np.array([246,248,252.]); floor=np.array([200,190,206.])
col=snow*om[...,None]+floor*(1-om[...,None])
col-= (noise[...,None]-0.5)*40*(1-om[...,None])
col=col*(1-0.04*gm[...,None])
# the car parks: ploughed, grey asphalt under a dusting of snow
pk=np.array(_park.resize((TW,TH),Image.BILINEAR)).astype(float)/255; pk=nd.gaussian_filter(pk,0.6)
col=col*(1-pk[...,None])+(np.array([150,154,160.])-(noise[...,None]-0.5)*30)*pk[...,None]
Image.fromarray(col.clip(0,255).astype(np.uint8)).save(OUT+'ground.webp',quality=82)
# open mask at 2 m for the game (trees off, trail lookup) is the trail list itself
_prev=json.load(open(OUT+'world.json')) if __import__('os').path.exists(OUT+'world.json') else {}
json.dump({**({'far':_prev['far']} if 'far' in _prev else {}),'grid':{'nx':NX,'nz':NZ,'cell':G,'hmin':round(hmin,2),'scale':0.05},'size':[round(E1-E0,1),round(N1-N0,1)],
  'center':{'lon':lon0+Ec/KX,'lat':lat0+Nc/KY},'trails':trails_out,'lifts':lifts,'buildings':blds},open(OUT+'world.json','w'))
print('ok')
