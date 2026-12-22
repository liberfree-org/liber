mkdir -p dem; cd dem
dl(){ set -- $1; res=$1; b=$2; n=$3; f=$res/$n.tif; [ -s $f ] || { curl -sf --retry 3 -o $f.p https://$b.s3.amazonaws.com/$n/$n.tif && mv $f.p $f; }; }
export -f dl; mkdir -p 30 90
python3 - > list.txt <<'P'
def nm(la,lo,r):
    a=f"{'N' if la>=0 else 'S'}{abs(la):02d}"; o=f"{'E' if lo>=0 else 'W'}{abs(lo):03d}"
    return f"Copernicus_DSM_COG_{r}_{a}_00_{o}_00_DEM"
def fine(la,lo): return (19<=lo<31 and 34<=la<42) or (12<=lo<19 and 35<=la<42) or (8<=lo<10 and 40<=la<42) or (10<=lo<12 and 33<=la<34)
for la in range(29,47):
    for lo in range(-7,38):
        if fine(la,lo): print("30 copernicus-dem-30m",nm(la,lo,10))
        else: print("90 copernicus-dem-90m",nm(la,lo,30))
P
xargs -a list.txt -d '\n' -P 24 -I{} bash -c 'dl "{}"'
rm -f */*.p; echo done > dem.ok
