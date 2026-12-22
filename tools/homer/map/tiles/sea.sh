mkdir -p sea; cd sea
g(){ set -- $1; f=s_$1_$2.tif; [ -s $f ] || curl -sf --retry 3 -m 300 -o $f "https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=2.0.1&request=GetCoverage&CoverageId=emodnet__mean&format=image/tiff&subset=Lat($2,$(($2+3)))&subset=Long($1,$(($1+3)))&scalefactor=0.5"; }; export -f g
for x in $(seq -7 3 35); do for y in $(seq 29 3 44); do echo "$x $y"; done; done | xargs -d '\n' -P 6 -I{} bash -c 'g "{}"'; echo done > sea.ok
