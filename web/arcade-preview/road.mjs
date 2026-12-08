import { field, clamp } from './rules.mjs';

export const roadCourses = [
  { lanes: 4, spacing: 2.8, jitter: 2.5, speed: 73 },
  { lanes: 6, spacing: 1.85, jitter: 1.75, speed: 87 },
  { lanes: 10, spacing: 1.86, jitter: 1.84, speed: 93 },
];
export const roadColumns = 7;
export const endlessBlockLanes = 8;
export const roadRowHeight = 68;
const blockHeight = endlessBlockLanes + 1;
const curbY = field.height - 43;
const spawnMargin = 48;
const throughGap = 143;
const hopTime = 0.15;
const jump = { up: [1, 0], right: [0, 1], down: [-1, 0], left: [0, -1] };
const facing = {up:0,right:90,down:180,left:-90};

export const roadColumnX = col => 44 + (field.width - 88) * col / (roadColumns - 1);
export function swipeDirection(dx, dy) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return null;
  return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
}

export const endlessTrafficIndex = row => row - Math.floor(row / blockHeight);
export const safeRoadRow = (run, row) => run.endless ? row % blockHeight === 0 :
  row === 0 || row > roadCourses[run.course].lanes;

export function endlessTraffic(row) {
  const pressure = 1 - Math.exp(-endlessTrafficIndex(row) / 58);
  return { spacing: 1.92 - 0.85 * pressure, jitter: 1.80 - 1.12 * pressure, speed: 88 + 29 * pressure };
}

function roadCamera(run, row) {
  const height = run.endless ? Infinity : Math.max(0, roadCourses[run.course].lanes - 5);
  return clamp(row - 2, 0, height);
}

export function roadScene(run) {
  const progress = run.hop ? Math.min(1, run.hop.elapsed / hopTime) : 1;
  const before = run.hop ?? run;
  const row = before.row + (run.row - before.row) * progress;
  const col = before.col + (run.col - before.col) * progress;
  const camera = roadCamera(run, row);
  const first = Math.max(0, Math.floor(camera - 0.35));
  const last = Math.ceil(camera + (field.height - 9) / roadRowHeight);
  const y = index => curbY - (index - camera) * roadRowHeight;
  return { first, last, y, row, x:roadColumnX(col), playerY:y(row)-Math.sin(Math.PI*progress)*11 };
}

function eggForBlock(run, block) {
  if (!run.eggs.has(block)) {
    const row = block * blockHeight + 1 + Math.floor(run.random() * endlessBlockLanes);
    const col = 1 + Math.floor(run.random() * (roadColumns - 2));
    run.eggs.set(block, { row, col, gold: run.random() < 0.5, taken: false });
  }
  return run.eggs.get(block);
}

export function roadEgg(run, row) {
  if (!run.endless || safeRoadRow(run, row)) return null;
  const egg = eggForBlock(run, Math.floor(row / blockHeight));
  return !egg.taken && egg.row === row ? egg : null;
}

function laneAt(run, row) {
  if (!run.lanes.has(row)) {
    const setting = run.endless ? endlessTraffic(row) : roadCourses[run.course];
    const lane = {
      dir: run.random() < 0.5 ? -1 : 1,
      speed: setting.speed * (0.90 + run.random() * 0.24),
      spacing: setting.spacing, jitter: setting.jitter, cars: [],
      nextAt: run.time - (3 + run.random() * 7),
    };
    run.lanes.set(row, lane);
  }
  return run.lanes.get(row);
}

function position(lane, at, now) {
  return (lane.dir > 0 ? -spawnMargin : field.width + spawnMargin) + lane.dir * lane.speed * (now - at);
}

function refreshLane(run, row) {
  const lane = laneAt(run, row);
  const lifetime = (field.width + spawnMargin * 2) / lane.speed;
  if (lane.nextAt < run.time - lifetime - 3) lane.nextAt = run.time - lifetime - run.random() * 2;
  const minTime = Math.max(lane.spacing, throughGap / lane.speed);
  while (lane.nextAt <= run.time) {
    if (run.time - lane.nextAt <= lifetime) {
      lane.cars.push({ at: lane.nextAt, direction: lane.dir, length: 58 + run.random() * 17,
        color: Math.floor(run.random() * 4) });
    }
    lane.nextAt += minTime + run.random() * lane.jitter;
  }
  lane.cars = lane.cars.filter(car => run.time - car.at <= lifetime);
  for (const car of lane.cars) car.x = position(lane, car.at, run.time);
  return lane.cars;
}

export function roadCars(run, row) {
  return run.lanes.get(row)?.cars ?? [];
}

function prepareRoad(run) {
  const { first, last } = roadScene(run);
  for (let row = first; row <= last + 1; row++) {
    if (!safeRoadRow(run, row)) {
      refreshLane(run, row);
      if (run.endless) roadEgg(run, row);
    }
  }
}

export function newRoad({ endless = false, random = Math.random } = {}) {
  const run = { endless, course: 0, row: 0, col: 3, furthest: 0, time: 0, score: 0, hop: null,
    status: 'live', lanes: new Map(), eggs: new Map(), random };
  prepareRoad(run);
  return run;
}

function roadHit(run) {
  const {row,x}=roadScene(run), lane=Math.round(row);
  if (Math.abs(lane-row)*roadRowHeight>24 || safeRoadRow(run,lane)) return;
  if (roadCars(run,lane).some(car=>Math.abs(car.x-x)<car.length/2+11)) run.status='loss';
}

export function tickRoad(run, dt) {
  if (run.status !== 'live') return;
  run.time += dt;
  if (run.hop) run.hop.elapsed += dt;
  prepareRoad(run);
  roadHit(run);
  if (run.status==='live' && run.hop?.elapsed>=hopTime) {
    const course=run.course, queued=run.queuedMove;
    run.hop=null;
    run.queuedMove=null;
    landRoad(run);
    if(course===run.course && queued)moveRoad(run,queued);
  }
}

export function moveRoad(run, direction) {
  if (run.status !== 'live' || !Object.hasOwn(jump, direction)) return;
  if(run.hop){
    if(run.hop.elapsed>=hopTime*.54)run.queuedMove=direction;
    return;
  }
  const [dy, dx] = jump[direction];
  const row = Math.max(0, run.row + dy);
  const col = clamp(run.col + dx, 0, roadColumns - 1);
  if (row === run.row && col === run.col) return;
  run.hop = { row: run.row, col: run.col, elapsed: 0 };
  Object.assign(run, {row,col,birdHeading:facing[direction]});
}

function landRoad(run) {
  const {row,col}=run;
  if (!run.endless && row > roadCourses[run.course].lanes) {
    run.course++;
    if (run.course === roadCourses.length) {
      run.status = 'win';
      return;
    }
    Object.assign(run, { row: 0, col: 3, hop: null, notice: { text: 'Участок ' + (run.course + 1) + ' из 3', at: run.time } });
    run.lanes.clear();
    prepareRoad(run);
    return;
  }
  if (!run.endless) return;
  if (row > run.furthest) {
    if (!safeRoadRow(run, row)) run.score += 100;
    run.furthest = row;
  }
  const egg = roadEgg(run, row);
  if (egg?.col === col) {
    egg.taken = true;
    const reward = egg.gold ? 1000 : 500;
    run.score += reward;
    run.notice = { text: '+' + reward + ' баллов', at: run.time };
  }
}
