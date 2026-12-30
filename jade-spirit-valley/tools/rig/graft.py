"""Shirayume kneels on her own feet, so standing her up needs legs the statue never had: plain ones in her skin, with her gold claws. Then human motion for the new stand."""
import json,sys,numpy as np
from scipy.spatial.transform import Rotation as Ro
HERE=__file__.rsplit('/',1)[0]; sys.path.insert(0,HERE)
from g import Glb; import refit as rf
unit=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9); ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
K=1.12; id='shirayume'
g=Glb(f'{HERE}/out/{id}.glb'); f=json.load(open(f'{HERE}/foxlegs.json')); im=np.asarray(g.image()).astype(float); H,W_=im.shape[:2]; grp=np.array([rf.group(k) for k in g.names])
px=(np.mod(g.UV,1)*[W_,H]).astype(int).clip(0,[W_-1,H-1]); col=im[px[:,1],px[:,0]]; own=grp[g.J[np.arange(len(g.V)),g.W.argmax(1)]]
def swatch(m,goal=None,r=10):
    """Texture point of the most even patch near the wanted colour."""
    i=np.where(m)[0]; goal=np.median(col[i],0) if goal is None else np.array(goal,float); i=i[np.argsort(np.linalg.norm(col[i]-goal,axis=1))[:400]]
    best=min(i,key=lambda v:im[max(0,px[v,1]-r):px[v,1]+r+1,max(0,px[v,0]-r):px[v,0]+r+1].reshape(-1,3).std(0).sum()); print('swatch',col[best].round(),goal.round()); return g.UV[best]
skin=swatch(np.isin(own,[4,5,2,3,0])&(col[:,0]>150)&(col[:,0]-col[:,2]>15),(212,184,170)); hand=np.isin(own,[2,3]); gold=swatch(hand&(col[:,0]-col[:,2]>70),(190,130,55),3); cloth=swatch((own==6)&(np.ptp(col,axis=1)<60)&(col.min(1)>110),(192,176,150))
J={k:np.array(v) for k,v in f['joints'].items()}; parts=f['parts']; fl={}
for n,p in parts.items(): fl[n]=[np.array(p['pos']),unit(np.array(p['nrm'])),np.array(p['j']),np.array(p['w']),np.array(p['idx']).reshape(-1,3)]
V,N,j,w,idx=fl['stockings']; toes={}
for sd,k in(('L',1),('R',-1)):
    m=V[:,0]*k>0; an=J[f'foot_{sd}']; foot=m&(V[:,1]<an[1]-.02); heel=V[foot&(V[:,2]<an[2]+.03)][:,1].min(); ball=V[foot&(V[:,2]>an[2]+.09)]; pitch=np.arctan2(heel-ball[:,1].min(),.13); print(sd,'pitch',np.degrees(pitch).round(1))
    t=ss(an[1]+.05,an[1]-.05,V[:,1])*m; r=Ro.from_rotvec(np.c_[-pitch*t,np.zeros((len(V),2))]); V=np.where(m[:,None],r.apply(V-an)+an,V); N=np.where(m[:,None],r.apply(N),N)
floor=V[:,1].min(); top=(J['upperleg01_L'][1]-floor)*K; at=lambda v:(np.asarray(v)-[0,floor,J['upperleg01_L'][2]])*[K,K,K]
V=at(V); hip=g.P['hips'].copy(); down=np.array([0,top-hip[1],0]); print('legs',round(top,3),'body down',down[1].round(3))
P={}
for sd in 'LR':
    P[f'thigh.{sd}'],P[f'shin.{sd}'],P[f'foot.{sd}']=[at(J[f'{b}_{sd}']) for b in('upperleg01','lowerleg01','foot')]; a=P[f'foot.{sd}']; P[f'toe.{sd}']=np.array([a[0]*1.06,.025,a[2]+.125*K])
def weights(V,j,w):
    o=np.zeros((len(V),len(g.names)))
    for a in range(4):
        for i,nm in enumerate(f['names']):
            m=(j[:,a]==i)
            if m.any(): sd=nm[-1]; b=f'thigh.{sd}' if nm.startswith('upperleg') else f'shin.{sd}' if nm.startswith('lowerleg') else f'foot.{sd}' if nm.startswith(('foot','toe')) else 'hips'; o[m,g.ix[b]]+=w[m,a]
    for sd in 'LR': t=ss(P[f'toe.{sd}'][2]-.025,P[f'toe.{sd}'][2]+.025,V[:,2])*o[:,g.ix[f'foot.{sd}']]; o[:,g.ix[f'toe.{sd}']]+=t; o[:,g.ix[f'foot.{sd}']]-=t
    return o
