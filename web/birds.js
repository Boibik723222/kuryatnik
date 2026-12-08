export const breeds = Object.freeze({catalana:'Catalana', polish:'Polish', silkie:'Silkie'});
export const stages = Object.freeze({chick:'Цыплёнок', hen:'Взрослая'});
const requests=new Map(), viewers=new WeakMap();
let worker, nextId=0;
function generate(file,seed,legendary){
  if(!worker){
    worker=new Worker(new URL('./coat-worker.js?v=plumage10',import.meta.url),{type:'module'});
    worker.onmessage=({data})=>{const request=requests.get(data.id);if(!request)return;
      requests.delete(data.id);if(data.error)request.reject(Error(data.error));else request.resolve(data.blob)};
    worker.onerror=()=>{for(const r of requests.values())r.reject(Error('Не удалось подготовить оперение'));
      requests.clear();worker.terminate();worker=null};
  }
  const id=++nextId;
  return new Promise((resolve,reject)=>{requests.set(id,{resolve,reject});worker.postMessage({id,file,seed,legendary})});
}
export async function showBird(viewer,breed,stage,seed,legendary=false){
  if(!Object.hasOwn(breeds,breed)||!Object.hasOwn(stages,stage))throw Error('Неизвестная модель');
  const file=stage==='chick'?'chick':breed+'-hen';
  const state=viewers.get(viewer)||{revision:0,url:null};viewers.set(viewer,state);
  const revision=++state.revision;
  viewer.alt=stage==='chick'?stages.chick:breeds[breed]+' · '+stages[stage];
  const blob=await generate(file,String(seed),legendary);
  if(revision!==state.revision||!viewer.isConnected)return;
  if(state.url)URL.revokeObjectURL(state.url);
  state.url=URL.createObjectURL(blob);
  viewer.setAttribute('animation-name','Idle');
  viewer.setAttribute('camera-orbit','-36deg 84deg auto');
  viewer.src=state.url;
}
export function releaseBird(viewer){
  const state=viewers.get(viewer);
  if(state){state.revision++;if(state.url)URL.revokeObjectURL(state.url);viewers.delete(viewer)}
}

