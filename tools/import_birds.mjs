// Usage: node tools/import_birds.mjs <source directory> <meshopt decoder.mjs>
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
const [source, decoderPath] = process.argv.slice(2);
const {MeshoptDecoder} = await import(pathToFileURL(path.resolve(decoderPath)));
await MeshoptDecoder.ready;
const out = fileURLToPath(new URL('../web/models/', import.meta.url));

function pack(folder, breed, stage) {
  const dir = path.join(source, folder);
  const src = fs.readFileSync(path.join(dir, 'mesh.glb'));
  const end = 20 + src.readUInt32LE(12);
  const doc = JSON.parse(src.subarray(20, end));
  const bin = src.subarray(end + 8);
  const chunks = [], views = [], accessors = [];
  const usedViews = new Map(), usedAccessors = new Map();
  let size = 0;

  function append(bytes, properties = {}) {
    chunks.push(Buffer.alloc((4 - size % 4) % 4));
    size = (size + 3) & ~3;
    views.push({...properties, buffer: 0, byteOffset: size, byteLength: bytes.length});
    chunks.push(bytes);
    size += bytes.length;
    return views.length - 1;
  }
  function view(index) {
    if (usedViews.has(index)) return usedViews.get(index);
    const v = doc.bufferViews[index], ext = v.extensions?.EXT_meshopt_compression;
    let bytes;
    if (ext) {
      const offset = ext.byteOffset ?? 0;
      bytes = Buffer.alloc(ext.count * ext.byteStride);
      MeshoptDecoder.decodeGltfBuffer(bytes, ext.count, ext.byteStride,
        bin.subarray(offset, offset + ext.byteLength), ext.mode, ext.filter);
    } else {
      const offset = v.byteOffset ?? 0;
      bytes = bin.subarray(offset, offset + v.byteLength);
    }
    usedViews.set(index, bytes);
    return bytes;
  }
  function accessor(index) {
    if (usedAccessors.has(index)) return usedAccessors.get(index);
    const a = doc.accessors[index];
    if (a.sparse) throw Error('Unexpected sparse accessor');
    const v = doc.bufferViews[a.bufferView];
    const components = {SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[a.type];
    const width = components * ({5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}[a.componentType]);
    const bytes = view(a.bufferView), stride = v.byteStride ?? width;
    const compact = Buffer.alloc(width*a.count), offset = a.byteOffset ?? 0;
    for(let i=0;i<a.count;i++) bytes.copy(compact,i*width,offset+i*stride,offset+i*stride+width);
    const result = accessors.push({...a, byteOffset:0,
      bufferView:append(compact,v.target?{target:v.target}:{})}) - 1;
    usedAccessors.set(index, result);
    return result;
  }
  for (const mesh of doc.meshes) for (const p of mesh.primitives) {
    for (const [key, index] of Object.entries(p.attributes)) p.attributes[key] = accessor(index);
    p.indices = accessor(p.indices);
  }
  for (const skin of doc.skins) skin.inverseBindMatrices = accessor(skin.inverseBindMatrices);
  const keep = {chick_idle01:'Idle', chick_react01:'React', chick_sleep_loop01:'Sleep', chick_walk:'Walk'};
  doc.animations = doc.animations.filter(a => a.name.includes('/world/') && keep[a.name.split('/').pop()]);
  for (const a of doc.animations) {
    a.name = keep[a.name.split('/').pop()];
    for (const s of a.samplers) {s.input = accessor(s.input); s.output = accessor(s.output);}
  }
  // Models load locally, including their textures and animation clips.
  for (const im of doc.images) {
    const texture = stage !== 'chick' && im.uri.includes('_color_psd_') ? 'plumage.webp' : im.uri;
    im.bufferView = append(fs.readFileSync(path.join(dir, texture)));
    im.mimeType = 'image/webp';
    delete im.uri;
  }
  for (const t of doc.textures) {
    t.extensions = {EXT_texture_webp: {source: t.source}};
    delete t.source;
  }
  for (const m of doc.materials) {
    delete m.extras;
    m.pbrMetallicRoughness.metallicFactor = 0;
    delete m.pbrMetallicRoughness.metallicRoughnessTexture;
    m.pbrMetallicRoughness.roughnessFactor = .92;
  }
  const scene = doc.scenes[doc.scene ?? 0];
  const factor = stage === 'chick' ? .42 : 1;
  scene.nodes = [doc.nodes.push({name:stage,scale:[factor,factor,factor],children:scene.nodes})-1];
  doc.asset.copyright = 'Valve Corporation. Local visual study; source: cs2inspect.skin/pets.';
  doc.bufferViews = views; doc.accessors = accessors;
  doc.extensionsUsed = doc.extensionsRequired = ['EXT_texture_webp'];
  doc.buffers = [{byteLength:size}];
  const json = Buffer.from(JSON.stringify(doc));
  const jp = Buffer.alloc((4-json.length%4)%4,32), bp=Buffer.alloc((4-size%4)%4);
  const header = Buffer.alloc(20), binHeader=Buffer.alloc(8);
  header.write('glTF'); header.writeUInt32LE(2,4);
  header.writeUInt32LE(28+json.length+jp.length+size+bp.length,8);
  header.writeUInt32LE(json.length+jp.length,12); header.write('JSON',16);
  binHeader.writeUInt32LE(size+bp.length); binHeader.write('BIN',4);
  const name = stage==='chick'?'chick':breed+'-'+stage;
  fs.writeFileSync(path.join(out,name+'.glb'), Buffer.concat([header,json,jp,binHeader,...chunks,bp]));
}
pack('chick', '', 'chick');
for (const [folder,breed] of [['chicken','catalana'],['chicken_polish','polish'],['chicken_silkie','silkie']])
  pack(folder,breed,'hen');

