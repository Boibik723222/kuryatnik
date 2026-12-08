"""Bake rest-pose coordinates in plumage UV space. Black texels protect bare skin."""
import json
import io
import struct
from pathlib import Path

import numpy as np
from PIL import Image
from bird_anatomy import anatomy

ROOT = Path(__file__).resolve().parents[1] / 'web' / 'models'
for name in ('chick','catalana', 'polish', 'silkie'):
    data = (ROOT / ('chick.glb' if name=='chick' else name + '-hen.glb')).read_bytes()
    end = 20 + struct.unpack_from('<I', data, 12)[0]
    doc = json.loads(data[20:end])
    buf = data[end + 8:]

    def read(index):
        a = doc['accessors'][index]
        view = doc['bufferViews'][a['bufferView']]
        width = {'VEC3': 3, 'VEC2': 2, 'VEC4': 4, 'SCALAR': 1}[a['type']]
        dtype = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}[a['componentType']]
        return np.frombuffer(buf, dtype, a['count'] * width,
                             view.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, width)

    prim = doc['meshes'][0]['primitives'][0]
    attr = prim['attributes']
    pos, uv, joints, weights = [read(attr[k]) for k in ('POSITION','TEXCOORD_0','JOINTS_0','WEIGHTS_0')]
    if name=='chick':
        for anchor in [(0,.352,.083),(0,.29,.039),(0,.21,.125)]:
            print('Chick marking',pos[np.linalg.norm(pos-anchor,axis=1).argmin(0)])
    bones = [doc['nodes'][i]['name'].lower() for i in doc['skins'][0]['joints']]
    protected = ('eye','beak','gobbler','foot','pinky','talon','index','middle','leg_2')
    if name == 'catalana':
        protected += ('headtop',)
    bare = np.array([bone.startswith(protected) for bone in bones])
    mask = 1 - (bare[joints] * weights).sum(1) / np.maximum(1e-6, weights.sum(1))
    groups = [('foot','pinky','talon','index','middle','leg_2'), ('beak',),
              ('gobbler','headtop') if name=='catalana' else ('gobbler',), ('eye',)]
    region = np.column_stack([(np.array([b.startswith(g) for b in bones])[joints]*weights).sum(1)
                              / np.maximum(weights.sum(1),1e-6) for g in groups])
    source_view = doc['bufferViews'][doc['images'][0]['bufferView']]
    start=source_view['byteOffset']
    gray=np.asarray(Image.open(io.BytesIO(buf[start:start+source_view['byteLength']])).convert('L'))
    height,width=gray.shape
    uv=uv*[width,height]-.5
    fixed=np.zeros((height,width,4),dtype='uint8')
    atlas=np.zeros((height,width,4),dtype='<u2')
    covered=np.zeros((height,width),dtype=bool)
    lids=np.array([b.startswith('eyelid') for b in bones])
    lid_vertex=(lids[joints]*weights).sum(1) > .5*weights.sum(1)
    for tri in read(prim['indices']).reshape(-1,3):
        # Adult eyelids retain the original material. Some of their UVs overlap
        # visible feathers, which need their own rest-space coordinates here.
        if name!='chick' and lid_vertex[tri].all(): continue
        a,b,c = uv[tri]
        lo = np.maximum(0,np.ceil(uv[tri].min(0)).astype(int))
        hi = np.minimum([width-1,height-1],np.floor(uv[tri].max(0)).astype(int))
        if np.any(lo > hi): continue
        dx,dy = b-a
        ex,ey = c-a
        det = dx*ey-dy*ex
        if abs(det)<1e-8: continue
        yy,xx=np.mgrid[lo[1]:hi[1]+1,lo[0]:hi[0]+1]
        u=((xx-a[0])*ey-(yy-a[1])*ex)/det
        v=(dx*(yy-a[1])-dy*(xx-a[0]))/det
        inside=(u>=0)&(v>=0)&(u+v<=1)
        bary=np.stack((1-u-v,u,v),axis=-1)[inside]
        xyz=bary@pos[tri]
        py,px=yy[inside],xx[inside]
        fixed[py,px]=anatomy(xyz,bary@region[tri],gray[py,px].astype(float),name)
        # A nonzero alpha denotes a real surface texel, including fixed anatomy.
        encoded=np.clip((xyz+[.20,.04,.30])/[.40,.52,.56]*65535,0,65535)
        alpha=1+np.clip(bary@mask[tri],0,1)*65534
        atlas[py,px]=np.column_stack((encoded,alpha)).astype('<u2')
        covered[py,px]=True
    # A nearest covered texel provides each UV island with a sampling gutter.
    # Store indices so the browser can fill gutters with the final seed color.
    pixel=np.arange(height*width,dtype='<u4').reshape(height,width)
    gutter=np.where(covered,pixel,0xffffffff).astype('<u4')
    for _ in range(12):
        source=gutter.copy()
        for dy,dx in ((-1,0),(1,0),(0,-1),(0,1),(-1,-1),(-1,1),(1,-1),(1,1)):
            dst=(slice(max(0,dy),min(height,height+dy)),slice(max(0,dx),min(width,width+dx)))
            src=(slice(max(0,-dy),min(height,height-dy)),slice(max(0,-dx),min(width,width-dx)))
            target,near=gutter[dst],source[src]
            use=(target==0xffffffff)&(near!=0xffffffff)
            target[use]=near[use]
    # Store data losslessly; no color management or premultiplication of mask bytes.
    import gzip
    delta=np.diff(atlas,axis=1,prepend=np.zeros((height,1,4),dtype='<u2'))
    holes=gutter==0xffffffff
    dy=np.where(holes,127,gutter.astype(np.int32)//width-pixel.astype(np.int32)//width).astype('int8')
    dx=np.where(holes,127,gutter.astype(np.int32)%width-pixel.astype(np.int32)%width).astype('int8')
    packed=delta.tobytes()+dx.tobytes()+dy.tobytes()
    (ROOT/(name+'-uv.gz')).write_bytes(gzip.compress(packed,compresslevel=5,mtime=0))
    Image.fromarray(fixed).save(ROOT/(name+'-anatomy.png'),optimize=True)

