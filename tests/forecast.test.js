import test from "node:test";
import assert from "node:assert/strict";
import { runCenturyProjection, SCENARIOS, REFERENCE_POPULATION } from "../assets/js/forecast.js";

test("100-year projection includes three scenarios and 101 annual points",()=>{
  const result=runCenturyProjection({activePayloads:12000,years:100,runs:20,seed:1});
  assert.deepEqual(result.map(x=>x.id),["current","negative","optimistic"]);
  assert.ok(result.every(x=>x.series.length===101));
  assert.equal(result[0].series[100].year,100);
});
test("projection is reproducible with the same seed",()=>{
  assert.deepEqual(runCenturyProjection({years:10,runs:10,seed:123}),runCenturyProjection({years:10,runs:10,seed:123}));
});
test("scenario assumptions distinguish negative and optimistic futures",()=>{
  const [current,negative,optimistic]=SCENARIOS;
  assert.ok(negative.assumptions.annualFleetGrowth>current.assumptions.annualFleetGrowth);
  assert.ok(optimistic.assumptions.annualFleetGrowth<current.assumptions.annualFleetGrowth);
  assert.ok(negative.assumptions.disposalSuccess<current.assumptions.disposalSuccess);
  assert.ok(optimistic.assumptions.disposalSuccess>current.assumptions.disposalSuccess);
});
test("population values remain finite and non-negative",()=>{
  const result=runCenturyProjection({years:100,runs:10});
  for(const s of result)for(const p of s.series)for(const k of ["active","large","medium","small","totalEstimated"])assert.ok(Number.isFinite(p[k])&&p[k]>=0);
  assert.equal(REFERENCE_POPULATION.large,68450);
});
