"use strict";

const canvas = document.getElementById("gameCanvas");
const context = canvas.getContext("2d");
const dialog = document.getElementById("infoDialog");

const GAME_STATE = Object.freeze({
  MENU: "MENU",
  LEVEL_SELECT: "LEVEL_SELECT",
  INSTRUCTIONS: "INSTRUCTIONS",
  PLAYING: "PLAYING",
  PAUSED: "PAUSED",
  LEVEL_COMPLETE: "LEVEL_COMPLETE",
  GAME_WON: "GAME_WON",
  GAME_OVER: "GAME_OVER"
});

const LOGICAL_WIDTH = 1600;
const LOGICAL_HEIGHT = 900;
const METRONOME_RAIL = Object.freeze({ left: 500, right: 1100, center: 800 });

class GameTimer {
  constructor() {
    this.elapsed = 0;
  }

  reset() {
    this.elapsed = 0;
  }

  update(deltaTime) {
    this.elapsed += deltaTime;
  }

  format() {
    const totalSeconds = Math.floor(this.elapsed);
    const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
    const seconds = (totalSeconds % 60).toString().padStart(2, "0");
    return `${minutes}:${seconds}`;
  }
}

const levelTimers = {
  1: new GameTimer(),
  2: new GameTimer()
};

class SpotlightVisibility {
  constructor(originX, originY, range, halfAngle, rotationSpeed) {
    this.originX = originX;
    this.originY = originY;
    this.range = range;
    this.halfAngle = halfAngle;
    this.rotationSpeed = rotationSpeed;
    this.angle = -0.15;
    this.minAngle = -1.05;
    this.maxAngle = 1.05;
  }

  update(deltaTime, movementEnabled = true) {
    this.angle += this.rotationSpeed * deltaTime;
    if (this.angle >= this.maxAngle) {
      this.angle = this.maxAngle;
      this.rotationSpeed = -Math.abs(this.rotationSpeed);
    } else if (this.angle <= this.minAngle) {
      this.angle = this.minAngle;
      this.rotationSpeed = Math.abs(this.rotationSpeed);
    }
  }

  reset() {
    this.angle = -0.15;
    this.rotationSpeed = Math.abs(this.rotationSpeed);
  }

  coneEdges() {
    return {
      left: this.angle - this.halfAngle,
      right: this.angle + this.halfAngle
    };
  }

  contains(x, y) {
    const dx = x - this.originX;
    const dy = y - this.originY;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance > this.range) return false;
    const objectAngle = Math.atan2(dy, dx);
    let difference = objectAngle - this.angle;
    while (difference > Math.PI) difference -= Math.PI * 2;
    while (difference < -Math.PI) difference += Math.PI * 2;
    return Math.abs(difference) <= this.halfAngle;
  }
}

const spotlightVisibility = new SpotlightVisibility(1180, 430, 780, 0.38, 0.28);

class VoltageSurge {
  constructor(id, startX, startY, endX, endY, interval, duration, warningDuration = 1.2, intensity = 1) {
    this.id = id;
    this.start = { x: startX, y: startY };
    this.end = { x: endX, y: endY };
    this.interval = interval;
    this.duration = duration;
    this.warningDuration = warningDuration;
    this.intensity = intensity;
    this.elapsed = 0;
    this.phase = "inactive";
    this.active = false;
    this.dangerRadius = 24;
  }

  reset() {
    this.elapsed = 0;
    this.phase = "inactive";
    this.active = false;
  }

  update(deltaTime) {
    this.elapsed += deltaTime;
    const cycle = this.interval + this.duration + this.warningDuration;
    const cycleTime = this.elapsed % cycle;

    if (cycleTime < this.interval) {
      this.phase = "inactive";
      this.active = false;
    } else if (cycleTime < this.interval + this.warningDuration) {
      this.phase = "warning";
      this.active = false;
    } else {
      this.phase = "active";
      this.active = true;
    }
  }

  get dangerZone() {
    const midpointX = (this.start.x + this.end.x) / 2;
    const midpointY = (this.start.y + this.end.y) / 2;
    const dx = this.end.x - this.start.x;
    const dy = this.end.y - this.start.y;
    const length = Math.sqrt(dx * dx + dy * dy);
    return {
      x: midpointX,
      y: midpointY,
      width: length + this.dangerRadius * 2,
      height: this.dangerRadius * 2,
      angle: Math.atan2(dy, dx),
      length,
      radius: this.dangerRadius,
      active: this.active
    };
  }
}

const voltageSurges = [
  new VoltageSurge("v1", 430, 285, 650, 245, 4.5, 1.1, 1.2, 1),
  new VoltageSurge("v2", 920, 280, 1180, 350, 6.2, 1.35, 1.4, 1.15),
  new VoltageSurge("v3", 540, 620, 760, 560, 7.8, 0.9, 1.1, 0.9)
];

class CollisionDetector {
  pointToSegment(point, start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared === 0) {
      const px = point.x - start.x;
      const py = point.y - start.y;
      return { distance: Math.sqrt(px * px + py * py), closestX: start.x, closestY: start.y };
    }

    let t = ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared;
    t = Math.max(0, Math.min(1, t));
    const closestX = start.x + dx * t;
    const closestY = start.y + dy * t;
    return {
      distance: Math.hypot(point.x - closestX, point.y - closestY),
      closestX,
      closestY
    };
  }

  weightVsActiveSurge(weight, surge) {
    if (!surge.active) return false;
    const weightPoint = { x: weight.position, y: 505 };
    const nearest = this.pointToSegment(weightPoint, surge.start, surge.end);
    return nearest.distance <= surge.dangerRadius + 27;
  }

  weightWithinRail(weight, rail) {
    return weight.position >= rail.left && weight.position <= rail.right;
  }
}

const collisionDetector = new CollisionDetector();

class PendulumWeight {
  constructor(minPosition, maxPosition, startingPosition, targetPosition) {
    this.minPosition = minPosition;
    this.maxPosition = maxPosition;
    this.startingPosition = startingPosition;
    this.position = startingPosition;
    this.targetPosition = targetPosition;
  }

  reset() {
    this.position = this.startingPosition;
    this.targetPosition = this.startingPosition;
  }

  setTarget(targetPosition) {
    this.targetPosition = Math.max(this.minPosition, Math.min(this.maxPosition, targetPosition));
  }

  update(deltaTime) {
    const difference = this.targetPosition - this.position;
    if (Math.abs(difference) < 0.05) {
      this.position = this.targetPosition;
      return;
    }

    const responseSpeed = 2.8;
    const step = 1 - Math.exp(-responseSpeed * deltaTime);
    this.position += difference * step;
    this.position = Math.max(this.minPosition, Math.min(this.maxPosition, this.position));
  }

  get normalizedPosition() {
    return (this.position - this.minPosition) / (this.maxPosition - this.minPosition);
  }
}

class PlatformCadence {
  constructor(id, label, x, y, period, targetTempo, offset = 0, levelTwoTargetTempo = targetTempo, movement = null) {
    this.id = id;
    this.label = label;
    this.x = x;
    this.y = y;
    this.startX = x;
    this.startY = y;
    this.movement = movement;
    this.direction = 1;
    this.previousX = x;
    this.previousY = y;
    this.period = period;
    this.targetCadence = period;
    this.targetTempo = targetTempo;
    this.levelOneTargetTempo = targetTempo;
    this.levelTwoTargetTempo = levelTwoTargetTempo;
    this.offset = offset;
    this.elapsed = offset;
    this.phase = 0;
    this.state = "inactive";
    this.matchStatus = "OUT OF SYNC";
  }

  reset() {
    this.elapsed = this.offset;
    this.x = this.startX;
    this.y = this.startY;
    this.direction = 1;
    this.previousX = this.x;
    this.previousY = this.y;
  }

  update(deltaTime) {
    this.elapsed += deltaTime;
    this.phase = (this.elapsed % this.period) / this.period;
    if (this.phase < 0.12) {
      this.state = "synchronized";
    } else if (this.phase < 0.68) {
      this.state = "active";
    } else {
      this.state = "inactive";
    }

    if (this.movement && movementEnabled) this.updateMovement(deltaTime);
  }

