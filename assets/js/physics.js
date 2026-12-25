// Упрощённая вероятностная модель. Это учебная иллюстрация, а не расчёт реальных орбит.
export function estimateRisk(satellites, debris) {
  const density = debris + satellites * 0.65;
  const score = Math.min(100, density * 0.62);
  return { score, label: score < 28 ? "НИЗКИЙ" : score < 58 ? "УМЕРЕННЫЙ" : "ВЫСОКИЙ" };
}

export function collisionProbability(state, fragmentationPercent, mitigation) {
  const density = state.satellites + state.debris * 0.72;
  const base = Math.min(0.34, density / 2000);
  const protection = mitigation ? 0.48 : 1;
  return Math.max(0.002, base * (fragmentationPercent / 35) * protection);
}

export function evolveModel(state, settings, protections, random = Math.random) {
  const next = { ...state };
  const probability = collisionProbability(state, settings.fragmentation, protections.mitigation);
  let collisions = 0;
  // Вероятность применяется к условным парам объектов в каждом шаге.
  const pairCount = Math.max(1, Math.floor((state.satellites + state.debris) / 8));
  for (let i = 0; i < pairCount; i += 1) {
    if (random() < probability) {
      collisions += 1;
      const fragments = 2 + Math.floor(random() * 5);
      next.debris += protections.mitigation ? Math.max(1, Math.floor(fragments * 0.35)) : fragments;
      if (random() < 0.22 && next.satellites > 2) next.satellites -= 1;
    }
  }
  next.collisions += collisions;
  next.steps += 1;
  next.debris = Math.min(250, next.debris);
  next.satellites = Math.max(0, next.satellites);
  return { state: next, collisions, probability };
}

export function applyProtections(state, protections) {
  const next = { ...state };
  let removed = 0;
  if (protections.removeDebris && next.debris > 0) {
    removed = Math.max(1, Math.floor(next.debris * 0.12));
    next.debris = Math.max(0, next.debris - removed);
  }
  if (protections.deorbit && next.satellites > 2) {
    const deorbited = Math.max(1, Math.floor(next.satellites * 0.08));
    next.satellites = Math.max(2, next.satellites - deorbited);
  }
  return { state: next, removed };
}

export function makeInitialState(satellites, debris) {
  return { satellites, debris, collisions: 0, steps: 0 };
}