import sys,pickle,io,math,os,sqlite3
from paint import *
from grids import *
import shapely
from rasterio import features
from multiprocessing import Pool
LANDG=[(0,'#bfc48d'),(150,'#bcbc80'),(450,'#bbad6f'),(900,'#b7985f'),(1400,'#ae8459'),(1900,'#ad8d70'),(2400,'#dccbb2'),(3200,'#fbf6ea')]
LANDD=[(0,'#e2d3a2'),(150,'#e2cc93'),(450,'#dfb97a'),(900,'#cf9b63'),(1400,'#bd8559'),(1900,'#b58d6e'),(2400,'#dccbb2'),(3200,'#fbf6ea')]
def ss(x,a,b): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def green(lon,lat):
    g=ss(lat,34.2,39.5)*0.9; g=np.maximum(g,0.55*ss(lat,33.8,35.0)*ss(-lon,-12,-6))       # Atlas coast
    g*=1-0.65*np.exp(-(((lon-33.3)/2.6)**2+((lat-38.6)/1.3)**2))                            # Anatolian steppe
    g*=1-0.45*np.exp(-(((lon+3)/3)**2+((lat-39.6)/1.8)**2))                                 # Meseta
    return g
def nile(lon,lat,z): 
    d=ss(z,28,14)*ss(lat,29.0,30.2)*(1-ss(np.abs(lon-31.05),0.25+1.15*ss(lat,30.0,31.3),0.35+1.35*ss(lat,30.0,31.3)))
    return d*(lat<31.7)
def rel2(z,res,sc):
    return 0.62*relief(z,res,1.15*sc)+0.55*relief(nd.gaussian_filter(z,5),res,1.7*sc)+0.35*relief(nd.gaussian_filter(z,18),res,2.6*sc)
def paintland(z,res,lon,lat,sc):
    e=np.maximum(z,0); g=np.maximum(green(lon,lat),nile(lon,lat,z))[...,None]
    c=ramp(e,LANDG)*g+ramp(e,LANDD)*(1-g)
    r=rel2(z,res,sc); sh=np.clip(-r*1.45,0,1)[...,None]; li=np.clip(r*1.5,0,1)[...,None]
    c=c*(1-sh*0.78)+hx('#46303a')*(sh*0.78); c=c*(1-li*0.55)+hx('#fff4d8')*(li*0.55)
    for s,k in ((8,.10),(30,.10)):
        zb=nd.gaussian_filter(z,s); o=np.clip((z-zb)/(8+s*0.6+0.10*np.maximum(zb,0)),-1,1)[...,None]
        c=c*(1-np.clip(-o,0,1)*k)+hx('#54382f')*(np.clip(-o,0,1)*k); c=c+(255-c)*np.clip(o,0,1)*k*.8
    return np.clip(c,0,255)
LANDP=None;TR=None
def init():
    global LANDP,TR
    g=shapely.from_wkb(pickle.load(open('osm/oldland.pkl','rb')))
    g=shapely.transform(g,lambda a:np.c_[(a[:,0]+180)/360,0.5-np.arcsinh(np.tan(np.radians(a[:,1])))/(2*np.pi)]); LANDP=g;TR=shapely.STRtree(g)
def landmask(X0,Y0,w,h,N,pad=0):   # world px
    b=shapely.box(X0/N,Y0/N,(X0+w)/N,(Y0+h)/N); ids=TR.query(b)
    if not len(ids): return np.zeros((h,w),'uint8')
    T=rasterio.transform.Affine(1/N,0,X0/N,0,1/N,Y0/N); return features.rasterize([(LANDP[i],255) for i in ids],out_shape=(h,w),transform=T,fill=0,all_touched=False)
def enc(im,q): 
    b=io.BytesIO(); im.save(b,'WEBP',quality=q,method=4); return b.getvalue()
