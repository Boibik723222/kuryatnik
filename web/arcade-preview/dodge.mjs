import { field, clamp } from './rules.mjs';

export const arenaCenter = { x: field.width / 2, y: field.height / 2 };
export const opponentRadius = 56;
const muzzleX = 52.56;
const muzzleY = 13.59;
const tau = Math.PI * 2;
const playerMargin = 52;
const relativeAngle = (from, to) => ((to - from + Math.PI) % tau + tau) % tau - Math.PI;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const range = (random, min, max) => min + random() * (max - min);
const throwSettings = {
  grenade: { first: 30, chance: 0.04, growth: 0.012, cap: 1, duration: 0.88, radius: 25 },
  fire: { first: 90, chance: 0.025, growth: 0.01, cap: 0.8, duration: 1.04, radius: 34 },
};

export function aimHalfAngle(time) {
  return Math.PI * (1-clamp((time-5)/55,0,1))**1.45;
}

function nextAim(run, elapsed = 0) {
  run.phase = 'turn';
  run.phaseTime = elapsed;
  run.fromAngle = run.angle;
  const dx = run.player.x - arenaCenter.x, dy = run.player.y - arenaCenter.y;
  const offset = Math.asin(clamp(muzzleY / Math.max(1, Math.hypot(dx, dy)), 0, 1));
  run.aimCenter = Math.atan2(dy, dx) - offset;
  run.aimSpread = aimHalfAngle(run.time);
  const offsetRoll=range(run.random,-run.aimSpread,run.aimSpread);
  const focus=clamp((run.time-6)/35,0,1)*.52;
  const secondRoll=focus>0?range(run.random,-run.aimSpread,run.aimSpread):0;
  run.targetAngle = run.aimCenter + offsetRoll*(1-focus) + secondRoll*focus;
  run.turnTime = Math.max(.22,.51*.969**run.shots);
  run.aimTime = Math.max(.64,2*.969**run.shots);
}

export function newDodge(random = Math.random) {
  const run = { status: 'live', time: 0, angle: -Math.PI * 0.5, shots: 0,
    birdHeading:0, speed:0, birdMoving:false,
    player: { x: arenaCenter.x, y: field.height - 65 }, projectiles: [], aimTime: 2,
    pending: [], airborne: [], effects: [], nextHazardSecond: 30,
    egg: null, nextEgg: range(random, 6, 10), bonus: 0, random };
  nextAim(run);
  return run;
}

export function moveDodgePlayer(run, target, dt) {
  const p=run.player, oldX=p.x, oldY=p.y;
  const dx=target.x-oldX, dy=target.y-oldY, distance=Math.hypot(dx,dy);
  // Follow small pointer updates continuously while keeping the speed cap for
  // distant targets. Leave room for the entire rotating silhouette at the rim.
  const fraction=distance>0 ? Math.min(-Math.expm1(-20*dt),285*dt/distance) : 0;
  const x=clamp(oldX+dx*fraction,playerMargin,field.width-playerMargin);
  const y=clamp(oldY+dy*fraction,playerMargin,field.height-playerMargin);
  const radius=Math.hypot(x-arenaCenter.x,y-arenaCenter.y);
  if(radius<opponentRadius) {
    const angle=Math.atan2(y-arenaCenter.y,x-arenaCenter.x);
    p.x=arenaCenter.x+Math.cos(angle)*opponentRadius;
    p.y=arenaCenter.y+Math.sin(angle)*opponentRadius;
  } else {p.x=x; p.y=y;}
  if(dt<=0) return;
  const vx=p.x-oldX, vy=p.y-oldY, speed=Math.hypot(vx,vy)/dt;
  const blend=-Math.expm1(-dt/.075);
  run.speed+=(speed-run.speed)*blend;
  run.birdMoving=run.speed>(run.birdMoving ? 1.2 : 3.5);
  if(speed>1.2) {
    const from=run.birdHeading*Math.PI/180, goal=Math.atan2(vx,-vy);
    run.birdHeading+=relativeAngle(from,goal)*blend*180/Math.PI;
  }
}

export function dodgeWarning(run) {
  if (run.phase !== 'aim') return null;
  return run.phaseTime + 1e-8 >= run.aimTime * 0.8 ? 'red' : 'orange';
}

export function dodgeScore(run) {
  return Math.floor(run.time + 1e-8) * 100 + run.bonus;
}

export function throwChance(kind, second) {
  const { first, chance, growth, cap } = throwSettings[kind];
  return second < first ? 0 : Math.min(cap, chance + growth * (second - first));
}

