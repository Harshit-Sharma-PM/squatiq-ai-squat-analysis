import test from "node:test";
import assert from "node:assert/strict";
import { detectRepetitions, selectSide, classifyDepth, classifyBarPath, validateSquatPattern } from "./assessment.js";

test("insufficient frame evidence is inconclusive, not a zero-rep verdict",()=>{
  const result=detectRepetitions([]);
  assert.equal(result.count,0); assert.equal(result.status,"inconclusive");
});
test("depth remains cannot assess without the document's anatomical landmarks",()=>assert.equal(classifyDepth().status,"cannot_assess"));
test("bar path remains cannot assess without barbell and midfoot tracking",()=>assert.equal(classifyBarPath().status,"cannot_assess"));
test("selected body side can be held constant across frames",()=>{
  const landmarks=Array.from({length:33},()=>({x:.5,y:.5,visibility:.2}));
  [11,23,25,27].forEach(i=>landmarks[i].visibility=.95);[12,24,26,28].forEach(i=>landmarks[i].visibility=.70);
  assert.equal(selectSide(landmarks,"right").side,"right");
});
test("rejects general movement cycles without squat-like knee flexion",()=>{
  const rows=Array.from({length:30},(_,i)=>({valid:true,time:i/10,kneeAngle:145+(i%10===5?-5:0)}));
  const result=validateSquatPattern(rows,{reps:[{rep:1,startTime:.5,bottomTime:1,endTime:1.5}]});
  assert.equal(result.supported,false); assert.equal(result.reps.length,0);
});
test("accepts a cycle only when knee angle flexes sufficiently",()=>{
  const rows=Array.from({length:30},(_,i)=>({valid:true,time:i/10,kneeAngle:i>=10&&i<=15?95:165}));
  const result=validateSquatPattern(rows,{reps:[{rep:1,startTime:.8,bottomTime:1.2,endTime:2}]});
  assert.equal(result.supported,true);
});

test("handles a detected movement cycle when no valid knee-angle samples exist in its window",()=>{
  const rows=Array.from({length:30},(_,i)=>({valid:true,time:i/10,kneeAngle:null}));
  const result=validateSquatPattern(rows,{reps:[{rep:1,startTime:1,bottomTime:1.2,endTime:2}]});
  assert.equal(result.supported,false);
  assert.equal(result.reps.length,0);
  assert.equal(result.acceptedCount,0);
});
