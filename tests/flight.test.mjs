import test from 'node:test';
import assert from 'node:assert/strict';
import { slingAim, newFlight, launchFlight, tickFlight, flapFlight, flightArt } from '../web/arcade-preview/flight.mjs';

test('A tap or a forward drag leaves the bird on the sling', () => {
  for (const [x,y] of [[0,0],[-3,2],[15,-4]]) assert.equal(slingAim(x,y),null);
});

test('Airborne overlaps include the body edge but exclude a visible gap',()=>{
  function pass(kind, offset) {
    const r=newFlight();Object.assign(r,{status:'live',distance:50,height:12,vx:0,vy:0,flaps:1,nextSegment:200});
    const item={kind,x:50+offset/flightArt.scaleX,y:12};r.items=[item];tickFlight(r,1/60);
    return r;
  }
  assert.equal(pass('egg',29).flaps,2);assert.equal(pass('gold',29).flaps,3);
  assert.equal(pass('egg',34).flaps,1);assert.equal(pass('web',36).flaps,0);
});
test('A low pass beside C4 boosts once before landing, a high pass misses',()=>{
  function pass(height) {
    const r=newFlight();Object.assign(r,{status:'live',distance:51,height,vx:7,vy:-2,nextSegment:200});
    r.items=[{kind:'boost',x:55,y:0}];tickFlight(r,1/60);
    return r;
  }
  const low=pass(1.7);assert.ok(low.items[0].taken);assert.ok(low.vy>9);assert.ok(low.height>1);
  tickFlight(low,1/60);assert.equal(low.items.length,0);assert.ok(low.vy<9.4);
  assert.ok(pass(5).vy<0);
});

test('The default launch requires a flap to reach the first boost',()=>{
  const land = useFlap => {
    const run = newFlight(()=>.5);
    launchFlight(run);
    let flapped=false, boosted=false;
    while (run.status==='live' && run.time<10) {
      if(useFlap && !flapped && run.time>=.65) {flapFlight(run);flapped=true;}
      tickFlight(run,1/60);
      boosted ||= run.contact?.kind==='boost';
    }
    return [run.status,boosted];
  };
  assert.deepEqual(land(false),['loss',false]);
  assert.deepEqual(land(true),['win',true]);
});

test('Length changes speed, direction changes elevation, and stretch is capped', () => {
  const shot = (dx,dy) => {
    const aim=slingAim(dx,dy), run=newFlight();
    launchFlight(run,aim.power,aim.angle);
    return {speed:Math.hypot(run.vx,run.vy),slope:run.vy/run.vx};
  };
  const short=shot(-15,15), long=shot(-38,38);
  assert.ok(long.speed>short.speed);
  assert.ok(Math.abs(short.slope-long.slope)<1e-12);
  assert.ok(shot(-15,40).slope>shot(-40,15).slope);
  assert.equal(slingAim(-300,140).power,1);
});

test('A repeated press before the wingbeat finishes does not consume another flap',()=>{
  const run=newFlight(()=>.5);
  launchFlight(run);
  assert.equal(flapFlight(run),true);
  const left=run.flaps;
  assert.equal(flapFlight(run),false);
  assert.equal(run.flaps,left);
  for(let i=0;i<42;i++) tickFlight(run,1/60);
  assert.equal(flapFlight(run),true);
  assert.equal(run.flaps,left-1);
});
