import { clamp, field, flightGoal, flapLimit } from './rules.mjs';

const range = (random, min, max) => min + random() * (max - min);
const segmentLength = 36;
// Sizes are in arena pixels, matching the artwork at every screen density.
export const flightArt = { size:43, bodyX:22, bodyY:25, scaleX:11,
  eggX:10, eggY:13, webRadius:17, boostX:39, boostY:13 };
export const flightScaleY = height => Math.min(13,(field.height*.79-52)/Math.max(1,height+4));
export const flightBirdHeight = height => Math.max(20,height*flightScaleY(height));

function stockFlight(run) {
  const random = run.random;
  while (run.nextSegment <= run.distance + 38) {
    const anchor = run.nextSegment;
    if (anchor === 0) {
      run.items.push(
        { kind: 'egg', x: range(random, 17.4, 21.3), y: range(random, 9.5, 11.5) },
        { kind: 'web', x: range(random, 26.0, 29.8), y: range(random, 13.8, 18.0) },
        { kind: 'boost', x: range(random, 45, 50), y: 0 }
      );
    } else {
      run.items.push({ kind: 'egg', x: anchor + range(random, 7, 13), y: range(random, 7, 16) });
      if (random() < 0.38) {
        run.items.push({ kind: 'gold', x: anchor + range(random, 15, 20), y: range(random, 12, 21) });
      }
      if (random() < 0.68) {
        run.items.push({ kind: 'web', x: anchor + range(random, 22, 27), y: range(random, 8, 22) });
      }
      if (random() < 0.77) {
        run.items.push({ kind: 'boost', x: anchor + range(random, 29, 34), y: 0 });
      }
    }
    run.nextSegment += segmentLength;
  }
  run.items = run.items.filter(item => !item.taken && item.x >= run.distance - 12);
}

export function newFlight(random = Math.random) {
  const run = { status: 'ready', time: 0, distance: 0, height: 1.8, vx: 10.6, vy: 11,
    flaps: flapLimit, lastFlap: -1, items: [], nextSegment: 0, random };
  stockFlight(run);
  return run;
}

const maxStretch = 58;
const radians = degrees => degrees * Math.PI / 180;
export function slingAim(dx, dy) {
  const back = Math.max(0,-dx), down = Math.max(0,dy);
  const length = Math.hypot(back,down);
  if (length < 7) return null;
  const power = clamp(length / maxStretch, 0, 1);
  const angle = clamp(Math.atan2(down,back),radians(12),radians(78));
  return { power, angle, x:-Math.cos(angle)*power*maxStretch, y:Math.sin(angle)*power*maxStretch };
}
export function launchVelocity(power, angle) {
  const speed = 5 + 10.3 * clamp(power,0,1);
  return {vx:speed*Math.cos(angle), vy:speed*Math.sin(angle)};
}
export function launchFlight(run, power = 1, angle = Math.atan2(11,10.6)) {
  if (run.status !== 'ready') return;
  Object.assign(run,launchVelocity(power, angle));
  run.release = run.aim;
  run.aim = null;
  run.height = 47 / 13;
  run.status = 'live';
}

export function canFlap(run) {
  return run.status==='live'&&run.landingTime===undefined&&run.flaps>0&&run.time-run.lastFlap>=.65;
}
export function flapFlight(run) {
  if (!canFlap(run)) return false;
  run.flaps--;
  run.vy = Math.max(run.vy, Math.min(12.5, Math.max(2.2, run.vy) + 3.9));
  run.vx = Math.min(20, run.vx + 1.15);
  run.lastFlap = run.time;
  return true;
}

function takeFlightItem(run, item) {
  item.taken = true;
  const previous = run.flaps;
  if (item.kind === 'egg') run.flaps = Math.min(flapLimit, run.flaps + 1);
  if (item.kind === 'gold') run.flaps = flapLimit;
  if (item.kind === 'web') run.flaps = Math.max(0, run.flaps - 1);
  const text = item.kind === 'gold' ? 'Золотое яйцо · 3/3 взмаха' :
    item.kind === 'web' ? (previous > 0 ? 'Паутина · −1 взмах' : 'Паутина') :
    (previous < flapLimit ? 'Яйцо · +1 взмах' : 'Яйцо подобрано · взмахи 3/3');
  run.notice = { text, at: run.time };
}

function touches(item, x0, h0, x1, h1) {
  const a=flightArt, boost=item.kind==='boost', web=item.kind==='web';
  const rx=a.bodyX+(boost?a.boostX:web?a.webRadius:a.eggX);
  const ry=a.bodyY+(boost?a.boostY:web?a.webRadius:a.eggY);
  const x=((x0-item.x)*a.scaleX+2)/rx;
  const y=(flightBirdHeight(h0)-item.y*flightScaleY(h0)-2-(boost?8:0))/ry;
  const dx=(x1-x0)*a.scaleX/rx;
  const dy=(flightBirdHeight(h1)-item.y*flightScaleY(h1)-2-(boost?8:0))/ry-y;
  const t=clamp(-(x*dx+y*dy)/(dx*dx+dy*dy || 1),0,1);
  return Math.hypot(x+t*dx,y+t*dy)<=1;
}

export function tickFlight(run, dt) {
  if (run.status !== 'live') return;
  if (run.landingTime!==undefined) {
    run.landingTime+=dt;
    if (run.landingTime>=.82) run.status=run.distance>=flightGoal?'win':'loss';
    return;
  }
  run.time += dt;
  const x0=run.distance, h0=run.height, step=dt*1.25;
  run.distance += run.vx * step;
  run.height += run.vy * step;
  run.vy -= 6.75 * step;
  stockFlight(run);
  for (const item of run.items) {
    if (!touches(item,x0,h0,run.distance,run.height)) continue;
    run.contact = {x:item.x,y:item.y,kind:item.kind,at:run.time};
    if (item.kind==='boost') {
      item.taken=true;
      run.height=Math.max(.24,run.height);
      run.vy=Math.max(run.vy,9.4);
      run.vx=Math.min(20,run.vx+2.1);
      run.notice={text:'C4 · отскок',at:run.time};
    } else takeFlightItem(run,item);
  }
  if (run.height > 0) return;
  run.height = 0;
  run.landingTime = 0;
}
