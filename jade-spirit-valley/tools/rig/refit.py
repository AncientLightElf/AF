"""Re-binds a posed statue to its skeleton: relabels the surface with a graph cut, closes tears, derives weights, and stands it in a T-pose.
   refit.py <hero> [labels]   reads in/<hero>.glb, writes out/<hero>.glb (bind pose) for inspection"""
import sys,os,json; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np, maxflow
from scipy.sparse import coo_matrix,csr_matrix,diags; from scipy.sparse.csgraph import connected_components as cc, dijkstra; from scipy.spatial import cKDTree
from g import Glb; from spec import SPEC
HERE=os.path.dirname(os.path.abspath(__file__))
LAB=['trunk','head','armL','armR','legL','legR','cloth','prop']; ID={l:i for i,l in enumerate(LAB)}
ARM=['upperarm','forearm','hand','fingers1']; LEG=['thigh','shin','foot','toe']
def group(n):
    b=n.split('.')[0]; s=n[-1]
    if n in('held','heldL','blade','bow','halo'): return 7
    if b in('hips','spine','chest','root') or n.startswith('root') : return 0
    if b in('neck','head'): return 1
    if b in('clavicle','upperarm','forearm','hand','fingers1','fingers2','thumb1','thumb2'): return 2 if s=='L' else 3
    if b in LEG: return 4 if s=='L' else 5
    return 6
def seg(p,a,b):
    d=b-a; t=np.clip(((p-a)@d)/max(d@d,1e-12),0,1); return np.linalg.norm(p-a-t[:,None]*d,axis=1),t