add=[(V,N,np.tile(skin,(len(V),1)),weights(V,j,w),idx)]
Vt,Nt,jt,wt,it=fl['trousers']; Vt=at(Vt); Wt=weights(Vt,jt,wt); add.append((Vt,Nt,np.tile(cloth,(len(Vt),1)),Wt,it))
for sd,k in(('L',1),('R',-1)):
    fr=V[(V[:,0]*k>0)&(V[:,1]<.06)&(V[:,2]>P[f'toe.{sd}'][2])]; x0,x1=fr[:,0].min(),fr[:,0].max()
    for i in range(5):
        a,b=x0+(x1-x0)*i/5,x0+(x1-x0)*(i+1)/5; q=fr[(fr[:,0]>=a)&(fr[:,0]<b)]; tip=q[q[:,2].argmax()]; c=np.array([(a+b)/2,max(tip[1],.014),tip[2]-.008]); r=.0085; n=8; ang=np.arange(n)/n*2*np.pi; ring=c+np.c_[np.cos(ang)*r,np.sin(ang)*r*.8,np.zeros(n)]; mid=c+[0,.001,.014]+(ring-c)*.7; pt=c+[0,-.007,.03]
        cv=np.r_[ring,mid,[pt]]; cn=unit(np.r_[ring-c,ring-c,[[0,0,.01]]]); ci=[]
        for z in range(n): y=(z+1)%n; ci+=[(z,y,n+z),(y,n+y,n+z),(n+z,n+y,2*n)]
        o=np.zeros((len(cv),len(g.names))); o[:,g.ix[f'toe.{sd}']]=1; add.append((cv,cn,np.tile(gold,(len(cv),1)),o,np.array(ci)))
# the folded originals go, everything else comes down onto the new legs
leg=np.isin(own,[4,5]); F=g.F[~leg[g.F].any(1)]; body=g.V+down
pos,nrm,uv=[body],[unit(g.N)],[g.UV]; Wa=[(lambda o:(np.add.at(o,(np.arange(len(g.V))[:,None],g.J),g.W),o)[1])(np.zeros((len(g.V),len(g.names))))]; faces=[F]; b=len(body)
lg=np.where(np.isin(grp,[4,5]))[0]; Wa[0][:,g.ix['hips']]+=Wa[0][:,lg].sum(1); Wa[0][:,lg]=0
for v,n,u,o,i in add: pos.append(v);nrm.append(n);uv.append(u);Wa.append(o);faces.append(i+b);b+=len(v)
pos,nrm,uv,Wa,faces=map(np.concatenate,(pos,nrm,uv,Wa,faces)); top4=np.argsort(-Wa,1)[:,:4]; w4=np.take_along_axis(Wa,top4,1); w4/=w4.sum(1,keepdims=True); used=np.unique(faces); rm=np.full(len(pos),-1); rm[used]=np.arange(len(used))
g.prim['attributes']=dict(POSITION=g.add(pos[used],'VEC3',5126),NORMAL=g.add(nrm[used],'VEC3',5126),TEXCOORD_0=g.add(uv[used],'VEC2',5126),JOINTS_0=g.add(top4[used],'VEC4',5121),WEIGHTS_0=g.add(w4[used],'VEC4',5126)); g.prim['indices']=g.add(rm[faces].ravel(),'SCALAR',5125)
rest={}
for i,k in enumerate(g.names): M=g.world[i].copy(); M[:3,:3]=unit(M[:3,:3].T).T; M[:3,3]=P[k] if k in P else M[:3,3]+(down if k!='root' else 0); rest[k]=M
par={k:(g.nodes[g.par[g.joints[i]]]['name'] if g.par.get(g.joints[i]) in g.joints else None) for i,k in enumerate(g.names)}
IB=[]
for i,k in enumerate(g.names):
    n=g.nodes[g.joints[i]]; pa=g.par.get(g.joints[i]); PM=rest[par[k]] if par[k] else g.wm(pa) if pa is not None else np.eye(4); L=np.linalg.inv(PM)@rest[k]; n['translation']=L[:3,3].tolist(); n['rotation']=rf.quat(L[:3,:3]); IB.append(np.linalg.inv(rest[k]).T)
g.skin['inverseBindMatrices']=g.add(np.array(IB).reshape(-1,16),'MAT4',5126)
# --- motion: every bone turns away from the common stand exactly as it does on the lender
def lender(name):
    q=Glb(f'{HERE}/in/{name}.glb'); s=dict(P=q.P,g=q,c=dict(face=((0,0,1),(1,0,0)))); R,_=rf.stand(s); return q,{k:R[k]@unit(q.world[i][:3,:3].T).T for i,k in enumerate(q.names)}
