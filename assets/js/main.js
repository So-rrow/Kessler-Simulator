import { RealOrbitApp } from "./real-orbit.js";
import { initForecast } from "./forecast-ui.js";

let realOrbitApp;

function init() {
  initForecast();
  realOrbitApp = new RealOrbitApp();
  document.querySelector("#aboutButton").addEventListener("click", () => document.querySelector("#aboutDialog").showModal());
  document.querySelector(".dialog-ok").addEventListener("click", () => document.querySelector("#aboutDialog").close());
  document.querySelector("#aboutDialog").addEventListener("click", event => {
    if (event.target === document.querySelector("#aboutDialog")) document.querySelector("#aboutDialog").close();
  });
}

init();
window.addEventListener("beforeunload", () => realOrbitApp?.destroy());