def refit(id,verbose=True):
    c=SPEC[id]; g=Glb(f'{HERE}/in/{id}.glb'); H=np.ptp(g.V[:,1]) if 'height' not in c else c['height']
    P={**g.P,**{k:np.array(v,float) for k,v in c.get('joints',{}).items()}}
    key,first,inv=np.unique(np.round(g.V,5),axis=0,return_index=True,return_inverse=True); inv=inv.ravel(); V=g.V[first]; n=len(V)
    W=np.zeros((len(g.V),len(g.names))); np.add.at(W,(np.arange(len(g.V))[:,None],g.J),g.W); w0=np.zeros((n,W.shape[1])); np.add.at(w0,inv,W); w0/=w0.sum(1,keepdims=True)
    grp=np.array([group(k) for k in g.names]); G=np.zeros((n,8)); np.add.at(G.T,grp,w0.T); old=G.argmax(1)
    im=np.asarray(g.image()).astype(float)/255; h,w,_=im.shape; uv=g.UV%1; colr=im[(uv[:,1]*(h-1)).astype(int),(uv[:,0]*(w-1)).astype(int)]; col=np.zeros((n,3)); cnt=np.bincount(inv,minlength=n)[:,None]; np.add.at(col,inv,colr); col/=cnt
    N=np.zeros((n,3)); np.add.at(N,inv,g.N); N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-9
    F=inv[g.F]; ok=(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2]); F=F[ok]; Fo=g.F[ok]
    e=np.unique(np.sort(np.r_[F[:,:2],F[:,1:],F[:,[2,0]]],1),axis=0); a,b=e.T; d=V[b]-V[a]; el=np.linalg.norm(d,axis=1)+1e-9
    # ---- labels
    U=np.zeros((n,8)); trust=c.get('trust',1.0); U+=trust; U[np.arange(n),old]=0; U[:,7]=np.where(old==7,0,50); U[old==7,:7]=50
    R=c['radius']; Q={}
    for li,names,side in((2,ARM,'L'),(3,ARM,'R'),(4,LEG,'L'),(5,LEG,'R')):
        r=R['arm' if li<4 else 'leg']; r=r.get(side,r) if isinstance(r,dict) else r; q=np.full(n,9.); qs=[]
        for k in range(3):
            dd,t=seg(V,P[f'{names[k]}.{side}'],P[f'{names[k+1]}.{side}']); qk=dd/(r[k]+(r[k+1]-r[k])*t); qs.append(qk); q=np.minimum(q,qk)
        core=np.clip((1-q)/.3,0,1)*c.get('core',2.); 
        for o in range(6):
            if o!=li: U[:,o]+=core*(old!=7)
        U[:,6]+=core*c.get('clothcore',.4); U[:,li]+=np.clip(q-1.15,0,1.5)*c.get('far',2.)*np.where(old==li,c.get('oldfar',.25),1); Q[li]=q
        if li>3 and not c.get('crouch'): U[:,0]+=2.5*(np.minimum(qs[1],qs[2])<1.9)*(V[:,1]<P[f'shin.{side}'][1]+.02 if not c.get('crouch') else 1); foot=(qs[2]<2.4)&(V[:,1]<P[f'foot.{side}'][1]+.03); U[foot,6]+=2.; U[foot,0]+=2.
    U[old!=6,6]+=c.get('newcloth',1.); 
    for l_ in(4,5): U[old==l_,6]+=c.get('legcloth',0.)
    U[old!=1,1]+=3; U[np.linalg.norm(V-P['head'],axis=1)>.6*c.get('scale',1)*1.2,1]+=0
    # a limb ends at its joint: behind it the surface is trunk, past it no longer
    for li,A_,B_ in((2,'upperarm.L','forearm.L'),(3,'upperarm.R','forearm.R'),(4,'thigh.L','shin.L'),(5,'thigh.R','shin.R')):
        dv=P[B_]-P[A_]; ln=np.linalg.norm(dv); sp=((V-P[A_])@dv)/ln; hot=np.exp(-(np.linalg.norm(V-P[A_],axis=1)/(.28*c['height']/1.7 if 'height' in c else .3))**4); lim=.02 if li>3 else -.03
        U[:,li]+=hot*np.clip((lim-sp)/.05,0,2)*c.get('cut',1.2)*(old!=6); U[:,0]+=hot*np.clip((sp-lim-(.03 if li>3 else .05))/.05,0,2)*c.get('cut',1.2)*(Q[li]<1.3)
    seedV=[]
    for l,balls in c.get('seeds',{}).items():
        for x,y,z,r in balls:
            m=np.linalg.norm(V-[x,y,z],axis=1)<r; m&=old!=7; U[m]=60; U[m,ID[l]]=0
    for l,fn in c.get('rules',{}).items(): m=fn(V,col,N,old)&(old!=7); U[m]=60; U[m,ID[l]]=0
    for sd,li,qm in c.get('lap',[]): dd,t=seg(V,P[f'thigh.{sd}'],P[f'shin.{sd}']); m=(dd<qm)&(t>.12)&((old==6)|(old==0))&(old!=7); U[m]+=4; U[m,li]=0
    dc=np.linalg.norm(col[a]-col[b],axis=1); crease=np.clip(((N[b]-N[a])*d).sum(1)/el,-1,1); conc=np.clip(-crease,0,1)
    we=c.get('smooth',.9)*(el/np.median(el))**.5*np.exp(-(dc/c.get('dc',.16))**2)*(1-.8*np.clip(conc*2.2,0,1))+.02
    lab=np.where(old==7,7,U[:,:7].argmin(1)); 
    def energy(l): return U[np.arange(n),l].sum()+we[l[a]!=l[b]].sum()
    E=energy(lab)
    for sweep in range(3):
        for al in range(7):
            gr=maxflow.Graph[float](n,len(e)*2); nd=gr.add_nodes(n); u0=U[np.arange(n),lab]; u1=U[:,al].copy(); la,lb=lab[a],lab[b]
            # expansion move (Kolmogorov): E(x)=A00..; x=1 takes alpha
            A=we*(la!=lb); B=we*(la!=al); C=we*(al!=lb); t0=u0.copy(); t1=u1.copy()
            np.add.at(t1,a,C-A); np.add.at(t1,b,-C)   # D=0
            t0c=t0; cap=B+C-A
            m=np.minimum(t0c,t1); gr.add_grid_tedges(nd,t1-m,t0c-m); gr.add_edges(a,b,cap,np.zeros(len(e)))
            gr.maxflow(); x=gr.get_grid_segments(nd); cand=np.where(x,al,lab); cand2=np.where(~x,al,lab)
            E1,E2=energy(cand),energy(cand2); best=cand if E1<=E2 else cand2; Eb=min(E1,E2)
            if Eb<E-1e-6: lab,E=best,Eb
    # islands far smaller than their surroundings join them
    for _ in range(2):
        same=lab[a]==lab[b]; k,l=cc(coo_matrix((np.ones(same.sum()),(a[same],b[same])),(n,n)),False); size=np.bincount(l,minlength=k); x=~same; votes=coo_matrix((we[x].repeat(2),(np.r_[l[a[x]],l[b[x]]].reshape(2,-1).T.ravel(),np.c_[lab[b[x]],lab[a[x]]].ravel())),(k,8)).toarray(); small=(size<c.get('island',60))&(votes[:,:7].sum(1)>0); seeded=np.zeros(k,bool); to=np.where(small,votes[:,:7].argmax(1),-1); m=(to[l]>=0)&(lab!=7); lab[m]=to[l][m]
    # loose pieces join whatever limb is nearest in space
    k,l=cc(coo_matrix((np.ones(len(e)),(a,b)),(n,n)),False); size=np.bincount(l); big=size[l]>size.max()*c.get('loose',.2); tree=cKDTree(V[big]); 
    if c.get('adopt',True):
        for k_ in np.where((size<=size.max()*c.get('loose',.2))&(size<c.get('adoptmax',400)))[0]:
            m=np.where(l==k_)[0]
            if (lab[m]==7).any(): continue
            _,j=tree.query(V[m]); v=lab[np.where(big)[0][j]]; v=v[v!=7]
            if len(v): lab[m]=np.bincount(v,minlength=8).argmax()
    return dict(g=g,P=P,V=V,N=N,col=col,F=F,Fo=Fo,inv=inv,e=e,el=el,w0=w0,old=old,lab=lab,H=H,c=c)