  updateMovement(deltaTime) {
    this.previousX = this.x;
    this.previousY = this.y;
    if (this.movement.axis === "x") {
      this.x += this.direction * this.movement.speed * deltaTime;
      const min = this.startX + this.movement.min;
      const max = this.startX + this.movement.max;
      if (this.x <= min) {
        this.x = min;
        this.direction = 1;
      } else if (this.x >= max) {
        this.x = max;
        this.direction = -1;
      }
    } else {
      this.y += this.direction * this.movement.speed * deltaTime;
      const min = this.startY + this.movement.min;
      const max = this.startY + this.movement.max;
      if (this.y <= min) {
        this.y = min;
        this.direction = 1;
      } else if (this.y >= max) {
        this.y = max;
        this.direction = -1;
      }
    }
  }
}

class TempoMatcher {
  constructor(minTempo, maxTempo) {
    this.minTempo = minTempo;
    this.maxTempo = maxTempo;
    this.effectiveTempo = minTempo;
  }

  update(normalizedPosition, platforms) {
    this.effectiveTempo = this.minTempo + normalizedPosition * (this.maxTempo - this.minTempo);
    for (const platform of platforms) {
      const difference = Math.abs(this.effectiveTempo - platform.targetTempo);
      const previous = platform.matchStatus;

      if (previous === "SYNCHRONIZED") {
        if (difference <= 5) platform.matchStatus = "SYNCHRONIZED";
        else if (difference <= 12) platform.matchStatus = "NEAR MATCH";
        else platform.matchStatus = "OUT OF SYNC";
      } else if (previous === "NEAR MATCH") {
        if (difference <= 3) platform.matchStatus = "SYNCHRONIZED";
        else if (difference <= 12) platform.matchStatus = "NEAR MATCH";
        else platform.matchStatus = "OUT OF SYNC";
      } else {
        if (difference <= 3) platform.matchStatus = "SYNCHRONIZED";
        else if (difference <= 10) platform.matchStatus = "NEAR MATCH";
        else platform.matchStatus = "OUT OF SYNC";
      }
    }
  }
}

const platformCadences = [
  new PlatformCadence("p1", "A", 390, 700, 1.8, 76, 0, 96, { axis: "x", speed: 24, min: 0, max: 55 }),
  new PlatformCadence("p2", "B", 600, 618, 2.2, 92, 0.35, 112, { axis: "y", speed: 18, min: -38, max: 38 }),
  new PlatformCadence("p3", "C", 810, 536, 1.45, 108, 0.7, 128, { axis: "x", speed: 34, min: -48, max: 48 }),
  new PlatformCadence("p4", "D", 1020, 454, 2.6, 124, 1.1, 144, { axis: "y", speed: 22, min: -32, max: 32 }),
  new PlatformCadence("p5", "E", 1230, 372, 1.65, 140, 0.2, 154, { axis: "x", speed: 28, min: -52, max: 52 })
];

const LEVEL_TEMPO_RANGES = Object.freeze({
  1: Object.freeze({ min: 70, max: 146 }),
  2: Object.freeze({ min: 88, max: 158 })
});

const engine = {
  state: GAME_STATE.MENU,
  previousState: null,
  activeLevel: 1,
  elapsed: 0,
  lastTimestamp: 0,
  animationFrame: null,
  cssWidth: window.innerWidth,
  cssHeight: window.innerHeight,
  dpr: 1,
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  pointer: { x: LOGICAL_WIDTH / 2, y: LOGICAL_HEIGHT / 2, down: false, dragging: false, selected: false },
  keys: { left: false, right: false, confirm: false },
  pendulumWeight: new PendulumWeight(
    METRONOME_RAIL.left,
    METRONOME_RAIL.right,
    METRONOME_RAIL.left + (METRONOME_RAIL.right - METRONOME_RAIL.left) * 0.28,
    METRONOME_RAIL.center
  ),
  platforms: platformCadences,
  tempoMatcher: new TempoMatcher(LEVEL_TEMPO_RANGES[1].min, LEVEL_TEMPO_RANGES[1].max),
  spotlight: spotlightVisibility,
  surges: voltageSurges,
  collisionDetector,
  collisionCooldown: 0,
  collisionRecovery: 0,
  collisionFlashUntil: 0,
  collisionActiveSurgeId: null,
  tutorial: {
    active: false,
    step: 0,
    syncSeconds: 0,
    completed: false
  },
  levelTwo: {
    introductionOpen: false,
    active: false,
    objectiveSeconds: { C: 0, D: 0, E: 0 },
    requiredSeconds: 3,
    tempoShiftElapsed: 0
  },
  health: 3,
  maxHealth: 3,
  damageFlashUntil: 0,
  confirmFlashUntil: 0
};

const environmentParticles = [
  { x: 260, y: 210, speed: 8, size: 2 },
  { x: 510, y: 330, speed: 11, size: 3 },
  { x: 760, y: 160, speed: 7, size: 2 },
  { x: 1030, y: 280, speed: 10, size: 2 },
  { x: 1320, y: 190, speed: 8, size: 3 },
  { x: 1460, y: 410, speed: 12, size: 2 },
  { x: 920, y: 540, speed: 9, size: 2 },
  { x: 180, y: 520, speed: 6, size: 3 }
];

const screens = document.querySelectorAll(".screen");

function resizeCanvas() {
  engine.cssWidth = window.innerWidth;
  engine.cssHeight = window.innerHeight;
  engine.dpr = Math.min(window.devicePixelRatio || 1, 2);
  engine.scale = Math.min(engine.cssWidth / LOGICAL_WIDTH, engine.cssHeight / LOGICAL_HEIGHT);
  engine.offsetX = (engine.cssWidth - LOGICAL_WIDTH * engine.scale) / 2;
  engine.offsetY = (engine.cssHeight - LOGICAL_HEIGHT * engine.scale) / 2;

  canvas.width = Math.round(engine.cssWidth * engine.dpr);
  canvas.height = Math.round(engine.cssHeight * engine.dpr);
  canvas.style.width = `${engine.cssWidth}px`;
  canvas.style.height = `${engine.cssHeight}px`;
  applyCanvasTransform();
}

function applyCanvasTransform() {
  context.setTransform(
    engine.dpr * engine.scale,
    0,
    0,
    engine.dpr * engine.scale,
    engine.dpr * engine.offsetX,
    engine.dpr * engine.offsetY
  );
}

function clearCanvas() {
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#03070a";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.restore();
  applyCanvasTransform();
}

function screenIdForState(gameState) {
  return {
    [GAME_STATE.MENU]: "mainMenu",
    [GAME_STATE.LEVEL_SELECT]: "levelSelection",
    [GAME_STATE.INSTRUCTIONS]: "instructionsScreen",
    [GAME_STATE.PLAYING]: "gameplay",
    [GAME_STATE.PAUSED]: "pauseMenu",
    [GAME_STATE.LEVEL_COMPLETE]: "levelComplete",
    [GAME_STATE.GAME_WON]: "levelComplete",
    [GAME_STATE.GAME_OVER]: "gameOver"
  }[gameState];
}

function setGameState(nextState) {
  if (nextState !== engine.state) engine.previousState = engine.state;
  engine.state = nextState;
  const screenId = screenIdForState(nextState);
  screens.forEach((screen) => {
    const isActive = screen.id === screenId;
    screen.classList.toggle("active", isActive);
    screen.setAttribute("aria-hidden", String(!isActive));
  });
}

