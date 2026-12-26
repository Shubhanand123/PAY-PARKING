# glb_<name>.glb (from glb.py) -> <out>/<name>.bin + <name>.webp, the small format src/customer/web/pass3d.ts reads.
import sys,json,struct,io,numpy as np
from PIL import Image
n,out=sys.argv[1:3]; b=open(f'glb_{n}.glb','rb').read(); jl=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+jl]); D=b[28+jl:]
C={5126:np.float32,5123:np.uint16,5125:np.uint32}; K={'SCALAR':1,'VEC2':2,'VEC3':3}
def acc(i): a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); k=K[a['type']]; return np.frombuffer(D,C[a['componentType']],a['count']*k,o).reshape(-1,k)
p=j['meshes'][0]['primitives']; assert len(p)==1; p=p[0]; A=p['attributes']; P,N,U,I=acc(A['POSITION']),acc(A['NORMAL']),acc(A['TEXCOORD_0']),acc(p['indices']).ravel()
nd=next(x for x in j['nodes'] if 'mesh' in x); q=nd.get('rotation',[0,0,0,1]); x,y,z,w=q
R=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]]); P=(P*np.array(nd.get('scale',[1,1,1])))@R.T; N=N@R.T
assert len(P)<65536,len(P); lo=P.min(0); sz=P.max(0)-lo
f=struct.pack('<II6f',len(P),len(I),*lo,*sz)+np.pad(np.round((P-lo)/sz*65535),((0,0),(0,1))).astype('<u2').tobytes()+np.pad(np.round(np.clip(N,-1,1)*127),((0,0),(0,1))).astype('i1').tobytes()+np.round(np.clip(U,0,1)*65535).astype('<u2').tobytes()+I.astype('<u2').tobytes()
open(f'{out}/{n}.bin','wb').write(f); v=j['bufferViews'][j['images'][0]['bufferView']]; Image.open(io.BytesIO(D[v.get('byteOffset',0):][:v['byteLength']])).convert('RGB').resize((768,768),Image.LANCZOS).save(f'{out}/{n}.webp',quality=82); print(n,len(P),len(f))
