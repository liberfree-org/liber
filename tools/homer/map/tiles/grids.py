# web-mercator master grids: wide (z9@512 = 2^18 px world) and fine boxes at z11@512 (2^20 px)
import rasterio, numpy as np, glob, sys, math
from rasterio.vrt import WarpedVRT
from rasterio.merge import merge
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_origin
R=6378137*math.pi
def px(lon,lat,n):
    x=(lon+180)/360*n; s=math.sin(math.radians(lat)); y=(0.5-math.log((1+s)/(1-s))/(4*math.pi))*n; return x,y
def grid(w,s,e,n,z):   # z = zoom of 512 px tiles; snapped to tiles
    N=512*2**z; x0,y0=px(w,n,N); x1,y1=px(e,s,N)
    x0,y0=int(x0//512)*512,int(y0//512)*512; x1,y1=int(-(-x1//512))*512,int(-(-y1//512))*512
    r=2*R/N; return (x0,y0,x1-x0,y1-y0,from_origin(-R+x0*r,R-y0*r,r,r))
def warp(files,g,out,rs,fill=0):
    from multiprocessing import Pool
    x0,y0,w,h,t=g
    a=np.lib.format.open_memmap(out,mode='w+',dtype='float32',shape=(h,w)); a[:]=np.nan
    del a
    with Pool(4) as p: p.starmap(one,[(f,g,out,rs) for f in files])
def one(f,g,out,rs):
    x0,y0,w,h,t=g; a=np.lib.format.open_memmap(out,mode='r+')
    with rasterio.open(f) as s:
        from rasterio.warp import transform_bounds
        b=transform_bounds(s.crs,'EPSG:3857',*s.bounds); r=t.a
        c0=max(0,int((b[0]-t.c)/r)-2); c1=min(w,int((b[2]-t.c)/r)+3); r0=max(0,int((t.f-b[3])/r)-2); r1=min(h,int((t.f-b[1])/r)+3)
        if c1<=c0 or r1<=r0: return
        d=np.full((r1-r0,c1-c0),np.nan,'float32')
        reproject(rasterio.band(s,1),d,dst_transform=from_origin(t.c+c0*r,t.f-r0*r,r,r),dst_crs='EPSG:3857',resampling=rs,dst_nodata=np.nan,num_threads=1)
        m=a[r0:r1,c0:c1]; k=np.isnan(m)&~np.isnan(d); m[k]=d[k]
