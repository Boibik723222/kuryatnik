import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, blockedGame, care, chooseEgg, endRound, level, namePet,
  newSave, restingClip, startRound, status } from '../web/coop/pet.mjs';
import {appearance,isLegendaryEgg} from '../web/bird-genetics.js';
const t=1_000_000;
function hatch() {
  const s=newSave('repeatable');
  chooseEgg(s,'clay'); namePet(s,'Искра',t); return s;
}
test('Egg confirmation survives reload and cannot be replaced during naming',()=>{
  const s=newSave('first'); assert.ok(chooseEgg(s,'sage'));
  const reloaded=JSON.parse(JSON.stringify(s)), seed=reloaded.pet.seed;
  assert.equal(chooseEgg(reloaded,'clay'),false);
  assert.equal(namePet(reloaded,'  ',t),false);
  assert.equal(namePet(reloaded,' Луна ',t),true);
  assert.equal(reloaded.pet.seed,seed);assert.equal(reloaded.pet.name,'Луна');
  assert.equal(namePet(reloaded,'Другое',t),false);
});
test('Status boundaries count values strictly below 15',()=>{
  const tone=(food,mood,energy)=>status({food,mood,energy})[0];
  assert.equal(tone(100,100,100),'green');assert.equal(tone(99,100,100),'yellow');
  assert.equal(tone(15,15,15),'yellow');assert.equal(tone(14,15,15),'orange');assert.equal(tone(14,14,100),'red');
});
test('A complete first day grows the same bird after a timed nap, exactly once',()=>{
  const s=hatch(), seed=s.pet.seed;
  assert.match(care(s,'sleep',t).message,/70/);care(s,'feed',t,()=>.99);care(s,'play',t,()=>.9);
  assert.equal(s.pet.energy,70);care(s,'sleep',t);advance(s,t+5000);assert.equal(s.pet.energy,90);
  advance(s,t+8000);advance(s,t+8000);
  assert.equal(s.pet.nap,null);assert.equal(s.pet.stage,'hen');assert.equal(s.pet.seed,seed);
  assert.equal(JSON.parse(JSON.stringify(s)).pet.growthPending,true);
  assert.equal(s.journal.filter(e=>e.title.endsWith('выросла')).length,1);
});
test('Manual waking, overfeeding and unattended recovery survive serialization',()=>{
  const s=hatch();care(s,'feed',t);care(s,'feed',t,()=>0);
  assert.equal(restingClip(s.pet),'Tired');assert.ok(blockedGame(s,'sling'));
  const reloaded=JSON.parse(JSON.stringify(s));advance(reloaded,t+59_999);
  for(const action of ['sleep','play','feed','stroke','tap']) assert.equal(care(reloaded,action,t+59_999).clip,undefined);
  assert.deepEqual([reloaded.pet.mood,reloaded.pet.food,reloaded.pet.energy],[30,40,50]);assert.equal(reloaded.pet.nap,null);
  advance(reloaded,t+60_000);assert.equal(reloaded.pet.sickUntil,0);care(reloaded,'sleep',t+60_000);
  care(reloaded,'sleep',t+62_500);assert.equal(reloaded.pet.energy,60);assert.equal(reloaded.pet.nap,null);
  reloaded.pet.energy=12;assert.match(care(reloaded,'play',t+63_000).message,/устала/);
  care(reloaded,'stroke',t+63_500,()=>0); assert.ok(reloaded.pet.nap);
});
test('Sleep runs to full energy or an actual critical need, including across reload',()=>{
  const s=hatch();Object.assign(s.pet,{energy:23,mood:40});
  care(s,'sleep',t);advance(s,t+10_000);assert.ok(s.pet.nap);assert.equal(s.pet.energy,63);
  const resumed=JSON.parse(JSON.stringify(s));advance(resumed,t+19_250);
  assert.deepEqual([resumed.pet.nap,resumed.pet.energy,resumed.pet.mood],[null,100,60]);
  advance(resumed,t+22_000);assert.equal(resumed.pet.mood,60);
  for(const [key,value] of [['food',11],['mood',10]]) {
    const q=hatch();Object.assign(q.pet,{energy:1,[key]:value});
    care(q,'sleep',t+59_000);advance(q,t+59_900);assert.ok(q.pet.nap);
    advance(q,t+60_000);assert.equal(q.pet.nap,null);assert.equal(q.pet.energy,5);assert.ok(q.pet[key]<10);
  }
});
test('A partial rest awards mood strictly above 50 recovered points',()=>{
  for(const [gain,expected] of [[50,38],[51,58]]) {
    const s=hatch();Object.assign(s.pet,{energy:20,mood:38});care(s,'sleep',t);
    care(s,'sleep',t+gain*250);assert.equal(s.pet.mood,expected);
  }
});
test('A successful play still starts the run when it exhausts the pet',()=>{
  const s=hatch();s.pet.energy=21;
  assert.equal(care(s,'play',t,()=>0).clip,'PlayLeft');
  assert.equal(s.pet.energy,1);
  assert.equal(s.pet.nap,null);
});
test('Feeding bonuses, low energy decay and the low-stat illness branch',()=>{
  for(const [rng,mood,energy] of [[0,50,45],[.99999,70,50]]) {
    const s=hatch();Object.assign(s.pet,{food:60,mood:40,energy:40});care(s,'feed',t,()=>rng);
    assert.deepEqual([s.pet.mood,s.pet.energy],[mood,energy]);
  }
  const s=hatch();Object.assign(s.pet,{energy:20,mood:55});advance(s,t+180_000);
  assert.equal(s.pet.mood,50);
  s.pet.food=100;care(s,'feed',t+180_000,()=>0);advance(s,t+239_999);
  assert.deepEqual([s.pet.food,s.pet.mood,s.pet.energy],[10,10,10]);
  advance(s,t+240_000);assert.equal(s.pet.sickUntil,0);assert.equal(s.pet.mood,10);
});
test('A hungry pet declines strenuous play and can eat straight away',()=>{
  const s=hatch();s.pet.food=9;
  assert.match(care(s,'play',t).message,/голодна/);
  assert.match(blockedGame(s,'sling'),/голодна/);
  assert.equal(care(s,'feed',t,()=>0).clip,'Feed');
  assert.equal(blockedGame(s,'sling'),'');
  assert.equal(care(s,'play',t,()=>0).clip,'PlayLeft');
});
test('Round charges, records, journal, replay and endless unlock are atomic per id',()=>{
  const s=hatch();
  s.pet.mood=30;s.pet.energy=88;
  assert.ok(blockedGame(s,'endless'));startRound(s,'road','a',t);
  assert.equal(s.pet.energy,68);assert.ok(startRound(s,'sling','b',t).message);
  assert.equal(endRound(s,'old',null,t),null);assert.equal(s.activeRound.id,'a');
  assert.equal(endRound(s,'a',{score:3,status:'win'},t).mood,18);assert.ok(s.endless);
  assert.equal(endRound(s,'a',{score:3,status:'win'},t),null);assert.equal(s.wins,1);
  startRound(s,'road','c',t);assert.equal(endRound(s,'c',{score:3,status:'win'},t).mood,8);
  startRound(s,'dodge','d',t);endRound(s,'d',{score:700,status:'loss'},t);assert.equal(level(s),2);
  const e=s.pet.energy;startRound(s,'sling','e',t);endRound(s,'e',null,t);assert.equal(s.pet.energy,e-20);
  assert.equal(s.wins,3);assert.ok(blockedGame(s,'sling'));
  assert.equal(s.journal.filter(x=>x.title==='Выход из раунда').length,1);
});
test('Energy gates and all three unlock thresholds include their boundary',()=>{
  const s=hatch();
  for(const [wins,expected] of [[2,1],[3,2],[5,2],[6,3],[8,3],[9,4]]){s.wins=wins;assert.equal(level(s),expected);}
  s.pet.energy=71;care(s,'sleep',t);assert.equal(s.pet.nap,null);
  s.pet.energy=70;care(s,'sleep',t);assert.ok(s.pet.nap);care(s,'sleep',t+1000);
  s.pet.energy=19;assert.ok(blockedGame(s,'dodge'));
  s.pet.energy=20;assert.equal(blockedGame(s,'dodge'),'');startRound(s,'dodge','last',t+2000);assert.equal(s.pet.energy,0);
});