JOINS={(0,1),(0,2),(0,3),(0,4),(0,5),(0,6),(1,6)}
def close(s):
    """Parts that only touch are cut apart, then every hole is closed: tears of the old rig as well as contact patches."""
    c,V,F,lab,P=s['c'],s['V'],s['F'],s['lab'],s['P']; joins=JOINS|set(c.get('joins',[])); nl=8; allow=np.eye(nl,dtype=bool)
    for x,y in joins: allow[x,y]=allow[y,x]=True
    R=c['radius']; near=np.zeros((nl,len(V)),bool)
    for l,j,k in((2,'upperarm.L','arm'),(3,'upperarm.R','arm'),(4,'thigh.L','leg'),(5,'thigh.R','leg')):
        near[l]=np.linalg.norm(V-P[j],axis=1)<R[k][0]*{'arm':2.4,'leg':2.6,**c.get('reach',{})}[k]
    L=lab[F]; good=np.ones(len(F),bool)
    for x,y in((0,1),(1,2),(0,2)):
        p,q=L[:,x],L[:,y]; good&=allow[p,q]
        for l in(2,3,4,5): m=((p==l)|(q==l))&(p!=q); good&=~m|near[l][F[:,x]]
    # a folded limb touches itself too: thigh on calf, upper arm on forearm
    for l,sd,ch,k in((2,'L',ARM,'arm'),(3,'R',ARM,'arm'),(4,'L',LEG,'leg'),(5,'R',LEG,'leg')):
        r=R[k]; J_=[P[f'{x}.{sd}'] for x in ch]; q=np.stack([seg(V,J_[i],J_[i+1])[0]/((r[i]+r[i+1])/2) for i in range(3)],1).argmin(1); far=np.linalg.norm(V-J_[1],axis=1)>r[1]*c.get('fold',1.9); m=lab==l
        for x,y in((0,1),(1,2),(0,2)): p_,q_=F[:,x],F[:,y]; good&=~(m[p_]&m[q_]&(np.minimum(q[p_],q[q_])==0)&(np.maximum(q[p_],q[q_])>=1)&far[p_])
    s['cut']=int((~good).sum()); F=F[good]; s['Fo']=s['Fo'][good]
    dirs={}; 
    E=np.r_[F[:,:2],F[:,1:],F[:,[2,0]]]; code=E[:,0]*len(V)+E[:,1]; rev=E[:,1]*len(V)+E[:,0]; uniq,cnt=np.unique(code,return_counts=True); open_=E[~np.isin(code,rev)]
    nxt={}
    for x,y in open_: nxt.setdefault(y,[]).append(x)      # filler runs against the border
    fill=[]; loops=0; skipped=0
    while nxt:
        st=next(iter(nxt)); path=[st]; seen={st:0}; cur=st
        while True:
            o=nxt.get(cur)
            if not o: path=None; break
            to=o.pop(); 
            if not o: del nxt[cur]
            if to in seen:
                k=seen[to]; loop=path[k:]; rest=path[:k+1]; loops+=1; ls=set(lab[loop].tolist()); fill+=hole(loop,V,c.get('span',.16) if 6 in ls or len(ls)>1 and not ls<={0,1} else .16); path=rest; seen={v:i for i,v in enumerate(rest)}; cur=to
                if len(path)==1 and cur not in nxt: break
                continue
            seen[to]=len(path); path.append(to); cur=to
    fill=np.array(fill,int).reshape(-1,3); L=lab[fill]; g_=allow[L[:,0],L[:,1]]&allow[L[:,1],L[:,2]]&allow[L[:,0],L[:,2]] if len(fill) else np.zeros(0,bool); s['fill']=fill[g_]; s['F']=F; s['loops']=loops
    return s
