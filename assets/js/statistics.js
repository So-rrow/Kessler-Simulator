import { estimateRisk } from "./physics.js";

export class Statistics {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.history = [];
    this.resizeObserver = new ResizeObserver(() => this.draw());
    this.resizeObserver.observe(canvas);
    this.reset({ satellites: 18, debris: 30, collisions: 0, steps: 0 });
  }

  reset(state) {
    this.history = [];
    this.record(state);
  }

  record(state) {
    this.history.push({ total: state.satellites + state.debris, debris: state.debris });
    if (this.history.length > 70) this.history.shift();
    this.draw();
  }

  update(state) {
    const risk = estimateRisk(state.satellites, state.debris);
    document.querySelector("#objectCount").textContent = state.satellites + state.debris;
    document.querySelector("#debrisCount").textContent = state.debris;
    document.querySelector("#collisionCount").textContent = state.collisions;
    document.querySelector("#riskValue").textContent = risk.label;
    document.querySelector("#riskCaption").textContent = `условный индекс ${Math.round(risk.score)}/100`;
    const bar = document.querySelector("#riskBar");
    bar.style.width = `${risk.score}%`;
    bar.style.background = risk.score < 28 ? "var(--cyan)" : risk.score < 58 ? "var(--orange)" : "var(--red)";
    this.record(state);
  }

  draw() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(280, rect.width);
    const height = 150;
    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(height * dpr);
    const ctx = this.context;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const pad = { left: 28, right: 8, top: 10, bottom: 20 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const max = Math.max(20, ...this.history.map(x => x.total)) * 1.15;
    ctx.font = "9px DM Mono, monospace";
    ctx.fillStyle = "#71829d";
    for (let i = 0; i <= 3; i += 1) {
      const y = pad.top + (plotH / 3) * i;
      ctx.strokeStyle = "#1d2b42"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(width - pad.right, y); ctx.stroke();
      ctx.fillText(String(Math.round(max * (1 - i / 3))), 2, y + 3);
    }
    const drawLine = (key, color) => {
      if (this.history.length < 2) return;
      ctx.beginPath();
      this.history.forEach((point, index) => {
        const x = pad.left + (index / Math.max(1, this.history.length - 1)) * plotW;
        const y = pad.top + plotH - (point[key] / max) * plotH;
        if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.stroke();
    };
    drawLine("total", "#62e2df");
    drawLine("debris", "#ffb36b");
  }

  destroy() { this.resizeObserver.disconnect(); }
}