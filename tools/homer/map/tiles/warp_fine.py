from grids import *
B={'aegean':(19.0,34.6,30.9,41.9),'italy':(12.4,36.4,18.9,41.6),'malta':(14.05,35.7,14.7,36.15),'bonifacio':(8.6,40.9,9.8,41.8),'djerba':(10.3,33.3,11.3,34.0)}
if __name__=='__main__':
    import pickle
    G={k:grid(*b,11) for k,b in B.items()}; pickle.dump(G,open('out/fine.pkl','wb'))
    for k,g in G.items():
        print(k,g[:4]); fs=[]
        for f in sorted(glob.glob('dem/30/*.tif')):
            with rasterio.open(f) as s: b=s.bounds
            w,s_,e,n=B[k]
            if b.left<e+.3 and b.right>w-.3 and b.bottom<n+.3 and b.top>s_-.3: fs.append(f)
        warp(fs,g,f'out/fine_{k}.npy',Resampling.cubic)
    open('out/fine.ok','w').write('ok')