def hole(loop,V,span):
    """Closes a loop by always taking the shortest bridge, which zips long slits."""
    import heapq
    n=len(loop); out=[]
    if n<3: return out
    if n>6000: return out
    pv=list(range(-1,n-1)); pv[0]=n-1; nx=[*range(1,n),0]; ver=[0]*n; alive=[True]*n; P=V[loop]
    def cost(i): return float(np.linalg.norm(P[pv[i]]-P[nx[i]]))
    h=[(cost(i),i,0) for i in range(n)]; heapq.heapify(h); left=n
    while left>=3 and h:
        d,i,k=heapq.heappop(h)
        if not alive[i] or ver[i]!=k: continue
        if d>span: break
        a,b=pv[i],nx[i]
        if loop[a]!=loop[b] and loop[a]!=loop[i] and loop[b]!=loop[i]: out.append((loop[a],loop[i],loop[b]))
        alive[i]=False; left-=1; nx[a]=b; pv[b]=a
        for j in(a,b): ver[j]+=1; heapq.heappush(h,(cost(j),j,ver[j]))
    return out
def weigh(s):
    g,c,V,P,lab,old=s['g'],s['c'],s['V'],s['P'],s['lab'],s['old']; n=len(V); ix=g.ix; nb=len(g.names); W=np.zeros((n,nb)); keep=c.get('keep',(0,1,6,7)); k=c['H']/1.7 if 'H' in c else np.ptp(V[:,1])/1.7
    if 'scale' in c: k=c['scale']
    grp=np.array([group(x) for x in g.names]); same=lab==old
    for l in keep:
        m=same&(lab==l); w=s['w0'][m]*(grp==l)
        if l in(0,): w=s['w0'][m]*((grp==0)|(grp==1)|(grp==6)|(grp==7))
        if l==6: w=s['w0'][m]*((grp==6)|(grp==0)|(grp==1))
        W[m]=w/np.maximum(w.sum(1,keepdims=True),1e-9)
    def hard(m,bones):
        """Nearest bone of a chain, measured in limb thicknesses."""
        q=np.stack([seg(V[m],P[a_],P[b_] if isinstance(b_,str) else b_)[0]/r_ for _,a_,b_,r_ in bones],1); W[m]=0; W[np.where(m)[0],[ix[bones[j][0]] for j in q.argmin(1)]]=1
    tip=lambda a_,b_,f: P[b_]+(P[b_]-P[a_])*f; R=c['radius']; kap=np.full(n,(.012*k)**2)
    for l,sd in((2,'L'),(3,'R')):
        m=(lab==l)
        if 2 in keep: m&=W.sum(1)<.5
        ra=R['arm']; f=[(f'upperarm.{sd}',f'upperarm.{sd}',f'forearm.{sd}',(ra[0]+ra[1])/2),(f'forearm.{sd}',f'forearm.{sd}',f'hand.{sd}',(ra[1]+ra[2])/2),(f'hand.{sd}',f'hand.{sd}',f'fingers1.{sd}',ra[3]),(f'fingers1.{sd}',f'fingers1.{sd}',f'fingers2.{sd}',ra[3]),(f'fingers2.{sd}',f'fingers2.{sd}',tip(f'fingers1.{sd}',f'fingers2.{sd}',1.2),ra[3]),(f'thumb1.{sd}',f'thumb1.{sd}',f'thumb2.{sd}',ra[3]*.6),(f'thumb2.{sd}',f'thumb2.{sd}',tip(f'thumb1.{sd}',f'thumb2.{sd}',1.),ra[3]*.6)]
        if m.any(): hard(m,f)
        for j,b_ in((f'upperarm.{sd}',.055),(f'forearm.{sd}',.032),(f'hand.{sd}',.016)): d=np.linalg.norm(V-P[j],axis=1)/(.16*k); kap=np.maximum(kap,((b_*k)**2)*np.exp(-d**2*2)*((lab==l)|(lab==0)|(lab==6)))
    for l,sd in((4,'L'),(5,'R')):
        m=(lab==l); rl=R['leg']; 
        if m.any(): hard(m,[(f'thigh.{sd}',f'thigh.{sd}',f'shin.{sd}',(rl[0]+rl[1])/2),(f'shin.{sd}',f'shin.{sd}',f'foot.{sd}',(rl[1]+rl[2])/2),(f'foot.{sd}',f'foot.{sd}',f'toe.{sd}',rl[3]),(f'toe.{sd}',f'toe.{sd}',tip(f'foot.{sd}',f'toe.{sd}',.7),rl[3])])
        for j,b_ in((f'thigh.{sd}',.075),(f'shin.{sd}',.04),(f'foot.{sd}',.022)): d=np.linalg.norm(V-P[j],axis=1)/(.2*k); kap=np.maximum(kap,((b_*k)**2)*np.exp(-d**2*2)*((lab==l)|(lab==0)))
    todo=W.sum(1)<.5; m=todo&(lab==0)
    if m.any(): hard(m,[('hips','thigh.L','thigh.R',.12),('hips','hips','spine',.12),('spine','spine','chest',.12),('chest','chest','neck',.12)])
    m=todo&(lab==1); W[m]=0; W[m,ix['head']]=1
    m=np.where(todo&(lab==6))[0]; src=np.where(~todo&(lab==6))[0]
    if len(m): W[m]=W[src[cKDTree(V[src]).query(V[m])[1]]] if len(src) else W[m]
    for bone,(x,y,z,r),ymin in c.get('pads',[]): m=(np.linalg.norm(V-[x,y,z],axis=1)<r)&(V[:,1]>ymin)&(lab==2); W[m]=0; W[m,ix[bone]]=1; kap[m]=np.minimum(kap[m],(.02*k)**2)
    kap[lab==7]=0
    F=np.r_[s['F'],s['fill']]; e=np.unique(np.sort(np.r_[F[:,:2],F[:,1:],F[:,[2,0]]],1),axis=0); a,b=e.T; e_ok=(lab[a]!=7)&(lab[b]!=7); a,b=a[e_ok],b[e_ok]; el=np.linalg.norm(V[a]-V[b],axis=1)+.0015
    deg=np.bincount(np.r_[a,b],minlength=n); hm=np.bincount(np.r_[a,b],np.r_[el,el],minlength=n)/np.maximum(deg,1); ka=np.sqrt(kap[a]*kap[b])*2.2
    co=ka/(el*np.sqrt(hm[a]*hm[b])+1e-9)*(4/np.sqrt(np.maximum(deg[a]*deg[b],1))); Lp=coo_matrix((co,(a,b)),(n,n)); Lp=(Lp+Lp.T).tocsr(); A=(diags(np.asarray(Lp.sum(1)).ravel()+1)-Lp).tocsr()
    from scipy.sparse.linalg import splu
    use=np.where(W.sum(0)>0)[0]; O=np.zeros_like(W); O[:,use]=splu(A.tocsc(),permc_spec='MMD_AT_PLUS_A',options=dict(SymmetricMode=True)).solve(W[:,use])
    O=np.clip(O,0,None); O[lab==7]=W[lab==7]; top=np.argsort(-O,1)[:,:4]; w=np.take_along_axis(O,top,1); w[w<.01]=0; w/=np.maximum(w.sum(1,keepdims=True),1e-9); s['J4'],s['W4']=top,w
    return s
