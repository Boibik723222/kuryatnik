import { field, flightGoal, flapLimit, clamp } from './rules.mjs';
import { roadCourses, roadColumnX, roadRowHeight, roadScene, roadCars, roadEgg, safeRoadRow,
  endlessTrafficIndex, newRoad, tickRoad, moveRoad, swipeDirection } from './road.mjs';
import { newFlight, launchFlight, launchVelocity, slingAim, canFlap, flapFlight, tickFlight, flightArt, flightScaleY, flightBirdHeight } from './flight.mjs';
import { arenaCenter as middle, opponentRadius, muzzlePosition, newDodge, moveDodgePlayer, tickDodge, dodgeWarning, dodgeScore } from './dodge.mjs';

const root = document.querySelector('[data-arcade-shell]')?.shadowRoot ?? document;
const $ = id => root.getElementById(id);
let host = null;
const canvas = $('arena');
const ctx = canvas.getContext('2d');
const { width: W, height: H } = field;
const slingOriginX=89;
const assets = {};
for (const [name, path] of Object.entries({ street: 'level-side.png', bird: 'chick.png', enemy: 'opponent.svg' })) {
  const image = new Image();
  image.src = new URL('./assets/' + path, import.meta.url);
  assets[name] = image;
}
const loaded = image => image.complete && image.naturalWidth > 0;
const games = {
  road: { title: 'Перебеги дорогу', goal: 'Доберись до другой стороны', unit: 'Участки',
    guide: 'Свайпай вверх, вниз, влево и вправо, чтобы прыгать по клеткам. Пройди 4, 6 и 10 полос и открой бесконечную дорогу.' },
  endless: { title: 'Бесконечная дорога', goal: 'Продержись и набери больше очков', unit: 'Баллы',
    guide: 'Каждая новая полоса приносит 100 баллов. На траве можно отдохнуть. Ищи яйца между машинами. Обычное даёт 500 баллов, золотое — 1000.' },
  sling: { title: 'Полёт с рогатки', goal: 'Долети до отметки 45 м', unit: 'Метры',
    guide: 'Потяни курицу назад и вниз. Длина задаёт силу, направление — угол. Отпусти для запуска. Обычное яйцо возвращает взмах, золотое пополняет весь запас. Паутина отнимает взмах. Посадка рядом с C4 подбросит Искру дальше.' },
  dodge: { title: 'Увернись', goal: 'Продержись как можно дольше', unit: 'Баллы',
    guide: 'Веди Искру пальцем и уходи от красного луча. Со временем боец точнее целится. С 30-й секунды следи за гранатами, с 90-й — за огнём. За секунду дают 100 баллов, за яйца — 500 или 1000.' },
};
const canvasLabel = {
  road: 'Дорожное поле. Свайпай или нажимай стрелки для прыжков во все четыре стороны.',
  endless: 'Бесконечная дорога. Свайпай или нажимай стрелки. После восьми полос есть безопасная трава.',
  sling: 'Полёт Искры над улицей.',
  dodge: 'Арена. Удерживай палец на поле, чтобы вести Искру.',
};
let current = 'road', run, lastTime = null, paused = false, focus, frameId = 0, retryKey = 'road';
let pointer = null, chase = null;
const held = new Set();
const transient = new Map();
const isRoad = () => current === 'road' || current === 'endless';
const stored = (key, fallback = null) => {
  if (transient.has(key)) return transient.get(key);
  try { return localStorage.getItem('kuryatnik.arcade.' + key) ?? fallback; } catch { return fallback; }
};
const remember = (key, value) => {
  transient.set(key, value);
  try { localStorage.setItem('kuryatnik.arcade.' + key, value); } catch { /* A fresh preview can still play. */ }
};

function show(id) {
  for (const screen of ['menu', 'round', 'result']) $(screen).hidden = screen !== id;
  $('endless-launch').hidden = !stored('unlocked.endless');
}

