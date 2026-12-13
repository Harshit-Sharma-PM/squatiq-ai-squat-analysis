import test from "node:test";
import assert from "node:assert/strict";
import { detectRepetitions } from "../web/assessment.js";

test("repetition detector does not report counts without frame evidence",()=>{
  const result=detectRepetitions([]);
  assert.equal(result.count,0);
  assert.equal(result.status,"inconclusive");
  assert.match(result.reason,/pose samples/i);
});

test("two full up-down-up movements are counted as two cycles",()=>{
  const values=[
    .50,.50,.50,.50,.50,
    .56,.62,.68,.72,.72,.68,.62,.56,.50,.50,.50,
    .56,.62,.68,.73,.73,.68,.62,.56,.50,.50,.50
  ];
  const rows=values.map((relativeHip,i)=>({valid:true,relativeHip,time:i*.1,confidence:.95}));
  const result=detectRepetitions(rows);
  assert.equal(result.count,2);
  assert.equal(result.candidates.length,2);
});