def write(s,path,pos=None,nrm=None,world=None):
    """`pos` and `world` stand the hero in a new rest pose."""
    g,inv,V,N,fill=s['g'],s['inv'],s['V'],s['N'],s['fill']; Vn=V if pos is None else pos; Nn=N if nrm is None else nrm
    firstv=np.full(len(V),-1); firstv[inv]=np.arange(len(inv)); fl=fill.ravel(); base=len(g.V); own=firstv[fl].reshape(-1,3)
    # one colour per closing triangle, taken from the corner most like the other two
    cc_=s['col'][fill]; pick=np.linalg.norm(cc_-cc_.mean(1,keepdims=True),axis=2).argmin(1) if len(fill) else np.zeros(0,int); uvf=np.repeat(g.UV[own[np.arange(len(own)),pick]],3,axis=0) if len(fill) else np.zeros((0,2))
    idx=np.r_[inv,fl]; pos_=Vn[idx]; 
    if nrm is None: nrm_=np.r_[g.N/np.maximum(np.linalg.norm(g.N,axis=1,keepdims=True),1e-9),N[fl]]
    else: nrm_=np.r_[s['Nfull'],Nn[fl]]
    faces=np.r_[s['Fo'],np.arange(len(fl)).reshape(-1,3)+base]
    used=np.unique(faces); remap=np.full(len(idx),-1); remap[used]=np.arange(len(used)); at={}
    at['POSITION']=g.add(pos_[used],'VEC3',5126); at['NORMAL']=g.add(nrm_[used],'VEC3',5126); at['TEXCOORD_0']=g.add(np.r_[g.UV,uvf][used],'VEC2',5126); at['JOINTS_0']=g.add(s['J4'][idx][used],'VEC4',5121); at['WEIGHTS_0']=g.add(s['W4'][idx][used],'VEC4',5126)
    g.prim['attributes']=at; g.prim['indices']=g.add(remap[faces].ravel(),'SCALAR',5125)
    Wd=world if world is not None else {k:(lambda M:M)(np.block([[g.world[i][:3,:3],np.array(s['P'][k])[:3,None]],[np.zeros((1,3)),np.ones((1,1))]])) for i,k in enumerate(g.names)}
    IB=[]
    for i,k in enumerate(g.names):
        M=Wd[k].copy(); IB.append(np.linalg.inv(M).T); node=g.nodes[g.joints[i]]; pa=g.par.get(g.joints[i]); PM=Wd[g.nodes[pa]['name']] if pa is not None and g.nodes[pa]['name'] in Wd else g.wm(pa) if pa is not None else np.eye(4); Lm=np.linalg.inv(PM)@M; node.pop('matrix',None); node['translation']=Lm[:3,3].tolist(); node['rotation']=quat(Lm[:3,:3]); node.pop('scale',None)
    g.skin['inverseBindMatrices']=g.add(np.array(IB).reshape(-1,16),'MAT4',5126)
    # the mesh node itself must not move the skin
    g.save(path)
