import { OrbitScene } from "./simulation.js";
import { makeInitialState, evolveModel, applyProtections, estimateRisk } from "./physics.js";
import { readProtections, compareScenario } from "./prevention.js";
import { Statistics } from "./statistics.js";
import { runExperimentSeries } from "./experiments.js";
import { initForecast } from "./forecast-ui.js";

const $ = (selector) => document.querySelector(selector);
const state = makeInitialState(18, 30);
let model = { ...state };
let baseline = { ...state };
let settings = { satellites: 18, debris: 30, fragmentation: 35 };
let running = false;
let elapsed = 0;
let lastFrame = 0;
let accumulator = 0;
let speed = 1;
let scene;
let stats;

const formatTime = (seconds) => {
  const mins = Math.floor(seconds / 60).toString().padStart(2, "0");
  const secs = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${mins}:${secs}`;
};

function addEvent(message, type = "normal") {
  const list = $("#eventList");
  const empty = list.querySelector(".empty-event");
  if (empty) empty.remove();
  const item = document.createElement("div");
  item.className = `event-item ${type}`;
  const time = document.createElement("span");
  time.className = "event-time";
  time.textContent = formatTime(elapsed);
  const marker = document.createElement("i");
  marker.className = "event-marker";
  const text = document.createElement("span");
  text.textContent = message;
  item.append(time, marker, text);
  list.prepend(item);
  while (list.children.length > 12) list.lastElementChild.remove();
}

function updateStatus() {
  $("#runStatus").textContent = running ? "МОДЕЛЬ ЗАПУЩЕНА" : "ПАУЗА";
  $("#playButton").innerHTML = running ? '<span class="play-icon">Ⅱ</span> Пауза' : '<span class="play-icon">▶</span> Запустить';
}

function renderState() {
  stats.update(model);
  scene?.updateCounts(model.satellites, model.debris);
  $("#elapsedTime").textContent = formatTime(elapsed);
  $("#simClock").textContent = `T+ ${formatTime(elapsed)}`;
}

function resetExperiment(announce = true) {
  running = false;
  elapsed = 0;
  accumulator = 0;
  model = makeInitialState(settings.satellites, settings.debris);
  baseline = { ...model };
  stats.reset(model);
  $("#educationTab").addEventListener("click", () => switchMode("education"));
  $("#realTab").addEventListener("click", () => switchMode("real"));
  renderState();
  updateStatus();
  if (announce) addEvent("Эксперимент сброшен. Начальные условия загружены.");
}

function stepSimulation() {
  const protections = readProtections();
  const result = evolveModel(model, settings, protections);
  // Контрольный сценарий развивается столько же шагов, но без мер защиты.
  baseline = evolveModel(baseline, settings, { mitigation: false }).state;
  model = result.state;
  elapsed += 1;
  if (result.collisions > 0) {
    addEvent(`Зафиксировано условное столкновение: ${result.collisions}. Образованы новые фрагменты.`, "danger");
  } else if (model.steps % 5 === 0) {
    addEvent("Шаг модели завершён: опасных столкновений в этом цикле не возникло.");
  }
  if (model.debris >= 150 && model.steps % 3 === 0) {
    addEvent("Высокая плотность обломков: условный риск дальнейших столкновений растёт.", "warning");
  }
  renderState();
}

function applyConditions() {
  settings = {
    satellites: Number($("#satelliteInput").value),
    debris: Number($("#debrisInput").value),
    fragmentation: Number($("#collisionInput").value)
  };
  $("#satelliteOutput").textContent = settings.satellites;
  $("#debrisOutput").textContent = settings.debris;
  $("#collisionOutput").textContent = `${settings.fragmentation}%`;
  resetExperiment(false);
  const protections = readProtections();
  const intervention = applyProtections(model, protections);
  model = intervention.state;
  baseline = makeInitialState(settings.satellites, settings.debris);
  renderState();
  addEvent("Новые параметры применены. Модель готова к запуску.");
  if (intervention.removed) addEvent(`Мера удаления сократила начальное число обломков на ${intervention.removed}.`, "normal");
}

function randomScenario() {
  $("#satelliteInput").value = 10 + Math.floor(Math.random() * 36);
  $("#debrisInput").value = 10 + Math.floor(Math.random() * 90);
  $("#collisionInput").value = 15 + Math.floor(Math.random() * 65);
  applyConditions();
  addEvent("Сгенерирован случайный сценарий для эксперимента.", "warning");
}

function compare() {
  // Сравнение выполняется на копии состояния: кнопка не меняет сам эксперимент.
  const protections = readProtections();
  const intervention = applyProtections({ ...model }, protections);
  const result = compareScenario(intervention.state, baseline);
  const prefix = result.improved ? "ПОЛОЖИТЕЛЬНЫЙ РЕЗУЛЬТАТ" : "РЕЗУЛЬТАТ СРАВНЕНИЯ";
  addEvent(`${prefix}: ${result.message}`, result.improved ? "normal" : "warning");
  if (intervention.removed) addEvent(`В сценарии сравнения условно удалено обломков: ${intervention.removed}.`);
  $("#compareButton").textContent = `Риск: ${Math.round(result.baselineRisk)} → ${Math.round(result.currentRisk)}`;
  window.setTimeout(() => { $("#compareButton").textContent = "Сравнить сценарии"; }, 4000);
}

let latestResearchResults = [];

function runResearch() {
  const settingsForResearch = {
    satellites: Number($("#satelliteInput").value),
    debris: Number($("#debrisInput").value),
    fragmentation: Number($("#collisionInput").value)
  };
  latestResearchResults = runExperimentSeries(settingsForResearch, 60, 20261225, 30);
  const body = $("#researchResults");
  body.replaceChildren();
  latestResearchResults.forEach((result) => {
    const row = document.createElement("tr");
    [
      result.name,
      `${result.satellites.toFixed(1)} ± ${result.satellitesStdDev.toFixed(1)}`,
      `${result.debris.toFixed(1)} ± ${result.debrisStdDev.toFixed(1)}`,
      `${result.collisions.toFixed(1)} ± ${result.collisionsStdDev.toFixed(1)}`,
      `${result.risk.toFixed(1)} ± ${result.riskStdDev.toFixed(1)}`
    ].forEach((value) => {
      const cell = document.createElement("td");
      cell.textContent = String(value);
      row.appendChild(cell);
    });
    body.appendChild(row);
  });
  $("#researchStatus").textContent = "30 повторов · 60 шагов · seed 20261225–20261254";
  $("#exportResearchButton").disabled = false;
  addEvent("Завершена сравнительная серия из трёх научных сценариев.", "normal");
}

function exportResearchResults() {
  if (!latestResearchResults.length) return;
  const header = ["Сценарий", "Шаги", "Повторы", "Спутники (среднее)", "Спутники (σ)", "Обломки (среднее)", "Обломки (σ)", "Столкновения (среднее)", "Столкновения (σ)", "Индекс риска (среднее)", "Индекс риска (σ)", "Удалено обломков", "Сведено спутников"];
  const rows = latestResearchResults.map((item) => [
    item.name, item.steps, item.trials, item.satellites, item.satellitesStdDev, item.debris, item.debrisStdDev, item.collisions, item.collisionsStdDev, item.risk, item.riskStdDev, item.removed, item.deorbited
  ]);
  const csv = [header, ...rows].map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(";")).join(String.fromCharCode(13, 10));
  const blob = new Blob([String.fromCharCode(0xFEFF), csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "kessler-simulator-research.csv";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function animationFrame(timestamp) {
  if (!lastFrame) lastFrame = timestamp;
  const delta = Math.min((timestamp - lastFrame) / 1000, 0.1);
  lastFrame = timestamp;
  if (running) {
    accumulator += delta * speed;
    while (accumulator >= 0.8) {
      stepSimulation();
      accumulator -= 0.8;
    }
  }
  if (running) scene?.advance(delta * speed);
  requestAnimationFrame(animationFrame);
}

let realOrbitApp = null;

function switchMode(mode) {
  const real = mode === "real";
  $("#educationMode").classList.toggle("mode-hidden", real);
  $("#realMode").classList.toggle("mode-hidden", !real);
  $("#educationTab").classList.toggle("active", !real);
  $("#realTab").classList.toggle("active", real);
  if (real) {
    initForecast();
    if (!realOrbitApp) {
      import("./real-orbit.js").then(({ RealOrbitApp }) => { realOrbitApp = new RealOrbitApp(); })
        .catch((error) => { console.error(error); $("#realLoading").textContent = "Не удалось загрузить модуль 3D-каталога. Проверь подключение к интернету."; });
    }
  }
}

function init() {
  stats = new Statistics($("#historyChart"));
  stats.reset(model);
  try {
    scene = new OrbitScene($("#scene"));
    scene.setObjects(model.satellites, model.debris);
    $("#sceneLoading").classList.add("hidden");
  } catch (error) {
    $("#sceneLoading").textContent = "3D-ГРАФИКА НЕДОСТУПНА В ЭТОМ БРАУЗЕРЕ";
    console.error("Three.js initialization failed:", error);
  }
  $("#playButton").addEventListener("click", () => {
    running = !running;
    updateStatus();
    addEvent(running ? "Моделирование запущено." : "Моделирование приостановлено.");
  });
  $("#stepButton").addEventListener("click", () => {
    running = false; updateStatus(); stepSimulation();
  });
  $("#resetButton").addEventListener("click", () => resetExperiment());
  $("#applyButton").addEventListener("click", applyConditions);
  $("#randomButton").addEventListener("click", randomScenario);
  $("#compareButton").addEventListener("click", compare);
  $("#speedSelect").addEventListener("change", (event) => { speed = Number(event.target.value); });
  $("#clearLogButton").addEventListener("click", () => { $("#eventList").innerHTML = '<div class="empty-event">Журнал очищен. Ожидание событий…</div>'; });
  $("#runResearchButton").addEventListener("click", runResearch);
  $("#exportResearchButton").addEventListener("click", exportResearchResults);
  $("#aboutButton").addEventListener("click", () => $("#aboutDialog").showModal());
  $(".dialog-ok").addEventListener("click", () => $("#aboutDialog").close());
  $("#aboutDialog").addEventListener("click", (event) => { if (event.target === $("#aboutDialog")) $("#aboutDialog").close(); });
  ["satelliteInput", "debrisInput", "collisionInput"].forEach((id) => {
    $("#" + id).addEventListener("input", (event) => {
      const output = $("#" + id.replace("Input", "Output"));
      output.textContent = id === "collisionInput" ? `${event.target.value}%` : event.target.value;
    });
  });
  $("#mitigationToggle").addEventListener("change", () => addEvent($("#mitigationToggle").checked ? "Включено предотвращение фрагментации для следующих шагов." : "Предотвращение фрагментации отключено."));
  $("#removeToggle").addEventListener("change", () => addEvent("Мера удаления обломков будет применена при сравнении сценариев."));
  $("#deorbitToggle").addEventListener("change", () => addEvent("Сведение части спутников будет применено при сравнении сценариев."));
  renderState();
  updateStatus();
  addEvent("Система готова. Настрой параметры или запусти базовый эксперимент.");
  requestAnimationFrame(animationFrame);
}

init();

window.addEventListener("beforeunload", () => {
  scene?.destroy();
  stats?.destroy();
  realOrbitApp?.destroy();
});