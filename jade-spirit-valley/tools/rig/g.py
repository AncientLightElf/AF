"""Minimal GLB access for skinned heroes: read arrays, write joints/weights/positions back."""
import json, struct, io, numpy as np
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}; NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def qmat(q):
    x,y,z,w=q; return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
class Glb:
    def __init__(s,path):
        b=open(path,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; s.j=json.loads(b[20:20+n]); s.bin=bytearray(b[28+n:]); j=s.j
        s.nodes=j['nodes']; s.par={c:i for i,k in enumerate(s.nodes) for c in k.get('children',[])}; s.skin=j['skins'][0]; s.joints=s.skin['joints']; s.names=[s.nodes[i]['name'] for i in s.joints]; s.ix={n:i for i,n in enumerate(s.names)}
        s.prim=[p for m in j['meshes'] for p in m['primitives']][0]; a=s.prim['attributes']
        s.V=s.acc(a['POSITION']).astype(float); s.N=s.acc(a['NORMAL']).astype(float); s.UV=s.acc(a['TEXCOORD_0']).astype(float); s.J=s.acc(a['JOINTS_0']).astype(int); s.W=s.acc(a['WEIGHTS_0']).astype(float); s.W/=s.W.sum(1,keepdims=True); s.F=s.acc(s.prim['indices']).reshape(-1,3).astype(int)
        s.IB=s.acc(s.skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1).astype(float); s.world=[s.wm(i) for i in s.joints]; s.P={n:s.world[k][:3,3] for k,n in enumerate(s.names)}
        s.V=np.einsum('nk,nkab,nb->na',s.W,(np.array(s.world)@s.IB)[s.J][:,:,:3,:],np.c_[s.V,np.ones(len(s.V))])  # bind pose in metres
    def acc(s,i):
        a=s.j['accessors'][i]; v=s.j['bufferViews'][a['bufferView']]; t=CT[a['componentType']]; n=NC[a['type']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); st=v.get('byteStride') or n*t().itemsize
        r=np.ndarray((a['count'],n),t,bytes(s.bin),o,(st,t().itemsize)).copy()
        if a.get('normalized'): r=r/np.iinfo(t).max
        return r[:,0] if n==1 else r
    def local(s,i):
        n=s.nodes[i]; M=np.eye(4)
        if 'matrix' in n: return np.array(n['matrix']).reshape(4,4).T
        M[:3,:3]=qmat(n.get('rotation',[0,0,0,1]))*np.array(n.get('scale',[1,1,1])); M[:3,3]=n.get('translation',[0,0,0]); return M
    def wm(s,i):
        M=s.local(i)
        while i in s.par: i=s.par[i]; M=s.local(i)@M
        return M
    def image(s):
        from PIL import Image
        m=s.j['materials'][s.prim['material']]; t=s.j['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]; k=t.get('source',t.get('extensions',{}).get('EXT_texture_webp',{}).get('source')); v=s.j['bufferViews'][s.j['images'][k]['bufferView']]; o=v.get('byteOffset',0)
        return Image.open(io.BytesIO(bytes(s.bin[o:o+v['byteLength']]))).convert('RGB')
    def add(s,arr,typ,ct,norm=False,target=None):
        while len(s.bin)%4: s.bin.append(0)
        o=len(s.bin); d=arr.astype(CT[ct]).tobytes(); s.bin+=d; s.j['bufferViews'].append({'buffer':0,'byteOffset':o,'byteLength':len(d)}); a={'bufferView':len(s.j['bufferViews'])-1,'componentType':ct,'count':len(arr),'type':typ}
        if norm: a['normalized']=True
        if typ=='VEC3': a['min']=arr.min(0).tolist(); a['max']=arr.max(0).tolist()
        s.j['accessors'].append(a); return len(s.j['accessors'])-1
    def save(s,path):
        while len(s.bin)%4: s.bin.append(0)
        s.j['buffers'][0]['byteLength']=len(s.bin); t=json.dumps(s.j).encode(); t+=b' '*(-len(t)%4)
        open(path,'wb').write(b'glTF'+struct.pack('<II',2,28+len(t)+len(s.bin))+struct.pack('<I',len(t))+b'JSON'+t+struct.pack('<I',len(s.bin))+b'BIN\0'+bytes(s.bin))