function startLevel(level) {
  engine.activeLevel = Number(level);
  engine.elapsed = 0;
  engine.lastTimestamp = 0;
  engine.health = engine.maxHealth;
  engine.damageFlashUntil = 0;
  levelTimers[engine.activeLevel].reset();
  engine.tutorial.active = engine.activeLevel === 1;
  engine.tutorial.step = 0;
  engine.tutorial.syncSeconds = 0;
  engine.tutorial.completed = false;
  engine.levelTwo.introductionOpen = engine.activeLevel === 2;
  engine.levelTwo.active = engine.activeLevel === 2;
  engine.levelTwo.objectiveSeconds = { C: 0, D: 0, E: 0 };
  engine.levelTwo.tempoShiftElapsed = 0;
  if (engine.activeLevel === 2) {
    engine.spotlight.rotationSpeed = 0.42;
    engine.spotlight.halfAngle = 0.32;
  } else {
    engine.spotlight.rotationSpeed = 0.28;
    engine.spotlight.halfAngle = 0.38;
  }
  engine.pendulumWeight.reset();
  engine.pendulumWeight.setTarget(METRONOME_RAIL.center);
  engine.collisionCooldown = 0;
  engine.collisionRecovery = 0;
  engine.collisionFlashUntil = 0;
  engine.collisionActiveSurgeId = null;
  engine.spotlight.reset();
  const range = LEVEL_TEMPO_RANGES[engine.activeLevel] || LEVEL_TEMPO_RANGES[1];
  engine.tempoMatcher.minTempo = range.min;
  engine.tempoMatcher.maxTempo = range.max;
  for (const platform of engine.platforms) {
    platform.reset();
    platform.targetTempo = engine.activeLevel === 2
      ? platform.levelTwoTargetTempo
      : platform.levelOneTargetTempo;
    platform.matchStatus = "OUT OF SYNC";
  }
  for (const surge of engine.surges) surge.reset();
  showTutorialStep();
  showLevelTwoIntroduction();
  document.getElementById("currentLevel").textContent = String(engine.activeLevel);
  document.getElementById("levelName").textContent =
    engine.activeLevel === 1 ? "LEVEL 1 // RHYTHM TRAINING" : "LEVEL 2 // VOLTAGE FINALE";
  document.getElementById("gameStatus").textContent =
    engine.levelTwo.introductionOpen ? "INTRODUCTION" : "PLAYING";
  document.getElementById("timer").textContent = levelTimers[engine.activeLevel].format();
  document.getElementById("voltageWarning").textContent =
    engine.activeLevel === 2 ? "SURGE HAZARD // STANDBY" : "VOLTAGE NOMINAL // TUTORIAL";
  setGameState(GAME_STATE.PLAYING);
}

function showLevelTwoIntroduction() {
  const introduction = document.getElementById("levelIntroduction");
  const objectives = document.getElementById("levelObjectives");
  if (!introduction || !objectives) return;
  const active = engine.activeLevel === 2;
  introduction.hidden = !(active && engine.levelTwo.introductionOpen);
  objectives.hidden = !(active && !engine.levelTwo.introductionOpen);
}

function pauseOrResume() {
  if (engine.state === GAME_STATE.PLAYING) {
    setGameState(GAME_STATE.PAUSED);
  } else if (engine.state === GAME_STATE.PAUSED) {
    setGameState(GAME_STATE.PLAYING);
  }
}

const tutorialSteps = [
  {
    title: "Position the Weight",
    text: "Use A or Left Arrow to slide the pendulum weight toward the highlighted platform."
  },
  {
    title: "Try the Right",
    text: "Use D or Right Arrow, or drag the weight with the mouse, to explore the rail."
  },
  {
    title: "Read the Cadence",
    text: "Watch Platform C's indicator and target tempo. Move the weight until the match improves."
  },
  {
    title: "Confirm Alignment",
    text: "When Platform C reads SYNCHRONIZED, hold it for 2 seconds and press Space to confirm."
  }
];

function showTutorialStep() {
  const panel = document.getElementById("tutorialPanel");
  const objective = document.getElementById("tutorialObjective");
  if (!panel || !objective) return;

  const isTutorial = engine.activeLevel === 1 && engine.tutorial.active;
  panel.hidden = !isTutorial;
  objective.hidden = !isTutorial;
  if (!isTutorial) return;

  const step = tutorialSteps[engine.tutorial.step] || tutorialSteps[0];
  document.getElementById("tutorialStep").textContent =
    `TUTORIAL ${engine.tutorial.step + 1} / ${tutorialSteps.length}`;
  document.getElementById("tutorialTitle").textContent = step.title;
  document.getElementById("tutorialText").textContent = step.text;
  document.getElementById("tutorialProgress").style.width =
    `${((engine.tutorial.step + 1) / tutorialSteps.length) * 100}%`;
  document.getElementById("tutorialObjectiveText").textContent =
    `Match Platform C for 2 seconds (${engine.tutorial.syncSeconds.toFixed(1)}s)`;
}

