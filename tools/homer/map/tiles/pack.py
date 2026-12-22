import sys,sqlite3,struct
from pmtiles.writer import Writer; from pmtiles.tile import zxy_to_tileid,TileType,Compression
db,out,name,attr=sys.argv[1:5]
import io;import numpy as np;from PIL import Image
c=sqlite3.connect(db); top=c.execute('select max(z) from t').fetchone()[0]; c.execute('delete from t where z<?',(top,)); lo=top; end=10 if top>9 else 0
while lo>end:
    P={(x//2,y//2) for x,y in c.execute('select x,y from t where z=?',(lo,))}
    for x,y in P:
        can=np.zeros((1024,1024,4),'float32')
        for i in (0,1):
            for j in (0,1):
                r=c.execute('select d from t where z=? and x=? and y=?',(lo,2*x+i,2*y+j)).fetchone()
                if r: can[j*512:j*512+512,i*512:i*512+512]=np.asarray(Image.open(io.BytesIO(r[0])).convert('RGBA'))
        can[...,:3]*=can[...,3:]/255; m=can.reshape(512,2,512,2,4).mean((1,3)); m[...,:3]/=np.maximum(m[...,3:]/255,1e-3); b=io.BytesIO(); Image.fromarray(m.clip(0,255).astype('uint8')).save(b,'WEBP',quality=90); c.execute('insert or replace into t values(?,?,?,?)',(lo-1,x,y,b.getvalue()))
    lo-=1
c.commit(); rows=c.execute('select z,x,y from t').fetchall(); ids=sorted((zxy_to_tileid(*r),r) for r in rows)
import math
zs=[r[0] for r in rows]; zm=max(zs); xs=[r[1] for r in rows if r[0]==zm]; ys=[r[2] for r in rows if r[0]==zm]; n=2**zm
lon=lambda x:x/n*360-180; lat=lambda y:math.degrees(math.atan(math.sinh(math.pi*(1-2*y/n))))
with open(out,'wb') as f:
    w=Writer(f)
    for i,r in ids: w.write_tile(i,c.execute('select d from t where z=? and x=? and y=?',r).fetchone()[0])
    w.finalize({'tile_type':TileType.WEBP,'tile_compression':Compression.NONE,'min_zoom':min(zs),'max_zoom':zm,'min_lon_e7':int(lon(min(xs))*1e7),'min_lat_e7':int(lat(max(ys)+1)*1e7),'max_lon_e7':int(lon(max(xs)+1)*1e7),'max_lat_e7':int(lat(min(ys))*1e7),'center_zoom':5,'center_lon_e7':175000000,'center_lat_e7':382000000},{'name':name,'attribution':attr})
print(out,len(ids),min(zs),zm)