test('A partial course or short flight awards a record bonus without unlocking a trick',()=>{
  const s=hatch();
  s.pet.mood=50;
  for (const [key,score] of [['road',1],['sling',24]]) {
    assert.ok(startRound(s,key,key,t).ok);
    const result=endRound(s,key,{score,status:'loss'},t+1000);
    assert.equal(result.tone,'record');
    assert.equal(result.won,false);
    assert.equal(result.mood,18);
    assert.equal(s.records[key],score);
  }
  assert.equal(s.wins,0);
});
test('A legendary egg keeps its seed and marking through reload and growth',()=>{
  const clutch=Array.from({length:1000},(_,i)=>'clutch'+i).find(id=>isLegendaryEgg(id+'-sage'));
  const s=newSave(clutch);
  chooseEgg(s,'sage'); namePet(s,'Янтарь',t);
  const saved=JSON.parse(JSON.stringify(s)), {seed}=saved.pet;
  assert.equal(saved.pet.legendary,true);
  assert.equal(saved.pet.breed,appearance(seed).breed);
  saved.pet.first={fed:true,played:true,woke:false};
  saved.pet.energy=60;care(saved,'sleep',t);advance(saved,t+10_000);
  assert.equal(saved.pet.stage,'hen');assert.equal(saved.pet.legendary,true);
  assert.match(saved.journal[0].detail,/янтарное/);
});
test('Taps choose a startle variation and preserve the distinct sulking reactions',()=>{
  const s=hatch();
  for(const [roll,clip] of [[.1,'Tap'],[.5,'TapLook'],[.8,'TapShake']])
    assert.equal(care(s,'tap',t,()=>roll).clip,clip);
  s.pet.mood=10;
  assert.equal(care(s,'stroke',t,()=>.9).clip,'SulkStroke');
  assert.equal(care(s,'tap',t,()=>.9).clip,'SulkTap');
});
