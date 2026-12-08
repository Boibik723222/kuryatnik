const unit=[0,0,0,1], origin=[0,0,0];
const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const normalize=q=>q.map(x=>x/Math.hypot(...q));
const conjugate=([x,y,z,w])=>[-x,-y,-z,w];
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const times=(v,k)=>v.map(x=>x*k);
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const length=v=>Math.hypot(...v);
const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
function multiply([x,y,z,w],[a,b,c,d]){
  return [w*a+x*d+y*c-z*b,w*b-x*c+y*d+z*a,w*c+x*b-y*a+z*d,w*d-x*a-y*b-z*c];
}
function rotation(axis,degrees){
  const angle=degrees*Math.PI/360, q=[0,0,0,Math.cos(angle)];
  q[axis]=Math.sin(angle);
  return q;
}
const rotateVector=(q,v)=>multiply(multiply(q,[...v,0]),conjugate(q)).slice(0,3);
function aimRotation(from,to){
  const a=normalize(from),b=normalize(to);
  const cosine=dot(a,b);
  if(cosine<-.99999)return [...normalize(cross(a,Math.abs(a[0])<.75?[1,0,0]:[0,1,0])),0];
  return normalize([...cross(a,b),1+cosine]);
}
const smooth=t=>t*t*(3-2*t);
function hop(t,takeoff,touchdown,height){
  const phase=clamp((t-takeoff)/(touchdown-takeoff));
  return 4*height*phase*(1-phase);
}
function curve(t,keys,ease=smooth){
  const end=keys.findIndex(([time])=>time>t);
  if(end===-1)return keys.at(-1)[1];
  if(end===0)return keys[0][1];
  const [a,x]=keys[end-1], [b,y]=keys[end];
  return x+(y-x)*ease((t-a)/(b-a));
}
function turnHead(pose,yaw,pitch=0,tilt=0){
  pose.rotate('neck_0',1,yaw*.32);
  pose.rotate('neck_1',1,yaw*.25);
  pose.rotate('head',1,yaw*.43);
  pose.rotate('neck_0',0,pitch*.55);
  pose.rotate('head',0,pitch*.45);
  pose.rotate('head',2,tilt);
}
function blink(t,centers){
  return Math.max(0,...centers.map(at=>smooth(clamp(1-Math.abs(t-at)/(t<at?.07:.11)))));
}
function wings(pose,spread,stroke=0,fold=0,wrist=stroke,asymmetry=0){
  for(const [side,sign] of [['L',1],['R',-1]]){
    const opening=spread+sign*asymmetry;
    pose.rotate('clav_'+side,2,stroke*sign*.11);
    pose.rotate('wing_0_'+side,1,-opening*sign);
    pose.rotate('wing_0_'+side,2,stroke*sign);
    if(opening>28){
      const amount=smooth(clamp((opening-28)/50));
      const shoulder=stroke*Math.PI/180, tip=wrist*Math.PI/180;
      pose.aim('wing_0_'+side,'wing_1_'+side,[.92*sign*Math.cos(shoulder),Math.sin(shoulder),-.32],amount);
      pose.aim('wing_1_'+side,'wing_2_'+side,[.96*sign*Math.cos(tip),Math.sin(tip)*.85,-.27],amount);
    }
    pose.rotate('wing_1_'+side,1,fold*sign);
    pose.rotate('wing_2_'+side,2,wrist*.16*sign);
  }
}
function flight(pose,spread,stroke,tuck,wrist=stroke,asymmetry=0){
  wings(pose,spread,stroke,(88-spread)*.15,wrist,asymmetry);
  for(const side of ['L','R']){
    pose.rotate('leg_0_'+side,0,tuck*(side==='L'?36:30));
    pose.rotate('leg_1_'+side,0,-tuck*38);
    pose.rotate('leg_2_'+side,0,tuck*27);
    pose.rotate('foot_'+side,0,tuck*33);
  }
  turnHead(pose,0,-5*tuck);
}
function sulkPose(pose,yaw=-35){
  pose.turn(180+yaw);
  turnHead(pose,0,-15);
}
export function addBirdMotions(doc,bin,append){
  const names=new Map(doc.nodes.map((node,i)=>[node.name,i])), parents=[];
  doc.nodes.forEach((n,i)=>{for(const child of n.children||[])parents[child]=i});
  const scene=doc.scenes[doc.scene??0], modelRoot=scene.nodes[0];
  const scale=doc.nodes[modelRoot].scale?.[0]??1;
  const pathNode=doc.nodes.push({name:'Motion path',children:[modelRoot]})-1;
  scene.nodes=[pathNode];
  const offsets=new DataView(bin.buffer,bin.byteOffset,bin.byteLength);
  function read(index){
    const acc=doc.accessors[index], view=doc.bufferViews[acc.bufferView];
    const width={SCALAR:1,VEC3:3,VEC4:4}[acc.type], short=acc.componentType===5122;
    const start=(view.byteOffset||0)+(acc.byteOffset||0);
    return Array.from({length:acc.count},(_,frame)=>Array.from({length:width},(_,axis)=>{
      const i=frame*width+axis;
      return short?Math.max(-1,offsets.getInt16(start+i*2,true)/32767):offsets.getFloat32(start+i*4,true);
    }));
  }
  function floats(values,type,width){
    const array=new Float32Array(values);
    const accessor={bufferView:append(new Uint8Array(array.buffer)),componentType:5126,count:values.length/width,type};
    if(type==='SCALAR'){accessor.min=[values[0]];accessor.max=[values.at(-1)]}
    return doc.accessors.push(accessor)-1;
  }
  const originals=Object.fromEntries(doc.animations.map(a=>[a.name,a]));
  const tracks=originals.Idle.channels.map(({target})=>target);
  for(const bone of ['root','spine0','spine1','neck_0','neck_1','head','wing_0_L','wing_0_R','wing_1_L','wing_1_R',
    'wing_2_L','wing_2_R','clav_L','clav_R','leg_0_L','leg_0_R','leg_1_L','leg_1_R','leg_2_L','leg_2_R','foot_L','foot_R',
    'middle_0_L','middle_0_R','index_0_L','index_0_R','pinky_0_L','pinky_0_R','pelvic1',
    'headTopFront_0','headTopBack_0','gobbler_0_L','gobbler_0_R','eye_L','eye_R']){
    const node=names.get(bone);
    if(node!==undefined&&!tracks.some(track=>track.node===node&&track.path==='rotation'))tracks.push({node,path:'rotation'});
  }
  tracks.push(
    {node:pathNode,path:'translation'},{node:pathNode,path:'rotation'});
  const key=({node,path})=>node+':'+path;
  const indices=new Map(tracks.map((track,i)=>[key(track),i]));
  const trackOf=(name,path)=>indices.get(names.get(name)+':'+path);
  const source=Object.fromEntries(['Idle','Walk','Sleep'].map(name=>{
    const animation=originals[name];
    return [name,new Map(animation.channels.map(({target,sampler})=>{
      const {input,output}=animation.samplers[sampler];
      return [key(target),{times:read(input).flat(),values:read(output)}];
    }))];
  }));
  function sample(name,time){
    return tracks.map(track=>{
      const path=track.path, data=source[name].get(key(track));
      if(!data)return doc.nodes[track.node][path]??(path==='rotation'?unit:path==='scale'?[1,1,1]:origin);
      const {times,values}=data;
      if(values.length===1||time<=times[0])return path==='rotation'?normalize(values[0]):values[0];
      const hi=times.findIndex(t=>t>time);
      if(hi===-1)return path==='rotation'?normalize(values.at(-1)):values.at(-1);
      const a=values[hi-1],b=values[hi],t=(time-times[hi-1])/(times[hi]-times[hi-1]);
      return path==='rotation'?normalize(mix(a,dot(a,b)<0?b.map(x=>-x):b,t)):mix(a,b,t);
    });
  }
  const stand=sample('Idle',0), lids=sample('Idle',40/30), rest=sample('Sleep',0);
  const walkDuration=Math.max(...[...source.Walk.values()].map(t=>t.times.at(-1)));
  const neckAndFace=new Set(['neck_0','neck_1','neck_2','head','beak']);
  const crouch=rest.map((v,i)=>neckAndFace.has(doc.nodes[tracks[i].node].name)||
    doc.nodes[tracks[i].node].name.startsWith('eyeLid')?stand[i]:v);
  const lidTracks=tracks.map((t,i)=>t.path==='rotation'&&doc.nodes[t.node].name.startsWith('eyeLid')?i:-1).filter(i=>i>=0);
  const zero=floats([0],'SCALAR',1), constants=new Map();
  function frame(base){
    const values=base.slice();
    const transforms=[];
    function transform(node){
      if(node===undefined)return {q:unit,p:origin};
      if(transforms[node])return transforms[node];
      const {q,p}=transform(parents[node]);
      const translation=values[indices.get(node+':translation')]??doc.nodes[node].translation??origin;
      const rotation=values[indices.get(node+':rotation')]??doc.nodes[node].rotation??unit;
      return transforms[node]={q:multiply(q,rotation),p:add(p,rotateVector(q,translation))};
    }
    function rotateInModelSpace(node,i,delta){
      const parent=transform(parents[node]).q;
      const localDelta=multiply(multiply(conjugate(parent),delta),parent);
      values[i]=normalize(multiply(localDelta,values[i]));
      transforms.length=0;
    }
    return {
      values,
      point(name){return transform(names.get(name)).p},
      orientation(name){return transform(names.get(name)).q},
      rotate(name,axis,degrees){
        const node=names.get(name), i=trackOf(name,'rotation');
        if(node===undefined||!degrees)return;
        rotateInModelSpace(node,i,rotation(axis,degrees));
      },
      aim(name,child,direction,amount){
        const node=names.get(name), end=names.get(child);
        if(node===undefined||end===undefined||amount===0)return;
        const from=normalize(sub(transform(end).p,transform(node).p));
        const target=mix(from,normalize(direction),amount);
        rotateInModelSpace(node,trackOf(name,'rotation'),aimRotation(from,target));
      },
      orient(name,worldRotation){
        const node=names.get(name);
        values[trackOf(name,'rotation')]=normalize(multiply(conjugate(transform(parents[node]).q),worldRotation));
        transforms.length=0;
      },
      shift(name,offset){
        const i=trackOf(name,'translation'), parent=transform(parents[names.get(name)]).q;
        values[i]=add(values[i],rotateVector(conjugate(parent),offset));
        transforms.length=0;
      },
      move(x,y,z){values[tracks.length-2]=[x*scale,y*scale,z*scale]},
      turn(degrees){values[tracks.length-1]=rotation(1,degrees)},
      eyelids(amount){
        if(amount===0)return;
        for(const i of lidTracks){
          const a=stand[i],b=lids[i];
          values[i]=normalize(mix(a,dot(a,b)<0?b.map(x=>-x):b,amount));
        }
      }
    };
  }
  const neutral=frame(stand);
  const feet=Object.fromEntries(['L','R'].map(side=>[side,{
    point:neutral.point('foot_'+side), rotation:neutral.orientation('foot_'+side)
  }]));
  const billTip=rotateVector(conjugate(neutral.orientation('beak')),[0,-.004,.028]);
  function toeFlex(pose,side,angle){
    for(const toe of ['middle','index','pinky'])pose.rotate(toe+'_0_'+side,0,-angle);
  }
  function plant(pose,side,target,pitch=0,yaw=0){
    const upper='leg_1_'+side, lower='leg_2_'+side, ankle='foot_'+side;
    const hip=pose.point(upper), knee=pose.point(lower), foot=pose.point(ankle);
    const thigh=length(sub(knee,hip)), shin=length(sub(foot,knee));
    const reach=sub(target,hip), line=normalize(reach);
    const distance=clamp(length(reach),Math.abs(thigh-shin)+.0003,thigh+shin-.0003);
    const kneeHint=sub(knee,hip);
    const bend=normalize(sub(kneeHint,times(line,dot(kneeHint,line))));
    const along=(thigh*thigh+distance*distance-shin*shin)/(2*distance);
    const kneeVector=add(times(line,along),times(bend,Math.sqrt(Math.max(0,thigh*thigh-along*along))));
    pose.aim(upper,lower,kneeVector,1);
    pose.aim(lower,ankle,sub(times(line,distance),kneeVector),1);
    pose.orient(ankle,multiply(multiply(rotation(1,yaw),rotation(0,pitch)),feet[side].rotation));
  }
  function grounded(pose){
    for(const side of ['L','R'])plant(pose,side,feet[side].point);
  }
  function breath(pose,phase,strength=1){
    const rising=Math.sin(phase), late=Math.sin(phase-.54);
    pose.rotate('spine1',0,-1.7*rising*strength);
    pose.rotate('neck_0',0,1.15*rising*strength);
    pose.rotate('pelvic1',0,2.2*late*strength);
    pose.rotate('clav_L',2,.65*late*strength);
    pose.rotate('clav_R',2,-.65*late*strength);
  }
  function trailingFeathers(pose,lag,roll=0){
    pose.rotate('headTopFront_0',0,lag);
    pose.rotate('headTopBack_0',0,-lag*.65);
    pose.rotate('gobbler_0_L',2,lag*.6+roll);
    pose.rotate('gobbler_0_R',2,-lag*.55+roll);
    pose.rotate('pelvic1',2,-roll*.7);
  }
  function clip(name,duration,poseAt){
    const count=Math.ceil(duration*30), times=Array.from({length:count+1},(_,i)=>duration*i/count);
    const frames=times.map(poseAt), input=floats(times,'SCALAR',1);
    const samplers=tracks.map(({path},i)=>{
      const values=frames.map(pose=>pose.values[i]);
      // Choose a continuous quaternion hemisphere across the entire track.
      if(path==='rotation')for(let j=1;j<values.length;j++)if(dot(values[j-1],values[j])<0)values[j]=values[j].map(x=>-x);
      const type=path==='rotation'?'VEC4':'VEC3',width=values[0].length;
      if(values.every(v=>v.every((x,k)=>x===values[0][k]))){
        const hash=values[0].join(',');
        if(!constants.has(hash))constants.set(hash,floats(values[0],type,width));
        return {input:zero,output:constants.get(hash)};
      }
      return {input,output:floats(values.flat(),type,width)};
    });
    doc.animations.push({name,samplers,channels:tracks.map((target,sampler)=>({sampler,target}))});
  }
  doc.animations=[originals.Sleep];
  // Keep the articulated base pecks and bring the beak to the plane at the lowest points.
  clip('Feed',4.3,t=>{
    const sourceTime=curve(t,[[0,1.98],[.48,2.48],[3.64,5.63],[4.3,6.36]],x=>x);
    const pose=frame(blend(stand,sample('Idle',sourceTime),smooth(clamp(Math.min(t/.44,(4.3-t)/.23)))));
    const tip=add(pose.point('beak'),rotateVector(pose.orientation('beak'),billTip));
    const dip=smooth(clamp((.092-tip[1])/.065));
    pose.shift('root',[0,-Math.min(.023,Math.max(0,tip[1]-.004))*dip,0]);
    grounded(pose);
    return pose;
  });
  clip('Idle',9.4,t=>{
    const pose=frame(stand);
    const looks=[[0,0],[.87,0],[1.04,25],[1.58,23],[1.69,33],[2.17,32],[2.37,5],[3.53,5],
      [3.72,-33],[4.47,-33],[4.63,-45],[5.1,-43],[5.42,-17],[6.12,-16],[6.34,8],[7.42,8],[7.72,0],[9.4,0]];
    const yaw=curve(t,looks), delayed=curve(t-.09,looks);
    const weight=curve(t,[[0,0],[.8,0],[1.52,.7],[2.53,.23],[3.65,.23],[4.35,-1],[6.84,-.7],[7.87,0],[9.4,0]]);
    const pitch=curve(t,[[0,0],[1.1,-4],[1.75,1],[3.6,0],[4.25,8],[5.03,6],[5.62,-3],[7.9,0],[9.4,0]]);
    pose.shift('root',[weight*.011,-Math.abs(weight)*.004,weight*.005]);
    pose.rotate('spine0',2,-weight*2.7);
    breath(pose,t/9.4*2*Math.PI*5,.63);
    turnHead(pose,delayed,pitch,curve(t-.17,looks)*.18);
    for(const side of ['L','R'])pose.rotate('eye_'+side,1,(yaw-delayed)*.34);
    pose.eyelids(blink(t,[.64,2.45,4.21,6.29,8.58]));
    trailingFeathers(pose,(curve(t-.17,looks)-delayed)*.29);
    grounded(pose);
    return pose;
  });
  function gait(t,weight=1){
    const walk=sample('Walk',t%walkDuration);
    return frame(blend(stand,walk,weight));
  }
  function blend(from,to,weight){
    if(weight===1)return to;
    return to.map((v,i)=>{
      const start=from[i];
      if(tracks[i].path!=='rotation')return mix(start,v,weight);
      return normalize(mix(start,dot(start,v)<0?v.map(x=>-x):v,weight));
    });
  }
  function stepPose(t,period,path,strength=1){
    const gaitPhase=(t/period+.5)%1;
    const pose=gait(gaitPhase*walkDuration,strength*.62);
    const current=path(t), currentRotation=rotation(1,current.yaw);
    const stride=Math.sin(t/period*2*Math.PI)*strength;
    const bounce=Math.sin(t/period*4*Math.PI);
    pose.shift('root',[stride*.006,(bounce*.005-.012)*strength,.006*strength]);
    pose.rotate('spine0',0,4.5*strength);
    pose.rotate('spine0',2,-(current.bank||0)-stride*1.1);
    turnHead(pose,(current.bank||0)*1.08,-4.5*strength+bounce*1.7*strength,stride*1.8);
    trailingFeathers(pose,bounce*2.8*strength,stride*1.6);
    for(const [side,offset] of [['L',0],['R',.5]]){
      const step=t/period+offset, phase=step-Math.floor(step), begin=t-phase*period;
      const support=.56, swing=clamp((phase-support)/(1-support));
      const strideProgress=smooth(swing);
      const from=path(begin+support*period/2), to=path(begin+(1+support/2)*period);
      const start=add(from.position,rotateVector(rotation(1,from.yaw),feet[side].point));
      const end=add(to.position,rotateVector(rotation(1,to.yaw),feet[side].point));
      const target=mix(start,end,strideProgress);
      const lift=Math.sin(swing*Math.PI)**1.35*strength;
      target[1]+=.032*lift;
      const relative=rotateVector(conjugate(currentRotation),sub(target,current.position));
      const footYaw=from.yaw+(to.yaw-from.yaw)*strideProgress-current.yaw;
      plant(pose,side,mix(feet[side].point,relative,strength),-13*lift,footYaw*strength);
      toeFlex(pose,side,18*lift);
    }
    return pose;
  }
  clip('Run',.56,t=>stepPose(t,.56,time=>({position:[0,0,time*.39],yaw:0})));
  const runCycles=4, width=.135, depth=.177, segments=64;
  const runDistances=[0];
  for(let i=1;i<=segments;i++){
    const angle=(i-.5)*2*Math.PI/segments;
    runDistances.push(runDistances[i-1]+Math.hypot(width*Math.sin(angle),depth*Math.cos(angle))*2*Math.PI/segments);
  }
  const runLength=runDistances.at(-1), rootMotion=trackOf('root_motion','translation');
  const walkStart=sample('Walk',0)[rootMotion], walkEnd=sample('Walk',walkDuration)[rootMotion];
  const walkStride=walkEnd[2]-walkStart[2];
  for(const [name,side] of [['PlayLeft',-1],['PlayRight',1]]){
    clip(name,3.84,t=>{
      const elapsed=clamp((t-.12)/3.60), ramp=.17;
      const travel=elapsed<ramp ? elapsed**2/(2*ramp) : elapsed>1-ramp
        ? 1-ramp-(1-elapsed)**2/(2*ramp) : elapsed-ramp/2;
      const step=runCycles*clamp(travel/(1-ramp)), cycle=Math.floor(step);
      const walk=sample('Walk',(step-cycle)*walkDuration);
      // The authored forward motion keeps each stance foot still on a straight
      // path. Use that same distance to advance along the curve.
      const [x,y,z]=walk[rootMotion];
      walk[rootMotion]=[x,y,walkStart[2]];
      const distance=runLength*clamp((cycle+(z-walkStart[2])/walkStride)/runCycles);
      const next=runDistances.findIndex(d=>d>distance);
      const arc=next<0 ? segments : next-1+(distance-runDistances[next-1])/(runDistances[next]-runDistances[next-1]);
      const angle=arc*2*Math.PI/segments;
      const tangent=Math.atan2(width*Math.sin(angle),depth*Math.cos(angle));
      const yaw=side*(tangent+(angle>Math.PI?2*Math.PI:0))*180/Math.PI;
      const strength=smooth(clamp(Math.min(elapsed,1-elapsed)/ramp));
      const pose=frame(blend(stand,walk,strength));
      pose.rotate('spine0',2,-side*3.5*strength);
      turnHead(pose,side*5*strength,0);
      pose.move(side*width*(1-Math.cos(angle)),0,depth*Math.sin(angle));
      pose.turn(yaw);
      return pose;
    });
  }
  function tiredPose(t,settle=1){
    const pose=frame(blend(stand,crouch,settle));
    breath(pose,t/6*4*Math.PI,.68*settle);
    const watch=curve(t,[[0,-23],[1.26,-23],[1.48,-43],[2.81,-41],[3.15,-19],[4.98,-19],[5.2,-23],[6,-23]]);
    turnHead(pose,settle*watch,(-4+3*Math.sin(t/3*Math.PI))*settle,6*settle);
    pose.eyelids(settle*Math.max(.16,blink(t,[1.36,3.7,5.43])));
    grounded(pose);
    return pose;
  }
  clip('TiredEnter',.89,t=>tiredPose(0,curve(t,[[0,0],[.18,.12],[.6,.94],[.75,1],[.89,1]])));
  clip('Tired',6,t=>tiredPose(t));
  function hungryPose(t,settle=1){
    const pose=frame(blend(stand,crouch,settle));
    const peek=curve(t,[[0,0],[1.94,0],[2.07,.82],[2.32,1],[2.9,1],[3.05,0],[4.97,0],[5.12,.56],[5.48,.56],[5.69,0],[6.5,0]])*settle;
    const roll=smooth(clamp((settle-.28)/.72));
    pose.eyelids(settle-peek);
    breath(pose,t/6.5*4*Math.PI,.26*settle);
    pose.rotate('root',2,72*roll);
    pose.rotate('neck_0',2,-20*peek);
    pose.rotate('leg_0_L',0,19*roll);
    pose.rotate('leg_1_L',0,8*roll);
    turnHead(pose,-29*peek,36*roll-34*peek,peek*4);
    pose.turn(-34*roll);pose.move(-.018*roll,-.027*roll,.006*roll);
    return pose;
  }
  clip('HungryEnter',1.03,t=>hungryPose(0,curve(t,[[0,0],[.2,.13],[.42,.34],[.78,1],[1.03,1]])));
  clip('Hungry',6.5,t=>hungryPose(t));
  clip('TiredRise',.66,t=>tiredPose(0,1-smooth(t/.66)));
  clip('HungryRise',.82,t=>hungryPose(0,1-smooth(t/.82)));
  clip('SulkEnter',.95,t=>{
    const turn=t=>curve(t,[[0,0],[.16,0],[.77,145],[.95,145]]);
    const pose=stepPose(t,.38,time=>({position:origin,yaw:turn(time)}),Math.sin(t/.95*Math.PI)*.95);
    pose.turn(turn(t));turnHead(pose,curve(t,[[0,0],[.16,27],[.59,9],[.95,0]]),-15*smooth(t/.95));
    return pose;
  });
  clip('Sulk',5.8,t=>{
    const pose=frame(stand);sulkPose(pose);
    const peek=curve(t,[[0,0],[1.55,0],[1.91,1],[2.38,1],[2.67,0],[4.03,0],[4.28,.68],[4.62,.68],[4.91,0],[5.8,0]]);
    pose.rotate('spine0',1,-22*peek);
    pose.shift('root',[-.009*peek,-.004*peek,.003*peek]);
    breath(pose,t/5.8*6*Math.PI,.62);
    turnHead(pose,-97*peek,5*peek,7*peek);
    pose.eyelids(blink(t,[.83,1.75,3.61,5.1]));
    grounded(pose);
    return pose;
  });
  clip('Stroke',2.05,t=>{
    const pose=frame(stand),enjoy=curve(t,[[0,0],[.26,.38],[.57,1],[1.23,1],[1.63,.58],[2.05,0]]);
    const transfer=curve(t,[[0,0],[.16,0],[.48,1],[1.38,1],[1.77,0]]);
    const flutter=curve(t,[[0,0],[.58,0],[.74,.75],[.87,.28],[1.04,1],[1.26,.49],[1.56,0]]);
    pose.shift('root',[.014*transfer,-.006*transfer,.009*enjoy]);
    pose.rotate('spine0',2,4*transfer);
    turnHead(pose,-17*enjoy,-24*enjoy,12*enjoy);
    pose.eyelids(.93*enjoy);
    breath(pose,t*5,.7*enjoy);
    plant(pose,'L',feet.L.point);
    plant(pose,'R',add(feet.R.point,[-.007*transfer,.038*flutter,-.023*flutter]),9*flutter);
    toeFlex(pose,'R',30*flutter);
    return pose;
  });
  clip('SulkStroke',.95,t=>{
    const pose=frame(stand);sulkPose(pose);
    const flutter=curve(t,[[0,0],[.12,13],[.25,54],[.39,28],[.51,38],[.71,9],[.95,0]]);
    pose.shift('root',[.00019*flutter,-.00016*flutter,0]);
    pose.rotate('spine0',2,.1*flutter);
    wings(pose,flutter,flutter*.47,0,flutter*.31,flutter*.08);
    grounded(pose);
    return pose;
  });
  clip('SulkTap',1.46,t=>{
    const pivot=t=>curve(t,[[0,145],[.1,145],[.46,-32],[.89,-32],[1.39,145],[1.46,145]]);
    const weight=curve(t,[[0,0],[.2,1],[.38,.68],[.52,0],[.84,0],[1.12,.94],[1.46,0]]);
    const pose=stepPose(t,.34,time=>({position:origin,yaw:pivot(time)}),weight);
    pose.turn(pivot(t));
    const strike=curve(t,[[0,0],[.48,0],[.57,-.65],[.657,1],[.69,.87],[.84,0],[1.46,0]]);
    const lead=curve(t,[[0,0],[.14,-33],[.45,0],[.89,0],[1.03,31],[1.46,0]]);
    pose.shift('root',[0,-.013*Math.max(0,strike),.034*strike]);
    turnHead(pose,lead,-15+37*strike);
    pose.eyelids(blink(t,[.64]));
    if(!weight)grounded(pose);
    return pose;
  });
  for (const [name,side,shake] of [['Tap',1,0],['TapLook',-1,0],['TapShake',1,1]]) clip(name,1.16,t=>{
    const pose=frame(stand);
    const jump=hop(t,.128,.42,.072)+hop(t,.522,.712,.029-.018*shake);
    const retreat=curve(t,[[0,0],[.13,0],[.42,1],[.522,1],[.712,0],[1.16,0]]);
    const impact=curve(t,[[0,0],[.100,1],[.128,0],[.42,0],[.47,1],[.522,0],[.712,0],[.76,.65],[.92,0],[1.16,0]]);
    pose.move(side*.026*retreat,jump,-.048*retreat);
    pose.shift('root',[side*.004*retreat,-.032*impact,-.006*impact]);
    const startle=curve(t,[[0,0],[.09,.35],[.218,1],[.39,.44],[.61,.68],[.78,.14],[1.02,0],[1.16,0]]);
    wings(pose,38*startle,23*startle,0,17*startle,5*startle);
    const ruffle=shake*curve(t,[[0,0],[.74,0],[.83,16],[.91,-14],[.99,7],[1.16,0]]);
    turnHead(pose,-side*24*startle+ruffle,-17*startle+8*impact,side*7*startle);
    trailingFeathers(pose,curve(t,[[0,0],[.26,6],[.44,-9],[.53,6],[.70,4],[.78,-5],[.96,0],[1.16,0]]));
    pose.eyelids(blink(t,[.108,.458,.739]));
    for(const side of ['L','R']){
      const tuck=clamp(jump/.059);
      plant(pose,side,add(feet[side].point,[(side==='L'?.012:-.008)*tuck,.046*tuck,-.029*tuck]),18*tuck);
      toeFlex(pose,side,18*tuck);
    }
    return pose;
  });
  const glideHeight=.155;
  clip('TakeOff',1.04,t=>{
    const pose=frame(stand), push=curve(t,[[0,0],[.096,.45],[.19,1],[.29,0],[1.04,0]]);
    const rise=clamp((t-.285)/.755);
    const lift=glideHeight*(1-(1-rise)**2.25);
    pose.move(0,lift,-.025*Math.sin(rise*Math.PI));
    pose.shift('root',[.006*push,-.036*push,.023*push]);
    const spread=curve(t,[[0,0],[.13,10],[.25,74],[.4,87],[.56,68],[.7,86],[.87,77],[1.04,83]]);
    const strokes=[[0,0],[.17,16],[.29,49],[.43,-38],[.60,48],[.74,-26],[.91,13],[1.04,4]];
    flight(pose,spread,curve(t,strokes),smooth(clamp((t-.295)/.41)),curve(t-.034,strokes),3*Math.sin(rise*Math.PI));
    if(t<=.29)grounded(pose);
    turnHead(pose,0,curve(t,[[0,0],[.18,16],[.34,-12],[.6,4],[1.04,0]]));
    trailingFeathers(pose,curve(t,[[0,0],[.34,-7],[.47,9],[.59,-6],[.93,2],[1.04,0]]));
    return pose;
  });
  clip('Glide',2.8,t=>{
    const pose=frame(stand), phase=t/2.8*Math.PI*2, gust=Math.sin(phase), damp=Math.sin(phase*2)*.5;
    pose.move(gust*.012,glideHeight+gust*.012,-damp*.018);
    pose.rotate('spine0',2,-5*gust);pose.rotate('root',0,3*gust);
    const envelope=Math.sin(phase/2)**2;
    flight(pose,83+2*gust,4+3*gust,1,4+3*gust+damp,2.8*envelope);
    turnHead(pose,-10*gust,-4*damp);
    pose.eyelids(blink(t,[1.47]));
    trailingFeathers(pose,1.5*damp,4*gust);
    return pose;
  });
  clip('Flap',.65,t=>{
    const pose=frame(stand);
    const lift=curve(t,[[0,0],[.16,-.013],[.27,.002],[.42,.033],[.52,.027],[.65,0]]);
    const shoulder=[[0,4],[.16,54],[.213,48],[.33,-49],[.46,-28],[.65,4]];
    const wrist=[[0,4],[.13,23],[.21,64],[.27,17],[.39,-53],[.53,-18],[.65,4]];
    pose.move(0,glideHeight+lift,-.016*Math.sin(t/.65*Math.PI));
    flight(pose,curve(t,[[0,83],[.14,68],[.27,91],[.4,88],[.52,73],[.65,83]]),
      curve(t,shoulder),1,curve(t,wrist),3*Math.sin(t/.65*Math.PI));
    pose.rotate('root',0,curve(t,[[0,0],[.17,-6],[.35,7],[.54,-3],[.65,0]]));
    pose.rotate('pelvic1',0,curve(t,[[0,0],[.22,-8],[.42,8],[.65,0]]));
    trailingFeathers(pose,curve(t,[[0,0],[.23,-5],[.42,6],[.65,0]]));
    return pose;
  });
  clip('Land',1.24,t=>{
    const pose=frame(stand);
    const touch=.53, descent=clamp(t/touch), lift=glideHeight*(1-descent**1.45);
    const compression=curve(t,[[0,0],[touch,0],[.592,1],[.72,.44],[.87,-.12],[1.06,0],[1.24,0]]);
    const lean=curve(t,[[0,0],[.28,4],[.47,-13],[.605,14],[.79,-3],[1.12,0],[1.24,0]]);
    pose.move(0,lift,0);
    pose.shift('root',[.006*compression,-.034*compression,.025*compression]);
    pose.rotate('spine0',0,lean*.47);
    const shoulder=[[0,4],[.17,43],[.31,-21],[.44,36],[.59,15],[.75,0],[1.24,0]];
    const wrist=[[0,4],[.22,51],[.36,-30],[.51,43],[.67,9],[.83,0],[1.24,0]];
    flight(pose,curve(t,[[0,83],[.28,89],[.46,84],[.56,63],[.72,25],[.93,0],[1.24,0]]),
      curve(t,shoulder),curve(t,[[0,1],[.22,.84],[.32,.54],[.46,0],[1.24,0]]),curve(t,wrist));
    turnHead(pose,0,-lean*.77);
    trailingFeathers(pose,curve(t,[[0,0],[.46,-3],[.612,11],[.72,-6],[.87,2],[1.24,0]]));
    pose.eyelids(blink(t,[.59,.96]));
    if(t>=touch)grounded(pose);
    return pose;
  });
  // The arcade positions the bird along its trajectory in screen space.
  for (const name of ['TakeOff','Glide','Flap','Land']) {
    const source=doc.animations.find(a=>a.name===name);
    doc.animations.push({...source,name:'Arcade'+name,
      channels:source.channels.filter(c=>c.target.node!==pathNode || c.target.path!=='translation')});
  }
  clip('Bow',1.36,t=>{
    const pose=frame(stand), bow=curve(t,[[0,0],[.44,1],[.84,1],[1.36,0]]);
    pose.shift('root',[0,-.014*bow,.012*bow]);
    pose.rotate('spine0',0,17*bow);turnHead(pose,7*bow,34*bow);
    pose.eyelids(blink(t,[.43,1.09]));
    wings(pose,20*bow,6*bow,0,4*bow,2*bow);
    grounded(pose);return pose;
  });
  clip('Salute',1.1,t=>{
    const pose=frame(stand);
    const pulse=curve(t,[[0,0],[.18,74],[.34,28],[.53,76],[.69,28],[1.1,0]]);
    pose.shift('root',[0,-.00018*pulse,.00015*pulse]);
    turnHead(pose,-pulse*.17,-pulse*.16,4*pulse/76);
    wings(pose,pulse,pulse*.38,0,curve(t-.04,[[0,0],[.18,34],[.34,-6],[.53,42],[.69,8],[1.06,0]]),pulse*.055);
    grounded(pose);return pose;
  });
}
