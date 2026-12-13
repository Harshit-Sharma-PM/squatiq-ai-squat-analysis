import test from "node:test";
import assert from "node:assert/strict";
import { detectRepetitions } from "../web/assessment.js";

function sample(points,duration=8.5,fps=10){
  const rows=[];
  for(let time=0;time<=duration+1e-8;time+=1/fps){
    let value=points[0][1];
    for(let i=1;i<points.length;i++){
      if(time<=points[i][0]){
        const [t0,v0]=points[i-1],[t1,v1]=points[i];
        value=v0+(v1-v0)*((time-t0)/(t1-t0));break;
      }
      value=points[i][1];
    }
    rows.push({time,relativeHip:value,valid:true,confidence:.95});
  }
  return rows;
}

test("empty or insufficient evidence is inconclusive",()=>{
  const result=detectRepetitions([]);
  assert.equal(result.count,0);
  assert.equal(result.status,"inconclusive");
});

test("two full descent-bottom-ascent movements count as two reps",()=>{
  const rows=sample([[0,.20],[1.3,.20],[2,.48],[2.8,.82],[3.3,.80],[4.2,.30],[4.6,.20],[5.1,.20],[5.8,.50],[6.5,.84],[6.9,.82],[7.8,.30],[8.2,.20]]);
  const result=detectRepetitions(rows);
  assert.equal(result.count,2);
  assert.deepEqual(result.reps.map(x=>x.rep),[1,2]);
  assert.ok(result.reps[0].bottomTime<result.reps[1].bottomTime);
});

test("an incomplete descent that never returns to standing is not counted",()=>{
  const result=detectRepetitions(sample([[0,.20],[1,.20],[2,.48],[3,.82],[4,.84]],4));
  assert.equal(result.count,0);
});

test("a clip beginning at the bottom is not counted as a complete rep",()=>{
  const result=detectRepetitions(sample([[0,.80],[1,.82],[2,.55],[3,.20],[4,.20]],4));
  assert.equal(result.count,0);
});
