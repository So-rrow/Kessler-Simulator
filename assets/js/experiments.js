import { applyProtections, estimateRisk, evolveModel, makeInitialState } from "./physics.js";

// Генератор псевдослучайных чисел с фиксируемым seed.
function createRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function standardDeviation(values, mean) {
  if (values.length < 2) return 0;
  const squaredDifferences = values.reduce((sum, value) => sum + (value - mean) ** 2, 0);
  return Math.sqrt(squaredDifferences / (values.length - 1));
}

function roundOne(value) {
  return Math.round(value * 10) / 10;
}

function runSingleScenario(settings, scenario, steps, seed) {
  const initial = makeInitialState(settings.satellites, settings.debris);
  const intervention = applyProtections(initial, scenario.protections);
  let state = intervention.state;
  const random = createRandom(seed);

  for (let step = 0; step < steps; step += 1) {
    state = evolveModel(state, settings, scenario.protections, random).state;
  }

  return {
    satellites: state.satellites,
    debris: state.debris,
    collisions: state.collisions,
    risk: estimateRisk(state.satellites, state.debris).score,
    removed: intervention.removed,
    deorbited: initial.satellites - intervention.state.satellites
  };
}

// Усреднение серии независимых повторов. Один и тот же seed используется
// для сопоставимых повторов разных сценариев.
export function runExperimentSeries(settings, steps = 60, seed = 20261225, repetitions = 30) {
  const stepCount = Math.max(0, Math.floor(steps));
  const trialCount = Math.max(1, Math.floor(repetitions));
  const scenarios = [
    { id: "baseline", name: "Без мер защиты", protections: { removeDebris: false, deorbit: false, mitigation: false } },
    { id: "mitigation", name: "Предотвращение фрагментации", protections: { removeDebris: false, deorbit: false, mitigation: true } },
    { id: "combined", name: "Комплекс мер", protections: { removeDebris: true, deorbit: true, mitigation: true } }
  ];

  return scenarios.map((scenario) => {
    const trials = Array.from({ length: trialCount }, (_, index) =>
      runSingleScenario(settings, scenario, stepCount, (seed + index) >>> 0)
    );
    const metrics = ["satellites", "debris", "collisions", "risk"];
    const summary = {};

    metrics.forEach((metric) => {
      const values = trials.map((trial) => trial[metric]);
      const mean = average(values);
      summary[metric] = roundOne(mean);
      summary[`${metric}StdDev`] = roundOne(standardDeviation(values, mean));
    });

    return {
      id: scenario.id,
      name: scenario.name,
      steps: stepCount,
      trials: trialCount,
      ...summary,
      removed: trials[0].removed,
      deorbited: trials[0].deorbited
    };
  });
}
