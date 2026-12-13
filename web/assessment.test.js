import test from "node:test";
import assert from "node:assert/strict";
import { detectRepetitions, selectSide, classifyDepth, classifyBarPath } from "./assessment.js";

test("insufficient frame evidence is inconclusive, not a zero-rep verdict",()=>{
  const result=detectRepetitions([]);
  assert.equal(result.count,0);
  assert.equal(result.status,"inconclusive");
});
test("depth remains cannot assess without the document's anatomical landmarks",()=>{
  assert.equal(classifyDepth().status,"cannot_assess");
});
test("bar path remains cannot assess without barbell and midfoot tracking",()=>{
  assert.equal(classifyBarPath().status,"cannot_assess");
});
test("selected body side can be held constant across frames",()=>{
  const landmarks=Array.from({length:33},()=>({x:.5,y:.5,visibility:.2}));
  [11,23,25,27].forEach(i=>landmarks[i].visibility=.95);
  [12,24,26,28].forEach(i=>landmarks[i].visibility=.70);
  assert.equal(selectSide(landmarks,"right").side,"right");
});