function update(deltaTime) {
  if (engine.state !== GAME_STATE.PLAYING) return;
  engine.elapsed += deltaTime;
  levelTimers[engine.activeLevel].update(deltaTime);
  document.getElementById("timer").textContent = levelTimers[engine.activeLevel].format();
  document.getElementById("gameStatus").textContent =
    engine.activeLevel === 2 && engine.levelTwo.introductionOpen ? "INTRODUCTION" : "PLAYING";
  if (engine.activeLevel === 2 && engine.levelTwo.active) {
    engine.levelTwo.tempoShiftElapsed += deltaTime;
    const shift = Math.round(Math.sin(engine.levelTwo.tempoShiftElapsed * 0.22) * 4);
    const levelTwoTargets = { C: 128 + shift, D: 144 - shift, E: 154 };
    for (const platform of engine.platforms) {
      if (platform.id === "p3") platform.targetTempo = levelTwoTargets.C;
      if (platform.id === "p4") platform.targetTempo = levelTwoTargets.D;
      if (platform.id === "p5") platform.targetTempo = levelTwoTargets.E;
    }
  }
  engine.collisionCooldown = Math.max(0, engine.collisionCooldown - deltaTime);
  engine.collisionRecovery = Math.max(0, engine.collisionRecovery - deltaTime);
  engine.spotlight.update(deltaTime);
  if (engine.activeLevel !== 1) {
    for (const surge of engine.surges) surge.update(deltaTime);
  }
  for (const platform of engine.platforms) platform.update(deltaTime, engine.activeLevel !== 1);

  if (!engine.pointer.dragging && engine.collisionRecovery <= 0) {
    const direction = (engine.keys.right ? 1 : 0) - (engine.keys.left ? 1 : 0);
    if (direction !== 0) {
      engine.pendulumWeight.setTarget(
        engine.pendulumWeight.targetPosition + direction * 280 * deltaTime
      );
    }
  }
  engine.pendulumWeight.update(deltaTime);
  engine.pendulumWeight.position = Math.max(
    engine.pendulumWeight.minPosition,
    Math.min(engine.pendulumWeight.maxPosition, engine.pendulumWeight.position)
  );
  engine.pendulumWeight.targetPosition = Math.max(
    engine.pendulumWeight.minPosition,
    Math.min(engine.pendulumWeight.maxPosition, engine.pendulumWeight.targetPosition)
  );

  const activeCollisionSurge = engine.surges.find((surge) =>
    engine.activeLevel !== 1 &&
    engine.collisionDetector.weightVsActiveSurge(engine.pendulumWeight, surge)
  );
  if (activeCollisionSurge) {
    if (engine.collisionCooldown <= 0 && engine.collisionActiveSurgeId !== activeCollisionSurge.id) {
      engine.collisionCooldown = 1.15;
      engine.collisionRecovery = 0.55;
      engine.collisionFlashUntil = engine.elapsed + 0.5;
      engine.collisionActiveSurgeId = activeCollisionSurge.id;
      engine.health = Math.max(0, engine.health - 1);
      engine.damageFlashUntil = engine.elapsed + 0.6;
      engine.pendulumWeight.setTarget(engine.pendulumWeight.position);
      if (engine.health <= 0) triggerGameOver("Voltage contact depleted all integrity.");
    }
  } else {
    engine.collisionActiveSurgeId = null;
  }

  engine.tempoMatcher.update(engine.pendulumWeight.normalizedPosition, engine.platforms);
  const weightElement = document.getElementById("weightPosition");
  if (weightElement) {
    const normalized = engine.pendulumWeight.normalizedPosition;
    weightElement.textContent =
      normalized < 0.12 ? "LEFT LIMIT" :
      normalized > 0.88 ? "RIGHT LIMIT" :
      Math.abs(normalized - 0.5) < 0.08 ? "ALIGNED" :
      normalized < 0.5 ? "LEFT" : "RIGHT";
  }
  const tempoElement = document.getElementById("currentTempo");
  if (tempoElement) tempoElement.textContent = `${Math.round(engine.tempoMatcher.effectiveTempo)} BPM`;
  const nearestPlatform = engine.platforms.reduce((nearest, platform) =>
    Math.abs(platform.targetTempo - engine.tempoMatcher.effectiveTempo) <
    Math.abs(nearest.targetTempo - engine.tempoMatcher.effectiveTempo) ? platform : nearest
  );
  const targetElement = document.getElementById("targetCadence");
  if (targetElement) targetElement.textContent = `${nearestPlatform.label} // ${nearestPlatform.targetTempo}`;

  const synchronizedPlatforms = engine.platforms.filter((platform) =>
    platform.matchStatus === "SYNCHRONIZED"
  ).length;
  const requiredPlatforms = engine.activeLevel === 1 ? 1 : 3;
  document.getElementById("syncProgress").textContent =
    `${Math.min(synchronizedPlatforms, requiredPlatforms)} / ${requiredPlatforms}`;

  let pendulumStatus = "OUT OF SYNC";
  if (nearestPlatform.matchStatus === "SYNCHRONIZED") pendulumStatus = "SYNCHRONIZED";
  else if (nearestPlatform.matchStatus === "NEAR MATCH") pendulumStatus = "NEAR MATCH";
  const pendulumStatusElement = document.getElementById("pendulumStatus");
  pendulumStatusElement.textContent = pendulumStatus;
  pendulumStatusElement.dataset.status =
    pendulumStatus === "SYNCHRONIZED" ? "synced" :
    pendulumStatus === "NEAR MATCH" ? "near" : "out";

  const warning = document.getElementById("surgeHudWarning");
  const countdown = document.getElementById("surgeCountdown");
  if (engine.activeLevel === 2) {
    const warningSurge = engine.surges.find((surge) => surge.phase === "warning");
    const activeSurge = engine.surges.find((surge) => surge.phase === "active");
    if (warningSurge) {
      warning.hidden = false;
      countdown.textContent = "ARMING";
    } else if (activeSurge) {
      warning.hidden = false;
      countdown.textContent = "ACTIVE";
    } else {
      warning.hidden = true;
    }
  } else {
    warning.hidden = true;
  }

  if (engine.activeLevel === 1 && engine.tutorial.active && !engine.tutorial.completed) {
    const platformC = engine.platforms.find((platform) => platform.id === "p3");
    const synchronized = platformC && platformC.matchStatus === "SYNCHRONIZED";
    engine.tutorial.syncSeconds = synchronized
      ? Math.min(2, engine.tutorial.syncSeconds + deltaTime)
      : 0;
    if (engine.tutorial.syncSeconds >= 2 && engine.keys.confirm) completeLevel1Tutorial();
    showTutorialStep();
  }

  if (engine.activeLevel === 2 && engine.levelTwo.active && !engine.levelTwo.introductionOpen) {
    const required = ["C", "D", "E"];
    for (const platformLetter of required) {
      const platform = engine.platforms.find((item) => item.label === platformLetter);
      if (platform && platform.matchStatus === "SYNCHRONIZED") {
        engine.levelTwo.objectiveSeconds[platformLetter] = Math.min(
          engine.levelTwo.requiredSeconds,
          engine.levelTwo.objectiveSeconds[platformLetter] + deltaTime
        );
      } else {
        engine.levelTwo.objectiveSeconds[platformLetter] = Math.max(
          0,
          engine.levelTwo.objectiveSeconds[platformLetter] - deltaTime * 0.35
        );
      }
    }
    updateLevelTwoObjectives();
    if (required.every((letter) =>
      engine.levelTwo.objectiveSeconds[letter] >= engine.levelTwo.requiredSeconds
    )) {
      engine.levelTwo.active = false;
      document.getElementById("levelCompleteMessage").textContent =
        "Level 2 finale complete. All conduit platforms synchronized.";
      showResultScreen(GAME_STATE.GAME_WON);
    }
  }

}

function updateLevelTwoObjectives() {
  for (const letter of ["C", "D", "E"]) {
    const element = document.getElementById(`objectivePlatform${letter}`);
    if (element) {
      element.textContent =
        `Platform ${letter}: ${engine.levelTwo.objectiveSeconds[letter].toFixed(1)} / ${engine.levelTwo.requiredSeconds.toFixed(1)}s`;
    }
  }
}

function completeLevel1Tutorial() {
  if (engine.tutorial.completed) return;
  engine.tutorial.completed = true;
  engine.tutorial.active = false;
  const panel = document.getElementById("tutorialPanel");
  const objective = document.getElementById("tutorialObjective");
  if (panel) panel.hidden = true;
  if (objective) objective.hidden = true;
  const message = document.getElementById("levelCompleteMessage");
  if (message) message.textContent = "Level 1 tutorial complete. Platform C synchronized.";
  showResultScreen(GAME_STATE.LEVEL_COMPLETE);
}

function showResultScreen(resultState) {
  const time = levelTimers[engine.activeLevel].format();
  const synchronized = engine.platforms.filter((platform) =>
    platform.matchStatus === "SYNCHRONIZED"
  ).length;
  const required = engine.activeLevel === 1 ? 1 : 3;
  if (resultState === GAME_STATE.LEVEL_COMPLETE) {
    document.getElementById("completeTitle").textContent = "Level 1 Complete";
    document.getElementById("levelCompleteTime").textContent = time;
    document.getElementById("levelCompleteProgress").textContent =
      `${Math.min(synchronized, required)} / ${required}`;
    document.getElementById("levelCompleteHealth").textContent =
      `${engine.health} / ${engine.maxHealth}`;
    document.getElementById("continueToLevel2").hidden = engine.activeLevel !== 1;
  } else {
    document.getElementById("completeTitle").textContent = "Final Victory";
  }
  setGameState(resultState);
}

function triggerGameOver(reason) {
  document.getElementById("gameOverReason").textContent = reason;
  document.getElementById("gameOverTime").textContent = levelTimers[engine.activeLevel].format();
  const synchronized = engine.platforms.filter((platform) =>
    platform.matchStatus === "SYNCHRONIZED"
  ).length;
  document.getElementById("gameOverProgress").textContent =
    `${synchronized} / ${engine.activeLevel === 1 ? 1 : 3}`;
  setGameState(GAME_STATE.GAME_OVER);
}

function drawSubstation(time) {
  drawEnvironmentBackground(time);
  drawSideWallPanels(time);
  drawElectricalControlBoxes();
  drawCableChannels();
  drawIndustrialWarningSigns(time);

  const background = context.createRadialGradient(1180, 420, 20, 1180, 420, 760);
  background.addColorStop(0, "#18343b");
  background.addColorStop(0.38, "#0b2027");
  background.addColorStop(1, "#03070a");
  context.fillStyle = background;
  context.fillRect(280, 110, 1040, 540);

  context.save();
  context.translate(1180, 430);
  context.rotate(time * 0.00006);
  context.strokeStyle = "rgba(105,239,255,.16)";
  context.lineWidth = 2;
  for (let ring = 1; ring <= 5; ring += 1) {
    context.beginPath();
    context.arc(0, 0, ring * 72, 0, Math.PI * 2);
    context.stroke();
  }
  context.restore();

  drawEnvironmentForeground(time);
  drawRelayTrench(time);
  drawConduit(time);
  drawPlatforms(time);
  drawMetronomeAssemblies(time);
  drawGlowEffects(time);
  drawCanvasHud();
}

function drawEnvironmentBackground(time) {
  const background = context.createRadialGradient(800, 360, 30, 800, 360, 1050);
  background.addColorStop(0, "#17313a");
  background.addColorStop(0.45, "#0b1a22");
  background.addColorStop(1, "#03070a");
  context.fillStyle = background;
  context.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  context.save();
  context.globalAlpha = 0.16 + Math.sin(time * 0.0012) * 0.025;
  const ambient = context.createRadialGradient(800, 420, 20, 800, 420, 500);
  ambient.addColorStop(0, "#168cff");
  ambient.addColorStop(1, "rgba(22,140,255,0)");
  context.fillStyle = ambient;
  context.fillRect(300, 0, 1000, 700);
  context.restore();
}

