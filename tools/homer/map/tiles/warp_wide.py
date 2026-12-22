from grids import *
g=grid(-6.9,29.6,37.8,46.9,9); print(g[:4])
warp(sorted(glob.glob('dem/90/*.tif'))+sorted(glob.glob('dem/30/*.tif')),g,'out/dem9.npy',Resampling.average)
warp(sorted(glob.glob('sea/*.tif')),g,'out/sea9.npy',Resampling.bilinear)
