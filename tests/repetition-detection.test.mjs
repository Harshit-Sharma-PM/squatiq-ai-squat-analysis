import test from "node:test";
import assert from "node:assert/strict";
import { detectRepetitions } from "../web/assessment.js";

test("repetition detector does not report counts without frame evidence",()=>{
  const result=detectRepetitions([]);
  assert.equal(result.count,0);
  assert.equal(result.status,"inconclusive");
  assert.match(result.reason,/pose samples/i);
});
