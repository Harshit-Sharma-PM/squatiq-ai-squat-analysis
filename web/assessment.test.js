import test from "node:test";
import assert from "node:assert/strict";
import { detectRepetitions, selectSide } from "./assessment.js";

function makeRows(centres, amplitudes, duration=14, fps=10, noise=[]) {
  const rows=[];
  for(let i=0;i<=Math.floor(duration*fps);i++){
    const time=i/fps;
    let relativeHip=.25;
    centres.forEach((centre,j)=>{relativeHip+=amplitudes[j]*Math.exp(-.5*((time-centre)/.38)**2);});
    noise.forEach(({centre,amplitude,width=.12})=>{relativeHip+=amplitude*Math.exp(-.5*((time-centre)/width)**2);});
    rows.push({time,relativeHip,valid:true,confidence:.95});
  }
  return rows;
}

test("detects five complete repetitions with varying depth",()=>{
  assert.equal(detectRepetitions(makeRows([1.55,5.15,7.15,9.25,12.0],[.38,.35,.42,.33,.40])).count,5);
});
test("detects faster complete repetitions with different depths",()=>{
  const result=detectRepetitions(makeRows([1.0,2.1,3.2,4.3,5.4],[.34,.40,.31,.38,.35],7.2,10));
  assert.equal(result.count,5);
  assert.equal(result.status,"candidate");
});
test("does not invent reps from a stationary clip",()=>{
  const rows=Array.from({length:90},(_,i)=>({time:i/10,relativeHip:.3,valid:true,confidence:.9}));
  assert.equal(detectRepetitions(rows).count,0);
});
test("returns inconclusive when pose samples are insufficient",()=>{
  assert.equal(detectRepetitions(makeRows([1.5],[.4]).slice(0,5)).status,"inconclusive");
});
test("handles longer pauses and varied squat tempos",()=>{
  assert.equal(detectRepetitions(makeRows([1.7,5.4,8.0,11.3],[.38,.34,.40,.36],14,10)).count,4);
});
test("two clear reps are not inflated by small hip-tracking oscillations",()=>{
  const rows=makeRows([1.5,4.5],[.38,.36],6,10,[{centre:2.55,amplitude:.025,width:.10},{centre:3.15,amplitude:.022,width:.10}]);
  assert.equal(detectRepetitions(rows).count,2);
});
test("broad bottom plateaus are counted once each",()=>{
  const rows=[];
  for(let i=0;i<=100;i++){
    const t=i/10;
    const plateau=(c)=>Math.max(0,1-Math.max(0,Math.abs(t-c)-.18)*3.2);
    rows.push({time:t,relativeHip:.25+.38*plateau(3)+.36*plateau(7),valid:true,confidence:.96});
  }
  assert.equal(detectRepetitions(rows).count,2);
});
test("does not count a clip-start bottom position as a completed rep",()=>{
  const result=detectRepetitions(makeRows([0.05,3.0],[.4,.4],5,10));
  assert.equal(result.count,1);
  assert.equal(result.candidates[0].boundaryStart,false);
});
test("rejects a final descent with no observed return to standing",()=>{
  const result=detectRepetitions(makeRows([3.0,5.8],[.4,.4],6,10));
  assert.equal(result.count,1);
});
test("two actual repetitions remain two despite a long recording window",()=>{
  const rows=makeRows([4.0,12.0],[.38,.38],20,10,[{centre:7.8,amplitude:.025,width:.16},{centre:8.4,amplitude:.02,width:.18}]);
  assert.equal(detectRepetitions(rows).count,2);
});
test("same sampled signal always returns the same candidate timestamps",()=>{
  const rows=makeRows([1.5,4.5],[.38,.36],6,10);
  assert.deepEqual(detectRepetitions(rows),detectRepetitions(rows));
});
test("selected body side can be held constant across frames",()=>{
  const landmarks=Array.from({length:33},()=>({x:.5,y:.5,visibility:.2}));
  [11,23,25,27].forEach(i=>landmarks[i].visibility=.95);
  [12,24,26,28].forEach(i=>landmarks[i].visibility=.70);
  assert.equal(selectSide(landmarks,"right").side,"right");
});
