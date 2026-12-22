# Bronze Age coast: modern OSM land minus the delta plains that have silted up since (approximate, after published coring studies)
import pickle,shapely,numpy as np,rasterio,glob,json
from rasterio.merge import merge; from rasterio import features; from scipy import ndimage as nd
from shapely import Polygon,Point
A={
 'troy':  (8.5,[(26.170,40.012),(26.183,39.985),(26.196,39.966),(26.215,39.957),(26.236,39.9635),(26.248,39.968),(26.262,39.980),(26.258,40.008),(26.215,40.022)]),
 'latmus':(7.5,[(27.10,37.47),(27.24,37.56),(27.20,37.70),(27.33,37.74),(27.47,37.76),(27.52,37.68),(27.56,37.52),(27.50,37.44),(27.36,37.46),(27.27,37.44)]),
 'ephesus':(7.0,[(27.22,37.93),(27.25,38.02),(27.36,38.02),(27.42,37.985),(27.375,37.935),(27.33,37.93)]),
 'therma':(8.5,[(22.55,40.35),(22.38,40.60),(22.27,40.75),(22.42,40.83),(22.72,40.80),(22.88,40.66),(22.80,40.45),(22.68,40.32)]),
 'malis': (7.0,[(22.66,38.82),(22.52,38.80),(22.435,38.845),(22.45,38.89),(22.60,38.905),(22.72,38.885),(22.70,38.84)]),
 'achelous':(4.5,[(21.00,38.33),(21.05,38.47),(21.14,38.47),(21.21,38.42),(21.255,38.37),(21.29,38.32),(21.15,38.26)]),
 'argolis':(4.0,[(22.70,37.56),(22.725,37.592),(22.79,37.594),(22.82,37.56)]),
 'helos': (6.0,[(22.62,36.77),(22.66,36.86),(22.74,36.88),(22.82,36.83),(22.82,36.76)]),
 'pamisos':(4.0,[(21.95,37.00),(21.97,37.055),(22.06,37.055),(22.10,37.00)]),
 'hermus':(5.0,[(26.76,38.50),(26.80,38.68),(26.93,38.68),(27.03,38.56),(27.02,38.44),(26.86,38.42)]),
 'caicus':(4.5,[(26.90,38.90),(26.95,38.98),(27.03,38.98),(27.03,38.90)]),
 'ambracia':(1.8,[(20.80,39.00),(20.85,39.09),(21.05,39.10),(21.09,39.02),(20.95,38.98)]),
}
land=shapely.from_wkb(pickle.load(open('osm/land.wkb.pkl','rb'))); tree=shapely.STRtree(land)
seas=[]
def natural(poly,seed):   # no ruler-straight shores: round the corners, then let the line wander a little
    a=np.array(poly); 
    for _ in range(3): b=np.roll(a,-1,0); a=np.stack([.75*a+.25*b,.25*a+.75*b],1).reshape(-1,2)
    P=Polygon(a); L=P.exterior.length; n=int(L/.0006); q=np.array([P.exterior.interpolate(i/n,normalized=True).coords[0] for i in range(n)]); r=np.random.default_rng(seed)
    w=sum(np.real(np.fft.ifft(np.fft.fft(r.normal(size=n))*np.exp(-(np.fft.fftfreq(n)*n*s/L*2.2)**2)))*np.sqrt(n*s/L)/18*s for s in (.05,.02,.008))
    t=np.roll(q,-1,0)-np.roll(q,1,0); t/=np.hypot(*t.T)[:,None]; return Polygon(np.c_[q[:,0]-t[:,1]*w,q[:,1]+t[:,0]*w]).buffer(0)
for k,(h,poly) in A.items():
    P=natural(poly,len(k)); w,s,e,n=P.bounds; w-=.03;s-=.03;e+=.03;n+=.03
    fs=[f for f in glob.glob('dem/30/*.tif') if (lambda b:b.left<e and b.right>w and b.bottom<n and b.top>s)(rasterio.open(f).bounds)]
    a,t=merge([rasterio.open(f) for f in fs],bounds=(w,s,e,n)); a=a[0]
    a=nd.gaussian_filter(nd.median_filter(a,5),1.6)
    a=nd.zoom(a,3,order=1); T=rasterio.transform.from_bounds(w,s,e,n,a.shape[1],a.shape[0])
    
    soft=nd.gaussian_filter(features.rasterize([(P,1)],out_shape=a.shape,transform=T,fill=0).astype('float32'),18)
    idx=[i for i in tree.query(P)]; lm=features.rasterize([(land[i],1) for i in idx],out_shape=a.shape,transform=T,fill=0)
    m=(a+ (1-soft)*2*h*1.0 < h+0.0)|(lm==0); m=nd.binary_opening(m,iterations=5); 
    lab,c=nd.label(m); keep=np.unique(lab[(lm==0)&(lab>0)]); m=np.isin(lab,keep)
    hole,_=nd.label(~m); cnt=np.bincount(hole.ravel()); m|=(cnt[hole]<900)&(hole>0)   # drop specks of land
    m=nd.gaussian_filter(m.astype('float32'),5)>0.5; m&=(soft>0.02)
    g=[shapely.geometry.shape(q) for q,v in features.shapes(m.astype('uint8'),mask=m,transform=T) if v==1]
    g=shapely.union_all(g).simplify(0.00025); 
    g=g.buffer(.0009,join_style='round').buffer(-.0009,join_style='round'); seas.append(g)
    new=shapely.area(shapely.intersection(g,shapely.union_all([land[i] for i in idx])))*111*111*.78
    print(k,round(new,1),'km2 of new sea')
hepta=Polygon([(29.8875,31.2045),(29.8955,31.2005),(29.8925,31.1955),(29.8800,31.2005)])
seas.append(hepta)
pickle.dump([shapely.to_wkb(x) for x in seas],open('osm/ancientsea.pkl','wb'))
S=shapely.union_all(seas); hit=set(tree.query(S,predicate='intersects').tolist())
out=[]
for i,g in enumerate(land):
    if i in hit: g=shapely.difference(g,S)
    if not g.is_empty: out.append(g)
def suez(land):   # the canal is part of the sea in OpenStreetMap: close it
    b=shapely.box(32.2,29.9,32.7,31.3); t=shapely.STRtree(land); U=shapely.union_all(shapely.intersection(land[t.query(b)],b))
    f=shapely.intersection(U.buffer(.004).buffer(-.004),b.buffer(-.005)); return shapely.difference(f,U)
out=np.array(out,dtype=object); out=list(out)+[p for p in shapely.get_parts(suez(out)) if p.area>1e-8]
def nopier(b):
    g=shapely.from_wkb(b)
    if shapely.area(g)<4e-6: return b
    q=shapely.intersection(g.buffer(-.00026,quad_segs=2).buffer(.0003,quad_segs=2),g); lost=shapely.difference(g,q)
    keep=[p for p in (q.geoms if hasattr(q,'geoms') else [q]) if p.geom_type=='Polygon']+[p for p in (lost.geoms if hasattr(lost,'geoms') else [lost]) if p.geom_type=='Polygon' and p.area<4e-7]
    return shapely.to_wkb(shapely.union_all(keep)) if keep else b
from multiprocessing import Pool
w=[shapely.to_wkb(x) for x in out]
with Pool(4) as p: w=p.map(nopier,w,chunksize=200)
pickle.dump(w,open('osm/oldland.new','wb')); import os; os.replace('osm/oldland.new','osm/oldland.pkl'); print(len(w))
