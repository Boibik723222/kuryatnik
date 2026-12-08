import { createMotionMixer } from './motion-mixer.mjs';
const url = new URL('../arcade-preview/', import.meta.url);
let preparing;

async function prepare(element) {
  const root = element.shadowRoot ?? element.attachShadow({ mode:'open' });
  const response = await fetch(new URL('index.html', url));
  if (!response.ok) throw Error('Не удалось открыть игровую площадку.');
  const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
  const app = doc.querySelector('main');
  for (const img of app.querySelectorAll('img[src]')) img.src = new URL(img.getAttribute('src'),url);
  const styles = document.createElement('link');
  styles.rel='stylesheet'; styles.href=new URL('arcade.css',url);
  const localStyles = document.createElement('link');
  localStyles.rel='stylesheet'; localStyles.href=new URL('./arena.css',import.meta.url);
  root.replaceChildren(styles, localStyles, app);
  const arena = root.querySelector('.stage'), bird = document.createElement('model-viewer');
  bird.className='arena-bird'; bird.alt=''; bird.tabIndex=-1; bird.inert=true;
  for (const [k,v] of Object.entries({loading:'eager','interaction-prompt':'none','shadow-intensity':'0','animation-crossfade-duration':'90','aria-hidden':'true'})) bird.setAttribute(k,v);
  arena.append(bird);
  const engine = await import('../arcade-preview/arcade.mjs');
  let clip, motion, lastFlap, activeKey, lastSize = 0, heading = 0;
  function drawBird(pose) {
    // Keep an oversized transparent viewport around the bird even when the
    // perceived size is small. A spread wing must stay inside its own canvas.
    const size = pose.size * 2.22;
    if (size !== lastSize) {
      bird.style.width = size / pose.width * 100 + '%'; bird.style.height = size / pose.height * 100 + '%';
      lastSize = size;
    }
    bird.style.left = pose.x / pose.width * 100 + '%'; bird.style.top = pose.y / pose.height * 100 + '%';
    bird.style.transform = 'translate(-50%, -52%) rotate('+pose.angle+'rad)';
    if (!bird.loaded) return false;
    if (activeKey!=='sling' && Math.abs(heading-pose.heading)>.15) {
      heading=pose.heading;bird.cameraOrbit=groundOrbit(); bird.jumpCameraToGoal();
    }
    if (clip !== pose.clip || (pose.clip==='Flap' && pose.beat!==lastFlap)) {
      clip=pose.clip;
      lastFlap=pose.beat;
      const airborne=activeKey==='sling'&&clip!=='Idle';
      motion.play(airborne?'Arcade'+clip:clip,airborne&&clip!=='Glide');
      if (clip==='TakeOff') motion.speed(3);
      if (clip==='Land') motion.speed(1.6);
    }
    if(activeKey==='dodge' && clip==='Run') motion.speed(Math.min(1.25,.28+pose.speed/250));
    return true;
  }
  function groundOrbit() { return (180+heading)+'deg 39deg '+(activeKey==='dodge'?'197%':'181%'); }
  function setCamera() {
    bird.fieldOfView = activeKey === 'sling' ? '38deg' : '30deg';
    bird.cameraOrbit = activeKey === 'sling' ? '-76deg 80deg 218%' : groundOrbit();
    bird.maxCameraOrbit = 'auto auto 250%';
    bird.jumpCameraToGoal();
  }
  bird.addEventListener('load', () => {
    clip=null; motion?.dispose(); motion=createMotionMixer(bird,null,null,.12); motion.visible(false); setCamera();
  });
  async function loadBird(src) {
    if (bird.src===src && bird.loaded) return;
    element.classList.add('priming');
    root.getElementById('menu').hidden=true;
    root.getElementById('round').hidden=false;
    try {
      await new Promise((resolve,reject) => {
        const timer=setTimeout(()=>failed(),20000);
        function cleanup(){ clearTimeout(timer);bird.removeEventListener('load',ready);bird.removeEventListener('error',failed); }
        function ready(){ cleanup(); resolve(); }
        function failed(){ cleanup(); reject(Error('Игровую 3D-модель не удалось загрузить. Попробуй ещё раз.')); }
        bird.addEventListener('load',ready);bird.addEventListener('error',failed);
        if (bird.src!==src) bird.src=src;
        else if (!bird.loaded) { bird.removeAttribute('src');bird.src=src; }
      });
    } finally { element.classList.remove('priming'); }
  }
  return {
    loadBird,
    start(key,callbacks) {
      activeKey=key; clip=null; lastSize=0;heading=0;
      motion.visible(true); setCamera(); engine.startHostedRound(key,{ ...callbacks, drawBird });
    },
    pause:engine.pauseHostedRound,
    resume() { motion.visible(true); engine.resumeHostedRound(); },
    freeze(){motion.visible(false);},
    stop() { motion?.visible(false); engine.stopHostedRound(); },
  };
}
export function prepareArcade(element) {
  preparing ??= prepare(element).catch(error => { preparing=null; throw error; });
  return preparing;
}
