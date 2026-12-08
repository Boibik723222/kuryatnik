import { shells, games, tricks, care, chooseEgg, namePet, blockedGame, startRound, endRound, note } from './pet.mjs';
import { change, onOtherTab, uniqueId, temporarySave } from './save.mjs';
import { createBirdStage } from './bird-stage.mjs';
import { prepareArcade } from './arcade-bridge.mjs';
import { connectTelegram } from './telegram.mjs';
import * as view from './views.mjs';

const $ = id => document.getElementById(id);
const coop=$('coop'), surface=$('surface'), modal=$('modal'), gameShell=$('arcade-shell'), stage=$('bird-stage');
const ui={page:'eggs',stats:false,wheel:false,modal:null,game:'road',gameFrom:'games',
  guideReturn:null,skipGuide:false,portrait:'',draft:'',skillBack:'games',result:null,gameNotice:'',trickNotice:null};
let save, arcade, telegram, activeId, busy=false, lastCare='', actionUntil=0, toastTimer, lastMarkup='', trimmingHistory=false;
let owner;
try { owner=sessionStorage.getItem('kuryatnik.tab') || uniqueId(); sessionStorage.setItem('kuryatnik.tab',owner); } catch { owner=uniqueId(); }

function toast(message) {
  if (!message) return;
  const el=$('toast'); clearTimeout(toastTimer); el.hidden=false; el.textContent=message;
  toastTimer=setTimeout(()=>{el.hidden=true;},3200);
}
const actor = createBirdStage($('pet-viewer'),$('model-message'),action=>dispatch('care/'+action),src=>{
  ui.portrait=src;
  for (const img of surface.querySelectorAll('.avatar,.preview-bird')) {
    if (src) { img.src=src; img.hidden=false; }
    else { img.removeAttribute('src'); img.hidden=true; }
  }
});
function canBack(){return !!ui.modal || ui.stats || ui.wheel || !['eggs','hatch','home'].includes(ui.page);}
function syncBack() {
  telegram?.sync(canBack(),ui.page==='round' || !!ui.guideReturn);
  if (canBack() && !history.state?.coopInner && !trimmingHistory) history.pushState({coopInner:true},'');
  if (!canBack() && history.state?.coopInner) queueMicrotask(()=>{
    if(canBack() || trimmingHistory || !history.state?.coopInner)return;
    trimmingHistory=true;history.back();
  });
}
function setModal(value) {
  ui.modal=value;
  if (!value) {
    if (modal.open) modal.close();
    modal.replaceChildren();
  } else {
    modal.innerHTML=view.modal(value,save);
    if (!modal.open) modal.showModal();
    modal.querySelector('.modal-actions button')?.focus({preventScroll:true});
  }
  syncBack();
}
function go(page) {
  ui.page=page; ui.stats=false; ui.wheel=false; ui.guideReturn=null;
  ui.trickNotice=null;
  if(page!=='games') ui.gameNotice='';
  if (ui.modal) setModal(null);
  $('toast').hidden=true; render();
}
// Preserve the sheet, meters and controls while their values change.
function patchHome(parent, next) {
  let index=0;
  for (const wanted of Array.from(next.childNodes)) {
    const current=parent.childNodes[index++];
    if (!current) { parent.append(wanted.cloneNode(true)); continue; }
    if (current.nodeName!==wanted.nodeName) { current.replaceWith(wanted.cloneNode(true)); continue; }
    if (current.nodeType===Node.TEXT_NODE) {
      if (current.data!==wanted.data) current.data=wanted.data;
      continue;
    }
    for (const attr of Array.from(current.attributes))
      if (!wanted.hasAttribute(attr.name)) current.removeAttribute(attr.name);
    for (const attr of wanted.attributes)
      if (current.getAttribute(attr.name)!==attr.value) current.setAttribute(attr.name,attr.value);
    patchHome(current,wanted);
  }
  while (parent.childNodes.length>index) parent.lastChild.remove();
}
function render() {
  if (!save) return;
  const before=ui.page;
  if (!save.pet) ui.page='eggs';
  else if (!save.pet.name) ui.page='hatch';
  else if (['eggs','hatch'].includes(ui.page)) ui.page='home';
  if(before!==ui.page && ui.modal?.type==='egg')setModal(null);
  const page=ui.page;
  coop.dataset.page=page;
  const showBird=page==='hatch' || page==='home';
  stage.hidden=!showBird;
  surface.hidden=page==='round'; gameShell.hidden=page!=='round';
  if (save.pet) actor.setPet(save.pet,showBird);
  const screens={
    eggs:view.eggs, hatch:()=>view.hatch(ui.draft), home:()=>view.home(save,ui), journal:()=>view.journal(save),
    games:()=>view.gameMenu(save,ui), skills:()=>view.skills(save), guide:()=>view.guide(ui.game,ui),
    result:()=>view.result(save,ui), round:()=>'',
  };
  const markup=screens[page]();
  if (markup!==lastMarkup) {
    const scroll=surface.querySelector('.scroll'), y=scroll?.scrollTop || 0;
    const keepScroll=surface.dataset.page===page;
    const focused=document.activeElement, key=surface.contains(focused)?focused?.dataset.do:null;
    if (page==='home' && keepScroll) {
      const template=document.createElement('template');
      template.innerHTML=markup;
      patchHome(surface,template.content);
    } else surface.innerHTML=markup;
    if (keepScroll && y && surface.querySelector('.scroll')) surface.querySelector('.scroll').scrollTop=y;
    if (keepScroll && key) Array.from(surface.querySelectorAll('[data-do]')).find(el=>el.dataset.do===key && !el.closest('[inert]'))?.focus({preventScroll:true});
    surface.dataset.page=page; lastMarkup=markup;
  }
  surface.setAttribute('aria-busy','false');
  if (ui.modal?.type==='grown' && !save.pet?.growthPending) setModal(null);
  if (page==='home' && save.pet?.growthPending && !ui.modal) setModal({type:'grown'});
  syncBack();
}
async function commit(fn) {
  const updated=await change(fn);
  save=updated.save;
  return updated.result;
}
function sleepAndEnergyBlock(key) {
  const message=blockedGame(save,key);
  if (!message) return false;
  setModal({ type:'blocked',message });return true;
}
async function selectGame(key) {
  if (!Object.hasOwn(games,key)) return;
  const from=ui.page;
  await commit(); render();
  if(ui.page!==from) return;
  if(key==='endless'&&!save.endless){setModal({type:'endless-locked'});return;}
  if (save.activeRound) { setModal({type:'busy'}); return; }
  if (sleepAndEnergyBlock(key)) return;
  ui.game=key; ui.gameFrom=from; ui.skipGuide=false; setModal({type:'game',key});
}
async function launch(skip=false) {
  const key=ui.game;
  if (sleepAndEnergyBlock(key)) return;
  busy=true;
  const loading=setTimeout(()=>toast('Готовим игровое поле…'),350);
  try {
    const [engine,source]=await Promise.all([prepareArcade(gameShell),actor.source()]);
    if (!source) throw Error('Модель ещё загружается. Попробуй снова.');
    await engine.loadBird(source);
    const id=owner+'/'+uniqueId();
    const accepted=await commit((s,now)=>{
      const r=startRound(s,key,id,now);
      if (r.ok && skip) s.skipGuide[key]=true;
      return r;
    });
    if (!accepted.ok) { render();setModal({type:save.activeRound?'busy':'blocked',message:accepted.message});return; }
    activeId=id; arcade=engine; go('round');
    try { arcade.start(key,{ finish:finishRound, pause:showPause, help:()=>showGuide('round') }); if(document.hidden)pauseIfPlaying(); }
    catch(error) {
      await commit((s,now)=>{ if(s.activeRound?.id===id){ endRound(s,id,null,now); s.pet.energy=Math.min(100,s.pet.energy+20); }});
      activeId=null;arcade.stop();go('games');throw error;
    }
  } finally {clearTimeout(loading);busy=false;}
}
async function finishRound(report) {
  if (!activeId) return;
  const id=activeId;activeId=null; arcade.stop();
  try {
    const r=await commit((s,now)=>endRound(s,id,report,now));
    ui.result=r;
    go(r?'result':'games');
    if (!r) toast('Этот раунд уже закрыт.');
  } catch(error) { go('games'); toast(error.message); }
}
function showPause(){
  if (!activeId || ui.page!=='round') return;
  arcade.freeze();setModal({type:'pause',key:ui.game});
}
function showGuide(returnTo) {
  if(returnTo==='round') arcade.pause();
  ui.guideReturn=returnTo;
  ui.page='guide';setModal(null);render();
}
function resume(){
  if (!activeId) { go('games');return; }
  go('round');arcade.resume();
}
async function leaveRound() {
  const id=activeId || save.activeRound?.id;
  if(id) await commit((s,now)=>endRound(s,id,null,now));
  activeId=null;arcade?.stop();
  ui.gameNotice='Раунд завершён. Результат не засчитан.';
  go('games');
}
async function interact(action) {
  if(ui.page!=='home' || !save.pet?.name) return;
  const at=performance.now();
  if(action===lastCare && at<actionUntil) return;
  lastCare=action;
  actionUntil=at+(['feed','play'].includes(action)?1100:300);
  if (actor.afterRun) {
    const completed=await actor.afterRun;
    if (!completed || ui.page!=='home') return;
  }
  const result=await commit((s,now)=>care(s,action,now));
  ui.trickNotice=null;
  render();
  if (result.clip) actor.react(result.clip);
  toast(result.message);
}
function back() {
  if(busy)return;
  if(ui.modal){
    if(['pause','leave'].includes(ui.modal.type)){resume();return;}
    if(ui.modal.type==='grown'){dispatch('dismiss');return;}
    setModal(null);return;
  }
  if(ui.wheel || ui.stats){ui.wheel=ui.stats=false;render();return;}
  if(ui.page==='round'){arcade?.pause();return;}
  if(ui.page==='guide'){
    if(ui.guideReturn==='round') resume();
    else if(ui.guideReturn==='pause'){go('round');showPause();}
    else {go(ui.gameFrom);setModal({type:'game',key:ui.game});}
    return;
  }
  if(ui.page==='skills'){go(ui.skillBack);return;}
  if(ui.page==='result'){go('games');return;}
  if(['games','journal'].includes(ui.page)){go('home');}
}
async function handle(command) {
  if (busy) return;
  const [action,value]=command.split('/');
  if(action==='back'){back();return;}
  if(action==='dismiss'){
    if(ui.modal?.type==='grown') await commit(s=>{s.pet.growthPending=false;});
    setModal(null);return;
  }
  if(action==='egg'){if(!save.pet && shells.some(s=>s.key===value))setModal({type:'egg',key:value});return;}
  if(action==='choose'){
    await commit(s=>chooseEgg(s,value));go(save.pet.name?'home':'hatch');return;
  }
  if(action==='nav'){
    if(!['home','journal','games','skills'].includes(value) || !save.pet?.name)return;
    if(value==='skills')ui.skillBack=ui.page==='home'?'home':'games';
    go(value);return;
  }
  if(action==='profile'||action==='stats'){ui.stats=!ui.stats;ui.wheel=false;render();return;}
  if(action==='wheel'){ui.wheel=!ui.wheel;ui.stats=false;render();return;}
  if(action==='close-trick'){ui.trickNotice=null;render();return;}
  if(action==='care'){await interact(value);return;}
  if(action==='trick'){
    const i=Number(value), t=tricks[i]; if(!t)return;
    const outcome=await commit((s,now)=>{
      if(s.wins<t.wins)return 'locked';
      if(s.pet.sickUntil)return 'sick';
      if(s.pet.nap)return 'asleep';
      note(s,now,'Выполнила трюк',t.name);
      return 'allowed';
    });
    if(outcome==='locked'){setModal({type:'locked',i,inSkills:ui.page==='skills'});return;}
    go('home');
    if(outcome==='sick'){toast('Курице плохо. Ей нужна минута отдыха.');return;}
    if(outcome==='asleep'){toast('Курица спит. Попробуй, когда она проснётся.');return;}
    ui.trickNotice=t;render();actor.react(t.clip);return;
  }
  if(action==='select'){await selectGame(value);return;}
  if(action==='accept'){
    ui.game=value;setModal(null);
    if(save.skipGuide[value])await launch(); else go('guide');
    return;
  }
  if(action==='guide-done'){
    if(ui.guideReturn)resume(); else await launch(ui.skipGuide);
    return;
  }
  if(action==='resume'){resume();return;}
  if(action==='how'){showGuide('pause');return;}
  if(action==='leave?'){setModal({type:'leave',key:ui.game});return;}
  if(action==='leave'||action==='abandon'){await leaveRound();return;}
}
function dispatch(command){return handle(command).catch(error=>toast(error.message || 'Не удалось сохранить действие.'));}