function dialog(title, copy, back, go, options = {}) {
  $('dialog-title').textContent = title;
  $('dialog-text').textContent = copy;
  $('skip-option').hidden = !options.guide;
  $('skip').checked = false;
  $('dialog-back').textContent = back;
  $('dialog-go').textContent = go;
  $('dialog-help').hidden = !options.help;
  $('dialog-help').onclick = () => { $('dialog').close(); options.help?.(); };
  $('dialog').oncancel = options.cancel ?? null;
  $('dialog-back').onclick = () => {
    $('dialog').close();
    options.back?.();
  };
  $('dialog-go').onclick = () => {
    if (options.guide && $('skip').checked) remember('skip.' + current, 'true');
    $('dialog').close();
    options.go?.();
  };
  $('dialog').showModal();
  $('dialog-go').focus();
}

function startGuide() {
  if (stored('skip.' + current)) return start();
  dialog('Как играть', games[current].guide, 'Назад', 'Начать', { guide: true, go: start });
}

function startConfirm(key) {
  if (key === 'endless' && !stored('unlocked.endless')) {
    dialog('Бесконечная дорога', 'Пройди все три участка дороги, чтобы открыть режим.', 'Назад', 'К маршруту',
      { go: () => startConfirm('road') });
    return;
  }
  current = key;
  dialog('Начать игру?', games[key].title, 'Назад', 'Старт', { go: startGuide });
}

function control(label, action, options = {}) {
  const button = document.createElement('button');
  button.className = 'button' + (options.primary ? ' primary' : '');
  button.textContent = label;
  if (options.aria) button.setAttribute('aria-label', options.aria);
  button.onclick = action;
  return button;
}

function start() {
  if (frameId) cancelAnimationFrame(frameId);
  run = isRoad() ? newRoad({ endless: current === 'endless' }) : current === 'sling' ? newFlight() : newDodge();
  lastTime = null;
  paused = false;
  held.clear();
  chase = pointer = null;
  $('game-title').textContent = games[current].title;
  $('game-goal').textContent = games[current].goal;
  canvas.setAttribute('aria-label', canvasLabel[current]);
  const buttonRow = $('game-buttons');
  buttonRow.replaceChildren();
  if (current === 'sling') {
    focus = control('Запуск', flightAction, { primary: true });
    buttonRow.append(focus);
  }
  buttonRow.hidden = current !== 'sling';
  show('round');
  status();
  paint();
  frameId = requestAnimationFrame(loop);
}

function finish() {
  const result = run;
  run = null;
  chase = pointer = null;
  const score = current === 'road' ? result.course : current === 'endless' ? result.score :
    current === 'sling' ? Math.floor(result.distance) : dodgeScore(result);
  if (host) {
    host.finish({ score, status: result.status, time: result.time });
    return;
  }
  const best = Number(stored('record.' + current, '0'));
  const record = score > best;
  if (record) remember('record.' + current, String(score));
  const unlockEndless = current === 'road' && result.status === 'win';
  if (unlockEndless) remember('unlocked.endless', 'true');
  retryKey = unlockEndless ? 'endless' : current;
  $('retry').textContent = unlockEndless ? 'В бесконечный режим' : 'Повторить';
  const tone = record ? 'record' : result.status;
  root.querySelector('.result-card').dataset.tone = tone;
  $('result-title').textContent = unlockEndless ? 'Маршрут пройден' :
    record ? 'Новый рекорд' : result.status === 'win' ? 'Победа' :
    current === 'dodge' || current === 'endless' ? 'Раунд окончен' : 'Поражение';
  $('result-score').textContent = String(score);
  $('result-score').dataset.compact = String(score >= 10000);
  $('result-unit').textContent = games[current].unit;
  $('result-time').textContent = Math.floor(result.time) + ' с';
  $('result-subtitle').textContent = unlockEndless ? 'Бесконечный режим открыт' : games[current].title;
  show('result');
  $('retry').focus({ preventScroll: true });
}

function roadMove(direction) {
  if (run && !paused && direction) moveRoad(run,direction);
}

function flightAction(power = 1, angle) {
  if (!run || paused) return;
  if (run.status === 'ready') {
    launchFlight(run, typeof power === 'number' ? power : 1, angle);
    focus.textContent = 'Взмахнуть';
  } else {
    flapFlight(run);
  }
}

