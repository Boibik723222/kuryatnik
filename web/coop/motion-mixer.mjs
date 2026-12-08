// Use the bundled model-viewer's skeleton and mixer. A gesture can interrupt
// another fade, so retain every contributing action's actual current weight.
export function createMotionMixer(viewer, finished, progress, fadeSeconds=.28) {
  const scene = viewer[Object.getOwnPropertySymbols(viewer).find(key => key.description === 'scene')];
  viewer.pause();
  scene.stopAnimation();
  const active = new Map();
  let newest, elapsed = 0, last = null, raf = 0, visible = true;
  function play(name, once) {
    const clip = scene.animationsByName.get(name);
    if (!clip) throw Error('Нет анимации ' + name);
    // Repeated gestures need independent playback clocks during the overlap.
    const source = Array.from(active.keys()).some(a => a.getClip() === clip) ? clip.clone() : clip;
    const action = scene.mixer.clipAction(source, scene);
    for (const [a, layer] of active) layer.from = a.getEffectiveWeight();
    const weight = active.size ? 0 : 1;
    action.reset().setLoop(once ? 2200 : 2201, once ? 1 : Infinity);
    action.clampWhenFinished = true;
    action.setEffectiveWeight(weight).play();
    active.set(action, { from:weight, clone:source !== clip, once });
    newest = action; elapsed = 0;
  }
  function remove(action, layer) {
    action.stop();
    if (layer.clone) scene.mixer.uncacheAction(action.getClip(), scene);
    active.delete(action);
  }
  function tick(now) {
    if (!visible) return;
    const dt = last === null ? 0 : Math.min(.09, (now-last)/1000);
    last = now; elapsed += dt;
    const t = Math.min(1, elapsed/fadeSeconds), blend = t*t*(3-2*t);
    for (const [action, layer] of active) {
      if (action !== newest && t === 1) remove(action,layer);
      else action.setEffectiveWeight(layer.from*(1-blend) + (action === newest ? blend : 0));
    }
    scene.updateAnimation(dt);
    scene.queueRender();
    if (newest) {
      progress?.(newest.time);
      if (active.get(newest)?.once && newest.paused) finished?.();
    }
    raf = requestAnimationFrame(tick);
  }
  function setVisible(value) {
    cancelAnimationFrame(raf); last = null; visible = value;
    if (visible) raf = requestAnimationFrame(tick);
  }
  return { play, visible:setVisible, speed(rate){newest?.setEffectiveTimeScale(rate);}, dispose() {
    setVisible(false); for (const [action, layer] of active) remove(action,layer);
  }};
}
