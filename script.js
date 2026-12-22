"use strict";

const canvas = document.getElementById("gameCanvas");
const context = canvas.getContext("2d");
const dialog = document.getElementById("infoDialog");

const state = {
  width: 0,
  height: 0,
  dpr: 1,
  time: 0
};

function resizeCanvas() {
  state.dpr = Math.min(window.devicePixelRatio || 1, 2);
  state.width = window.innerWidth;
  state.height = window.innerHeight;
  canvas.width = Math.round(state.width * state.dpr);
  canvas.height = Math.round(state.height * state.dpr);
  canvas.style.width = `${state.width}px`;
  canvas.style.height = `${state.height}px`;
  context.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
}

function drawSubstation(time) {
  const { width, height } = state;
  context.clearRect(0, 0, width, height);

  const gradient = context.createRadialGradient(width * 0.72, height * 0.48, 20, width * 0.72, height * 0.48, width * 0.62);
  gradient.addColorStop(0, "#18343b");
  gradient.addColorStop(0.32, "#0b2027");
  gradient.addColorStop(1, "#03070a");
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);

  context.save();
  context.translate(width * 0.72, height * 0.48);
  context.strokeStyle = "rgba(105,239,255,.18)";
  context.lineWidth = 1;
  for (let ring = 1; ring <= 5; ring += 1) {
    context.beginPath();
    context.arc(0, 0, ring * 58, 0, Math.PI * 2);
    context.stroke();
  }

  context.rotate(time * 0.00006);
  context.strokeStyle = "rgba(145,166,173,.22)";
  for (let spoke = 0; spoke < 12; spoke += 1) {
    context.rotate(Math.PI / 6);
    context.beginPath();
    context.moveTo(72, 0);
    context.lineTo(330, 0);
    context.stroke();
  }
  context.restore();

  drawConduit(time);
  drawFloorGrid();
}

function drawConduit(time) {
  const { width, height } = state;
  const centerX = width * 0.74;
  const centerY = height * 0.48;
  context.save();
  context.lineCap = "round";

  context.beginPath();
  context.moveTo(centerX - 220, centerY + 170);
  context.bezierCurveTo(centerX - 80, centerY + 100, centerX + 130, centerY - 210, centerX + 330, centerY - 170);
  context.strokeStyle = "rgba(105,239,255,.16)";
  context.lineWidth = 22;
  context.stroke();

  context.beginPath();
  context.moveTo(centerX - 220, centerY + 170);
  context.bezierCurveTo(centerX - 80, centerY + 100, centerX + 130, centerY - 210, centerX + 330, centerY - 170);
  context.strokeStyle = "#69efff";
  context.lineWidth = 3;
  context.shadowColor = "#69efff";
  context.shadowBlur = 18 + Math.sin(time * 0.004) * 5;
  context.stroke();

  context.fillStyle = "#0b161b";
  context.strokeStyle = "rgba(145,166,173,.55)";
  context.lineWidth = 3;
  for (let i = 0; i < 5; i += 1) {
    const x = centerX - 190 + i * 105;
    const y = centerY + 160 - i * 73;
    context.beginPath();
    context.roundRect(x - 38, y - 8, 76, 16, 4);
    context.fill();
    context.stroke();
  }
  context.restore();
}

function drawFloorGrid() {
  const { width, height } = state;
  const horizon = height * 0.72;
  context.save();
  context.strokeStyle = "rgba(105,239,255,.09)";
  context.lineWidth = 1;
  for (let x = -width; x < width * 2; x += 80) {
    context.beginPath();
    context.moveTo(width * 0.62 + (x - width * 0.62) * 0.18, horizon);
    context.lineTo(x, height);
    context.stroke();
  }
  for (let y = horizon; y < height; y += 42) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }
  context.restore();
}

function gameLoop(timestamp) {
  state.time = timestamp;
  drawSubstation(timestamp);
  window.requestAnimationFrame(gameLoop);
}

function showDialog(kicker, title, content) {
  document.getElementById("dialogKicker").textContent = kicker;
  document.getElementById("dialogTitle").textContent = title;
  document.getElementById("dialogContent").innerHTML = content;
  if (typeof dialog.showModal === "function") {
    dialog.showModal();
  }
}

const screens = document.querySelectorAll(".screen");
let activeLevel = 1;

function showScreen(screenId) {
  screens.forEach((screen) => {
    const isActive = screen.id === screenId;
    screen.classList.toggle("active", isActive);
    screen.setAttribute("aria-hidden", String(!isActive));
  });
}

function startLevel(level) {
  activeLevel = Number(level);
  document.getElementById("currentLevel").textContent = String(activeLevel);
  document.getElementById("voltageWarning").textContent =
    activeLevel === 2 ? "SURGE HAZARD // STANDBY" : "VOLTAGE NOMINAL";
  showScreen("gameplay");
}

document.querySelectorAll("[data-action]").forEach((button) => {
  button.addEventListener("click", () => {
    const action = button.dataset.action;
    if (action === "play") {
      startLevel(1);
    } else if (action === "levels") {
      showScreen("levelSelection");
    } else if (action === "instructions") {
      showScreen("instructionsScreen");
    }
  });
});

document.querySelectorAll("[data-screen]").forEach((button) => {
  button.addEventListener("click", () => showScreen(button.dataset.screen));
});

document.querySelectorAll("[data-start-level]").forEach((button) => {
  button.addEventListener("click", () => startLevel(button.dataset.startLevel));
});

document.querySelectorAll("[data-resume-game]").forEach((button) => {
  button.addEventListener("click", () => showScreen("gameplay"));
});

document.querySelectorAll("[data-restart-game]").forEach((button) => {
  button.addEventListener("click", () => startLevel(activeLevel));
});

document.getElementById("pauseButton").addEventListener("click", () => showScreen("pauseMenu"));

document.querySelector(".dialog-close").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && document.getElementById("gameplay").classList.contains("active")) {
    showScreen("pauseMenu");
  }
});

window.addEventListener("resize", resizeCanvas);
resizeCanvas();
window.requestAnimationFrame(gameLoop);
