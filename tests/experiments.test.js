import test from "node:test";
import assert from "node:assert/strict";
import { runExperimentSeries } from "../assets/js/experiments.js";

const settings = { satellites: 18, debris: 30, fragmentation: 35 };

test("experiment series returns three scenarios with averaged metrics", () => {
  const results = runExperimentSeries(settings, 40, 12345, 12);
  assert.equal(results.length, 3);
  assert.deepEqual(results.map((item) => item.id), ["baseline", "mitigation", "combined"]);
  assert.ok(results.every((item) => item.steps === 40 && item.trials === 12));
  assert.ok(results.every((item) => item.debris >= 0 && item.risk >= 0 && item.risk <= 100));
  assert.ok(results.every((item) => item.debrisStdDev >= 0 && item.riskStdDev >= 0));
});

test("same seed, settings and trial count produce reproducible summaries", () => {
  assert.deepEqual(
    runExperimentSeries(settings, 60, 9876, 20),
    runExperimentSeries(settings, 60, 9876, 20)
  );
});

test("combined interventions do not increase initial object counts", () => {
  const [baseline, , combined] = runExperimentSeries(settings, 0, 1, 5);
  assert.ok(combined.debris < baseline.debris);
  assert.ok(combined.satellites < baseline.satellites);
  assert.ok(combined.removed > 0);
  assert.ok(combined.deorbited > 0);
});

test("a single trial has zero standard deviation", () => {
  const results = runExperimentSeries(settings, 10, 42, 1);
  assert.ok(results.every((item) => item.trials === 1));
  assert.ok(results.every((item) => item.debrisStdDev === 0 && item.riskStdDev === 0));
});

test("zero requested repetitions safely falls back to one trial", () => {
  const results = runExperimentSeries(settings, 0, 42, 0);
  assert.ok(results.every((item) => item.trials === 1));
});

test("default research settings retain the documented reproducible averages", () => {
  const results = runExperimentSeries(settings, 60, 20261225, 30);
  assert.deepEqual(
    results.map(({ satellites, debris, collisions, risk }) => [satellites, debris, collisions, risk]),
    [
      [14.8, 85.4, 13.6, 56.6],
      [17, 33.9, 3.2, 27.9],
      [16.2, 30, 2.5, 25.1]
    ]
  );
});
