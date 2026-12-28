import json,re,difflib,sys,glob,bisect,os
n=lambda w:re.sub(r'[^a-z]','',w.lower().replace('æ','ae').replace('œ','oe'))
def ours(s):
    P=[];O=[]
    for f in sorted(glob.glob(f'/home/user/liber/books/{s}/ch-*.html')):
        for m in re.finditer(r'<(?:p|h\d|li|blockquote|td|figcaption)[^>]*id="(c\d+-[^"]+)"[^>]*>(.*?)</(?:p|h\d|li|blockquote|td|figcaption)>',open(f).read(),re.S):
            for w in re.sub(r'<[^>]+>',' ',m[2]).replace('—',' ').replace('-',' ').split():
                if n(w): O.append(n(w));P.append(m[1])
    return P,O
def grams(L):
    c={}
    for i in range(len(L)-4): c.setdefault(tuple(L[i:i+5]),[]).append(i)
    return {g:v[0] for g,v in c.items() if len(v)==1}
def ins(P,O,a,f):
    t=re.sub(r'(\w)[-¬]\s*\n\s*(\w)',r'\1\2',open(f,errors='replace').read()).replace('—',' ').replace('-',' ')
    raw=[w for w in t.split() if n(w)]; T=[n(w) for w in raw]; b=grams(T)
    pts=sorted((i,b[g]) for g,i in a.items() if g in b)
    if len(pts)<200: return {}
    tails=[];ti=[];prev=[-1]*len(pts)
    for x,(i,j) in enumerate(pts):
        q=bisect.bisect_left(tails,j)
        if q==len(tails): tails.append(j);ti.append(x)
        else: tails[q]=j;ti[q]=x
        prev[x]=ti[q-1] if q else -1
    x=ti[-1];ch=[]
    while x>=0: ch.append(pts[x]);x=prev[x]
    ch=ch[::-1];r={}
    for (i,j),(i2,j2) in zip(ch,ch[1:]):
        if (j2-j)-(i2-i)<6: continue
        A,B=O[i:i2+5],T[j:j2+5]
        if len(B)>3000: r[i]=(P[i],' '.join(O[i:i+5]),'BIG',raw[j:j+40]+['...%d'%len(B)]);continue
        for tag,a1,a2,b1,b2 in difflib.SequenceMatcher(None,A,B,False).get_opcodes():
            if (b2-b1)-(a2-a1)>=6: r[i+a1]=(P[min(i+a1,len(P)-1)],' '.join(O[max(0,i+a1-5):i+a1]),' '.join(O[i+a1:i+a2]),raw[j+b1:j+b2])
    return r
def go(s):
    d=json.load(open(f'out/{s}.json')); g=[x[0] for x in d['scans'] if x[2]>.6][:4]
    if not g: return [f'== {s} no scans']
    P,O=ours(s); a=grams(O); R=[ins(P,O,a,f'txt/{x}.txt') for x in g if os.path.exists(f'txt/{x}.txt')]
    A3=set()
    for f in glob.glob(f'/home/user/liber/books/{s}/*.html')+glob.glob(f'/home/user/liber/books/{s}/layers/*.json'):
        L=[n(w) for w in re.sub(r'<[^>]+>',' ',open(f).read()).replace('—',' ').replace('-',' ').split() if n(w)]; A3.update(zip(L,L[1:],L[2:]))
    out=[]; seen=set()
    for k,r in enumerate(R):
        for i in sorted(r):
            if any(abs(i-q)<12 for q in seen): continue
            p,b,o,w=r[i]; w=[x for x in w if not (n(x) and x.upper()==x and len(n(x))>1)]; N=[n(x) for x in w if n(x)]; W=set(N); sup=1
            if len(N)-len(o.split())<6: continue
            G=[tuple(N[q:q+3]) for q in range(len(N)-2)]
            if sum(q in A3 for q in G)>.3*len(G) or sum(len(q)>2 for q in N)<4: continue
            for k2,r2 in enumerate(R):
                if k2==k: continue
                if any(abs(q-i)<12 and len(W&{n(x) for x in r2[q][3]})>.6*len(W) for q in r2): sup+=1
            if sup<min(2,len(R)): continue
            seen.add(i); out.append((i,f"{p} {sup}/{len(R)} | {b} [ {o[:40]} => {len(w)}w {' '.join(w)[:170]} ]"))
    return [f'== {s} scans {len(R)}']+[x for _,x in sorted(out)]
if __name__=='__main__':
    from multiprocessing import Pool
    S=[os.path.basename(f)[:-5] for f in glob.glob('out/*.json')]
    if len(sys.argv)>1: S=sys.argv[1:]
    with Pool(4) as po, open('two.txt','w') as fo:
        for r in po.imap_unordered(go,S): fo.write('\n'.join(r)+'\n'); fo.flush()
