import test from 'node:test';
import assert from 'node:assert/strict';
import {aimHalfAngle,dodgeScore,dodgeWarning,newDodge,throwChance,tickDodge} from '../web/arcade-preview/dodge.mjs';

test('Arena warns late in the initial two-second aim and narrows its aim to a line',()=>{
  const run=newDodge(()=>.5);
  assert.equal(run.aimTime,2);
  assert.equal(dodgeWarning(run),null);
  run.phase='aim';run.phaseTime=1.59;assert.equal(dodgeWarning(run),'orange');
  run.phaseTime=1.60;assert.equal(dodgeWarning(run),'red');
  assert.equal(aimHalfAngle(0),Math.PI);
  assert.ok(aimHalfAngle(30)<Math.PI);
  assert.equal(aimHalfAngle(60),0);
});

test('Grenades and fire unlock independently, can overlap and respect their caps',()=>{
  assert.equal(throwChance('grenade',29),0);assert.ok(throwChance('grenade',30)>0);
  assert.equal(throwChance('fire',89),0);assert.ok(throwChance('fire',90)>0);
  assert.equal(throwChance('grenade',1000),1);assert.equal(throwChance('fire',1000),.8);
  const run=newDodge(()=>0);
  run.time=89.99;run.nextHazardSecond=90;
  tickDodge(run,.13);
  assert.deepEqual(run.airborne.map(hazard=>hazard.kind),['grenade','fire']);
  const fire=run.airborne.find(hazard=>hazard.kind==='fire');
  run.time=fire.landsAt-.01;tickDodge(run,.02);
  assert.equal(run.effects.find(hazard=>hazard.kind==='fire').expires,fire.landsAt+2);
  run.player={x:fire.x,y:fire.y};tickDodge(run,.02);
  assert.equal(run.status,'loss');
});

test('Arena scoring combines elapsed time and both eggs',()=>{
  const run=newDodge(()=>.5);
  run.time=3.25;run.phase='turn';run.phaseTime=0;
  for(const gold of [false,true]) {
    run.egg={...run.player,gold,expires:12};
    tickDodge(run,.01);
    assert.equal(run.egg,null);
  }
  assert.equal(dodgeScore(run),1800);
});
