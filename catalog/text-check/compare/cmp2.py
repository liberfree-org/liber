"""Compare a book with archive.org scans. usage: cmp.py slugs...; writes out/<slug>.json"""
import json,re,sys,subprocess,os,glob,html,unicodedata,bisect
from collections import Counter,defaultdict
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher
W='/tmp/w/scan'; [os.makedirs(f'{W}/{d}',exist_ok=True) for d in ('txt','out')]
rx=re.compile(r"[^\W\d_]+(?:['’][^\W\d_]+)*")
n1=lambda w:''.join(c for c in unicodedata.normalize('NFD',w.replace('æ','ae').replace('Æ','AE').replace('œ','oe').replace('Œ','OE').lower()) if c.isalpha())
def book(s):
    T=[];P=[];raw=[]
    for f in sorted(glob.glob(f'/home/user/liber/books/{s}/ch-*.html')):
        t=open(f).read()
        for m in re.finditer(r'<(p|h[1-6]|li|td|th|dt|dd|pre|figcaption)\b([^>]*)>(.*?)</\1>',t,re.S):
            i=re.search(r'id="([^"]+)"',m[2]); x=re.sub(r'<a[^>]*(?:noteref|fn)[^>]*>.*?</a>','',m[3],flags=re.S)
            x=html.unescape(re.sub('<[^>]+>',' ' if m[1]=='td' else '',re.sub(r'<br\s*/?>|</p>|</span>',' ',x)))
            for w in re.split(r'[-—–]',x):
                for z in rx.findall(w):
                    if n1(z): T.append(n1(z));P.append((os.path.basename(f)[3:6],i[1] if i else ''));raw.append(z)
    notes=''
    for f in glob.glob(f'/home/user/liber/books/{s}/notes.html')+glob.glob(f'/home/user/liber/books/{s}/ch-*.html'): notes+=' '+html.unescape(re.sub('<[^>]+>',' ',open(f).read()))
    if os.path.exists(f'/home/user/liber/tools/{s}/front-matter.json'): notes+=re.sub('<[^>]+>',' ',open(f'/home/user/liber/tools/{s}/front-matter.json').read())
    return T,P,raw,[n1(z) for z in rx.findall(notes)]
def scan(i):
    f=f'{W}/txt/{i}.txt'
    if not os.path.exists(f):
        subprocess.run(['curl','-sL','-m','70','--retry','1','-o',f,f'https://archive.org/download/{i}/{i}_djvu.txt'])
    try: t=open(f,errors='replace').read()
    except Exception: return None
    if len(t)<5000 or '<title>' in t[:600].lower() and 'Full text' not in t[:900]: return None
    if '<pre>' in t: t=html.unescape(t.split('<pre>')[1].split('</pre>')[0])
    if 'Project Gutenberg' in t: return None
    t=re.sub(r'(\w)[-¬]\s*\n\s*(\w)',r'\1\2',t)
    return [(n1(z),z) for w in re.split(r'[-—–]',t) for z in rx.findall(w) if n1(z)]
def align(T,S,gT):
    k=5; g=lambda L:[tuple(L[i:i+k]) for i in range(len(L)-k+1)]
    gs=g(S); cs=Counter(gs); ps={x:i for i,x in enumerate(gs) if cs[x]==1}
    pr=[(i,ps[x]) for x,i in gT.items() if x in ps]; pr.sort()
    tails=[];idx=[];prev=[-1]*len(pr)
    for n,(i,j) in enumerate(pr):
        p=bisect.bisect_left(tails,j)
        if p==len(tails): tails.append(j);idx.append(n)
        else: tails[p]=j;idx[p]=n
        prev[n]=idx[p-1] if p else -1
    L=[];n=idx[-1] if idx else -1
    while n>=0: L.append(pr[n]);n=prev[n]
    return L[::-1],k
