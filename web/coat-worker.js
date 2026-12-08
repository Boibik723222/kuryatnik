import {appearance,colors,legendaryColor} from './bird-genetics.js?v=2';
import {addBirdMotions} from './bird-motion.js?v=7';

const clip=x=>Math.min(1,Math.max(0,x));
const smooth=x=>{const t=clip(x);return t*t*(3-2*t)};
const mix=(a,b,t)=>a+(b-a)*t;
const ivory=[235,230,218];
const anchors=[[0,.352,.088],[0,.293,.014],[0,.214,.122]];
function spot(x,y,z,pattern){
  const [cx,cy,cz]=anchors[pattern];
  const r=((x-cx)/.024)**2+((y-cy)/.027)**2+((z-cz)/.026)**2;
  return .86*smooth((1.24-r)/1.10);
}
function hash(x,y,z) {
  let n=Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791);
  n=Math.imul(n^(n>>>16),0x45d9f3b);
  return ((n^(n>>>16))>>>0)/4294967296;
}
function noise(x,y,z) {
  const i=Math.floor(x), j=Math.floor(y), k=Math.floor(z);
  const u=smooth(x-i), v=smooth(y-j), w=smooth(z-k);
  return mix(
    mix(mix(hash(i,j,k),hash(i+1,j,k),u),mix(hash(i,j+1,k),hash(i+1,j+1,k),u),v),
    mix(mix(hash(i,j,k+1),hash(i+1,j,k+1),u),mix(hash(i,j+1,k+1),hash(i+1,j+1,k+1),u),v),w
  );
}
function plumage(x,y,z,g,silkie,luma) {
  // Pigment follows feather tracts in rest space, including across UV islands.
  const flank=Math.abs(x), seed=g.phase*187, scale=g.frequency;
  const cloud=noise(x*22*scale+seed,y*27*scale,z*19*scale);
  const edge=noise(x*84*scale,y*98*scale+seed,z*63*scale);
  const variation=.70*cloud+.30*edge;
  const neck=smooth((z-.011)/.059)*smooth((y-.187)/.112);
  const tail=smooth((-.072-z)/.091);
  const wing=smooth((flank-.044)/.043)*smooth((.063-z)/.12)*smooth((y-.09)/.054);
  let ink=.085*cloud,light=0;
  if(g.pattern===0){
    const hood=smooth((neck+(variation-.5)*.21-.35)/.53);
    ink+=.28*(1-hood);
    light=.93*hood;
  } else if(g.pattern===1){
    const flights=smooth((Math.max(wing,tail)+(variation-.5)*.24-.37)/.47);
    ink+=flights*(silkie?.57:.70);
    light=.23*neck*(1-flights);
  } else {
    const clusters=.22*wing+.17*tail;
    const patch=variation+clusters-.065*smooth((luma-90)/120);
    ink+=.65*smooth((patch-.49)/.19);
    light+=.58*smooth((.46-patch)/.20);
  }
  if(g.collar){
    const hackle=smooth((y+(edge-.5)*.026-.181)/.047)*smooth((.305-y)/.069)*smooth((z-.022)/.052);
    ink+=.22*hackle;
    light*=1-.43*hackle;
  }
  if(g.tips){
    const tips=smooth((-.153-z+(variation-.5)*.078)/.059);
    light=Math.max(light,.65*tips);
  }
  return {ink,light};
}
function splitEyelids(doc,bin) {
  const prim=doc.meshes[0].primitives[0];
  const read=(index,ArrayType,width)=>{
    const acc=doc.accessors[index], view=doc.bufferViews[acc.bufferView];
    return new ArrayType(bin.buffer,bin.byteOffset+view.byteOffset+(acc.byteOffset||0),acc.count*width);
  };
  const faces=read(prim.indices,Uint16Array,1);
  const joints=read(prim.attributes.JOINTS_0,Uint8Array,4);
  const weights=read(prim.attributes.WEIGHTS_0,Uint8Array,4);
  const lidJoints=doc.skins[0].joints.map(i=>doc.nodes[i].name.startsWith('eyeLid'));
  const lidVertex=Uint8Array.from({length:weights.length/4},(_,i)=>{
    let total=0,lids=0;
    for(let j=i*4;j<i*4+4;j++){
      total+=weights[j];
      if(lidJoints[joints[j]])lids+=weights[j];
    }
    return lids>total/2;
  });
  const body=[],lids=[];
  for(let i=0;i<faces.length;i+=3){
    const a=faces[i], b=faces[i+1], c=faces[i+2];
    (lidVertex[a]&&lidVertex[b]&&lidVertex[c]?lids:body).push(a,b,c);
  }
  return lids.length?[new Uint16Array(body),new Uint16Array(lids)]:null;
}
const cache=new Map();
async function getSource(file){
  if(cache.has(file))return cache.get(file);
  async function fetchOk(url){const r=await fetch(url);if(!r.ok)throw Error(url);return r}
  const prefix='models/'+file.replace('-hen','');
  const [r,m,overlay]=await Promise.all([
    fetchOk('models/'+file+'.glb?v=studio2'),fetchOk(prefix+'-uv.gz?v=4'),fetchOk(prefix+'-anatomy.png?v=5')
  ]);
  const anatomy=await createImageBitmap(await overlay.blob());
  const axes=await new Response(m.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const count=anatomy.width*anatomy.height, row=anatomy.width*4;
  const xyz=new Uint16Array(axes,0,count*4);
  for(let i=4;i<xyz.length;i+=4){
    if(i%row===0)continue;
    for(let c=0;c<4;c++)xyz[i+c]+=xyz[i+c-4];
  }
  const bytes=await r.arrayBuffer(), end=20+new DataView(bytes).getUint32(12,true);
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,end-20)));
  const bin=new Uint8Array(bytes,end+8,doc.buffers[0].byteLength);
  const source={xyz,gutterX:new Int8Array(axes,count*8,count),
    gutterY:new Int8Array(axes,count*9,count),doc,bin,anatomy,faces:file==='chick'?null:splitEyelids(doc,bin)};
  cache.set(file,source);return source;
}
async function make(file,seed,legendary) {
  const source=await getSource(file), {xyz,gutterX,gutterY,bin}=source;
  const doc=structuredClone(source.doc), g=appearance(seed), rgb=legendary?legendaryColor:colors[g.color][1];
  const chick=file==='chick', silkie=file==='silkie-hen';
  const chunks=[bin];let size=bin.byteLength;
  function append(data){
    const padding=(4-size%4)%4;chunks.push(new Uint8Array(padding),data);size+=padding;
    const id=doc.bufferViews.push({buffer:0,byteOffset:size,byteLength:data.byteLength})-1;
    size+=data.byteLength;return id;
  }
  const im=doc.images[doc.textures[doc.materials[0].pbrMetallicRoughness.baseColorTexture.index].extensions.EXT_texture_webp.source];
  const view=doc.bufferViews[im.bufferView];
  const bitmap=await createImageBitmap(new Blob([bin.subarray(view.byteOffset,view.byteOffset+view.byteLength)],{type:im.mimeType}));
  const canvas=new OffscreenCanvas(bitmap.width,bitmap.height),ctx=canvas.getContext('2d');
  ctx.drawImage(bitmap,0,0);bitmap.close();
  const pix=ctx.getImageData(0,0,canvas.width,canvas.height),p=pix.data;
  const count=canvas.width*canvas.height;
  const tone=Uint8Array.from({length:count},(_,i)=>.299*p[i*4]+.587*p[i*4+1]+.114*p[i*4+2]);
  for(let i=0;i<p.length;i+=4){
    if(xyz[i+3]<=1)continue;
    let weight=smooth((xyz[i+3]-1)/65534);
    const X=xyz[i]/65535*.4-.20,Y=xyz[i+1]/65535*.52-.04,Z=xyz[i+2]/65535*.56-.30;
    const luma=tone[i/4];
    let ink=0,light=0;
    if(chick){weight*=spot(X,Y,Z,g.pattern);if(!weight)continue}
    else{
      ({ink,light}=plumage(X,Y,Z,g,silkie,luma));
    }
    for(let c=0;c<3;c++){
      const base=rgb[c]*(1-ink);
      const pigment=mix(base,ivory[c],light);
      const colored=pigment*(.36+.80*luma/219);
      p[i+c]+=weight*(colored-p[i+c]);
    }
  }
  ctx.putImageData(pix,0,0);
  ctx.drawImage(source.anatomy,0,0,canvas.width,canvas.height);
  const padded=ctx.getImageData(0,0,canvas.width,canvas.height);
  const pixels=new Uint32Array(padded.data.buffer);
  for(let i=0;i<count;i++){
    if(xyz[i*4+3]===0&&gutterX[i]!==127){
      pixels[i]=pixels[i+gutterY[i]*canvas.width+gutterX[i]];
    }
  }
  ctx.putImageData(padded,0,0);
  const tex=await canvas.convertToBlob({type:'image/png'});
  const baseColor=doc.materials[0].pbrMetallicRoughness.baseColorTexture;
  const colorImage=doc.images.push({...im,mimeType:tex.type,bufferView:append(new Uint8Array(await tex.arrayBuffer()))})-1;
  const originalTexture=doc.textures[baseColor.index];
  baseColor.index=doc.textures.push({sampler:originalTexture.sampler,source:colorImage})-1;
  if(source.faces){
    const mesh=doc.meshes[0], prim=mesh.primitives[0];
    const material=doc.materials.push(structuredClone(source.doc.materials[0]))-1;
    const indices=faces=>doc.accessors.push({
      bufferView:append(new Uint8Array(faces.buffer)),componentType:5123,count:faces.length,type:'SCALAR'
    })-1;
    prim.indices=indices(source.faces[0]);
    mesh.primitives.push({...prim,indices:indices(source.faces[1]),material});
  }
  // Fluff cards reuse a shared UV island. Localize their marking in rest-space instead.
  if(chick){
    const prim=doc.meshes[0].primitives[1],acc=doc.accessors[prim.attributes.POSITION],v=doc.bufferViews[acc.bufferView];
    const points=new Float32Array(bin.buffer,bin.byteOffset+v.byteOffset+(acc.byteOffset||0),acc.count*3);
    const tint=new Uint8Array(acc.count*4);
    for(let j=0;j<acc.count;j++){
      const w=spot(points[3*j],points[3*j+1],points[3*j+2],g.pattern);
      for(let c=0;c<3;c++)tint[4*j+c]=255*(1-w*(1-(rgb[c]/255)**2));
      tint[4*j+3]=255;
    }
    prim.attributes.COLOR_0=doc.accessors.push({bufferView:append(tint),componentType:5121,normalized:true,count:acc.count,type:'VEC4'})-1;
  }
  addBirdMotions(doc,bin,append);
  doc.buffers[0].byteLength=size;
  const json=new TextEncoder().encode(JSON.stringify(doc)), jp=(4-json.length%4)%4,bp=(4-size%4)%4;
  function words(...n){return new Uint32Array(n)}
  return new Blob([words(0x46546c67,2,28+json.length+jp+size+bp,json.length+jp,0x4e4f534a),json,
    new Uint8Array(jp).fill(32),words(size+bp,0x004e4942),...chunks,new Uint8Array(bp)],{type:'model/gltf-binary'});
}
self.onmessage=async({data:{id,file,seed,legendary}})=>{try{self.postMessage({id,blob:await make(file,seed,legendary)})}catch(e){self.postMessage({id,error:String(e)})}};