def quat(R):
    from numpy import sqrt
    R=R/np.linalg.norm(R,axis=0); t=np.trace(R); 
    if t>0: S=sqrt(t+1)*2; q=[(R[2,1]-R[1,2])/S,(R[0,2]-R[2,0])/S,(R[1,0]-R[0,1])/S,S/4]
    else:
        i=int(np.argmax(np.diag(R))); j,k=(i+1)%3,(i+2)%3; S=sqrt(1+R[i,i]-R[j,j]-R[k,k])*2; q=[0]*4; q[i]=S/4; q[j]=(R[j,i]+R[i,j])/S; q[k]=(R[k,i]+R[i,k])/S; q[3]=(R[k,j]-R[j,k])/S
    q=np.array(q); return (q/np.linalg.norm(q)).tolist()
X_,Y_,Z_=np.eye(3)
def frame(d,h):
    x=d/np.linalg.norm(d); z=h-x*(h@x); z/=np.linalg.norm(z); return np.stack([x,np.cross(z,x),z],1)
def turn(d0,h0,d1,h1): return frame(np.array(d1,float),np.array(h1,float))@frame(np.array(d0,float),np.array(h0,float)).T
def mslerp(A,B,t):
    from scipy.spatial.transform import Rotation as Ro; r=Ro.from_matrix(A.T@B).as_rotvec()*t; return A@Ro.from_rotvec(r).as_matrix()
