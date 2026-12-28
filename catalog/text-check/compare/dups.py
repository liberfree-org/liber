import re,glob,os,sys
from collections import defaultdict
for d in sorted(glob.glob('/home/user/liber/books/*')):
    S=defaultdict(list)
    for f in glob.glob(d+'/ch-*.html'):
        for k,x in re.findall(r'<p[^>]*id="(c\d+-p\d+)"[^>]*>(.*?)</p>',open(f).read(),re.S):
            y=re.sub(r'\W+',' ',re.sub('<[^>]+>','',x))
            if len(y)>250:
                w=y.split()
                S[' '.join(w[-25:])].append(k)
                if len(w)>50: S[' '.join(w[:25])].append(k)
    r=sorted({tuple(v) for v in S.values() if len(set(v))>1})
    if r: print(os.path.basename(d),r[:6])