function status() {
  let label, value, hint;
  if (current === 'endless') {
    label = 'Пройдено полос · ' + endlessTrafficIndex(run.furthest);
    value = run.score + ' баллов';
    hint = safeRoadRow(run, run.row) && run.row > 0 ? 'Передохни на траве. Свайп вверх — дальше.' :
      'Свайпай в любую сторону. Ищи просветы и яйца.';
  } else if (current === 'road') {
    const laneCount = roadCourses[run.course].lanes;
    label = 'Участок ' + (run.course + 1) + ' из 3';
    value = Math.min(run.hop?.row ?? run.row,laneCount) + ' из ' + laneCount + ' полос';
    hint = 'Свайпай в любую сторону. Прыгай в просвет между машинами.';
  } else if (current === 'sling') {
    label = 'Дальность полёта';
    value = Math.floor(run.distance) + ' м · цель ' + flightGoal + ' м';
    hint = run.status === 'ready' ? (run.aim ? 'Сила ' + Math.round(run.aim.power*100) + '% · угол ' + Math.round(run.aim.angle*180/Math.PI) + '°' : 'Потяни курицу назад и вниз, затем отпусти.') :
      run.flaps > 0 ? 'Взмахи · осталось ' + run.flaps + ' из ' + flapLimit : 'Взмахи закончились';
    if (run.landingTime!==undefined) hint='Курица приземляется.';
    focus.disabled = run.status!=='ready' && !canFlap(run);
    if(run.status==='live' && run.landingTime===undefined && run.flaps>0 && focus.disabled)
      hint='Курица расправляет крылья · осталось '+run.flaps+' из '+flapLimit;
  } else {
    label = Math.floor(run.time) + ' с';
    value = dodgeScore(run) + ' баллов';
    hint = 'Веди курицу пальцем. Уходи от луча и отмеченных зон.';
  }
  const update = (id, value) => { if ($(id).textContent !== value) $(id).textContent = value; };
  update('status-label', label);
  update('status-value', value);
  update('game-hint', hint);
  const notice = run.notice;
  $('game-cue').hidden = !notice || run.time - notice.at > 1.25;
  if (notice) update('game-cue', notice.text);
}

function pause() {
  if (!run || paused) return;
  paused = true;
  chase = pointer = null;
  run.aim = null;
  held.clear();
  if (host) { host.pause(); return; }
  const resume = () => { paused = false; lastTime = null; };
  dialog('Пауза', games[current].title, 'К играм', 'Продолжить', { back: menu, go: resume, cancel: resume,
    help: () => dialog('Как играть', games[current].guide, 'Назад', 'Продолжить', {
      back: () => { paused = false; pause(); }, go: resume, cancel: resume
    })
  });
}
function openHelp() {
  if (!run || paused) return;
  if(host){ host.help();return; }
  paused=true;
  pointer=chase=null;run.aim=null;held.clear();
  const resume=()=>{paused=false;lastTime=null;};
  dialog('Как играть',games[current].guide,'Назад','Продолжить',{back:resume,go:resume,cancel:resume});
}

function menu() {
  if (frameId) cancelAnimationFrame(frameId);
  frameId = 0;
  run = null;
  $('dialog').oncancel = null;
  show('menu');
}

function rc(x, y, w, h, color, radius = 0) {
  ctx.fillStyle = color;
  if (!radius) ctx.fillRect(x, y, w, h);
  else { ctx.beginPath(); ctx.roundRect(x, y, w, h, radius); ctx.fill(); }
}

function circle(x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
}

function lineBetween(x, y, tx, ty, color, weight = 1) {
  ctx.strokeStyle = color;
  ctx.lineWidth = weight;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tx, ty); ctx.stroke();
}

