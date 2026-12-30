import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np; from g import Glb; from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components as cc
M=os.path.join(os.path.dirname(os.path.abspath(__file__)),'in/')
for id in sys.argv[1:]:
    g=Glb(M+id+'.glb'); key,inv=np.unique(np.round(g.V,5),axis=0,return_inverse=True); inv=inv.ravel(); F=inv[g.F]; e=np.r_[F[:,:2],F[:,1:],F[:,[2,0]]]; n=len(key)
    k,l=cc(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)),False); c=np.bincount(l); k2,_=cc(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)),False)
    e2=np.sort(e,1); u,m=np.unique(e2,axis=0,return_counts=True); s=np.sort(c)[::-1]
    print(id,'verts',len(g.V),'welded',n,'comps',k,'largest',s[:8].tolist(),'open edges',int((m==1).sum()),'height',round(np.ptp(g.V[:,1]),2))
