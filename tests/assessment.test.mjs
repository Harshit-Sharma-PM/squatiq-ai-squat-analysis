import test from "node:test";
import assert from "node:assert/strict";
import { jointAngle, selectSide, detectRepetitions, classifyDepth, classifyBarPath, criterionEvidence, skillSourceLabel } from "../web/assessment.js";

function makeCycles({count=5,period=2.2,duration=count*period+.8,noise=0,tempo=1}={}){
  const rows=[],fps=10;
  for(let i=0;i<Math.floor(duration*fps);i++){
    const time=i/fps;
    const phase=((time-.2)%period+period)%period/period;
    const signal=.25+.22*(.5-.5*Math.cos(2*Math.PI*phase));
    const jitter=noise*(Math.sin(i*2.37)+Math.cos(i*1.71));
    rows.push({time,valid:true,relativeHip:signal+jitter,confidence:.94});
  }
  return rows;
}
test("joint angle returns 90 degrees for a right angle",()=>assert.equal(jointAngle({x:0,y:0},{x:0,y:1},{x:1,y:1}),90));
test("side selection rejects low-confidence landmarks",()=>{
  const points=Array.from({length:33},()=>({x:.5,y:.5,visibility:.1}));
  assert.equal(selectSide(points).valid,false);
});
test("depth cannot be assessed from joint-centre landmarks",()=>assert.equal(classifyDepth().status,"cannot_assess"));
test("bar path cannot be assessed without independent bar and foot tracking",()=>assert.equal(classifyBarPath().status,"cannot_assess"));
test("rep detector does not invent repetitions from sparse frames",()=>assert.equal(detectRepetitions([{valid:true,relativeHip:.2,confidence:.9,time:0}]).count,0));
test("rep detector finds five complete synthetic cycles at 10 fps",()=>{
  const result=detectRepetitions(makeCycles({count:5,period:2.6,duration:14}));
  assert.equal(result.count,5);
});
test("rep detector tolerates small landmark noise and faster cycles",()=>{
  const result=detectRepetitions(makeCycles({count:5,period:1.55,duration:8.5,noise:.006}));
  assert.equal(result.count,5);
});
test("rep detector does not count a single partial descent",()=>{
  const rows=Array.from({length:40},(_,i)=>({time:i/10,valid:true,relativeHip:.25+.2*Math.min(1,i/25),confidence:.9}));
  assert.equal(detectRepetitions(rows).count,0);
});
test("runtime skill supplies rule and citation rather than generic coaching text",()=>{
  const skill={criteria:[{id:"SQ003",name:"Bar path",source_pages:[9,12],assessability:"cannot_assess_until_bar_and_foot_are_tracked",rule:"Bar directly over midfoot."}]};
  const result=criterionEvidence(skill,"SQ003");
  assert.equal(result.status,"cannot_assess");
  assert.deepEqual(result.source_pages,[9,12]);
  assert.equal(skillSourceLabel(skill,"SQ003"),"Reference page(s): 9, 12");
});