function drawSideWallPanels(time) {
  context.save();
  context.fillStyle = "#111920";
  context.fillRect(0, 90, 280, 610);
  context.fillRect(1320, 90, 280, 610);
  context.strokeStyle = "rgba(153,170,176,.22)";
  context.lineWidth = 3;
  context.strokeRect(18, 108, 244, 574);
  context.strokeRect(1338, 108, 244, 574);

  for (let y = 150; y < 650; y += 90) {
    context.fillStyle = "#1b2931";
    context.fillRect(38, y, 204, 62);
    context.strokeRect(38, y, 204, 62);
    context.fillRect(1358, y, 204, 62);
    context.strokeRect(1358, y, 204, 62);
  }

  context.fillStyle = "#263941";
  for (let x = 55; x < 230; x += 44) {
    context.fillRect(x, 118, 18, 12);
    context.fillRect(x + 1303, 118, 18, 12);
  }

  const flicker = 0.65 + Math.sin(time * 0.009) * 0.18;
  context.fillStyle = `rgba(255,157,61,${flicker})`;
  context.shadowColor = "#ff9d3d";
  context.shadowBlur = 12;
  context.beginPath();
  context.arc(230, 128, 5, 0, Math.PI * 2);
  context.arc(1530, 128, 5, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

function drawElectricalControlBoxes() {
  context.save();
  context.fillStyle = "#202e35";
  context.strokeStyle = "#6f858d";
  context.lineWidth = 3;
  context.fillRect(72, 318, 150, 210);
  context.strokeRect(72, 318, 150, 210);
  context.fillRect(1378, 318, 150, 210);
  context.strokeRect(1378, 318, 150, 210);

  context.fillStyle = "#69efff";
  context.shadowColor = "#69efff";
  context.shadowBlur = 10;
  for (let i = 0; i < 3; i += 1) {
    context.fillRect(95, 350 + i * 52, 18, 10);
    context.fillRect(1401, 350 + i * 52, 18, 10);
  }
  context.restore();
}

function drawCableChannels() {
  context.save();
  context.strokeStyle = "#34484f";
  context.lineWidth = 18;
  context.beginPath();
  context.moveTo(0, 610);
  context.lineTo(280, 610);
  context.lineTo(280, 660);
  context.lineTo(1320, 660);
  context.lineTo(1320, 610);
  context.lineTo(1600, 610);
  context.stroke();
  context.strokeStyle = "rgba(105,239,255,.35)";
  context.lineWidth = 3;
  context.setLineDash([18, 14]);
  context.stroke();
  context.setLineDash([]);
  context.restore();
}

function drawIndustrialWarningSigns(time) {
  context.save();
  context.fillStyle = "#d9812f";
  context.globalAlpha = 0.72 + Math.sin(time * 0.004) * 0.12;
  context.fillRect(298, 120, 120, 34);
  context.fillRect(1182, 120, 120, 34);
  context.fillStyle = "#111";
  context.font = "bold 14px Consolas";
  context.fillText("HIGH VOLTAGE", 307, 143);
  context.fillText("HIGH VOLTAGE", 1191, 143);
  context.restore();
}

function drawEnvironmentForeground(time) {
  for (const particle of environmentParticles) {
    const drift = (time * particle.speed * 0.001 + particle.y) % 530;
    const y = 90 + drift;
    context.save();
    context.fillStyle = "#69efff";
    context.shadowColor = "#69efff";
    context.shadowBlur = 8;
    context.globalAlpha = 0.35 + (particle.size % 2) * 0.16;
    context.beginPath();
    context.arc(particle.x + Math.sin(time * 0.001 + particle.x) * 12, y, particle.size, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  context.save();
  context.strokeStyle = "rgba(22,140,255,.42)";
  context.lineWidth = 2;
  context.shadowColor = "#168cff";
  context.shadowBlur = 8;
  context.beginPath();
  context.moveTo(480, 245);
  context.lineTo(600, 245);
  context.lineTo(600, 300);
  context.lineTo(720, 300);
  context.stroke();
  context.restore();
}

function drawRelayTrench(time) {
  context.fillStyle = "#080f14";
  context.fillRect(0, 650, LOGICAL_WIDTH, 250);
  context.strokeStyle = "rgba(105,239,255,.10)";
  context.lineWidth = 1;
  for (let x = -900; x < LOGICAL_WIDTH * 2; x += 90) {
    context.beginPath();
    context.moveTo(960 + (x - 960) * 0.18, 650);
    context.lineTo(x, LOGICAL_HEIGHT);
    context.stroke();
  }
  for (let y = 650; y < LOGICAL_HEIGHT; y += 46) {
    context.beginPath();
    context.moveTo(0, y + Math.sin(time * 0.001 + y) * 0.5);
    context.lineTo(LOGICAL_WIDTH, y);
    context.stroke();
  }
}

function drawConduit(time) {
  context.save();
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(350, 735);
  context.bezierCurveTo(620, 650, 890, 220, 1370, 250);
  context.strokeStyle = "rgba(105,239,255,.16)";
  context.lineWidth = 28;
  context.stroke();

  context.beginPath();
  context.moveTo(350, 735);
  context.bezierCurveTo(620, 650, 890, 220, 1370, 250);
  context.strokeStyle = "#69efff";
  context.shadowColor = "#69efff";
  context.shadowBlur = 18 + Math.sin(time * 0.004) * 5;
  context.lineWidth = 4;
  context.stroke();

  const pulse = (time * 0.00022) % 1;
  context.fillStyle = "#d8fbff";
  context.shadowColor = "#69efff";
  context.shadowBlur = 16;
  const pulseX = 350 + (1370 - 350) * pulse;
  const pulseY = 735 + (250 - 735) * pulse;
  context.beginPath();
  context.arc(pulseX, pulseY, 5, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = "#263941";
  context.strokeStyle = "#69efff";
  context.lineWidth = 3;
  context.shadowBlur = 10;
  for (const point of [[350, 735], [1370, 250]]) {
    context.fillRect(point[0] - 16, point[1] - 16, 32, 32);
    context.strokeRect(point[0] - 16, point[1] - 16, 32, 32);
  }
  context.restore();
}

function drawPlatforms(time) {
  for (const platform of engine.platforms) {
    if (engine.activeLevel === 1 && platform.id !== "p1" && platform.id !== "p2" && platform.id !== "p3") continue;
    const pulse = 0.5 + Math.sin(platform.phase * Math.PI * 2) * 0.5;
    const isActive = platform.state === "active";
    const isSynchronized = platform.state === "synchronized";
    const tempoMatched = platform.matchStatus === "SYNCHRONIZED";
    const tempoNear = platform.matchStatus === "NEAR MATCH";
    const body = context.createLinearGradient(platform.x, platform.y - 12, platform.x, platform.y + 12);
    body.addColorStop(0, "#9aabb1");
    body.addColorStop(0.18, "#273940");
    body.addColorStop(1, "#091116");

    context.save();
    if (platform.movement) {
      const trailFromX = platform.previousX - platform.x;
      const trailFromY = platform.previousY - platform.y;
      context.strokeStyle = tempoMatched ? "rgba(105,255,181,.22)" : "rgba(105,239,255,.18)";
      context.lineWidth = 8;
      context.beginPath();
      context.moveTo(platform.x - trailFromX * 5 - (platform.movement.axis === "x" ? 12 : 0),
        platform.y - trailFromY * 5 - (platform.movement.axis === "y" ? 12 : 0));
      context.lineTo(platform.x - (platform.movement.axis === "x" ? 8 : 0),
        platform.y - (platform.movement.axis === "y" ? 8 : 0));
      context.stroke();
    }
    context.fillStyle = body;
    context.strokeStyle = tempoMatched ? "#69ffb5" : tempoNear ? "#ffca66" : "#d86666";
    context.lineWidth = tempoMatched ? 4 : 2;
    context.shadowColor = tempoMatched ? "#69ffb5" : tempoNear ? "#ffca66" : "#d86666";
    context.shadowBlur = tempoMatched ? 24 : tempoNear ? 16 + pulse * 8 : 6;
    context.fillRect(platform.x - 78, platform.y - 10, 156, 22);
    context.strokeRect(platform.x - 78, platform.y - 10, 156, 22);

    context.fillStyle = tempoMatched ? "#69ffb5" : tempoNear ? "#ffca66" : "rgba(216,102,102,.55)";
    context.beginPath();
    context.arc(platform.x - 50, platform.y + 1, 5 + (isActive ? pulse * 3 : 0), 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(platform.x + 50, platform.y + 1, 5 + (isSynchronized ? pulse * 3 : 0), 0, Math.PI * 2);
    context.fill();

    context.shadowBlur = 0;
    context.fillStyle = "#bfcfd3";
    context.font = "11px Consolas";
    context.fillText(platform.label, platform.x - 5, platform.y - 18);
    context.fillStyle = "rgba(216,251,255,.65)";
    context.fillText(`${platform.phase.toFixed(2)} ${platform.state}`, platform.x - 38, platform.y + 38);
    context.fillStyle = tempoMatched ? "#69ffb5" : tempoNear ? "#ffca66" : "#d86666";
    context.font = "12px Consolas";
    context.fillText(platform.matchStatus, platform.x - 55, platform.y + 58);
    context.fillStyle = "rgba(216,251,255,.72)";
    context.fillText(`${platform.targetTempo} BPM`, platform.x - 28, platform.y - 32);
    if (platform.movement) {
      context.fillStyle = "rgba(105,239,255,.72)";
      context.fillText("MOVING", platform.x - 27, platform.y - 48);
    }
    context.restore();
  }
}

function drawMetronomeAssemblies(time) {
  drawMetronomeAssembly(800, 510, 780, time);
  drawAuxiliaryMetronome(1325, 575, 210, time);
}

function drawMetronomeAssembly(centerX, centerY, width, time) {
  const left = centerX - width / 2;
  const right = centerX + width / 2;
  const trackLeft = left + 90;
  const trackRight = right - 90;
  const weightX = trackLeft +
    (engine.pendulumWeight.normalizedPosition * (trackRight - trackLeft));
  const pulse = (time * 0.00045) % 1;
  const atCenter = Math.abs(weightX - centerX) < 28;
  const atLeft = weightX <= trackLeft + 8;
  const atRight = weightX >= trackRight - 8;
  const nearLeft = weightX <= trackLeft + 55;
  const nearRight = weightX >= trackRight - 55;

  context.save();

  context.fillStyle = "#11191f";
  context.fillRect(left - 25, centerY - 10, width + 50, 50);
  context.fillStyle = "#53666d";
  context.fillRect(left - 18, centerY - 20, width + 36, 18);
  context.strokeStyle = "rgba(180,198,204,.5)";
  context.lineWidth = 3;
  context.strokeRect(left - 18, centerY - 20, width + 36, 18);

  context.fillStyle = "#263941";
  context.fillRect(left - 38, centerY - 34, 38, 78);
  context.fillRect(right, centerY - 34, 38, 78);
  context.strokeStyle = "#91a6ad";
  context.strokeRect(left - 38, centerY - 34, 38, 78);
  context.strokeRect(right, centerY - 34, 38, 78);

  context.fillStyle = "#091116";
  context.fillRect(trackLeft - 12, centerY + 8, trackRight - trackLeft + 24, 18);
  context.strokeStyle = "#778991";
  context.strokeRect(trackLeft - 12, centerY + 8, trackRight - trackLeft + 24, 18);

  context.strokeStyle = "rgba(105,239,255,.28)";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(trackLeft, centerY + 17);
  context.lineTo(trackRight, centerY + 17);
  context.stroke();

  for (let x = trackLeft; x <= trackRight; x += 52) {
    context.fillStyle = x === centerX ? "#69efff" : "#71858c";
    context.fillRect(x - 2, centerY + 3, 4, 28);
  }

  context.fillStyle = atCenter ? "rgba(105,239,255,.22)" : "rgba(105,239,255,.08)";
  context.fillRect(centerX - 18, centerY - 2, 36, 38);
  context.strokeStyle = atCenter ? "#d8fbff" : "#69efff";
  context.shadowColor = "#69efff";
  context.shadowBlur = atCenter ? 18 : 8;
  context.strokeRect(centerX - 18, centerY - 2, 36, 38);

  context.shadowColor = "#69efff";
  context.shadowBlur = 22 + Math.sin(time * 0.005) * 5;
  context.strokeStyle = "rgba(105,239,255,.78)";
  context.lineWidth = 14;
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(trackLeft - 8, centerY - 9);
  context.lineTo(trackRight + 8, centerY - 9);
  context.stroke();
  context.strokeStyle = "#168cff";
  context.lineWidth = 5;
  context.beginPath();
  context.moveTo(trackLeft - 8, centerY - 9);
  context.lineTo(trackRight + 8, centerY - 9);
  context.stroke();

  context.fillStyle = "#d8fbff";
  context.shadowBlur = 14;
  const flowX = trackLeft + (trackRight - trackLeft) * pulse;
  context.beginPath();
  context.arc(flowX, centerY - 9, 5, 0, Math.PI * 2);
  context.fill();

  drawMetronomeMount(centerX, centerY - 155);

  const armAngle = (weightX - centerX) / (trackRight - trackLeft) * 0.62;
  const pivotY = centerY - 118;
  const weightY = centerY - 42;
  context.save();
  context.translate(centerX, pivotY);
  context.rotate(armAngle);
  context.strokeStyle = "#9aabb1";
  context.lineWidth = 9;
  context.beginPath();
  context.moveTo(0, 0);
  context.lineTo(weightX - centerX, weightY - pivotY);
  context.stroke();
  context.restore();

  const railWeightY = centerY - 5;
  const selected = engine.pointer.selected || engine.pointer.dragging;
  const weightMetal = context.createLinearGradient(weightX - 27, 0, weightX + 27, 0);
  weightMetal.addColorStop(0, "#394b52");
  weightMetal.addColorStop(0.35, "#b6c5ca");
  weightMetal.addColorStop(0.55, "#566b72");
  weightMetal.addColorStop(1, "#1a252b");
  context.fillStyle = weightMetal;
  context.shadowColor = selected ? "#d8fbff" : "#69efff";
  context.shadowBlur = selected ? 30 : atLeft || atRight ? 24 : nearLeft || nearRight ? 18 : 12;
  context.fillRect(weightX - 27, railWeightY - 50, 54, 75);
  context.strokeStyle = selected ? "#d8fbff" : atLeft || atRight ? "#ff9d3d" : nearLeft || nearRight ? "#168cff" : "#69efff";
  context.lineWidth = 3;
  context.strokeRect(weightX - 27, railWeightY - 50, 54, 75);
  context.fillStyle = "rgba(105,239,255,.32)";
  context.fillRect(weightX - 5, railWeightY - 38, 10, 51);
  context.fillStyle = "#d8fbff";
  context.fillRect(weightX - 2, railWeightY - 42, 4, 59);

  context.shadowBlur = 12;
  context.fillStyle = atLeft ? "#ff9d3d" : "#69efff";
  context.beginPath();
  context.arc(trackLeft - 22, centerY - 9, 8, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = atRight ? "#ff9d3d" : "#69efff";
  context.beginPath();
  context.arc(trackRight + 22, centerY - 9, 8, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = atCenter ? "#d8fbff" : "#168cff";
  context.beginPath();
  context.arc(centerX, centerY - 9, atCenter ? 10 : 7, 0, Math.PI * 2);
  context.fill();

  context.shadowBlur = 0;
  context.fillStyle = "rgba(216,251,255,.7)";
  context.font = "12px Consolas";
  context.fillText("L LIMIT", trackLeft - 58, centerY + 62);
  context.fillText("ALIGN", centerX - 24, centerY + 62);
  context.fillText("R LIMIT", trackRight - 16, centerY + 62);

  if (engine.confirmFlashUntil > performance.now()) {
    context.strokeStyle = "#d8fbff";
    context.lineWidth = 5;
    context.beginPath();
    context.arc(weightX, railWeightY - 12, 54, 0, Math.PI * 2);
    context.stroke();
  }
  context.restore();
}

function drawMetronomeMount(pivotX, pivotY) {
  context.save();
  context.fillStyle = "#263941";
  context.strokeStyle = "#91a6ad";
  context.lineWidth = 4;
  context.beginPath();
  context.moveTo(pivotX - 58, pivotY + 75);
  context.lineTo(pivotX - 34, pivotY + 18);
  context.lineTo(pivotX + 34, pivotY + 18);
  context.lineTo(pivotX + 58, pivotY + 75);
  context.closePath();
  context.fill();
  context.stroke();

  context.fillStyle = "#11191f";
  context.beginPath();
  context.arc(pivotX, pivotY + 18, 27, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.fillStyle = "#69efff";
  context.shadowColor = "#69efff";
  context.shadowBlur = 16;
  context.beginPath();
  context.arc(pivotX, pivotY + 18, 9, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

function drawAuxiliaryMetronome(centerX, centerY, width, time) {
  const left = centerX - width / 2;
  const right = centerX + width / 2;
  context.save();
  context.fillStyle = "#11191f";
  context.fillRect(left, centerY - 10, width, 30);
  context.strokeStyle = "#91a6ad";
  context.lineWidth = 3;
  context.strokeRect(left, centerY - 10, width, 30);
  context.fillStyle = "#263941";
  context.fillRect(centerX - 18, centerY - 66, 36, 58);
  context.strokeRect(centerX - 18, centerY - 66, 36, 58);
  context.strokeStyle = "#69efff";
  context.shadowColor = "#69efff";
  context.shadowBlur = 12 + Math.sin(time * 0.005) * 4;
  context.lineWidth = 5;
  context.beginPath();
  context.moveTo(left + 18, centerY + 5);
  context.lineTo(right - 18, centerY + 5);
  context.stroke();

  context.fillStyle = "#ff9d3d";
  context.beginPath();
  context.arc(centerX + Math.sin(time * 0.001) * 38, centerY - 3, 8, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = "#69efff";
  context.beginPath();
  context.arc(left - 12, centerY + 5, 7, 0, Math.PI * 2);
  context.arc(right + 12, centerY + 5, 7, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

function drawSpotlight(time) {
  const spotlight = engine.spotlight;
  const leftAngle = spotlight.angle - spotlight.halfAngle;
  const rightAngle = spotlight.angle + spotlight.halfAngle;

  context.save();
  context.beginPath();
  context.moveTo(spotlight.originX, spotlight.originY);
  context.arc(
    spotlight.originX,
    spotlight.originY,
    spotlight.range,
    leftAngle,
    rightAngle
  );
  context.closePath();

  const beam = context.createRadialGradient(
    spotlight.originX,
    spotlight.originY,
    10,
    spotlight.originX,
    spotlight.originY,
    spotlight.range
  );
  beam.addColorStop(0, "rgba(216,251,255,.34)");
  beam.addColorStop(0.55, "rgba(105,239,255,.16)");
  beam.addColorStop(1, "rgba(105,239,255,0)");
  context.fillStyle = beam;
  context.fill();

  context.strokeStyle = "rgba(216,251,255,.18)";
  context.lineWidth = 2;
  context.stroke();

  context.fillStyle = "#d8fbff";
  context.shadowColor = "#69efff";
  context.shadowBlur = 22 + Math.sin(time * 0.006) * 5;
  context.beginPath();
  context.arc(spotlight.originX, spotlight.originY, 12, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

function drawSpotlightMask() {
  if (engine.activeLevel === 1) return;
  const spotlight = engine.spotlight;
  context.save();
  context.beginPath();
  context.rect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  context.moveTo(spotlight.originX, spotlight.originY);
  context.arc(
    spotlight.originX,
    spotlight.originY,
    spotlight.range,
    spotlight.angle - spotlight.halfAngle,
    spotlight.angle + spotlight.halfAngle
  );
  context.closePath();
  context.fillStyle = "rgba(1,5,8,.58)";
  context.fill("evenodd");
  context.restore();
}

function drawVoltageSurges(time) {
  if (engine.activeLevel === 1) return;
  for (const surge of engine.surges) {
    if (surge.phase === "inactive") continue;

    const dx = surge.end.x - surge.start.x;
    const dy = surge.end.y - surge.start.y;
    const length = Math.sqrt(dx * dx + dy * dy);
    const ux = dx / length;
    const uy = dy / length;
    const nx = -uy;
    const ny = ux;
    const isWarning = surge.phase === "warning";
    const flicker = 0.72 + ((Math.floor(time / 55) % 3) * 0.14);

    context.save();
    context.lineCap = "round";
    context.lineJoin = "round";

    if (isWarning) {
      context.strokeStyle = "rgba(255,157,61,.8)";
      context.shadowColor = "#ff9d3d";
      context.shadowBlur = 12;
      context.setLineDash([10, 14]);
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(surge.start.x, surge.start.y);
      context.lineTo(surge.end.x, surge.end.y);
      context.stroke();
      context.setLineDash([]);
      context.fillStyle = "#ffb56e";
      context.font = "12px Consolas";
      context.fillText("SURGE WARNING", surge.start.x + 8, surge.start.y - 18);
    } else {
      context.strokeStyle = "rgba(69,151,255,.32)";
      context.shadowColor = "#168cff";
      context.shadowBlur = 20 * surge.intensity;
      context.lineWidth = 10 * surge.intensity;
      context.beginPath();
      context.moveTo(surge.start.x, surge.start.y);
      context.lineTo(surge.end.x, surge.end.y);
      context.stroke();

      context.strokeStyle = `rgba(216,251,255,${0.82 * flicker})`;
      context.shadowColor = "#69efff";
      context.shadowBlur = 14;
      context.lineWidth = 3.2 * surge.intensity;
      context.beginPath();
      context.moveTo(surge.start.x, surge.start.y);
      const segments = 7;
      for (let i = 1; i < segments; i += 1) {
        const t = i / segments;
        const seed = Math.sin((time * 0.043) + (i * 19.17) + surge.id.length);
        const branchOffset = seed * 13 * (0.35 + surge.intensity * 0.65);
        context.lineTo(
          surge.start.x + dx * t + nx * branchOffset,
          surge.start.y + dy * t + ny * branchOffset
        );
      }
      context.lineTo(surge.end.x, surge.end.y);
      context.stroke();

      context.strokeStyle = "rgba(255,255,255,.9)";
      context.shadowColor = "#ffffff";
      context.lineWidth = 1.2;
      context.beginPath();
      context.moveTo(surge.start.x, surge.start.y);
      context.lineTo(
        surge.start.x + dx * 0.48 + nx * 5,
        surge.start.y + dy * 0.48 + ny * 5
      );
      context.lineTo(surge.end.x, surge.end.y);
      context.stroke();

      const zone = surge.dangerZone;
      context.translate(zone.x, zone.y);
      context.rotate(zone.angle);
      context.strokeStyle = "rgba(255,157,61,.22)";
      context.shadowBlur = 0;
      context.setLineDash([6, 8]);
      context.lineWidth = 2;
      context.strokeRect(-zone.width / 2, -zone.height / 2, zone.width, zone.height);
    }
    context.restore();
  }
}

function drawCollisionFeedback() {
  if (engine.collisionFlashUntil <= engine.elapsed) return;

  context.save();
  context.fillStyle = "rgba(255,86,86,.18)";
  context.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  context.fillStyle = "#ff7777";
  context.shadowColor = "#ff3e3e";
  context.shadowBlur = 18;
  context.font = "bold 22px Consolas";
  context.textAlign = "center";
  context.fillText("VOLTAGE CONTACT // RECOVERY", LOGICAL_WIDTH / 2, 175);

  const weightX = engine.pendulumWeight.position;
  context.strokeStyle = "#ffffff";
  context.lineWidth = 5;
  context.beginPath();
  context.arc(weightX, 505, 58 + Math.sin(engine.elapsed * 25) * 8, 0, Math.PI * 2);
  context.stroke();

  if (engine.collisionActiveSurgeId) {
    const surge = engine.surges.find((item) => item.id === engine.collisionActiveSurgeId);
    if (surge) {
      context.strokeStyle = "#ff7777";
      context.lineWidth = 9;
      context.beginPath();
      context.moveTo(surge.start.x, surge.start.y);
      context.lineTo(surge.end.x, surge.end.y);
      context.stroke();
    }
  }
  context.restore();
}

function drawGlowEffects(time) {
  context.save();
  context.globalAlpha = 0.35 + Math.sin(time * 0.005) * 0.12;
  context.strokeStyle = "#168cff";
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(80, 150);
  context.lineTo(340, 150);
  context.lineTo(390, 110);
  context.stroke();
  context.restore();
}

function drawCanvasHud() {
  context.fillStyle = "rgba(5,14,19,.82)";
  context.fillRect(24, 24, 280, 126);
  context.strokeStyle = "rgba(105,239,255,.35)";
  context.strokeRect(24, 24, 280, 126);
  context.fillStyle = "#d8fbff";
  context.font = "20px Consolas";
  context.fillText(`LEVEL ${engine.activeLevel}`, 48, 58);
  context.fillStyle = "#69efff";
  context.font = "16px Consolas";
  context.fillText(`TIME ${engine.elapsed.toFixed(1)}s`, 48, 91);
  context.fillStyle = "#168cff";
  context.fillText("CADENCE", 48, 116);
}

function render(timestamp) {
  clearCanvas();
  drawSubstation(timestamp);
  if (engine.activeLevel !== 1) {
    drawSpotlightMask();
    drawSpotlight(timestamp);
  }
  drawVoltageSurges(timestamp);
  drawCollisionFeedback();

  if (engine.state === GAME_STATE.PAUSED) {
    context.fillStyle = "rgba(2,5,8,.28)";
    context.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }
}

function gameLoop(timestamp) {
  if (!engine.lastTimestamp) engine.lastTimestamp = timestamp;
  const deltaTime = Math.min((timestamp - engine.lastTimestamp) / 1000, 0.05);
  engine.lastTimestamp = timestamp;
  update(deltaTime);
  render(timestamp);
  engine.animationFrame = window.requestAnimationFrame(gameLoop);
}

function showDialog(kicker, title, content) {
  document.getElementById("dialogKicker").textContent = kicker;
  document.getElementById("dialogTitle").textContent = title;
  document.getElementById("dialogContent").innerHTML = content;
  if (typeof dialog.showModal === "function") dialog.showModal();
}

document.querySelectorAll("[data-action]").forEach((button) => {
  button.addEventListener("click", () => {
    const action = button.dataset.action;
    if (action === "play" || action === "levels") setGameState(GAME_STATE.LEVEL_SELECT);
    if (action === "instructions") setGameState(GAME_STATE.INSTRUCTIONS);
  });
});

document.querySelectorAll("[data-screen]").forEach((button) => {
  button.addEventListener("click", () => {
    const screenId = button.dataset.screen;
    const state = {
      mainMenu: GAME_STATE.MENU,
      levelSelection: GAME_STATE.LEVEL_SELECT,
      instructionsScreen: GAME_STATE.INSTRUCTIONS
    }[screenId];
    if (state) setGameState(state);
  });
});

document.querySelectorAll("[data-start-level]").forEach((button) => {
  button.addEventListener("click", () => startLevel(button.dataset.startLevel));
});

document.querySelectorAll("[data-resume-game]").forEach((button) => {
  button.addEventListener("click", () => setGameState(GAME_STATE.PLAYING));
});

document.querySelectorAll("[data-restart-game]").forEach((button) => {
  button.addEventListener("click", () => startLevel(engine.activeLevel));
});

document.querySelectorAll("[data-restart-level]").forEach((button) => {
  button.addEventListener("click", () => startLevel(engine.activeLevel));
});

document.getElementById("tutorialNext").addEventListener("click", () => {
  if (engine.activeLevel !== 1 || !engine.tutorial.active) return;
  engine.tutorial.step = Math.min(tutorialSteps.length - 1, engine.tutorial.step + 1);
  showTutorialStep();
});

document.getElementById("startLevel2").addEventListener("click", () => {
  if (engine.activeLevel !== 2) return;
  engine.levelTwo.introductionOpen = false;
  engine.levelTwo.active = true;
  showLevelTwoIntroduction();
});

document.getElementById("continueToLevel2").addEventListener("click", () => {
  startLevel(2);
});

document.getElementById("pauseButton").addEventListener("click", pauseOrResume);

window.addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
  if (engine.state !== GAME_STATE.PLAYING && engine.state !== GAME_STATE.PAUSED) return;

  const gameplayKey = event.key === "Escape" ||
    event.key === "a" || event.key === "A" ||
    event.key === "d" || event.key === "D" ||
    event.key === "ArrowLeft" || event.key === "ArrowRight" ||
    event.code === "Space";
  if (gameplayKey) event.preventDefault();

  if (event.key === "Escape") {
    if (engine.state === GAME_STATE.PLAYING || engine.state === GAME_STATE.PAUSED) pauseOrResume();
  } else if (event.key === "a" || event.key === "A" || event.key === "ArrowLeft") {
    engine.keys.left = true;
  } else if (event.key === "d" || event.key === "D" || event.key === "ArrowRight") {
    engine.keys.right = true;
  } else if (event.code === "Space") {
    if (!event.repeat && engine.state === GAME_STATE.PLAYING) {
      engine.keys.confirm = true;
      engine.confirmFlashUntil = performance.now() + 350;
    }
  }
});

window.addEventListener("keyup", (event) => {
  if (event.key === "a" || event.key === "A" || event.key === "ArrowLeft") engine.keys.left = false;
  if (event.key === "d" || event.key === "D" || event.key === "ArrowRight") engine.keys.right = false;
  if (event.code === "Space") engine.keys.confirm = false;
});

function pointerToLogical(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left - engine.offsetX) / engine.scale,
    y: (event.clientY - rect.top - engine.offsetY) / engine.scale
  };
}

function metronomeWeightScreenX() {
  const trackLeft = 500;
  const trackRight = 1100;
  return trackLeft + engine.pendulumWeight.normalizedPosition * (trackRight - trackLeft);
}

function railXToWeightPosition(screenX) {
  const trackLeft = 500;
  const trackRight = 1100;
  const normalized = Math.max(0, Math.min(1, (screenX - trackLeft) / (trackRight - trackLeft)));
  return METRONOME_RAIL.left +
    normalized * (METRONOME_RAIL.right - METRONOME_RAIL.left);
}

window.addEventListener("pointermove", (event) => {
  const point = pointerToLogical(event);
  engine.pointer.x = point.x;
  engine.pointer.y = point.y;
  if (engine.pointer.dragging && engine.state === GAME_STATE.PLAYING && engine.collisionRecovery <= 0) {
    engine.pendulumWeight.setTarget(railXToWeightPosition(point.x));
  }
});

window.addEventListener("pointerdown", (event) => {
  if (engine.state !== GAME_STATE.PLAYING || engine.collisionRecovery > 0) return;
  const point = pointerToLogical(event);
  const weightX = metronomeWeightScreenX();
  const weightY = 505;
  if (Math.abs(point.x - weightX) <= 50 && Math.abs(point.y - weightY) <= 72) {
    if (event.cancelable) event.preventDefault();
    engine.pointer.down = true;
    engine.pointer.dragging = true;
    engine.pointer.selected = true;
    engine.pendulumWeight.setTarget(railXToWeightPosition(point.x));
  }
});

window.addEventListener("pointerup", () => {
  engine.pointer.down = false;
  engine.pointer.dragging = false;
  engine.pointer.selected = false;
});

document.querySelector(".dialog-close").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});

window.addEventListener("resize", resizeCanvas);
resizeCanvas();
setGameState(GAME_STATE.MENU);
if (!engine.animationFrame) engine.animationFrame = window.requestAnimationFrame(gameLoop);
