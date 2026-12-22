import json,pickle,shapely,numpy as np,collections,rasterio
from shapely.geometry import shape,mapping,Point,box
from rasterio import features; from rasterio.merge import merge; from scipy import ndimage as nd; import glob
def W(fn,rows):
    with open(fn,'w') as f:
        for g,p in rows:
            if g is None or g.is_empty: continue
            f.write(json.dumps({'type':'Feature','properties':p,'geometry':mapping(g)})+'\n')
FB=box(19,34.6,31,41.8)
land=shapely.from_wkb(pickle.load(open('osm/land.wkb.pkl','rb'))); old=shapely.from_wkb(pickle.load(open('osm/oldland.pkl','rb')))
seas=shapely.from_wkb(pickle.load(open('osm/ancientsea.pkl','rb'))); S=shapely.union_all(seas)
W('out/land.ndjson',((g,{}) for g in old))
# coast: outlines without the straight joins between the split land polygons
def coast(polys):
    lines=shapely.boundary(polys); t=shapely.STRtree(polys); out=[]
    for i,l in enumerate(lines):
        nb=[j for j in t.query(polys[i],predicate='intersects') if j!=i]
        if nb: l=shapely.difference(l,shapely.union_all(shapely.buffer(polys[nb],4e-5)))
        if not l.is_empty: out.append(l)
    return out
old=np.array([p for g in old for p in (g.geoms if hasattr(g,'geoms') else [g]) if p.geom_type=='Polygon'],dtype=object)
W('out/coast.ndjson',((g,{}) for g in coast(old)))
t=shapely.STRtree(land); near=land[t.query(S,predicate='intersects')]
W('out/shore_now.ndjson',((shapely.intersection(l,S.buffer(-0.0004)),{}) for l in coast(near)))
# lakes
P=[(37.61,35.96),(35.48,31.54),(33.29,38.86),(32.14,31.28),(31.48,37.78),(30.82,31.48),(30.62,29.47),(30.89,38.06),(29.53,40.44),(21.04,40.89),(20.72,41.04),(19.29,42.2),(17.85,46.88),(10.69,45.66),(9.26,45.99),(8.63,45.95),(6.84,46.9),(6.39,46.36),(31.17,38.65),(30.81,38.2),(30.16,37.72),(30.24,40.72),(29.97,37.57),(29.88,37.83),(29.68,37.55),(28.65,36.91),(28.63,40.17),(28.01,38.62),(27.97,40.19),(25.11,41.05),(23.55,40.66),(23.35,38.46),(23.24,38.41),(23.15,40.68),(22.75,41.21),(21.79,40.76),(21.57,38.56),(21.57,40.59),(21.3,40.52),(21.1,40.75),(20.89,39.66),(21.48,38.55),(22.83,39.49),(35.59,32.82),(29.65,45.68),(28.96,44.87),(28.62,45.51),(12.1,43.14),(11.93,42.6),(12.23,42.12),(5.07,43.48),(9.09,33.92),(8.36,33.72),(7.8,34.09),(6.31,34.24),(10.41,35.51),(4.63,35.43),(12.37,42.33)]
seasonal=[(8.36,33.72),(9.09,33.92),(7.8,34.09),(6.31,34.24),(10.41,35.51),(4.63,35.43),(33.29,38.86),(37.61,35.96)]
L={9:[],11:[]};R={9:[],11:[]}
for z in (9,11):
    for l in open(f'osm/w{z}.ndjson'):
        f=json.loads(l);p=f['properties'];g=shape(f['geometry'])
        if z==9 and FB.contains(g): continue
        if 'Polygon' in g.geom_type and p['kind'] in('water','lake') and p.get('detail') in ('lake',None,'basin'): L[z].append(shapely.make_valid(g).buffer(1e-5))
        if 'Line' in g.geom_type and p['kind']=='river': R[z].append((g,p.get('en') or p.get('name') or '',p.get('name') or ''))