def sample(q,clip,t):
    a=next(x for x in q.j['animations'] if x['name']==clip); L={}
    for c in a['channels']:
        s=a['samplers'][c['sampler']]; key=(clip,c['sampler']); 
        if key not in q.cache: q.cache[key]=(q.acc(s['input']).ravel(),q.acc(s['output']))
        ti,v=q.cache[key]; x=np.clip(t,ti[0],ti[-1]); b=min(np.searchsorted(ti,x,'right'),len(ti)-1); a_=max(b-1,0); u=0 if ti[b]==ti[a_] else (x-ti[a_])/(ti[b]-ti[a_]); p,r=v[a_],v[b]; path=c['target']['path']
        if path=='rotation' and p@r<0: r=-r
        z=p*(1-u)+r*u; L.setdefault(c['target']['node'],{})[path]=z/np.linalg.norm(z) if path=='rotation' else z
    return L
from g import qmat
CORE=[k for k in g.names if k=='root' or grp[g.ix[k]] in(0,1,2,3,4,5)]
def move(q,ref,src,name):
    a=next(x for x in q.j['animations'] if x['name']==src); end=max(q.acc(a['samplers'][c['sampler']]['input']).max() for c in a['channels']); n=max(2,round(end*30)); ts=np.linspace(0,end,n+1); rot={k:[] for k in CORE if k!='root'}; tr=[]; hs=top/q0hip[id_q(q)]
    for t in ts:
        L=sample(q,src,t); wq={}
        def wm(i):
            if i in wq: return wq[i]
            nd=q.nodes[i]; l=L.get(i,{}); M=np.eye(4); M[:3,:3]=qmat(l.get('rotation',nd.get('rotation',[0,0,0,1])))*np.array(nd.get('scale',[1,1,1])); M[:3,3]=l.get('translation',nd.get('translation',[0,0,0])); wq[i]=M if i not in q.par else wm(q.par[i])@M; return wq[i]
        Wd={'root':rest['root'][:3,:3]}
        for k in CORE:
            if k=='root': continue
            i=q.joints[q.ix[k]]; D=unit(wm(i)[:3,:3].T).T@ref[k].T; Wd[k]=D@rest[k][:3,:3]; qn=np.array(rf.quat(Wd[par[k]].T@Wd[k])); 
            if rot[k] and rot[k][-1]@qn<0: qn=-qn
            rot[k].append(qn)
        hp=wm(q.joints[q.ix['hips']])[:3,3]*hs; tr.append(np.linalg.inv(rest['root'])[:3,:3]@(hp-rest['root'][:3,3]))
    inp=g.add(ts,'SCALAR',5126); g.j['accessors'][inp]['min']=[0.]; g.j['accessors'][inp]['max']=[float(end)]; an=dict(name=name,samplers=[],channels=[])
    for k,v in rot.items(): an['samplers'].append(dict(input=inp,output=g.add(np.array(v),'VEC4',5126))); an['channels'].append(dict(sampler=len(an['samplers'])-1,target=dict(node=g.joints[g.ix[k]],path='rotation')))
    an['samplers'].append(dict(input=inp,output=g.add(np.array(tr),'VEC3',5126))); an['channels'].append(dict(sampler=len(an['samplers'])-1,target=dict(node=g.joints[g.ix['hips']],path='translation'))); return an
id_q=lambda q:q.tag; q0hip={}
def load(name):
    q,ref=lender(name); q.tag=name; q.cache={}; L=np.linalg.norm; q0hip[name]=np.mean([L(q.P[f'thigh.{s}']-q.P[f'shin.{s}'])+L(q.P[f'shin.{s}']-q.P[f'foot.{s}'])+max(q.P[f'foot.{s}'][1],.07) for s in 'LR']); return q,ref
A,M_,F_=load('assassin'),load('morvessa'),load('fenwillow')
MOVES=[(A,'idle','idle')] if '--plain' in sys.argv else []
own_={'claw1':(A,'dag1'),'claw2':(A,'dag2'),'claw3':(A,'dagspin'),'sting':(A,'throw'),'lash':(A,'dagx'),'rage':(A,'burst'),'evade':(A,'evade'),'idle':(A,'idle')}
for k in('walk','run','jump','fall','swim','tread','fly','ride','roll','climb','combat','mine','meditate','interact','hit','death','shoot','slash','slash2','slash3','thrust','spin','cast','skyward'): own_[k]=(A,k)
g.j['animations']=[move(*q,src,k) for k,(q,src) in own_.items()]
g.save(f'{HERE}/fin/{id}.glb'); print('verts',len(used),'faces',len(faces))