def one(s):
    out=f'{W}/out/{s}.json'
    T,P,raw,N=book(s); k=5
    gt=[tuple(T[i:i+k]) for i in range(len(T)-k+1)]; c=Counter(gt); gT={x:i for i,x in enumerate(gt) if c[x]==1}
    N3=set(zip(N,N[1:],N[2:]))
    ids=json.load(open(f'{W}/ids/{s}.json')); got=[]; tried=0
    for b in range(0,min(len(ids),40),4):
        with ThreadPoolExecutor(4) as e: R=list(e.map(scan,[x[0] for x in ids[b:b+4]]))
        for (i,t,y),r in zip(ids[b:b+4],R):
            tried+=1
            if not r: continue
            S=[a for a,_ in r]; L,_=align(T,S,gT)
            cov=len(L)/max(1,len(gT))
            if cov>.06: got.append((i,y,cov,r,S,L))
        if len(got)>=7: break
    got.sort(key=lambda g:-g[2]); got=got[:9]
    ins=defaultdict(dict); agree=[]
    for n,(i,y,cov,r,S,L) in enumerate(got):
        ok=bytearray(len(T)+1)   # ok[p]=1: the scan goes from word p-1 to word p as we do
        for (a,b),(a2,b2) in zip(L,L[1:]):
            for q in range(a+1,a+k): ok[q]=1
            if a2-a==b2-b and a2-a<=k: 
                for q in range(a+1,a2+1): ok[q]=1
                continue
            if a2-a<k and b2-b!=a2-a: # overlap: insertion of a repeated kind
                pass
            A0,B0=a+k,b+k
            if a2<A0 or b2<B0: d=max(A0-a2,B0-b2); A0-=d;B0-=d
            x=T[A0:a2];z=S[B0:b2]
            if len(x)>1500 or len(z)>30000: ins[(A0,a2)][n]=['BIG',len(x),len(z)]; continue
            if len(z)>4000 or len(x)*len(z)>3e6: ins[(A0,a2)][n]=['BIG',len(x),len(z)] if len(z)-len(x)>300 else ['x']; continue
            sm=SequenceMatcher(None,x,z,False).get_opcodes()
            for op,i1,i2,j1,j2 in sm:
                if op=='equal':
                    for q in range(A0+i1+1,A0+i2): ok[q]=1
                elif (j2-j1)-(i2-i1)>=1 and (i2-i1)<=max(2,(j2-j1)//3):
                    ins[(A0+i1,A0+i2)][n]=[q[1] for q in r[B0+j1:B0+j2]]
        agree.append(ok)
    res=[]
    flat=[(k2,n,w) for k2,v in ins.items() for n,w in v.items()]; flat.sort(key=lambda x:x[0]); used=set()
    for a in range(len(flat)):
        if a in used: continue
        (p,q),n,w=flat[a]; grp={n:(p,q,w)}
        for b in range(a+1,len(flat)):
            if flat[b][0][0]>p+4: break
            if flat[b][1] not in grp and b not in used: grp[flat[b][1]]=(*flat[b][0],flat[b][2]); used.add(b)
        big=w[0]=='BIG'
        if not big:
            wd=[n1(x) for x in w]
            tr=list(zip(wd,wd[1:],wd[2:]))
            if tr and sum(t in N3 for t in tr)/len(tr)>.4: continue   # it is elsewhere: a footnote or a running head
            sup=[m for m,g in grp.items() if g[2][0]!='BIG' and SequenceMatcher(None,wd,[n1(x) for x in g[2]]).ratio()>.6]
        else: sup=list(grp)
        our=[m for m in range(len(got)) if m not in grp and agree[m][p] and (p==q or agree[m][min(q,len(T))])]
        need=2 if sum(1 for ok in agree if any(ok[max(0,p-200):p+200]))>1 else 1
        if len(sup)<need: continue
        best=max((grp[m][2] for m in sup),key=lambda w:len(w) if big else -sum(1 for x in w if n1(x) not in WORDS))
        res.append(dict(at=P[min(p,len(P)-1)],before=' '.join(raw[max(0,p-8):p]),ours=' '.join(raw[p:q]),scan=best if big else ' '.join(best),after=' '.join(raw[q:q+8]),sup=len(sup),ours_ok=len(our),n=max(len(sup),sum(1 for ok in agree if any(ok[max(0,p-200):p+200])))))
    json.dump(dict(slug=s,scans=[(g[0],g[1],round(g[2],2),len(g[4])) for g in got],tried=tried,words=len(T),diff=res),open(out,'w'),ensure_ascii=False,indent=1)
    good=[x for x in res if not x['ours_ok']]
    print(s,'words',len(T),'scans',[(g[1],round(g[2],2),len(g[4])) for g in got],'of',tried,'diffs',len(res),'none ours',len(good),'3+ words',sum(1 for x in good if isinstance(x['scan'],str) and len(x['scan'].split())-len(x['ours'].split())>=3),flush=True)
WORDS=Counter()
if __name__=='__main__':
    for s in sys.argv[1:]:
        try: WORDS=Counter(book(s)[0]); one(s)
        except Exception as e: print('ERR',s,repr(e)[:200],flush=True)