u=shapely.union_all(L[9]+L[11]); parts=np.array(u.geoms); tt=shapely.STRtree(parts); keep={}
for q in P:
    ids=tt.query(Point(q).buffer(.02),predicate='intersects')
    if not len(ids): print('no lake at',q); continue
    i=max(ids,key=lambda k:parts[k].area); keep[i]=q in seasonal
lakes=[(parts[i],{'s':int(s)}) for i,s in keep.items()]
def basin(w,s,e,n,h,seed):
    fs=[f for f in glob.glob('dem/30/*.tif') if (lambda b:b.left<e and b.right>w and b.bottom<n and b.top>s)(rasterio.open(f).bounds)]
    a,_=merge([rasterio.open(f) for f in fs],bounds=(w,s,e,n)); a=nd.gaussian_filter(nd.median_filter(a[0],7),3); T=rasterio.transform.from_bounds(w,s,e,n,a.shape[1],a.shape[0])
    m=nd.binary_opening(a<h,iterations=4); lab,_=nd.label(m); r,c=rasterio.transform.rowcol(T,*seed); k=lab[r,c]; print('basin',seed,a[r,c],k)
    if not k: return None
    m=nd.gaussian_filter(nd.binary_fill_holes(lab==k).astype('float32'),4)>.5
    g=shapely.union_all([shape(q) for q,v in features.shapes(m.astype('uint8'),mask=m,transform=T) if v]).simplify(.0004); g=g.buffer(.002).buffer(-.002); print(g.area*111*87,'km2'); return g
for a in [(22.90,38.36,23.24,38.56,96.0,(23.08,38.46)),(22.62,39.36,22.98,39.66,47.5,(22.80,39.50))]:
    g=basin(*a)
    if g is not None: lakes.append((g,{'s':1}))
W('out/lakes.ndjson',lakes); LK=shapely.union_all([g for g,_ in lakes])
json.dump([],open('out/x.json','w'))
H={'Karamenderes River':'Scamander','Dümrek':'Simoïs','Αξιός':'Axius','Axios':'Axius','Вардар':'Axius','Acheloos':'Achelous','Alfeios':'Alpheus','Eurotas':'Eurotas','Pinios':'Peneus','Büyük Menderes':'Maeander','Gediz River':'Hermus','Struma':'Strymon','Maritsa/Evros/Meriç':'Hebrus','Maritsa':'Hebrus','Sakarya River':'Sangarius','Biga Çayı':'Granicus','Aesepus River':'Aesepus','Spercheios':'Spercheus','Sperchios':'Spercheus','Cephissus':'Cephisus','Enipeas':'Enipeus','Acheron':'Acheron','Küçük Menderes':'Caÿster','Eşen River':'Xanthus','Titarisios':'Titaresius','Pamisos':'Pamisus','Ίναχος':'Inachus','Asopos':'Asopus','Ασωπός':'Asopus','Ladonas':'Ladon','Evinos':'Evenus','Nile':'Aegyptus (Nile)','Damietta':'Aegyptus','Rosetta':'Aegyptus','Halys':'Halys','Kızılırmak River':'Halys','Kızılırmak':'Halys'}
by=collections.defaultdict(list)
for z in (9,11):
    for g,en,nm in R[z]: by[(en or nm)].append(g)
rows=[];OL=shapely.STRtree(old); nm=[]
SB=S.buffer(0.0003)
for k,gs in by.items():
    m=shapely.line_merge(shapely.union_all(gs)); 
    for g in (m.geoms if hasattr(m,'geoms') else [m]):
        if g.intersects(SB): g=g.difference(SB)
        if g.intersects(LK): g=g.difference(LK)
        L_=shapely.length(m)*95
        rows.append((g,{'r':(3 if k in H else 2 if (k and L_>140) else 1 if k and L_>45 else 0),**({'h':H[k]} if k in H else {})}))
    if k: nm.append((round(shapely.length(m)*95),k))
print(sorted(nm,reverse=True)[:60]); print({v for v in H.values()}-{H[k] for k in by if k in H})
W('out/rivers.ndjson',rows)
