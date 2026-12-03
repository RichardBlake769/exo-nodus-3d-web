import { createExoNodusSculpture } from "./sculpture.js";

const stageWrap = document.getElementById("stage-wrap");
const canvas = document.getElementById("canvas-3d");
const btnExpand = document.getElementById("btn-expand");
const btnPause = document.getElementById("btn-pause");
const btnReset = document.getElementById("btn-reset");
const btnMetrics = document.getElementById("btn-metrics");
const metricsPanel = document.getElementById("metrics-panel");
const metricsList = document.getElementById("metrics-list");

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const params = new URLSearchParams(window.location.search);
const forceFallback = params.get("fallback") === "1";

function activateFallback(reason) {
  stageWrap.classList.add("is-fallback");
  btnExpand.disabled = true;
  btnPause.disabled = true;
  btnReset.disabled = true;
  console.info("[EXO-NODUS] Static poster fallback active:", reason);
}

async function init() {
  if (forceFallback) {
    activateFallback("requested via query");
    return;
  }

  let ctrl;
  try {
    ctrl = await createExoNodusSculpture(canvas, "./assets/exo_nodus.glb");
  } catch (err) {
    console.error(err);
    activateFallback(err.message);
    return;
  }

  if (reducedMotion) {
    ctrl.state.paused = true;
    btnPause.textContent = "Reanudar";
    btnPause.classList.add("is-active");
  }

  // Context loss cleanup & fallback
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    activateFallback("WebGL context lost");
  });

  // Separate pointer intent: hover vs drag (>6px threshold) vs click (<=6px)
  const DRAG_THRESHOLD = 6;
  let pointerDown = false;
  let dragged = false;
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;

  stageWrap.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    pointerDown = true;
    dragged = false;
    downX = lastX = e.clientX;
    downY = lastY = e.clientY;
    ctrl.state.velYaw = 0;
    ctrl.state.velPitch = 0;
  });

  window.addEventListener("pointermove", (e) => {
    if (pointerDown) {
      const dxTotal = e.clientX - downX;
      const dyTotal = e.clientY - downY;
      if (!dragged && Math.hypot(dxTotal, dyTotal) > DRAG_THRESHOLD) {
        dragged = true;
        ctrl.state.dragging = true;
        stageWrap.classList.add("is-dragging");
      }
      if (dragged) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        ctrl.state.userYaw += dx * 0.0085;
        ctrl.state.userPitch += dy * 0.0065;
        ctrl.state.velYaw = dx * 0.24;
        ctrl.state.velPitch = dy * 0.18;
      }
      lastX = e.clientX;
      lastY = e.clientY;
    } else {
      ctrl.updateHover(e.clientX, e.clientY);
    }
  });

  window.addEventListener("pointerup", () => {
    if (!pointerDown) return;
    pointerDown = false;
    if (dragged) {
      ctrl.state.dragging = false;
      stageWrap.classList.remove("is-dragging");
    } else {
      // Pure click toggles expanded / assembled
      ctrl.state.expanded = !ctrl.state.expanded;
      syncButtons();
    }
  });

  stageWrap.addEventListener("pointerleave", () => {
    if (!pointerDown) ctrl.clearHover();
  });

  // Scroll storytelling (single scene, preserves visitor orientation)
  function updateScroll() {
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    ctrl.state.scrollProgress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
  }
  window.addEventListener("scroll", updateScroll, { passive: true });
  updateScroll();

  function syncButtons() {
    btnExpand.textContent = ctrl.state.expanded ? "Ensamblar red" : "Expandir red";
    btnExpand.classList.toggle("is-active", ctrl.state.expanded);
    btnPause.textContent = ctrl.state.paused ? "Reanudar" : "Pausar";
    btnPause.classList.toggle("is-active", ctrl.state.paused);
  }

  btnExpand.addEventListener("click", () => {
    ctrl.state.expanded = !ctrl.state.expanded;
    syncButtons();
  });

  btnPause.addEventListener("click", () => {
    ctrl.state.paused = !ctrl.state.paused;
    syncButtons();
  });

  btnReset.addEventListener("click", () => {
    ctrl.resetView();
    syncButtons();
  });

  btnMetrics.addEventListener("click", () => {
    metricsPanel.hidden = !metricsPanel.hidden;
    btnMetrics.classList.toggle("is-active", !metricsPanel.hidden);
  });

  window.addEventListener("resize", () => ctrl.resize());

  // Main animation loop with hidden-tab suspension & metrics refresh
  let prev = performance.now();
  let lastMetrics = 0;

  function tick(now) {
    requestAnimationFrame(tick);
    if (document.hidden) {
      prev = now;
      return;
    }
    const dt = (now - prev) / 1000;
    prev = now;
    ctrl.renderFrame(dt);

    if (!metricsPanel.hidden && now - lastMetrics > 300) {
      lastMetrics = now;
      const m = ctrl.getMetrics();
      metricsList.innerHTML = Object.entries(m)
        .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
        .join("");
    }
  }

  // Expose minimal inspection hook for automated verification
  window.__EXO_NODUS__ = ctrl;
  syncButtons();
  requestAnimationFrame(tick);
}

init();
