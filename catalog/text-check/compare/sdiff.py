"""source vs our book: words the source has and we lack. sdiff.py slugs... -> gaps/<slug>.json"""
import json,re,sys,os,glob,html,unicodedata,bisect
from collections import Counter
from difflib import SequenceMatcher
from multiprocessing import Pool
from lxml import html as LH
B='/home/user/liber/books/'
rx=re.compile(r"\w+(?:['’]\w+)*")
def n1(w):
    w=w.lower().replace('æ','ae').replace('œ','oe').replace('ß','ss')
    return ''.join(c for c in unicodedata.normalize('NFKD',w) if c.isalnum())
BL={'p','li','td','th','div','h1','h2','h3','h4','h5','h6','blockquote','dt','dd','tr','table','section','br','figcaption','pre','header','hgroup','footer','caption','cite','hr'}
SKIPID=re.compile(r'^(titlepage|imprint|halftitlepage|halftitle|colophon|uncopyright|loi|toc|pg-header|pg-footer|pg-machine-header|dramatis)$')
def toks(root,ours):
    T=[];R=[];P=[]
    def add(s,pid):
        for w in re.split(r'[-—–⁠\u2060\ufeff/]',s) if not ours else re.split(r'[-—–\u2060\ufeff/]',s):
            for z in rx.findall(w):
                k=n1(z)
                if k: T.append(k);R.append(z);P.append(pid)
    buf=[]
    def flush(pid):
        if buf: add(''.join(buf),pid); buf.clear()
    def walk(e,pid):
        if not isinstance(e.tag,str):
            if e.tail: buf.append(e.tail)
            return
        cl=(e.get('class') or '')+' '+(e.get('epub:type') or '')
        i=e.get('id') or ''
        if e.tag in('script','style','head','nav') or SKIPID.match(i) or 'noteref' in cl or 'backlink' in cl or 'pagenum' in cl or 'pageno' in cl or 'toc' in cl.split() or 'fnanchor' in cl or (e.tag=='sup' and re.fullmatch(r'\W*[\d*†]+\W*',e.text_content() or '')) :
            if e.tail: buf.append(e.tail)
            return
        b=e.tag in BL
        if b: flush(pid)
        q=i if (b and i) else pid
        if e.text: buf.append(e.text)
        for c in e: walk(c,q)
        if b: flush(q)
        if e.tail: buf.append(e.tail)
    walk(root,''); flush('')
    return T,R,P
def parse(f):
    t=re.sub(r'^\s*<\?xml[^>]*\?>','',open(f,encoding='utf-8',errors='replace').read())
    r=LH.document_fromstring(t); b=r.find('body')
    return b if b is not None else r
def one(s):
    f=next((p for p in (f'se/{s}.html',f'pg/{s}.html',f'src/{s}.html') if os.path.exists(p)),None)
    if not f: return s,None
    sys.setrecursionlimit(20000)
    S,SR,SP=toks(parse(f),0)
    T=[];TR=[];TP=[]
    for g in sorted(glob.glob(B+s+'/*.html')):
        n=os.path.basename(g)
        if not re.match(r'ch-',n) : continue
        r=parse(g); m=r.find('.//main'); a,b,c=toks(m if m is not None else r,1)
        T+=a;TR+=b;TP+=[(n[3:6],x) for x in c]
    X=[]
    for g in glob.glob(B+s+'/*.html'):
        n=os.path.basename(g)
        if not re.match(r'ch-|contents|glossary|people|media-',n): X+=toks(parse(g),1)[0]
    k=5
    A=T+['§']+X; N3=set(zip(A,A[1:],A[2:])); N2=set(zip(A,A[1:]))
    gS=[tuple(S[i:i+k]) for i in range(len(S)-k+1)];gT=[tuple(T[i:i+k]) for i in range(len(T)-k+1)]
    cS=Counter(gS);cT=Counter(gT);ps={x:i for i,x in enumerate(gT) if cT[x]==1}
    pr=[(i,ps[x]) for i,x in enumerate(gS) if cS[x]==1 and x in ps]
    tails=[];idx=[];prev=[]
    for n,(i,j) in enumerate(pr):
        p=bisect.bisect_left(tails,j)
        if p==len(tails): tails.append(j);idx.append(n)
        else: tails[p]=j;idx[p]=n
        prev.append(idx[p-1] if p else -1)
    L=[];n=idx[-1] if idx else -1
    while n>=0: L.append(pr[n]);n=prev[n]
    L=[(-k,-k)]+L[::-1]+[(len(S),len(T))]
    out=[];miss=0
    def rec(i1,i2,j1,j2):
        nonlocal miss
        w=S[i1:i2]
        if len(w)>=3:
            # moved elsewhere? strip covered trigrams
            cov=bytearray(len(w))
            for q in range(len(w)-2):
                if tuple(w[q:q+3]) in N3: cov[q]=cov[q+1]=cov[q+2]=1
            u=len(w)-sum(cov)
            if u==0: return
        else: u=len(w)
        d=(i2-i1)-(j2-j1)
        if d<=0: return
        # joined/split words
        if ''.join(w)==''.join(T[j1:j2]): return
        miss+=u
        at=TP[j1-1] if 0<j1<=len(TP) else ('','')
        out.append(dict(n=u,at=at,src=SP[i1],b=' '.join(SR[max(0,i1-6):i1]),t=' '.join(SR[i1:i2]),our=' '.join(TR[j1:j2]),a=' '.join(SR[i2:i2+6])))
    for (a,b),(c,d) in zip(L,L[1:]):
        A0,B0=a+k,b+k
        if c-a==d-b and c-a<=k: continue
        if c<A0 or d<B0: q=max(A0-c,B0-d);A0-=q;B0-=q
        x=S[A0:c];y=T[B0:d]
        if x==y or not x: continue
        if len(x)*len(y)>4e6: rec(A0,c,B0,d);continue
        for op,i1,i2,j1,j2 in SequenceMatcher(None,x,y,False).get_opcodes():
            if op in('delete','replace'): rec(A0+i1,A0+i2,B0+j1,B0+j2)
    json.dump(dict(src=len(S),ours=len(T),miss=miss,gaps=out),open(f'gaps/{s}.json','w'),ensure_ascii=False)
    return s,(len(S),len(T),miss,len(out))
if __name__=='__main__':
    os.makedirs('gaps',exist_ok=True)
    with Pool(3) as p:
        for s,r in p.imap_unordered(one,sys.argv[1:]): print(s,r,flush=True)