let press=null, suppressClick=0;
coop.addEventListener('pointerdown', e=>{
  if(ui.page!=='home'||ui.modal || !e.isPrimary)return;
  const target=e.target.closest('.profile,.trick-toggle,.handle,.stats,.care-bar');
  if(!target)return;
  press={id:e.pointerId,x:e.clientX,y:e.clientY,hold:false};
  if(target.matches('.profile,.trick-toggle')){
    press.timer=setTimeout(()=>{if(!press)return;press.hold=true;ui.wheel=true;ui.stats=false;render();},430);
  }
});
window.addEventListener('pointermove',e=>{
  if(!press||press.id!==e.pointerId)return;
  if(Math.hypot(e.clientX-press.x,e.clientY-press.y)>12)clearTimeout(press.timer);
  if(press.hold){
    const hover=document.elementFromPoint(e.clientX,e.clientY)?.closest('.wheel-option');
    surface.querySelectorAll('.wheel-option').forEach(el=>el.classList.toggle('picked',el===hover));
  }
});
window.addEventListener('pointerup',e=>{
  if(!press||press.id!==e.pointerId)return;
  const p=press;press=null;clearTimeout(p.timer);
  if(p.hold){
    suppressClick=performance.now()+400;
    const item=document.elementFromPoint(e.clientX,e.clientY)?.closest('.wheel-option');
    if(item)dispatch(item.dataset.do);return;
  }
  const dy=e.clientY-p.y;
  if(Math.abs(dy)>36&&Math.abs(dy)>1.3*Math.abs(e.clientX-p.x)){
    suppressClick=performance.now()+350;ui.stats=dy<0;ui.wheel=false;render();
  }
});
window.addEventListener('pointercancel',()=>{clearTimeout(press?.timer);press=null;});
coop.addEventListener('click',e=>{
  if(performance.now()<suppressClick && e.detail){e.preventDefault();return;}
  const b=e.target.closest('[data-do]');if(b && !b.disabled)dispatch(b.dataset.do);
});
surface.addEventListener('input',e=>{
  if(e.target.id==='skip-guide'){ui.skipGuide=e.target.checked;return;}
  if(e.target.id!=='pet-name')return;
  ui.draft=e.target.value;$('settle').disabled=!ui.draft.trim();
});
surface.addEventListener('submit',async e=>{
  if(e.target.id!=='name-form')return;
  e.preventDefault();
  try {
    const ok=await commit((s,now)=>namePet(s,ui.draft,now));
    if(ok || save.pet?.name){ui.draft='';go('home');}
  } catch(error){toast(error.message);}
});
modal.addEventListener('cancel',e=>{e.preventDefault();back();});
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.open&&canBack()){e.preventDefault();back();}});
window.addEventListener('popstate',()=>{
  if(trimmingHistory)trimmingHistory=false;
  else if(canBack())back();
  syncBack();
});
function pauseIfPlaying(){if(ui.page==='round' && activeId && !ui.modal)arcade?.pause();}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseIfPlaying();else refresh();});
let refreshing=false;
async function refresh(){
  if(!save || refreshing || busy)return;
  refreshing=true;
  try {
    const before=JSON.stringify(save);
    await commit();
    if(activeId && save.activeRound?.id!==activeId){activeId=null;arcade?.stop();go('games');toast('Раунд завершён в другой вкладке.');}
    else if(before!==JSON.stringify(save))render();
  } catch(error){toast(error.message);}
  finally {refreshing=false;}
}
async function init(){
  history.replaceState({coopBase:true},'');
  const reloading=performance.getEntriesByType('navigation')[0]?.type==='reload';
  await commit((s,now)=>{if(reloading && s.activeRound?.id.startsWith(owner+'/'))endRound(s,s.activeRound.id,null,now);});
  render();
  if(temporarySave)toast('Браузер закрыл доступ к сохранениям. Прогресс доступен в этой вкладке.');
  onOtherTab(refresh);
  setInterval(()=>{if(!document.hidden)refresh();},1000);
  telegram=await connectTelegram(back,pauseIfPlaying);syncBack();
}
function fitKeyboard() {
  if (document.activeElement?.id==='pet-name' && window.visualViewport) coop.style.setProperty('--keyboard-height',window.visualViewport.height+'px');
  else coop.style.removeProperty('--keyboard-height');
}
window.visualViewport?.addEventListener('resize',fitKeyboard);
surface.addEventListener('focusin',fitKeyboard);
surface.addEventListener('focusout',()=>requestAnimationFrame(fitKeyboard));
init().catch(error=>{
  surface.replaceChildren();
  const msg=document.createElement('p');msg.className='boot';msg.textContent=error.message || 'Не удалось открыть сохранение.';
  const retry=document.createElement('button');retry.className='button';retry.textContent='Повторить';retry.onclick=()=>location.reload();
  surface.append(msg,retry);surface.setAttribute('aria-busy','false');
});
