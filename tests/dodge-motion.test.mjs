import test from 'node:test';
import assert from 'node:assert/strict';
import {newDodge,moveDodgePlayer} from '../web/arcade-preview/dodge.mjs';

test('Slow pointer samples sustain one gait and settle when the pointer stops',()=>{
  const r=newDodge(),target={...r.player},start=r.player.x;
  for(let i=0;i<120;i++) {
    if(i%4===0) target.x+=1;
    moveDodgePlayer(r,target,1/60);
    if(i>10) assert.ok(r.birdMoving);
    if(i>30) assert.ok(Math.abs(r.birdHeading-90)<1);
  }
  assert.ok(r.player.x>start+27);
  for(let i=0;i<75;i++) moveDodgePlayer(r,target,1/60);
  assert.equal(r.birdMoving,false);
  assert.ok(Math.abs(r.player.x-target.x)<.01);
});
