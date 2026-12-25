// Transparent educational population scenario model; not NASA LEGEND.
export const REFERENCE_POPULATION = Object.freeze({
  source: "ESA MASTER-8 reference population, February 2026",
  large: 68450,
  medium: 1500000,
  small: 230000000
});

export const SCENARIOS = Object.freeze([
  { id: "current", name: "Текущий", description: "Продолжение современных тенденций и действующих мер снижения мусора.", assumptions: { annualFleetGrowth: 0.035, disposalSuccess: 0.90, collisionMultiplier: 1, largeObjectRemoval: 0.00015, largeDecay: 0.0010, mediumDecay: 0.0005, smallDecay: 0.0015 } },
  { id: "negative", name: "Негативный", description: "Быстрый рост группировок, слабое соблюдение правил завершения миссий и больше разрушений.", assumptions: { annualFleetGrowth: 0.075, disposalSuccess: 0.60, collisionMultiplier: 1.8, largeObjectRemoval: 0.00002, largeDecay: 0.0008, mediumDecay: 0.00035, smallDecay: 0.0010 } },
  { id: "optimistic", name: "Оптимистичный", description: "Строгие правила завершения миссий, удаление крупных объектов и снижение фрагментации.", assumptions: { annualFleetGrowth: 0.02, disposalSuccess: 0.98, collisionMultiplier: 0.55, largeObjectRemoval: 0.0008, largeDecay: 0.0012, mediumDecay: 0.00065, smallDecay: 0.0018 } }
]);

function rng(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6D2B79F5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function quantile(values, q) {
  const sorted = [...values].sort((a,b) => a-b);
  const p = (sorted.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (p - lo);
}
function runOne(config, activeStart, years, seed) {
  const random = rng(seed), a = config.assumptions;
  let active = Math.max(1, activeStart);
  let large = REFERENCE_POPULATION.large;
  let medium = REFERENCE_POPULATION.medium;
  let small = REFERENCE_POPULATION.small;
  const points = [{ year: 0, active, large, medium, small }];
  for (let year=1; year<=years; year+=1) {
    const newActive = active * a.annualFleetGrowth;
    const retirements = active * 0.075;
    const failedDisposals = retirements * (1-a.disposalSuccess);
    const expectedEvents = Math.max(0, large * 0.000035 * a.collisionMultiplier);
    const events = Math.max(0, Math.round(expectedEvents * (0.65 + random()*0.7)));
    active = Math.max(0, active + newActive);
    large = Math.max(0, large + newActive*0.075 + failedDisposals*0.04 + events*18 - large*a.largeDecay - large*a.largeObjectRemoval);
    medium = Math.max(0, medium + events*320 - medium*a.mediumDecay);
    small = Math.max(0, small + events*24000 - small*a.smallDecay);
    points.push({ year, active, large, medium, small, events });
  }
  return points;
}
export function runCenturyProjection({ activePayloads=11300, years=100, runs=100, seed=20261226 }={}) {
  const y = Math.max(1,Math.min(100,Math.floor(years)));
  const n = Math.max(10,Math.min(500,Math.floor(runs)));
  return SCENARIOS.map((scenario, scenarioIndex) => {
    const trials = Array.from({length:n},(_,i)=>runOne(scenario,Math.max(1,Number(activePayloads)||11300),y,seed+scenarioIndex*100000+i));
    const series = Array.from({length:y+1},(_,year)=>{
      const row={year};
      for (const key of ["active","large","medium","small"]) {
        const values=trials.map(run=>run[year][key]);
        row[key]=quantile(values,0.5);
        row[key+"Low"]=quantile(values,0.1);
        row[key+"High"]=quantile(values,0.9);
      }
      row.totalEstimated=row.large+row.medium+row.small;
      return row;
    });
    return {id:scenario.id,name:scenario.name,description:scenario.description,assumptions:scenario.assumptions,runs:n,years:y,series};
  });
}
