# OpenStreetMap land polygons (osmdata.openstreetmap.de, land-polygons-split-4326) around the Mediterranean
import os, pickle
from pyogrio.raw import read
_, _, geom, _ = read('/vsizip/' + os.path.abspath('osm/land.zip') + '/land-polygons-split-4326/land_polygons.shp', bbox=(-7.2, 29.3, 38.2, 47.2), columns=[])
pickle.dump(list(geom), open('osm/land.wkb.pkl', 'wb')); print(len(geom), 'land polygons')
