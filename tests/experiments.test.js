import test from "node:test";
import assert from "node:assert/strict";
import { runExperimentSeries } from "../assets/js/experiments.js";

const settings = { satellites: 18, debris: 30, fragmentation: 35 };

test("experiment series returns three comparable scenarios", () => {
  const results = runExperimentSeries(settings, 40, 12345);
  assert.equal(results.length, 3);
  assert.deepEqual(results.map((item) => item.id), ["baseline", "mitigation", "combined"]);
  assert.ok(results.every((item) => item.steps === 40));
  assert.ok(results.every((item) => item.debris >= 0 && item.risk >= 0 && item.risk <= 100));
});

test("same seed and settings produce reproducible results", () => {
  assert.deepEqual(
    runExperimentSeries(settings, 60, 9876),
    runExperimentSeries(settings, 60, 9876)
  );
});

test("combined interventions do not increase initial object counts", () => {
  const [baseline, , combined] = runExperimentSeries(settings, 0, 1);
  assert.ok(combined.debris < baseline.debris);
  assert.ok(combined.satellites < baseline.satellites);
  assert.ok(combined.removed > 0);
  assert.ok(combined.deorbited > 0);
});
