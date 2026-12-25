import { applyProtections, estimateRisk } from "./physics.js";

export function readProtections() {
  return {
    removeDebris: document.querySelector("#removeToggle").checked,
    deorbit: document.querySelector("#deorbitToggle").checked,
    mitigation: document.querySelector("#mitigationToggle").checked
  };
}

export function applyInterventions(state, protections) {
  return applyProtections(state, protections);
}

export function compareScenario(current, baseline) {
  const currentRisk = estimateRisk(current.satellites, current.debris).score;
  const baselineRisk = estimateRisk(baseline.satellites, baseline.debris).score;
  const difference = baselineRisk - currentRisk;
  return {
    baselineRisk,
    currentRisk,
    difference,
    improved: difference > 0,
    message: difference > 0
      ? `Условный показатель риска ниже на ${Math.round(difference)} пунктов.`
      : difference < 0
        ? `Условный показатель риска выше на ${Math.abs(Math.round(difference))} пунктов.`
        : "Условный показатель риска не изменился."
  };
}