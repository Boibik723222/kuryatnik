import { createMotionMixer } from './motion-mixer.mjs';
import { showBird } from '../birds.js';
import { restingClip } from './pet.mjs';

export function createBirdStage(viewer, notice, onTouch, onPortrait) {
  let identity, pet, loaded = false, current = '', contact = null, rest = 'Idle';
  let portraitUrl = '', inView = true, pendingSource, motion, once = false;
  const waiting = [];
  let afterRun = null, onRunEnd;
  const uninterrupted = new Set(['PlayLeft','PlayRight','Bow','Salute']);
  const ground=viewer.parentElement.querySelector('.yard-contact');
  let floorOffset=0, homeScene, motionRoot, groundPoint, pivotPoint;
  const floor = document.createElement('span');
  floor.slot='hotspot-floor'; floor.dataset.position='0m 0m 0m'; floor.hidden=true; viewer.append(floor);
  function alignGround() {
    if (!loaded || !inView || !viewer.clientHeight) return;
    const projected = viewer.queryHotspot(floor.slot)?.canvasPosition?.y;
    if (!Number.isFinite(projected)) return;
    const pad=Math.min(48,viewer.clientHeight*.12);
    floorOffset=Math.max(-viewer.clientHeight*.16,Math.min(viewer.clientHeight*.2,viewer.clientHeight-projected-pad));
    viewer.style.setProperty('--floor-offset',floorOffset+'px');
    ground.style.setProperty('--contact-size',Math.min(viewer.clientWidth*.29,viewer.clientHeight*.23)+'px');
  }
  function drawContact() {
    if(!motionRoot || !inView) return;
    motionRoot.getWorldPosition(groundPoint);
    motionRoot.parent.getWorldPosition(pivotPoint);
    const height=groundPoint.y-pivotPoint.y;
    groundPoint.y=pivotPoint.y;
    groundPoint.project(homeScene.getCamera());
    if(!Number.isFinite(groundPoint.y)) return;
    ground.style.setProperty('--contact-x',((groundPoint.x+1)*viewer.clientWidth/2)+'px');
    ground.style.setProperty('--contact-y',((1-groundPoint.y)*viewer.clientHeight/2+floorOffset)+'px');
    ground.style.setProperty('--contact-opacity',String(Math.max(.23, .9-9*Math.max(0,height))));
  }
  const positions = [[-.015,.004,.181],[-.029,.004,.170],[-.033,.004,.154]];
  const grains = positions.map((_, i) => {
    const el = document.createElement('span');
    el.slot = 'hotspot-grain-' + i; el.className = 'grain'; el.hidden = true;
    el.dataset.position = positions[i].join(' '); el.setAttribute('aria-hidden','true'); viewer.append(el); return el;
  });
  function showNotice(message, retry = false) {
    notice.hidden = !message;
    notice.querySelector('span').textContent = message;
    notice.querySelector('button').hidden = !retry;
  }
  function frame() {
    if (!loaded || !viewer.clientWidth) return;
    const h = viewer.getDimensions().y;
    const aspect = viewer.clientHeight / viewer.clientWidth;
    const radius = h * 2.18 * Math.max(1, aspect / 1.65);
    viewer.maxCameraOrbit = 'auto auto ' + h * 8 + 'm';
    viewer.minCameraOrbit = 'auto auto ' + h * .8 + 'm';
    viewer.cameraOrbit = '-36deg 82deg ' + radius + 'm';
    viewer.cameraTarget = '0m ' + h * .48 + 'm 0m';
  }
  function finishRun(completed) {
    onRunEnd?.(completed); afterRun=null; onRunEnd=null;
  }
  function animate(clip, single = false) {
    current = clip; once = single;
    grains.forEach(g => g.hidden = clip !== 'Feed');
    if (single && uninterrupted.has(clip) && !afterRun) afterRun = new Promise(resolve=>{ onRunEnd=resolve; });
    motion.play(clip, single);
  }
  function settle(completed = '') {
    if (!loaded || !inView || (once && uninterrupted.has(current))) return;
    if (rest === 'Sleep') waiting.length = 0;
    const next = waiting.shift();
    if (next) animate(next, true);
    else if (current !== rest || once) {
      const enter=rest+'Enter';
      if (completed !== enter && viewer.availableAnimations.includes(enter)) animate(enter,true);
      else animate(rest);
    }
  }
  function react(clip) {
    if (!inView || (rest === 'Sleep' && clip !== 'Feed')) return;
    if (!loaded || (once && uninterrupted.has(current))) waiting.push(clip);
    else animate(clip,true);
  }
  async function capture(id, src) {
    // A square studio camera keeps portraits independent of the yard's aspect,
    // the current gesture and the moment the user leaves the yard.
    const studio=document.createElement('model-viewer');
    studio.className='portrait-studio'; studio.inert=true;
    studio.setAttribute('aria-hidden','true');
    studio.loading='eager'; studio.animationName='Idle';
    studio.cameraOrbit='-36deg 79deg 115%';
    try {
      const ready=new Promise((resolve,reject)=>{
        studio.addEventListener('load',resolve,{once:true});
        studio.addEventListener('error',reject,{once:true});
      });
      document.body.append(studio); studio.src=src;
      await ready;
      studio.jumpCameraToGoal();
      await studio.updateComplete;
      const scene=studio[Object.getOwnPropertySymbols(studio).find(s=>s.description==='scene')];
      // model-viewer can render the square portrait and the animated yard at
      // different resolutions in one shared canvas. Read this scene's viewport.
      let proto=studio, renderer;
      while (proto && !renderer) {
        const key=Object.getOwnPropertySymbols(proto).find(s=>s.description==='renderer');
        if (key) renderer=studio[key];
        proto=Object.getPrototypeOf(proto);
      }
      for(let attempt=0;attempt<24 && identity===id;attempt++) {
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=192;
        const ctx=canvas.getContext('2d');
        const {width,height}=renderer.sceneSize(scene);
        ctx.drawImage(renderer.displayCanvas(scene),0,0,width,height,0,0,192,192);
        const pixels=ctx.getImageData(0,0,192,192).data;
        let left=192,top=192,right=-1,bottom=-1;
        for(let y=0;y<192;y++) for(let x=0;x<192;x++) {
          if(pixels[(y*192+x)*4+3]<60) continue;
          left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
        }
        if(right<left || left===0 || top===0 || right===191 || bottom===191) {
          scene.queueRender();
          continue;
        }
        const side=Math.max(right-left+1,bottom-top+1)*1.1;
        const crop=document.createElement('canvas');crop.width=crop.height=192;
        crop.getContext('2d').drawImage(canvas,(left+right-side)/2,(top+bottom-side)/2,side,side,0,0,192,192);
        if(identity===id) {portraitUrl=crop.toDataURL();onPortrait(portraitUrl);}
        break;
      }
    } catch { /* The 3D stage works independently of portrait export. */ }
    finally { studio.remove(); }
  }
  viewer.addEventListener('load', () => {
    motion?.dispose();
    homeScene=viewer[Object.getOwnPropertySymbols(viewer).find(key=>key.description==='scene')];
    motionRoot=homeScene.model?.children[0];
    groundPoint=homeScene.getCamera().position.clone();
    pivotPoint=groundPoint.clone();
    motion = createMotionMixer(viewer, () => {
      const completed=current, wasRun=uninterrupted.has(completed);
      once = false; current = ''; settle(completed);
      if (wasRun && !uninterrupted.has(current)) finishRun(true);
    }, (time) => {
      drawContact();
      if (current === 'Feed') grains.forEach((g,i) => { g.hidden = time >= [1.73,2.13,2.9][i]; });
    });
    loaded = true; current = ''; once = false; showNotice('');
    positions.forEach((p,i) => viewer.updateHotspot({ name:grains[i].slot, position:p.map(v => v*(pet.stage === 'chick' ? .42 : 1)+'m').join(' ') }));
    frame(); viewer.jumpCameraToGoal(); motion.visible(inView); settle();
    requestAnimationFrame(alignGround);
  });
  viewer.addEventListener('error', () => {
    loaded = false; showNotice('3D не загрузилось. Проверь аппаратное ускорение браузера.', true);
  });
  viewer.addEventListener('camera-change',alignGround);
  async function setPet(next, visible = true) {
    if (!next) return;
    const prevVisible = inView;
    const oldRest=rest;
    pet = next; rest = restingClip(pet); inView = visible;
    const id = pet.seed + '/' + pet.stage + '/' + Boolean(pet.legendary);
    if (id !== identity) {
      finishRun(false);
      ground.style.setProperty('--contact-opacity','0');
      identity = id; loaded = false; current = ''; once = false; motion?.dispose(); motion = null;
      waiting.length = 0; portraitUrl = ''; onPortrait('');
      showNotice('Загружаем 3D…');
      pendingSource = import('../vendor/model-viewer.min.js').then(() => {
        if (identity === id) return showBird(viewer, next.breed, next.stage, next.seed, next.legendary);
      });
      try { await pendingSource; if (id===identity && viewer.src) void capture(id,viewer.src); }
      catch { if (id === identity) showNotice('Не удалось загрузить модель курицы.', true); }
    } else if (loaded) {
      if (visible !== prevVisible) {
        if (!visible) finishRun(false);
        else if (once && uninterrupted.has(current) && !afterRun) afterRun = new Promise(resolve=>{onRunEnd=resolve;});
        motion.visible(visible);
        if (visible) { frame(); requestAnimationFrame(alignGround); }
      }
      if (visible && (!current || (oldRest !== rest && (!once || rest === 'Sleep' || oldRest === 'Sleep')) || (!prevVisible && !once))) settle();
    }
  }
  notice.querySelector('button').onclick = () => { identity = null; setPet(pet, inView); };
  viewer.addEventListener('pointerdown', e => {
    if (!e.isPrimary || !loaded || !pet?.name || !inView || !viewer.positionAndNormalFromPoint(e.clientX,e.clientY)) return;
    contact = { id:e.pointerId,x:e.clientX,y:e.clientY,length:0 };
    viewer.setPointerCapture(e.pointerId);
  });
  viewer.addEventListener('pointermove', e => {
    if (contact?.id !== e.pointerId) return;
    contact.length += Math.hypot(e.clientX-contact.x,e.clientY-contact.y); contact.x=e.clientX;contact.y=e.clientY;
    if (!contact.stroked && contact.length >= 16) { contact.stroked = true; onTouch('stroke'); }
  });
  viewer.addEventListener('pointerup', e => {
    if (contact?.id !== e.pointerId) return;
    const tap = !contact.stroked && contact.length < 10; contact = null;
    if (tap) onTouch('tap');
  });
  viewer.addEventListener('pointercancel', () => { contact = null; });
  viewer.addEventListener('keydown', e => {
    if (e.key!=='Enter' || e.repeat || !loaded || !pet?.name || !inView) return;
    e.preventDefault();onTouch(e.shiftKey?'stroke':'tap');
  });
  new ResizeObserver(() => { if (inView && loaded && viewer.clientWidth) { frame();requestAnimationFrame(alignGround); } }).observe(viewer);
  return { setPet, react, get afterRun(){return afterRun;}, async source(){ await pendingSource; return viewer.src; }, get portrait(){return portraitUrl;} };
}
