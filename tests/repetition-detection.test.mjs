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
  const oneCycle=[.50,.50,.50,.50,.54,.58,.62,.66,.70,.73,.73,.70,.66,.62,.58,.54,.50,.50,.50];
  const values=[...oneCycle,...oneCycle.slice(1)];
  const rows=values.map((relativeHip,i)=>({valid:true,relativeHip,time:i*.1,confidence:.95}));
  const result=detectRepetitions(rows);
  assert.equal(result.count,2);
  assert.equal(result.candidates.length,2);
});
