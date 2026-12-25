import test from "node:test";
import assert from "node:assert/strict";
import { applyProtections, collisionProbability, estimateRisk, evolveModel, makeInitialState } from "../assets/js/physics.js";

test("risk index increases with the number of orbital objects", () => {
  const clean = estimateRisk(5, 0);
  const crowded = estimateRisk(30, 100);
  assert.ok(crowded.score > clean.score);
  assert.equal(clean.label, "НИЗКИЙ");
  assert.equal(crowded.label, "ВЫСОКИЙ");
});

test("model collision step creates fragments and records collisions", () => {
  const initial = makeInitialState(18, 30);
  const result = evolveModel(initial, { fragmentation: 35 }, { mitigation: false }, () => 0);
  assert.equal(result.collisions, 6);
  assert.equal(result.state.collisions, 6);
  assert.equal(result.state.debris, 42);
  assert.equal(result.state.steps, 1);
});

test("fragmentation prevention reduces new debris in the same model step", () => {
  const initial = makeInitialState(18, 30);
  const unprotected = evolveModel(initial, { fragmentation: 35 }, { mitigation: false }, () => 0);
  const protectedRun = evolveModel(initial, { fragmentation: 35 }, { mitigation: true }, () => 0);
  assert.ok(protectedRun.state.debris < unprotected.state.debris);
});

test("removal and deorbit interventions reduce current object counts", () => {
  const initial = makeInitialState(18, 30);
  const result = applyProtections(initial, { removeDebris: true, deorbit: true });
  assert.equal(result.state.debris, 27);
  assert.equal(result.state.satellites, 17);
  assert.equal(result.removed, 3);
});
test("collision probability rises with object density and falls with mitigation", () => {
  const sparse = makeInitialState(5, 5);
  const dense = makeInitialState(40, 100);
  const sparseProbability = collisionProbability(sparse, 35, false);
  const denseProbability = collisionProbability(dense, 35, false);
  const protectedProbability = collisionProbability(dense, 35, true);
  assert.ok(denseProbability > sparseProbability);
  assert.ok(protectedProbability < denseProbability);
  assert.ok(sparseProbability >= 0.002);
  assert.ok(denseProbability <= 0.34);
});