def stand(s,drop=.75):
    """World turn of every bone from the posed statue to a relaxed stand: trunk upright, legs straight, arms `drop` radians below level, cloth hanging."""
    P,g=s['P'],s['g']; D=lambda a,b:P[b]-P[a]; sh=D('upperarm.R','upperarm.L'); hp=D('thigh.R','thigh.L'); R={'root':np.eye(3)}
    R['hips']=turn(D('hips','spine'),hp,Y_,X_); R['spine']=turn(D('spine','chest'),hp/np.linalg.norm(hp)+sh/np.linalg.norm(sh),(0,1,-.06),X_); R['chest']=turn(D('chest','neck'),sh,(0,1,-.04),X_); R['neck']=turn(D('neck','head'),sh,(0,1,.25),X_)
    face=s['c'].get('face'); R['head']=turn(np.array(face[0],float),np.array(face[1],float),Z_,X_) if face else R['neck']
    for sd,k in(('L',1),('R',-1)):
        out=np.array([k*np.cos(drop),-np.sin(drop),0]); flat=np.array([k,0,0.]); th=np.cross(out,Z_); u,f,h,t=D(f'upperarm.{sd}',f'forearm.{sd}'),D(f'forearm.{sd}',f'hand.{sd}'),D(f'hand.{sd}',f'fingers1.{sd}'),D(f'hand.{sd}',f'thumb1.{sd}')
        n1=lambda v:v/np.linalg.norm(v); palm=n1(np.cross(h,t)); bend=np.cross(n1(u),n1(f)); sure=np.clip((np.linalg.norm(bend)-.15)/.25,0,1); hinge=n1(n1(bend)*sure+palm*(1-sure)) if sure>0 else palm
        R[f'upperarm.{sd}']=turn(u,hinge,out,th); el=turn(f,hinge,out,th); wr=turn(f,palm-f*(palm@f)/(f@f),out,th); R[f'forearm.{sd}']=mslerp(el,wr,.5); R[f'hand.{sd}']=turn(h,palm,out,th)
        R[f'clavicle.{sd}']=turn(D(f'clavicle.{sd}',f'upperarm.{sd}'),D('chest','neck'),(k,-.08,-.12),Y_)
        for b_ in('fingers1','fingers2','thumb1','thumb2'): R[f'{b_}.{sd}']=R[f'hand.{sd}']
        th_,sn,to=D(f'thigh.{sd}',f'shin.{sd}'),D(f'shin.{sd}',f'foot.{sd}'),D(f'foot.{sd}',f'toe.{sd}'); kb=np.cross(n1(sn),n1(th_)); kh=n1(kb); kh=kh if kh@np.cross(to,sn)>=0 or np.linalg.norm(kb)>.6 else -kh
        down=np.array([k*.03,-1,0]); R[f'thigh.{sd}']=turn(th_,kh,down,X_); R[f'shin.{sd}']=turn(sn,kh,down,X_); R[f'foot.{sd}']=turn(to,np.cross(to,sn),(k*.1,-.42,1),X_); R[f'toe.{sd}']=R[f'foot.{sd}']
    # rebuild the joints from the hips down
    par={k:(g.nodes[g.par[g.joints[i]]]['name'] if g.par.get(g.joints[i]) in g.joints else None) for i,k in enumerate(g.names)}; Q={}
    legs=np.linalg.norm(D('thigh.R','shin.R'))+np.linalg.norm(D('shin.R','foot.R'))
    for k in g.names:
        pa=par[k]
        if k not in R:
            R[k]=R[pa]
            if group(k)==6 and not k.startswith(('hair','fox')):
                nx=next((q for q in g.names if par[q]==k),None); d=(P[nx]-P[k]) if nx else (P[k]-P[pa]); d=R[pa]@d; o=Q[pa]+R[pa]@(P[k]-P[pa])-Q['hips']; o[1]=0; o=o/max(np.linalg.norm(o),.05)
                a_=n1(d); b_=n1(np.array([0,-1,0])+o*s['c'].get('flare',.18)); ax=np.cross(a_,b_); sn_=np.linalg.norm(ax); 
                if sn_>1e-6:
                    from scipy.spatial.transform import Rotation as Ro; R[k]=Ro.from_rotvec(ax/sn_*np.arctan2(sn_,a_@b_)).as_matrix()@R[pa]
        Q[k]=P[k] if pa is None else Q[pa]+R[pa]@(P[k]-P[pa])
    return R,Q
