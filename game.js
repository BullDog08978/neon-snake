import { DIFFICULTIES, GRID_SIZE, SnakeEngine } from "./game-engine.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const canvas = $("#gameCanvas");
const context = canvas.getContext("2d");
const menuPanel = $("#menuPanel");
const messagePanel = $("#messagePanel");
const messageTitle = $("#messageTitle");
const messageText = $("#messageText");
const messageActions = $("#messageActions");
const countdownValue = $("#countdownValue");
const pauseChip = $("#pauseChip");
const scoreValue = $("#scoreValue");
const bestValue = $("#bestValue");
const difficultyValue = $("#difficultyValue");
const invincibleHud = $("#invincibleHud");
const invincibleValue = $("#invincibleValue");
const soundButton = $("#soundButton");
const soundIcon = $("#soundIcon");
const soundLabel = $("#soundLabel");
const helpDialog = $("#helpDialog");
const liveRegion = $("#liveRegion");

const storage = {
  get(key, fallback) {
    try {
      return localStorage.getItem(key) ?? fallback;
    } catch {
      $("#storageStatus").textContent = "無法使用";
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, String(value));
    } catch {
      $("#storageStatus").textContent = "無法使用";
    }
  },
};

const savedDifficulty = storage.get("neonSnake.difficulty", "classic");
let selectedDifficulty = DIFFICULTIES[savedDifficulty] ? savedDifficulty : "classic";
let muted = storage.get("neonSnake.muted", "false") === "true";
let engine = new SnakeEngine();
let lastTimestamp = performance.now();
let frameSize = 900;
let countdownToken = 0;
let pointerStart = null;
let lastWarningKey = "";

class SoundSynth {
  constructor() {
    this.audioContext = null;
  }

  unlock() {
    if (muted) return;
    if (!this.audioContext) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) this.audioContext = new AudioContext();
    }
    if (this.audioContext?.state === "suspended") this.audioContext.resume();
  }

  tone(frequency, duration = 0.08, type = "sine", volume = 0.055, delay = 0) {
    if (muted) return;
    this.unlock();
    if (!this.audioContext) return;
    const start = this.audioContext.currentTime + delay;
    const oscillator = this.audioContext.createOscillator();
    const gain = this.audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain).connect(this.audioContext.destination);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  play(event) {
    if (muted) return;
    if (event === "eatRed") {
      this.tone(540, 0.08, "triangle");
      this.tone(740, 0.07, "triangle", 0.04, 0.055);
    } else if (event === "eatPurple") {
      this.tone(210, 0.18, "sawtooth", 0.04);
      this.tone(145, 0.2, "sawtooth", 0.025, 0.08);
    } else if (event === "eatGold") {
      [660, 880, 1100].forEach((note, index) =>
        this.tone(note, 0.14, "triangle", 0.045, index * 0.055),
      );
    } else if (event === "eatStar") {
      [520, 780, 1040, 1310].forEach((note, index) =>
        this.tone(note, 0.19, "sine", 0.045, index * 0.045),
      );
    } else if (event === "gameover") {
      [360, 280, 190].forEach((note, index) =>
        this.tone(note, 0.26, "square", 0.026, index * 0.12),
      );
    } else if (event === "win") {
      [523, 659, 784, 1046].forEach((note, index) =>
        this.tone(note, 0.28, "triangle", 0.05, index * 0.1),
      );
    } else if (event === "tick") {
      this.tone(820, 0.05, "square", 0.024);
    } else if (event === "go") {
      this.tone(1040, 0.11, "triangle", 0.05);
    }
  }
}

const sound = new SoundSynth();

