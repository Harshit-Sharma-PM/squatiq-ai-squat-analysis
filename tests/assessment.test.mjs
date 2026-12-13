import test from "node:test";
import assert from "node:assert/strict";
import { jointAngle, selectSide, detectRepetitions, classifyDepth, classifyBarPath } from "../web/assessment.js";

test("joint angle returns 90 degrees for a right angle",()=>{
  assert.equal(jointAngle({x:0,y:0},{x:0,y:1},{x:1,y:1}),90);
});
test("side selection rejects low-confidence landmarks",()=>{
  const points=Array.from({length:33},()=>({x:.5,y:.5,visibility:.1}));
  assert.equal(selectSide(points).valid,false);
});
test("depth cannot be assessed from joint-centre landmarks",()=>{
  assert.equal(classifyDepth().status,"cannot_assess");
});
test("bar path cannot be assessed without bar and foot tracking",()=>{
  assert.equal(classifyBarPath().status,"cannot_assess");
});
test("rep detector returns inconclusive when no video evidence is supplied",()=>{
  assert.equal(detectRepetitions([]).status,"inconclusive");
});