def bake(s,R,Q):
    g=s['g']; V,N=s['V'],s['N']; M=np.array([R[k] for k in g.names]); t=np.array([Q[k]-R[k]@s['P'][k] for k in g.names]); J,W=s['J4'],s['W4']; A=np.einsum('nk,nkab->nab',W,M[J]); T=np.einsum('nk,nka->na',W,t[J])
    unit=lambda v:v/np.maximum(np.linalg.norm(v,axis=1,keepdims=True),1e-9); s['Nfull']=unit(np.einsum('nab,nb->na',A[s['inv']],g.N)); return np.einsum('nab,nb->na',A,V)+T,unit(np.einsum('nab,nb->na',A,N))
def export_labels(s,path):
    """Writes the labels as rigid weights for a look at the segmentation."""
    g=s['g']; first=[next(i for i,k in enumerate(g.names) if group(k)==l) if any(group(k)==l for k in g.names) else 0 for l in range(8)]; first[1]=g.ix['head']; J=np.zeros((len(g.V),4),int); J[:,0]=np.array(first)[s['lab'][s['inv']]]; w=np.zeros((len(g.V),4)); w[:,0]=1; first
    at=g.prim['attributes']; at['JOINTS_0']=g.add(J,'VEC4',5121); at['WEIGHTS_0']=g.add(w,'VEC4',5126); g.save(path)
if __name__=='__main__':
    import time
    for id in sys.argv[1].split(','):
        t=time.time(); s=refit(id); f0=len(s['F']); 
        if len(sys.argv)>2: export_labels(s,f'{HERE}/out/{id}.glb'); continue
        close(s); weigh(s); print(id,'relabelled',int((s['lab']!=s['old']).sum()),'of',len(s['V']),'faces',f0,'cut',s['cut'],'loops',s['loops'],'filled',len(s['fill']),round(time.time()-t,1),'s'); 
        if s['c'].get('crouch'):
            R,Q=stand(s); pos,nrm=bake(s,R,Q); low=pos[np.isin(s['lab'],[4,5])][:,1].min(); mid=Q['hips']*[1,0,1]; pos=pos-np.array([mid[0],low,mid[2]]); Wd={}
            for i,k in enumerate(s['g'].names): M=np.eye(4); M[:3,:3]=R[k]@s['g'].world[i][:3,:3]; M[:3,3]=Q[k]-[mid[0],low,mid[2]]; Wd[k]=M
            z0=s['c'].get('press'); m=(s['lab']==6)&(pos[:,2]>z0)&(pos[:,1]<Q['spine'][1]-low); pos[m,2]=z0+(pos[m,2]-z0)*.3
            if 'root' in Wd: Wd['root'][:3,3]=0
            write(s,f'{HERE}/out/{id}.glb',pos,nrm,Wd)
        else: write(s,f'{HERE}/out/{id}.glb')