function setDifficulty(difficulty) {
  if (!DIFFICULTIES[difficulty]) return;
  selectedDifficulty = difficulty;
  storage.set("neonSnake.difficulty", difficulty);
  difficultyValue.textContent = DIFFICULTIES[difficulty].label;
  $$(".difficulty-picker button").forEach((button) => {
    const selected = button.dataset.difficulty === difficulty;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  updateBest();
}

function bestKey() {
  return `neonSnake.best.${selectedDifficulty}`;
}

function getBest() {
  return Number(storage.get(bestKey(), "0")) || 0;
}

function updateBest() {
  bestValue.textContent = getBest();
}

function saveBest() {
  if (engine.score > getBest()) {
    storage.set(bestKey(), engine.score);
  }
  updateBest();
}

function setMuted(nextMuted) {
  muted = nextMuted;
  storage.set("neonSnake.muted", muted);
  soundIcon.textContent = muted ? "×" : "◖";
  soundLabel.textContent = muted ? "靜音" : "音效";
  soundButton.setAttribute("aria-label", muted ? "開啟音效" : "關閉音效");
}

function announce(text) {
  liveRegion.textContent = "";
  requestAnimationFrame(() => {
    liveRegion.textContent = text;
  });
}

function showMessage({ title, text, number = "", actions = [] }) {
  messageTitle.textContent = title;
  messageText.textContent = text;
  countdownValue.textContent = number;
  countdownValue.hidden = !number;
  messageActions.replaceChildren();
  for (const action of actions) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = action.label;
    button.className = action.primary ? "primary-button" : "secondary-button";
    button.addEventListener("click", action.onClick);
    messageActions.append(button);
  }
  messageActions.hidden = !actions.length;
  messagePanel.hidden = false;
}

function hideMessage() {
  messagePanel.hidden = true;
  messageActions.replaceChildren();
}

function startCountdown() {
  countdownToken += 1;
  const token = countdownToken;
  sound.unlock();
  engine = new SnakeEngine();
  engine.reset(selectedDifficulty);
  engine.state = "countdown";
  menuPanel.hidden = true;
  pauseChip.hidden = true;
  scoreValue.textContent = "0";
  updateBest();
  lastWarningKey = "";

  let count = 3;
  showMessage({
    title: "準備好了嗎？",
    text: "方向鍵控制移動",
    number: String(count),
  });
  sound.play("tick");

  const advanceCountdown = () => {
    if (token !== countdownToken) return;
    count -= 1;
    if (count > 0) {
      countdownValue.textContent = String(count);
      sound.play("tick");
      setTimeout(advanceCountdown, 720);
      return;
    }
    countdownValue.textContent = "GO";
    messageTitle.textContent = "開始！";
    messageText.textContent = "追逐霓虹，刷新紀錄";
    sound.play("go");
    setTimeout(() => {
      if (token !== countdownToken) return;
      hideMessage();
      engine.start();
      lastTimestamp = performance.now();
      canvas.focus({ preventScroll: true });
      announce("遊戲開始");
    }, 520);
  };
  setTimeout(advanceCountdown, 720);
}

function returnToMenu() {
  countdownToken += 1;
  engine = new SnakeEngine();
  engine.reset(selectedDifficulty);
  hideMessage();
  pauseChip.hidden = true;
  menuPanel.hidden = false;
  scoreValue.textContent = "0";
  invincibleHud.hidden = true;
  updateBest();
}

function togglePause(auto = false) {
  if (engine.state === "running") {
    engine.pause();
    pauseChip.hidden = false;
    showMessage({
      title: auto ? "已為你自動暫停" : "遊戲已暫停",
      text: auto ? "回到頁面後再繼續" : "所有倒數已凍結",
      actions: [
        { label: "繼續遊戲", primary: true, onClick: () => togglePause() },
        { label: "返回選單", onClick: returnToMenu },
      ],
    });
    announce("遊戲已暫停");
  } else if (engine.state === "paused") {
    engine.resume();
    hideMessage();
    pauseChip.hidden = true;
    lastTimestamp = performance.now();
    canvas.focus({ preventScroll: true });
    announce("繼續遊戲");
  }
}

function handleGameEnd(won = false, reason = "self") {
  saveBest();
  const reasonText = reason === "wall" ? "撞上霓虹邊界" : "碰到了自己的身體";
  showMessage({
    title: won ? "你征服了霓虹棋盤！" : "本局結束",
    text: won ? `最終分數 ${engine.score}` : `${reasonText} · 本局 ${engine.score} 分`,
    number: won ? "★" : String(engine.score),
    actions: [
      { label: "再玩一次", primary: true, onClick: startCountdown },
      { label: "返回難度選擇", onClick: returnToMenu },
    ],
  });
  announce(won ? `恭喜獲勝，最終分數 ${engine.score}` : `遊戲結束，本局 ${engine.score} 分`);
}

function handleEvents() {
  const events = engine.drainEvents();
  for (const event of events) {
    if (["eatRed", "eatPurple", "eatGold", "eatStar", "gameover", "win"].includes(event.type)) {
      sound.play(event.type);
    }
    if (event.type === "eatPurple") announce("吃到紫色蘋果，扣五分並縮短一格");
    if (event.type === "eatGold") announce("吃到金色蘋果，加二十五分並成長五格");
    if (event.type === "eatStar") announce("取得十秒無敵狀態");
    if (event.type === "gameover") handleGameEnd(false, event.reason);
    if (event.type === "win") handleGameEnd(true);
  }
}

function updateHud() {
  scoreValue.textContent = engine.score;
  difficultyValue.textContent = DIFFICULTIES[selectedDifficulty].label;
  if (engine.invincibleRemaining > 0 || engine.invincibleRecovery) {
    invincibleHud.hidden = false;
    invincibleValue.textContent =
      engine.invincibleRemaining > 0
        ? `${(engine.invincibleRemaining / 1000).toFixed(1)}s`
        : "安全脫離";
  } else {
    invincibleHud.hidden = true;
  }
}

function warningSound() {
  if (engine.state !== "running") return;
  const warnings = Object.values(engine.specials)
    .filter((item) => item && item.remaining <= 2000)
    .map((item) => `${item.type}:${Math.ceil(item.remaining / 1000)}`)
    .sort()
    .join("|");
  if (warnings && warnings !== lastWarningKey) sound.play("tick");
  lastWarningKey = warnings;
}

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const size = Math.max(1, Math.floor(rect.width));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.floor(size * dpr) || canvas.height !== Math.floor(size * dpr)) {
    canvas.width = Math.floor(size * dpr);
    canvas.height = Math.floor(size * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  frameSize = size;
}

function cellCenter(cell, cellSize) {
  return {
    x: (cell.x + 0.5) * cellSize,
    y: (cell.y + 0.5) * cellSize,
  };
}

function drawBoard(now) {
  const size = frameSize;
  const cell = size / GRID_SIZE;
  const bg = context.createRadialGradient(size * 0.5, size * 0.42, 0, size * 0.5, size * 0.5, size * 0.72);
  bg.addColorStop(0, "#0b1e17");
  bg.addColorStop(0.68, "#06120d");
  bg.addColorStop(1, "#030a07");
  context.fillStyle = bg;
  context.fillRect(0, 0, size, size);

  context.save();
  context.strokeStyle = "rgba(94, 255, 151, 0.055)";
  context.lineWidth = 1;
  context.beginPath();
  for (let i = 1; i < GRID_SIZE; i += 1) {
    const coordinate = Math.round(i * cell) + 0.5;
    context.moveTo(coordinate, 0);
    context.lineTo(coordinate, size);
    context.moveTo(0, coordinate);
    context.lineTo(size, coordinate);
  }
  context.stroke();

  const sweep = (now / 40) % size;
  const scan = context.createLinearGradient(0, sweep - 30, 0, sweep + 30);
  scan.addColorStop(0, "rgba(81,255,143,0)");
  scan.addColorStop(0.5, "rgba(81,255,143,0.035)");
  scan.addColorStop(1, "rgba(81,255,143,0)");
  context.fillStyle = scan;
  context.fillRect(0, sweep - 30, size, 60);
  context.restore();
}

function drawApple(item, color, now, duration = null) {
  if (!item) return;
  const cell = frameSize / GRID_SIZE;
  const { x, y } = cellCenter(item, cell);
  if (item.remaining && item.remaining <= 2000 && Math.floor(now / 120) % 2 === 0) {
    context.globalAlpha = 0.35;
  }
  context.save();
  context.translate(x, y + cell * 0.02);
  context.shadowColor = color;
  context.shadowBlur = cell * 0.48;

  const appleGradient = context.createRadialGradient(-cell * 0.16, -cell * 0.18, cell * 0.02, 0, 0, cell * 0.48);
  appleGradient.addColorStop(0, "#fff7");
  appleGradient.addColorStop(0.18, color);
  appleGradient.addColorStop(0.72, color);
  appleGradient.addColorStop(1, "#180b12");
  context.fillStyle = appleGradient;
  context.beginPath();
  context.ellipse(-cell * 0.15, cell * 0.05, cell * 0.31, cell * 0.36, -0.15, 0, Math.PI * 2);
  context.ellipse(cell * 0.15, cell * 0.05, cell * 0.31, cell * 0.36, 0.15, 0, Math.PI * 2);
  context.fill();

  context.shadowBlur = 0;
  context.strokeStyle = "#7d5738";
  context.lineWidth = Math.max(1.5, cell * 0.09);
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(0, -cell * 0.25);
  context.quadraticCurveTo(cell * 0.02, -cell * 0.47, cell * 0.13, -cell * 0.5);
  context.stroke();

  context.fillStyle = "#66ee91";
  context.beginPath();
  context.ellipse(cell * 0.22, -cell * 0.39, cell * 0.17, cell * 0.08, -0.45, 0, Math.PI * 2);
  context.fill();
  context.restore();

  if (duration) drawTimerRing(item, x, y, cell, duration);
  context.globalAlpha = 1;
}

function drawStar(item, now) {
  if (!item) return;
  const cell = frameSize / GRID_SIZE;
  const { x, y } = cellCenter(item, cell);
  const pulse = 1 + Math.sin(now / 140) * 0.06;
  if (item.remaining <= 2000 && Math.floor(now / 120) % 2 === 0) context.globalAlpha = 0.35;

  context.save();
  context.translate(x, y);
  context.rotate(now / 2200);
  context.scale(pulse, pulse);
  context.shadowColor = "#ffd74c";
  context.shadowBlur = cell * 0.75;
  const gradient = context.createRadialGradient(-cell * 0.12, -cell * 0.15, 0, 0, 0, cell * 0.5);
  gradient.addColorStop(0, "#fffbd1");
  gradient.addColorStop(0.24, "#ffe879");
  gradient.addColorStop(0.72, "#ffbd24");
  gradient.addColorStop(1, "#a95a00");
  context.fillStyle = gradient;
  context.beginPath();
  for (let point = 0; point < 10; point += 1) {
    const radius = point % 2 === 0 ? cell * 0.45 : cell * 0.2;
    const angle = -Math.PI / 2 + (point * Math.PI) / 5;
    const px = Math.cos(angle) * radius;
    const py = Math.sin(angle) * radius;
    if (point === 0) context.moveTo(px, py);
    else context.lineTo(px, py);
  }
  context.closePath();
  context.fill();
  context.restore();
  drawTimerRing(item, x, y, cell, item.duration);
  context.globalAlpha = 1;
}

function drawTimerRing(item, x, y, cell, duration) {
  const ratio = Math.max(0, item.remaining / duration);
  context.save();
  context.lineWidth = Math.max(1.5, cell * 0.07);
  context.lineCap = "round";
  context.strokeStyle = "rgba(255,255,255,0.12)";
  context.beginPath();
  context.arc(x, y, cell * 0.48, 0, Math.PI * 2);
  context.stroke();
  context.strokeStyle = item.type === "purple" ? "#d78aff" : "#ffe36d";
  context.shadowColor = context.strokeStyle;
  context.shadowBlur = cell * 0.24;
  context.beginPath();
  context.arc(x, y, cell * 0.48, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
  context.stroke();
  context.restore();
}

function splitSnakeIntoPaths() {
  const tailFirst = [...engine.snake].reverse();
  const groups = [];
  let group = [];
  for (const segment of tailFirst) {
    const previous = group.at(-1);
    if (previous && Math.abs(previous.x - segment.x) + Math.abs(previous.y - segment.y) !== 1) {
      groups.push(group);
      group = [];
    }
    group.push(segment);
  }
  if (group.length) groups.push(group);
  return groups;
}

function tracePipe(group, cell) {
  context.beginPath();
  const first = cellCenter(group[0], cell);
  context.moveTo(first.x, first.y);
  for (let index = 1; index < group.length; index += 1) {
    const current = cellCenter(group[index], cell);
    context.lineTo(current.x, current.y);
  }
}

function drawSnake(now) {
  const cell = frameSize / GRID_SIZE;
  const invincible = engine.isInvincible;
  const groups = splitSnakeIntoPaths();
  context.save();
  context.lineCap = "round";
  context.lineJoin = "round";

  for (const group of groups) {
    if (group.length < 2) continue;
    tracePipe(group, cell);
    context.strokeStyle = invincible ? "#6c4c08" : "#062a17";
    context.lineWidth = cell * 0.84;
    context.shadowColor = invincible ? "#ffd94e" : "#2cff7d";
    context.shadowBlur = invincible ? cell * 0.85 : cell * 0.36;
    context.stroke();

    tracePipe(group, cell);
    const base = context.createLinearGradient(0, 0, frameSize, frameSize);
    if (invincible) {
      base.addColorStop(0, "#fff5a1");
      base.addColorStop(0.38, "#ffcb31");
      base.addColorStop(1, "#9e6500");
    } else {
      base.addColorStop(0, "#9affba");
      base.addColorStop(0.42, "#2ce87b");
      base.addColorStop(1, "#078d48");
    }
    context.strokeStyle = base;
    context.lineWidth = cell * 0.68;
    context.shadowBlur = 0;
    context.stroke();

    tracePipe(group, cell);
    context.strokeStyle = invincible ? "rgba(255,255,228,0.48)" : "rgba(232,255,239,0.38)";
    context.lineWidth = cell * 0.15;
    context.stroke();
  }

  drawTail(cell, invincible);
  drawHead(cell, invincible, now);
  context.restore();
}

function drawTail(cell, invincible) {
  if (engine.snake.length < 2) return;
  const tail = engine.snake.at(-1);
  const beforeTail = engine.snake.at(-2);
  let dx = beforeTail.x - tail.x;
  let dy = beforeTail.y - tail.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) return;
  const center = cellCenter(tail, cell);
  const perpendicular = { x: -dy, y: dx };
  const tip = { x: center.x - dx * cell * 0.46, y: center.y - dy * cell * 0.46 };
  const base = { x: center.x + dx * cell * 0.34, y: center.y + dy * cell * 0.34 };
  context.save();
  context.fillStyle = invincible ? "#dca512" : "#16b85f";
  context.shadowColor = invincible ? "#ffd94e" : "#2cff7d";
  context.shadowBlur = cell * 0.35;
  context.beginPath();
  context.moveTo(tip.x, tip.y);
  context.quadraticCurveTo(
    center.x + perpendicular.x * cell * 0.2,
    center.y + perpendicular.y * cell * 0.2,
    base.x + perpendicular.x * cell * 0.29,
    base.y + perpendicular.y * cell * 0.29,
  );
  context.lineTo(base.x - perpendicular.x * cell * 0.29, base.y - perpendicular.y * cell * 0.29);
  context.quadraticCurveTo(
    center.x - perpendicular.x * cell * 0.2,
    center.y - perpendicular.y * cell * 0.2,
    tip.x,
    tip.y,
  );
  context.fill();
  context.restore();
}

function drawHead(cell, invincible, now) {
  const head = engine.snake[0];
  const { x, y } = cellCenter(head, cell);
  const angle = Math.atan2(engine.direction.y, engine.direction.x);
  const pulse = invincible ? 1 + Math.sin(now / 90) * 0.025 : 1;

  context.save();
  context.translate(x, y);
  context.rotate(angle);
  context.scale(pulse, pulse);
  context.shadowColor = invincible ? "#ffe86a" : "#39ff88";
  context.shadowBlur = invincible ? cell * 1.1 : cell * 0.45;
  const headGradient = context.createRadialGradient(-cell * 0.18, -cell * 0.22, 0, 0, 0, cell * 0.7);
  if (invincible) {
    headGradient.addColorStop(0, "#fffbd0");
    headGradient.addColorStop(0.28, "#ffdb48");
    headGradient.addColorStop(1, "#a66500");
  } else {
    headGradient.addColorStop(0, "#d5ffe2");
    headGradient.addColorStop(0.25, "#59f795");
    headGradient.addColorStop(1, "#068746");
  }
  context.fillStyle = headGradient;
  context.beginPath();
  context.ellipse(cell * 0.08, 0, cell * 0.59, cell * 0.47, 0, 0, Math.PI * 2);
  context.fill();

  for (const eyeY of [-0.23, 0.23]) {
    context.shadowBlur = 0;
    context.fillStyle = "#f4fff8";
    context.beginPath();
    context.ellipse(cell * 0.3, cell * eyeY, cell * 0.13, cell * 0.11, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#07110d";
    context.beginPath();
    context.arc(cell * 0.35, cell * eyeY, cell * 0.055, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#fff";
    context.beginPath();
    context.arc(cell * 0.37, cell * eyeY - cell * 0.018, cell * 0.016, 0, Math.PI * 2);
    context.fill();
  }

  context.strokeStyle = "rgba(2, 25, 13, 0.72)";
  context.lineWidth = Math.max(1, cell * 0.055);
  context.lineCap = "round";
  context.beginPath();
  context.arc(cell * 0.43, 0, cell * 0.16, Math.PI * 0.3, Math.PI * 0.7);
  context.stroke();
  context.restore();
}

function render(now) {
  resizeCanvas();
  context.clearRect(0, 0, frameSize, frameSize);
  drawBoard(now);
  drawApple(engine.redApple, "#ff4453", now);
  drawApple(engine.specials.purple, "#b64cff", now, engine.specials.purple?.duration);
  drawApple(engine.specials.gold, "#ffc83d", now, engine.specials.gold?.duration);
  drawStar(engine.specials.star, now);
  drawSnake(now);
}

function animationLoop(timestamp) {
  const elapsed = Math.min(250, timestamp - lastTimestamp);
  lastTimestamp = timestamp;
  engine.advance(elapsed);
  handleEvents();
  warningSound();
  updateHud();
  render(timestamp);
  requestAnimationFrame(animationLoop);
}

function directionFromKey(key) {
  return {
    ArrowUp: "up",
    ArrowDown: "down",
    ArrowLeft: "left",
    ArrowRight: "right",
  }[key];
}

window.addEventListener("keydown", (event) => {
  const direction = directionFromKey(event.key);
  if (direction) {
    event.preventDefault();
    if (engine.state === "running") engine.queueDirection(direction);
  }
  if (event.code === "Space") {
    event.preventDefault();
    togglePause();
  }
});

canvas.addEventListener("pointerdown", (event) => {
  pointerStart = { x: event.clientX, y: event.clientY };
  sound.unlock();
});

canvas.addEventListener("pointerup", (event) => {
  if (!pointerStart || engine.state !== "running") return;
  const dx = event.clientX - pointerStart.x;
  const dy = event.clientY - pointerStart.y;
  pointerStart = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
  engine.queueDirection(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
});

$$("[data-direction]").forEach((button) => {
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    sound.unlock();
    if (engine.state === "running") engine.queueDirection(button.dataset.direction);
  });
});

$$(".difficulty-picker button").forEach((button) => {
  button.addEventListener("click", () => setDifficulty(button.dataset.difficulty));
});

$("#startButton").addEventListener("click", startCountdown);
$("#mobilePause").addEventListener("click", () => togglePause());
soundButton.addEventListener("click", () => {
  setMuted(!muted);
  if (!muted) sound.play("eatRed");
});

$("#helpButton").addEventListener("click", () => helpDialog.showModal());
$("#closeHelp").addEventListener("click", () => helpDialog.close());
$("#gotItButton").addEventListener("click", () => helpDialog.close());
helpDialog.addEventListener("click", (event) => {
  const rect = helpDialog.getBoundingClientRect();
  const inside =
    event.clientX >= rect.left &&
    event.clientX <= rect.right &&
    event.clientY >= rect.top &&
    event.clientY <= rect.bottom;
  if (!inside) helpDialog.close();
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && engine.state === "running") togglePause(true);
});
window.addEventListener("blur", () => {
  if (engine.state === "running" && !helpDialog.open) togglePause(true);
});
window.addEventListener("resize", resizeCanvas);

setDifficulty(selectedDifficulty);
setMuted(muted);
updateBest();
requestAnimationFrame(animationLoop);
