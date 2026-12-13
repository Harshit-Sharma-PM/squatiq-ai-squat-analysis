import test from "node:test";
import assert from "node:assert/strict";
import { detectRepetitions } from "./assessment.js";

function makeRows(centres, amplitudes, duration=14, fps=6){
  const rows=[];
  for(let i=0;i<=Math.floor(duration*fps);i++){
    const time=i/fps;
    let relativeHip=.25;
    centres.forEach((centre,j)=>{
      relativeHip+=amplitudes[j]*Math.exp(-.5*((time-centre)/.38)**2);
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

test("does not invent reps from a stationary clip",()=>{
  const rows=Array.from({length:90},(_,i)=>({time:i/6,relativeHip:.3,valid:true,confidence:.9}));
  assert.equal(detectRepetitions(rows).count,0);
});

test("returns inconclusive when pose samples are insufficient",()=>{
  const rows=makeRows([1.5],[.4]).slice(0,5);
  assert.equal(detectRepetitions(rows).status,"inconclusive");
});