function eggArt(x, y, gold, size = 1) {
  shadow(x, y + 9 * size, 10 * size, 4 * size);
  if (gold) circle(x, y, 15 * size, '#ffd37024');
  ctx.fillStyle = gold ? '#edbc56' : '#f1e0bc';
  ctx.strokeStyle = gold ? '#805c31' : '#8d785d';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.ellipse(x, y, 8.5 * size, 11 * size, .12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = gold ? '#fff399' : '#fff1cf';
  ctx.beginPath(); ctx.ellipse(x - 2.4 * size, y - 4.7 * size, 2.7 * size, 3.6 * size, .25, 0, Math.PI * 2); ctx.fill();
}

function shadow(x, y, width, height, opacity = 0.30) {
  ctx.fillStyle = 'rgba(11,19,21,' + opacity + ')';
  ctx.beginPath(); ctx.ellipse(x, y, width, height, 0, 0, Math.PI * 2); ctx.fill();
}

function bird(x, y, size, angle = 0, flapping = false) {
  shadow(x, y + size * .29, size * .3, size * .09);
  if (host) {
    const clip = current === 'sling' ? flightClip(flapping) :
      isRoad() ? (run.hop ? 'Run' : 'Idle') : (run.birdMoving ? 'Run' : 'Idle');
    host.drawBird({ x, y, size, angle, clip, speed:run.speed, beat:run.lastFlap, heading:run.birdHeading ?? 0, width: W, height: H });
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (flapping) {
    ctx.fillStyle = '#d4a84e';
    ctx.beginPath(); ctx.ellipse(-size * .14, -size * .05, size * .33, size * .14, Math.sin(run.time * 36) * 1.15, 0, Math.PI * 2); ctx.fill();
  }
  if (loaded(assets.bird)) ctx.drawImage(assets.bird, -size * .43, -size * .60, size * .86, size);
  else {
    circle(0, 6, size * .30, '#d6a652');
    circle(1, -8, size * .22, '#ebbb69');
    circle(7, -11, 2, '#1e2224');
  }
  ctx.restore();
}
function flightClip(flapping) {
  if(run.status==='ready') return 'Idle';
  if(run.landingTime!==undefined) return 'Land';
  if(flapping) return 'Flap';
  return run.time<.37?'TakeOff':'Glide';
}

function car(vehicle, y) {
  const [base, roof, dark] = [['#a96645','#df9764','#634635'],['#638c92','#a2c6c6','#3c5a60'],
    ['#ab9b70','#cfc399','#675e49'],['#8d625e','#bd8884','#584140']][vehicle.color];
  ctx.save(); ctx.translate(vehicle.x, y); ctx.scale(vehicle.direction, 1);
  const left = -vehicle.length / 2, w = vehicle.length;
  shadow(3, 10, w / 2 + 5, 10);
  for (const x of [left + 9, left + w - 19]) { rc(x, -15, 10, 5, '#263033', 2); rc(x, 11, 10, 5, '#263033', 2); }
  rc(left, -11, w, 26, dark, 6); rc(left, -13, w, 23, base, 6);
  rc(left + 15, -11, w - 31, 18, roof, 4);
  rc(w / 2 - 23, -10, 11, 16, '#32484e', 2);
  rc(w / 2 - 22, -9, 8, 2, '#b7ced0');
  for (const yy of [-9, 3]) { rc(left + 1, yy, 4, 4, '#a74539', 1); rc(w / 2 - 5, yy, 4, 4, '#f2dbab', 1); }
  ctx.restore();
}

function paintRoad() {
  const scene = roadScene(run);
  rc(0, 0, W, H, '#596448');
  for (let row = scene.last; row >= scene.first; row--) {
    const cy = scene.y(row), y = cy - roadRowHeight / 2;
    if (safeRoadRow(run, row)) {
      rc(0, y, W, roadRowHeight, run.endless ? '#69764b' : '#636d4f');
      rc(0, y, W, 3, '#989b78');
      rc(0, y + roadRowHeight - 3, W, 3, '#b1b293');
      for (let x = 14; x < W - 13; x += 31) {
        rc(x, cy - 15 + (x % 6), 13, 3, '#89986b', 1);
        rc(x + 11, cy + 14 - (x % 7), 7, 2, '#52643c', 1);
      }
      if (!run.endless && row === roadCourses[run.course].lanes + 1) {
        for (let x = 12; x < W - 11; x += 14) rc(x, cy + 14, 7, 5, '#dfe5bc');
        ctx.fillStyle = '#f3f5e1'; ctx.font = '700 12px Segoe UI'; ctx.textAlign = 'center';
        ctx.fillText('ФИНИШ', W / 2, cy + 3);
      }
    } else {
      rc(0, y, W, roadRowHeight, row % 2 ? '#3d464a' : '#414a4d');
      for (let x = 9; x < W; x += 31) rc(x, y, 16, 1.5, '#b6bfaa76');
      for (let col = 0; col < 6; col++) rc((roadColumnX(col)+roadColumnX(col+1))/2, y + 4, 1, roadRowHeight - 8, '#b6c1b319');
      const egg = roadEgg(run, row);
      if (egg) eggArt(roadColumnX(egg.col), cy, egg.gold);
      for (const vehicle of roadCars(run, row)) car(vehicle, cy);
    }
  }
  bird(scene.x, scene.playerY, 43);
}

function sideBackdrop(distance, floor) {
  rc(0, 0, W, H, '#a7b3a5');
  if (loaded(assets.street)) {
    const { naturalWidth, naturalHeight } = assets.street;
    const tileWidth = naturalWidth / naturalHeight * floor;
    const position = distance * 6.2;
    const first = Math.floor(position / tileWidth);
    for (let index = first; index * tileWidth - position < W; index++) {
      const x = index * tileWidth - position;
      ctx.save();
      ctx.translate(x + (index % 2 ? tileWidth : 0), 0);
      if (index % 2) ctx.scale(-1, 1);
      ctx.drawImage(assets.street, 0, 0, tileWidth + 1, floor);
      ctx.restore();
    }
  } else {
    rc(0, floor - 66, W, 65, '#b39b74');
    for (let x = -(distance * 3) % 70 - 70; x < W; x += 70) rc(x, floor - 125, 62, 126, '#c2a780');
  }
  rc(0, floor, W, H - floor, '#5d5950');
  rc(0, floor, W, 6, '#aa956b');
  rc(0, floor + 18, W, 1, '#8e8063');
  for (let x = -(distance * 11) % 42 - 42; x < W; x += 42) {
    rc(x, floor + 6, 1, 13, '#786957');
    rc(x + 18, floor + 19, 1, 13, '#796a56');
  }
}

function flightItem(item, x, y) {
  if (item.kind === 'egg' || item.kind === 'gold') {
    eggArt(x, y, item.kind === 'gold', 1.15);
  } else if (item.kind === 'web') {
    for (const radius of [5, 11, 17]) {
      ctx.strokeStyle = '#e4e6d9';
      ctx.lineWidth = 1.25;
      ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      lineBetween(x, y, x + Math.cos(a) * 18, y + Math.sin(a) * 18, '#e1e9e4', 1.3);
    }
  } else {
    ctx.save();ctx.beginPath();
    ctx.ellipse(x,y-8,flightArt.boostX,flightArt.boostY,0,0,2*Math.PI);
    ctx.fillStyle='#ffcb7133';ctx.fill();ctx.strokeStyle='#ffdb87b8';
    ctx.setLineDash([4,3]);ctx.stroke();ctx.restore();
    rc(x - 13, y - 19, 26, 17, '#3a4843', 4);
    rc(x - 11, y - 17, 22, 13, '#7b764c', 3);
    ctx.fillStyle = '#ffe3a3'; ctx.font = '700 10px Segoe UI'; ctx.textAlign = 'center';
    ctx.fillText('C4', x, y - 7);
  }
}

function paintFlight() {
  const floor = H * .79;
  const scaleX = flightArt.scaleX;
  const settle = clamp(run.time / .15,0,1);
  const playerX = run.status==='ready'?slingOriginX:slingOriginX+(105-slingOriginX)*settle+(run.release?.x||0)*(1-settle);
  const heightScale = flightScaleY(run.height);
  sideBackdrop(run.distance, floor);
  for (const item of run.items) {
    if (item.taken) continue;
    const x = playerX + (item.x - run.distance) * scaleX;
    if (x > -flightArt.boostX && x < W+flightArt.boostX) flightItem(item,x,floor-item.y*heightScale);
  }
  if (run.contact && run.time-run.contact.at<.38) {
    const hit=run.contact, t=(run.time-hit.at)/.38;
    ctx.save();ctx.globalAlpha=1-t;ctx.lineWidth=2;
    ctx.strokeStyle=hit.kind==='boost'||hit.kind==='gold'?'#ffcd68':'#eff8ee';
    ctx.beginPath();ctx.arc(playerX+(hit.x-run.distance)*scaleX,
      floor-hit.y*heightScale-(hit.kind==='boost'?8:0),10+18*t,0,Math.PI*2);
    ctx.stroke();ctx.restore();
  }
  if (run.status === 'ready') {
    rc(slingOriginX-6, floor - 18, 12, 43, '#917449', 3);
    ctx.save(); ctx.translate(slingOriginX-1, floor - 17); ctx.rotate(-.27); rc(-10, -48, 9, 57, '#b39860', 3); ctx.restore();
    ctx.save(); ctx.translate(slingOriginX+2, floor - 20); ctx.rotate(.27); rc(6, -52, 9, 58, '#b39860', 3); ctx.restore();
    const x = slingOriginX + (run.aim?.x || 0), y = floor - 47 + (run.aim?.y || 0);
    lineBetween(slingOriginX-18,floor-61,x,y,'#49362c',4);
    if (run.aim) {
      const {vx,vy} = launchVelocity(run.aim.power,run.aim.angle);
      for (let i=1;i<=8;i++) {
        const t=i*.13;
        circle(slingOriginX+vx*t*scaleX,floor-47-(vy*t-3.375*t*t)*heightScale,2.4,'#e5f7ef');
      }
    }
    bird(x,y,flightArt.size);
    lineBetween(x,y+3,slingOriginX+20,floor-65,'#75533c',3);
  } else {
    const x = playerX;
    const y = floor-flightBirdHeight(run.height)+(run.release?.y || 0)*(1-settle);
    const landing=run.landingTime!==undefined;
    if (!landing) for (const [i, offset] of [10, 18, 28].entries()) rc(x - 55 - i * 7, y + offset, 21 - i * 3, 2, '#ebf7e28a', 1);
    const pitch=clamp(-run.vy*.022,-.32,.44)*(landing?1-clamp(run.landingTime/.28,0,1):1);
    bird(x,y,flightArt.size,pitch,run.time-run.lastFlap<.65);
  }
  const gx = 26, gy = H - 31, length = W - gx * 2, px = gx + length * clamp(run.distance / 64, 0, 1);
  rc(gx, gy, length, 3, '#fbf7da62', 2); rc(gx, gy, px - gx, 3, '#a2e1f3', 2);
  rc(gx + length * flightGoal / 64, gy - 7, 2, 16, '#edd28b'); circle(px, gy + 1.5, 4, '#c6f4fb');
}

function enemy(angle) {
  ctx.save(); ctx.translate(middle.x, middle.y); ctx.rotate(angle);
  if (loaded(assets.enemy)) ctx.drawImage(assets.enemy, -58, -58, 116, 116);
  else {
    shadow(1, 6, 25, 16);
    rc(-21, -19, 40, 38, '#4d6568', 11);
    rc(0, -13, 27, 8, '#b69e68', 4); rc(0, 5, 27, 8, '#b69e68', 4);
    rc(6, -4, 45, 7, '#324348', 3); rc(14, -7, 19, 5, '#82918e', 3);
    circle(-3, 0, 13, '#647259'); circle(-6, -3, 9, '#75816a');
  }
  ctx.restore();
}

function paintDodge() {
  rc(0, 0, W, H, '#2e403f');
  for (let x = 11; x < W; x += 24) rc(x, 10, 1, H - 20, '#a4b9ad1d');
  for (let y = 11; y < H; y += 24) rc(10, y, W - 20, 1, '#a4b9ad1d');
  ctx.strokeStyle = '#9bafa279'; ctx.lineWidth = 1; ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.beginPath(); ctx.arc(middle.x, middle.y, opponentRadius, 0, Math.PI * 2); ctx.stroke();
  paintAimSector();
  for (const zone of run.effects) paintZone(zone);
  if (run.egg) eggArt(run.egg.x, run.egg.y, run.egg.gold);
  for (const thrown of run.airborne) paintThrow(thrown);
  const warning = dodgeWarning(run);
  if (warning) {
    const rx = Math.cos(run.angle), ry = Math.sin(run.angle);
    const muzzle = muzzlePosition(run.angle);
    ctx.save();
    const color = warning === 'red' ? '#ff5b56' : '#f3a156';
    ctx.shadowColor = color; ctx.shadowBlur = 7;
    lineBetween(muzzle.x, muzzle.y, muzzle.x + rx * 640, muzzle.y + ry * 640, color, 1.9);
    ctx.restore();
  }
  shadow(middle.x, middle.y + 5, 26, 20, .5);
  enemy(run.angle);
  for (const p of run.projectiles) {
    ctx.strokeStyle = '#f79d642b'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(p.x - p.dx * .075, p.y - p.dy * .075); ctx.lineTo(p.x, p.y); ctx.stroke();
    circle(p.x, p.y, 4, '#f9c484'); circle(p.x, p.y, 2, '#fff1c7');
  }
  bird(run.player.x, run.player.y, 46);
}

function paintAimSector() {
  const r = 99, { aimCenter, aimSpread } = run;
  ctx.fillStyle = '#edb17320';
  ctx.strokeStyle = '#ebbd7880';
  ctx.lineWidth = 1.2;
  if (aimSpread <= .015) {
    lineBetween(middle.x, middle.y, middle.x + Math.cos(aimCenter) * r,
      middle.y + Math.sin(aimCenter) * r, '#ebbd7870');
    return;
  }
  ctx.beginPath();
  if (aimSpread < Math.PI - .005) ctx.moveTo(middle.x, middle.y);
  ctx.arc(middle.x, middle.y, r, aimCenter - aimSpread, aimCenter + aimSpread);
  ctx.closePath(); ctx.fill(); ctx.stroke();
}

function paintThrow(thrown) {
  const t = clamp((run.time - thrown.at) / (thrown.landsAt - thrown.at), 0, 1);
  const fire = thrown.kind === 'fire';
  const color = t > .77 ? '#ff6a58' : fire ? '#ffaf62' : '#e8b883';
  circle(thrown.x, thrown.y, thrown.radius, fire ? '#ff8b572e' : '#eda76623');
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = color; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(thrown.x, thrown.y, thrown.radius, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  const x = middle.x + (thrown.x - middle.x) * t;
  const y = middle.y + (thrown.y - middle.y) * t - Math.sin(Math.PI * t) * 38;
  circle(x, y, 6, color);
  circle(x - 1.5, y - 2, 2, '#f7e3bb');
}

function paintZone(zone) {
  const left = zone.expires - run.time;
  if (zone.kind === 'grenade') {
    circle(zone.x, zone.y, zone.radius, '#e9934d71');
    circle(zone.x, zone.y, zone.radius * Math.max(.23, left / .28), '#fbd58b7a');
  } else {
    const halo = ctx.createRadialGradient(zone.x, zone.y, 1, zone.x, zone.y, zone.radius);
    halo.addColorStop(0, '#df4934b6'); halo.addColorStop(.7, '#ec7d39bf'); halo.addColorStop(1, '#f5ae5bdc');
    circle(zone.x, zone.y, zone.radius, halo);
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5 + run.time * .4;
      const r = zone.radius * (.51 + .19 * Math.sin(run.time * 8 + i));
      circle(zone.x + Math.cos(a) * r, zone.y + Math.sin(a) * r, 2.5, '#fde19ab0');
    }
  }
}

function paint() {
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  if (isRoad()) paintRoad();
  else if (current === 'sling') paintFlight();
  else paintDodge();
}

function movePlayer(dt) {
  const p = run.player;
  const dx = +held.has('ArrowRight') - +held.has('ArrowLeft');
  const dy = +held.has('ArrowDown') - +held.has('ArrowUp');
  const target = chase ?? { x: p.x + dx * 78, y: p.y + dy * 78 };
  moveDodgePlayer(run,target,dt);
}

function loop(time) {
  frameId = 0;
  if (!run) return;
  const dt = lastTime === null ? 0 : Math.min(.15, (time - lastTime) / 1000);
  lastTime = time;
  if (!paused) {
    let remaining = dt;
    while (remaining > 0 && run.status !== 'loss' && run.status !== 'win') {
      const step = Math.min(1 / 60, remaining);
      if (isRoad()) tickRoad(run, step);
      else if (current === 'sling') tickFlight(run, step);
      else { movePlayer(step); tickDodge(run, step); }
      remaining -= step;
    }
    if (run.status === 'loss' || run.status === 'win') return finish();
    status();
    paint();
  }
  frameId = requestAnimationFrame(loop);
}

function point(event) {
  const bounds = canvas.getBoundingClientRect();
  return { x: (event.clientX - bounds.left) * W / bounds.width, y: (event.clientY - bounds.top) * H / bounds.height };
}
canvas.addEventListener('pointerdown', event => {
  if (!run || paused || pointer) return;
  const start = point(event);
  if (current === 'sling' && (run.status !== 'ready' || Math.hypot(start.x-slingOriginX,start.y-(H*.79-47)) > 40)) return;
  canvas.setPointerCapture(event.pointerId);
  pointer = { ...start, id: event.pointerId, clientX: event.clientX, clientY: event.clientY };
  if (current === 'dodge') chase = pointer;
});
canvas.addEventListener('pointermove', event => {
  if (pointer?.id !== event.pointerId || !run || paused) return;
  const pos = point(event);
  if (current === 'dodge') chase = pos;
  if (current === 'sling') run.aim = slingAim(pos.x-pointer.x,pos.y-pointer.y);
});
canvas.addEventListener('pointerup', event => {
  if (!pointer || pointer.id !== event.pointerId || !run || paused) return;
  const finish = point(event), dx = finish.x - pointer.x, dy = finish.y - pointer.y;
  if (isRoad()) roadMove(swipeDirection(event.clientX - pointer.clientX, event.clientY - pointer.clientY));
  if (current === 'sling' && run.status === 'ready') {
    run.aim = slingAim(dx,dy);
    if (run.aim) flightAction(run.aim.power,run.aim.angle);
  }
  pointer = chase = null;
});
function clearPointer(event) {
  if (event.pointerId !== undefined && event.pointerId !== pointer?.id) return;
  pointer = chase = null;
  if (run) run.aim = null;
}
canvas.addEventListener('pointercancel',clearPointer);
canvas.addEventListener('lostpointercapture',clearPointer);
window.addEventListener('keydown', event => {
  if (!run || paused || !['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', ' '].includes(event.key)) return;
  if (event.key === ' ' && event.composedPath()[0] instanceof HTMLButtonElement) return;
  event.preventDefault();
  held.add(event.key);
  if (event.repeat) return;
  if (isRoad()) {
    roadMove({ ArrowLeft: 'left', ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down', ' ': 'up' }[event.key]);
  }
  if (current === 'sling' && event.key === ' ') flightAction();
});
window.addEventListener('keyup', event => held.delete(event.key));
window.addEventListener('blur',event=>{held.clear();clearPointer(event);});
root.querySelectorAll('[data-game]').forEach(button => button.onclick = () => startConfirm(button.dataset.game));
$('pause').onclick = pause;
$('game-help').onclick = openHelp;
$('other-games').onclick = menu;
$('result-back').onclick = menu;
$('retry').onclick = () => startConfirm(retryKey);
show('menu');
const openedGame = new URLSearchParams(location.search).get('game');
if (root === document && Object.hasOwn(games, openedGame)) startConfirm(openedGame);

export function startHostedRound(key, callbacks) {
  if (!Object.hasOwn(games, key)) throw Error('Неизвестная игра');
  host = callbacks; current = key; start();
  canvas.focus({ preventScroll: true });
}
export function pauseHostedRound() { if (host) pause(); }
export function resumeHostedRound() { if (host && run) { paused = false; lastTime = null; canvas.focus({ preventScroll:true }); } }
export function stopHostedRound() { if (host) { menu(); held.clear(); host = null; } }
