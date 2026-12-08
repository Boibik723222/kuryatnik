import test from 'node:test';
import assert from 'node:assert/strict';
import {newRoad, moveRoad, tickRoad, roadCourses, safeRoadRow, roadEgg, swipeDirection} from '../web/arcade-preview/road.mjs';

function land(run) {
  for(let i=0;i<10;i++) tickRoad(run,1/60);
}
test('A road course advances only after landing on the opposite sidewalk',()=>{
  const run=newRoad({random:()=>.5});
  assert.deepEqual(roadCourses.map(course=>course.lanes),[4,6,10]);
  for(let course=0;course<3;course++) {
    run.row=roadCourses[course].lanes;
    for (const lane of run.lanes.values()) {lane.cars=[];lane.nextAt=Infinity;}
    moveRoad(run,'up');
    assert.equal(run.course,course);
    land(run);
    assert.equal(run.course,course+1);
  }
  assert.equal(run.status,'win');
});
test('An endless block has eight traffic lanes, one collectible, and a safe ninth row',()=>{
  for(const [random,reward] of [[.2,1000],[.8,500]]) {
    const run=newRoad({endless:true,random:()=>random});
    const block=Array.from({length:8},(_,i)=>i+1).map(row=>roadEgg(run,row)).filter(Boolean);
    assert.equal(block.length,1);assert.equal(safeRoadRow(run,9),true);
    const [egg]=block;run.row=egg.row-1;run.col=egg.col;
    for (const lane of run.lanes.values()) {lane.cars=[];lane.nextAt=Infinity;}
    moveRoad(run,'up');
    assert.equal(run.score,0);
    land(run);
    assert.equal(run.score,100+reward);
    moveRoad(run,'down');land(run);moveRoad(run,'up');land(run);
    assert.equal(run.score,100+reward);
  }
  assert.deepEqual([[0,-30],[30,0],[0,30],[-30,0]].map(pair=>swipeDirection(...pair)),['up','right','down','left']);
});
test('A swipe just before landing starts the next step facing the new direction',()=>{
  const run=newRoad({random:()=>.5});
  moveRoad(run,'right');
  for(let i=0;i<6;i++) tickRoad(run,1/60);
  moveRoad(run,'left');
  assert.equal(run.birdHeading,90);
  for(let i=0;i<5;i++) tickRoad(run,1/60);
  assert.equal(run.birdHeading,-90);
  assert.equal(run.col,3);
});
