import test from "node:test";
import assert from "node:assert/strict";
import { jointAngle, selectSide, detectRepetitions, classifyDepth, classifyBarPath } from "../web/assessment.js";

test("joint angle returns 90 degrees for a right angle",()=>{
  assert.equal(jointAngle({x:0,y:0},{x:0,y:1},{x:1,y:1}),90);
});
test("side selection rejects low-confidence landmarks",()=>{
  const points=Array.from({length:33},()=>({x:.5,y:.5,visibility:.1}));
  assert.equal(selectSide(points).valid,false);
});
test("depth cannot be assessed from joint-centre landmarks",()=>{
  assert.equal(classifyDepth().status,"cannot_assess");
});
test("bar path cannot be assessed without bar and foot tracking",()=>{
  assert.equal(classifyBarPath().status,"cannot_assess");
});
test("rep detector does not invent repetitions from sparse frames",()=>{
  assert.equal(detectRepetitions([{valid:true,relativeHip:.2,confidence:.9}]).count,0);
});
test("rep detector finds five complete synthetic squat cycles sampled at 10 fps",()=>{
  const rows=[];
  const fps=10,period=2.6,duration=14;
  for(let i=0;i<Math.floor(fps*duration);i++){
    const time=i/fps;
    const phase=((time-.1)%period+period)%period/period;
    const relativeHip=.25+.22*(.5-.5*Math.cos(2*Math.PI*phase));
    rows.push({time,valid:true,relativeHip,confidence:.95});
  }
  const result=detectRepetitions(rows);
  assert.equal(result.count,5);
  assert.equal(result.candidates.length,5);
});
test("rep detector retains a clear first bottom when recording starts at the bottom",()=>{
  const rows=[];
  const fps=10,period=2.6,duration=13;
  for(let i=0;i<Math.floor(fps*duration);i++){
    const time=i/fps;
    const phase=(time%period)/period;
    const relativeHip=.25+.22*(.5+.5*Math.cos(2*Math.PI*phase));
    rows.push({time,valid:true,relativeHip,confidence:.95});
  }
  const result=detectRepetitions(rows);
  assert.equal(result.count,5);
  assert.equal(result.candidates[0].bottomTime,0);
  assert.equal(result.candidates[0].boundaryStart,true);
});
