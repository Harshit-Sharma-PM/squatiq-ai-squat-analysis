import test from "node:test";
import assert from "node:assert/strict";
import { detectRepetitions } from "../web/assessment.js";

function makeRows(peaks, duration=6, step=0.1) {
  const rows=[];
  for(let t=0;t<=duration+1e-8;t+=step){
    let hip=0.18;
    for(const peak of peaks) hip += 0.28*Math.exp(-Math.pow(t-peak,2)/(2*0.34*0.34));
    rows.push({time:Number(t.toFixed(2)),valid:true,relativeHip:hip,confidence:0.94});
  }
  return rows;
}

test("detects two complete squat cycles when each cycle takes longer than the old 1.6s search window",()=>{
  const result=detectRepetitions(makeRows([1.5,4.3],6));
  assert.equal(result.count,2);
  assert.ok(Math.abs(result.candidates[0].bottomTime-1.5)<=0.2);
  assert.ok(Math.abs(result.candidates[1].bottomTime-4.3)<=0.2);
  assert.match(result.reason,/not confirmed repetitions/i);
});

test("does not invent a cycle from a near-static hip signal",()=>{
  const rows=Array.from({length:60},(_,i)=>({time:i/10,valid:true,relativeHip:0.2+0.002*Math.sin(i),confidence:0.95}));
  const result=detectRepetitions(rows);
  assert.equal(result.count,0);
  assert.equal(result.status,"inconclusive");
});

test("detects one clear cycle without splitting one bottom into duplicates",()=>{
  const result=detectRepetitions(makeRows([2.8],6));
  assert.equal(result.count,1);
});