M=96; B=2048
def job(a):
    kind,fn,g,z,bx,by,q=a; X0,Y0,W,H,_=g; N=512*2**z; res0=2*R/N
    src=np.load(fn,mmap_mode='r')
    x0,y0=bx-M,by-M; w=h=B+2*M
    ys=np.clip(np.arange(y0,y0+h),0,H-1); xs=np.clip(np.arange(x0,x0+w),0,W-1)
    lm=landmask(X0+x0,Y0+y0,w,h,N) 
    if kind=='land' and not lm[M:-M,M:-M].any(): return []
    e=np.asarray(src[ys[0]:ys[-1]+1,xs[0]:xs[-1]+1]); e=e[ys-ys[0]][:,xs-xs[0]]; e=np.nan_to_num(e,nan=0.).astype('float32')
    lat=np.degrees(np.arctan(np.sinh(np.pi*(1-2*(Y0+np.arange(y0,y0+h)+.5)/N))))[:,None].astype('float32'); lon=((X0+np.arange(x0,x0+w)+.5)/N*360-180)[None,:].astype('float32')
    res=res0*math.cos(math.radians(float(lat[h//2,0])))
    if kind=='land':
        c=paintland(e,res,lon,lat,2.1 if z==9 else 1.35); al=nd.gaussian_filter(lm.astype('float32'),0.6)
        im=np.dstack([c,al]).clip(0,255).astype('uint8')[M:-M,M:-M]
    else:
        s=np.minimum(e,-2); s[lm>0]=-4; s=nd.gaussian_filter(s,1.5)
        c=ramp(s,SEA); r=relief(nd.gaussian_filter(s,1.5),res,5)*.7+relief(nd.gaussian_filter(s,8),res,9)*.6
        c=c*(1+np.clip(r,-.4,.4)[...,None]*0.42)
        d=nd.distance_transform_edt(lm==0)*res/1000 if lm.any() else np.full(lm.shape,99.)
        k=(np.exp(-d/2.6)*0.42)[...,None]; c=c*(1-k)+hx('#bfe0cf')*k
        im=c.clip(0,255).astype('uint8')[M:-M,M:-M]
    out=[]; lev=im; zz=z
    while True:
        n=lev.shape[0]//512
        if n<1: break
        k2=2**(z-zz)
        for j in range(n):
            for i in range(n):
                t=lev[j*512:(j+1)*512,i*512:(i+1)*512]
                if kind=='land' and not t[...,3].any(): continue
                out.append((zz,(X0+bx)//512//k2+i,(Y0+by)//512//k2+j,enc(Image.fromarray(t),q)))
        if zz==z-(2 if z==9 or kind=='sea' else 1): break
        l=lev.astype('float32')
        if kind=='land': 
            a4=l[...,3:]; p=np.dstack([l[...,:3]*a4,a4]); p=p.reshape(p.shape[0]//2,2,-1,2,4).mean((1,3)); lev=np.dstack([p[...,:3]/np.maximum(p[...,3:],1e-3),p[...,3:]]).clip(0,255).astype('uint8')
        else: lev=l.reshape(l.shape[0]//2,2,-1,2,3).mean((1,3)).astype('uint8')
        zz-=1
    return out
def run(kind,fn,g,z,db,q,win=None,zout=None):
    X0,Y0,W,H,_=g; jobs=[(kind,fn,g,z,bx,by,q) for by in range(0,H,B) for bx in range(0,W,B) if win is None or (win[0]<=bx<win[2] and win[1]<=by<win[3])]
    if os.environ.get('PATCH'):
        S=shapely.transform(shapely.from_wkb(pickle.load(open('osm/ancientsea.pkl','rb'))+pickle.load(open('osm/ancientsea_old.pkl','rb'))),lambda a:np.c_[(a[:,0]+180)/360,0.5-np.arcsinh(np.tan(np.radians(a[:,1])))/(2*np.pi)]); N=512*2**z
        jobs=[j for j in jobs if any(shapely.box((X0+j[4])/N,(Y0+j[5])/N,(X0+j[4]+B)/N,(Y0+j[5]+B)/N).intersects(s) for s in S)]; print('patch',len(jobs))
    c=sqlite3.connect(db); c.execute('create table if not exists t(z int,x int,y int,d blob,primary key(z,x,y))')
    if os.environ.get('PATCH'):
        for j in jobs: c.execute('delete from t where z=? and x>=? and x<? and y>=? and y<?',(z,(X0+j[4])//512,(X0+j[4]+B)//512,(Y0+j[5])//512,(Y0+j[5]+B)//512))
    with Pool(4,initializer=init) as p:
        for n,r in enumerate(p.imap_unordered(job,jobs)): c.executemany('insert or replace into t values(?,?,?,?)',r); c.commit()
    print(kind,z,len(jobs),c.execute('select count(*),sum(length(d)) from t').fetchone())
if __name__=='__main__':
    w=grid(-6.9,29.6,37.8,46.9,9); what=sys.argv[1]
    if what=='sea': run('sea','out/sea9.npy',w,9,'out/sea.db',88)
    if what=='wide': run('land','out/dem9.npy',w,9,'out/wide.db',84)
    if what.startswith('fine:'):
        k=what[5:]; G=pickle.load(open('out/fine.pkl','rb')); run('land',f'out/fine_{k}.npy',G[k],11,'out/fine.db',82)
