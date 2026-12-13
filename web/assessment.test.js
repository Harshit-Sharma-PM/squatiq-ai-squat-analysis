import test from "node:test";
import assert from "node:assert/strict";
import { detectRepetitions, selectSide } from "./assessment.js";

function makeRows(centres, amplitudes, duration=14, fps=6, noise=[]) {
  const rows=[];
  for(let i=0;i<=Math.floor(duration*fps);i++){
    const time=i/fps;
    let relativeHip=.25;
    centres.forEach((centre,j)=>{
      relativeHip+=amplitudes[j]*Math.exp(-.5*((time-centre)/.38)**2);
    });
    noise.forEach(({centre,amplitude,width=.12})=>{
      relativeHip+=amplitude*Math.exp(-.5*((time-centre)/width)**2);
    });
    rows.push({time,relativeHip,valid:true,confidence:.95});
  }
  return rows;
}

test("detects five repetitions with varying depth",()=>{
  const rows=makeRows([1.55,5.15,7.15,9.25,12.0],[.38,.35,.42,.33,.40]);
  const result=detectRepetitions(rows);
  assert.equal(result.count,5);
  assert.deepEqual(result.candidates.map(x=>Math.round(x.bottomTime*10)/10),[1.5,5.2,7.2,9.2,12]);
});

test("detects five faster repetitions with different depths",()=>{
  const rows=makeRows([1.0,2.1,3.2,4.3,5.4],[.34,.40,.31,.38,.35],7.2,10);
  const result=detectRepetitions(rows);
  assert.equal(result.count,5);
  assert.equal(result.status,"candidate");
});

test("does not invent reps from a stationary clip",()=>{
  const rows=Array.from({length:90},(_,i)=>({time:i/6,relativeHip:.3,valid:true,confidence:.9}));
  assert.equal(detectRepetitions(rows).count,0);
});

test("returns inconclusive when pose samples are insufficient",()=>{
  const rows=makeRows([1.5],[.4]).slice(0,5);
  assert.equal(detectRepetitions(rows).status,"inconclusive");
});

test("rep detector handles longer pauses and varied squat tempos",()=>{
  const rows=makeRows([1.7,5.4,8.0,11.3],[.38,.34,.40,.36],14,10);
  assert.equal(detectRepetitions(rows).count,4);
});

test("two clear reps are not inflated by small hip-tracking oscillations",()=>{
  const rows=makeRows([1.5,4.5],[.38,.36],6,10,[
    {centre:2.55,amplitude:.025,width:.10},
    {centre:3.15,amplitude:.022,width:.10}
  ]);
  const result=detectRepetitions(rows);
  assert.equal(result.count,2);
  assert.deepEqual(result.candidates.map(x=>Math.round(x.bottomTime*10)/10),[1.5,4.5]);
});

test("does not count a clip fragment that starts at the bottom of a rep",()=>{
  const rows=makeRows([0.05,3.0],[.4,.4],5,10);
  const result=detectRepetitions(rows);
  assert.ok(result.count<=1);
});

test("same sampled signal always returns the same candidate timestamps",()=>{
  const rows=makeRows([1.5,4.5],[.38,.36],6,10);
  const first=detectRepetitions(rows);
  const second=detectRepetitions(rows);
  assert.deepEqual(first,second);
});

test("selected body side can be held constant across frames",()=>{
  const landmarks=Array.from({length:33},()=>({x:.5,y:.5,visibility:.2}));
  [11,23,25,27].forEach(i=>landmarks[i].visibility=.95);
  [12,24,26,28].forEach(i=>landmarks[i].visibility=.70);
  assert.equal(selectSide(landmarks,"right").side,"right");
});