export function muzzlePosition(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return { x: arenaCenter.x + muzzleX * c - muzzleY * s, y: arenaCenter.y + muzzleX * s + muzzleY * c };
}

function moveProjectile(projectile, player, dt) {
  const dx = projectile.dx * dt, dy = projectile.dy * dt;
  const along = clamp(((player.x - projectile.x) * dx + (player.y - projectile.y) * dy) /
    (dx * dx + dy * dy || 1), 0, 1);
  const hit = Math.hypot(player.x - projectile.x - dx * along, player.y - projectile.y - dy * along) < 14;
  projectile.x += dx;
  projectile.y += dy;
  return hit;
}

function tickAim(run, dt) {
  run.phaseTime += dt;
  if (run.phase === 'turn') {
    const t = clamp(run.phaseTime / run.turnTime, 0, 1);
    const eased = t * t * (3 - 2 * t);
    run.angle = run.fromAngle + relativeAngle(run.fromAngle, run.targetAngle) * eased;
    if (run.phaseTime >= run.turnTime) {
      run.phaseTime -= run.turnTime;
      run.phase = 'aim';
    }
  } else if (run.phaseTime >= run.aimTime) {
    const speed = Math.min(510,238+run.shots*10);
    run.projectiles.push({ ...muzzlePosition(run.angle), dx: Math.cos(run.angle) * speed,
      dy: Math.sin(run.angle) * speed });
    run.shots++;
    nextAim(run, run.phaseTime - run.aimTime);
  }
}

function aimThrow(run, kind, at) {
  const { radius, duration } = throwSettings[kind];
  const position = { x: range(run.random, radius + 10, field.width - radius - 10),
    y: range(run.random, radius + 10, field.height - radius - 10) };
  return { ...position, kind, radius, at, landsAt: at + duration };
}

function tickHazards(run) {
  while (run.nextHazardSecond <= Math.floor(run.time + 1e-8)) {
    const second = run.nextHazardSecond++;
    const selected = Object.keys(throwSettings).filter(kind => {
      const chance = throwChance(kind, second);
      return chance > 0 && run.random() < chance;
    });
    if (selected.length) {
      const at = second + range(run.random, 0.08, 0.92);
      for (const kind of selected) run.pending.push(aimThrow(run, kind, at));
    }
  }
  run.airborne.push(...run.pending.filter(h => h.at <= run.time));
  run.pending = run.pending.filter(h => h.at > run.time);
  for (const h of run.airborne) {
    if (h.landsAt > run.time) continue;
    run.effects.push({ ...h, expires: h.landsAt + (h.kind === 'fire' ? 2 : 0.28) });
    if (distance(h, run.player) <= h.radius) run.status = 'loss';
  }
  run.airborne = run.airborne.filter(h => h.landsAt > run.time);
  run.effects = run.effects.filter(h => h.expires > run.time);
  if (run.effects.some(h => h.kind === 'fire' && distance(h, run.player) <= h.radius)) run.status = 'loss';
}

function tickDodgeEgg(run) {
  if (run.egg?.expires <= run.time) run.egg = null;
  if (!run.egg && run.time >= run.nextEgg) {
    run.nextEgg = run.time + range(run.random, 7, 13);
    for (let attempt = 0; attempt < 14; attempt++) {
      const p = { x: range(run.random, playerMargin, field.width-playerMargin),
        y: range(run.random, playerMargin, field.height-playerMargin) };
      if (distance(p, run.player) < 58 || distance(p, arenaCenter) < opponentRadius + 18 ||
          run.effects.some(h => h.kind === 'fire' && distance(p, h) <= h.radius + 8)) continue;
      run.egg = { ...p, gold: run.random() < 0.25, expires: run.time + 10 };
      break;
    }
  }
  if (run.egg && distance(run.egg, run.player) < 22) {
    const reward = run.egg.gold ? 1000 : 500;
    run.bonus += reward;
    run.egg = null;
    run.notice = { text: '+' + reward + ' баллов', at: run.time };
  }
}

export function tickDodge(run, dt) {
  if (run.status !== 'live') return;
  run.time += dt;
  tickAim(run, dt);
  for (const projectile of run.projectiles) {
    if (moveProjectile(projectile, run.player, dt)) run.status = 'loss';
  }
  run.projectiles = run.projectiles.filter(p => p.x >= -12 && p.y >= -12 &&
    p.x <= field.width + 12 && p.y <= field.height + 12);
  tickHazards(run);
  if (run.status === 'live') tickDodgeEgg(run);
}
