import { applyProtections, estimateRisk, evolveModel, makeInitialState } from "./physics.js";

// Генератор псевдослучайных чисел с фиксируемым seed для воспроизводимости.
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

export function runExperimentSeries(settings, steps = 60, seed = 20261225) {
  const initial = makeInitialState(settings.satellites, settings.debris);
  const scenarios = [
    { id: "baseline", name: "Без мер защиты", protections: { removeDebris: false, deorbit: false, mitigation: false } },
    { id: "mitigation", name: "Предотвращение фрагментации", protections: { removeDebris: false, deorbit: false, mitigation: true } },
    { id: "combined", name: "Комплекс мер", protections: { removeDebris: true, deorbit: true, mitigation: true } }
  ];

  return scenarios.map((scenario) => {
    const intervention = applyProtections(initial, scenario.protections);
    let state = intervention.state;
    const random = createRandom(seed);

    for (let step = 0; step < steps; step += 1) {
      state = evolveModel(state, settings, scenario.protections, random).state;
    }

    const risk = estimateRisk(state.satellites, state.debris).score;
    return {
      id: scenario.id,
      name: scenario.name,
      steps,
      satellites: state.satellites,
      debris: state.debris,
      collisions: state.collisions,
      risk: Math.round(risk),
      removed: intervention.removed,
      deorbited: initial.satellites - intervention.state.satellites
    };
  });
}
