export const GRID_SIZE = 30;

export const DIFFICULTIES = {
  casual: { label: "休閒", speed: 220 },
  classic: { label: "經典", speed: 140 },
  thrill: { label: "刺激", speed: 85 },
};

export const ITEM_CONFIG = {
  purple: { duration: 10_000, chance: 0.3 },
  gold: { duration: 5_000, chance: 0.1 },
  star: { duration: 5_000, chance: 0.1 },
};

const DIRECTIONS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const sameCell = (a, b) => a && b && a.x === b.x && a.y === b.y;
const keyFor = (cell) => `${cell.x},${cell.y}`;
const opposite = (a, b) => a.x + b.x === 0 && a.y + b.y === 0;

export class SnakeEngine {
  constructor({ random = Math.random, gridSize = GRID_SIZE } = {}) {
    this.random = random;
    this.gridSize = gridSize;
    this.events = [];
    this.reset("classic");
  }

  reset(difficulty = "classic") {
    const center = Math.floor(this.gridSize / 2);
    this.difficulty = DIFFICULTIES[difficulty] ? difficulty : "classic";
    this.state = "menu";
    this.score = 0;
    this.snake = Array.from({ length: 5 }, (_, index) => ({
      x: center - index,
      y: center,
    }));
    this.direction = { ...DIRECTIONS.right };
    this.directionQueue = [];
    this.growthPending = 0;
    this.moveAccumulator = 0;
    this.invincibleRemaining = 0;
    this.invincibleRecovery = false;
    this.specials = { purple: null, gold: null, star: null };
    this.redApple = null;
    this.events.length = 0;
    this.spawnRedApple();
    return this;
  }

  start() {
    if (this.state === "menu" || this.state === "countdown") {
      this.state = "running";
      this.moveAccumulator = 0;
      this.emit("start");
    }
  }

  pause() {
    if (this.state === "running") {
      this.state = "paused";
      this.emit("pause");
      return true;
    }
    return false;
  }

  resume() {
    if (this.state === "paused") {
      this.state = "running";
      this.moveAccumulator = 0;
      this.emit("resume");
      return true;
    }
    return false;
  }

  get speed() {
    return DIFFICULTIES[this.difficulty].speed;
  }

  get isInvincible() {
    return this.invincibleRemaining > 0 || this.invincibleRecovery;
  }

  queueDirection(directionName) {
    const next = DIRECTIONS[directionName];
    if (!next || this.directionQueue.length >= 2) return false;
    const previous = this.directionQueue.at(-1) ?? this.direction;
    if (opposite(previous, next) || sameCell(previous, next)) return false;
    this.directionQueue.push({ ...next });
    return true;
  }

  advance(elapsedMs) {
    if (this.state !== "running" || elapsedMs <= 0) return;
    this.updateTimers(elapsedMs);
    if (this.state !== "running") return;

    this.moveAccumulator += elapsedMs;
    while (this.moveAccumulator >= this.speed && this.state === "running") {
      this.moveAccumulator -= this.speed;
      this.step();
    }
  }

  updateTimers(elapsedMs) {
    for (const type of Object.keys(this.specials)) {
      const item = this.specials[type];
      if (!item) continue;
      item.remaining -= elapsedMs;
      if (item.remaining <= 0) {
        this.specials[type] = null;
        this.emit("itemExpired", { item: type });
      }
    }

    if (this.invincibleRemaining > 0) {
      this.invincibleRemaining = Math.max(0, this.invincibleRemaining - elapsedMs);
      if (this.invincibleRemaining === 0) {
        this.invincibleRecovery = this.hasSelfOverlap();
        this.emit("invincibilityEnded", { recovery: this.invincibleRecovery });
      }
    }
  }

  step() {
    if (this.directionQueue.length) {
      this.direction = this.directionQueue.shift();
    }

    const head = this.snake[0];
    let next = {
      x: head.x + this.direction.x,
      y: head.y + this.direction.y,
    };

    if (this.isInvincible) {
      next = {
        x: (next.x + this.gridSize) % this.gridSize,
        y: (next.y + this.gridSize) % this.gridSize,
      };
    } else if (
      next.x < 0 ||
      next.y < 0 ||
      next.x >= this.gridSize ||
      next.y >= this.gridSize
    ) {
      this.finish("wall");
      return;
    }

    const bodyToCheck = this.growthPending > 0 ? this.snake : this.snake.slice(0, -1);
    if (!this.isInvincible && bodyToCheck.some((cell) => sameCell(cell, next))) {
      this.finish("self");
      return;
    }

    this.snake.unshift(next);
    if (this.growthPending > 0) {
      this.growthPending -= 1;
    } else {
      this.snake.pop();
    }

    if (sameCell(next, this.redApple)) {
      this.score += 5;
      this.growthPending += 1;
      this.emit("eatRed");
      this.redApple = null;
      this.rollSpecialItems();
      this.spawnRedApple();
    }

    for (const type of Object.keys(this.specials)) {
      const item = this.specials[type];
      if (item && sameCell(next, item)) {
        this.consumeSpecial(type);
      }
    }

    if (this.invincibleRecovery && !this.hasSelfOverlap()) {
      this.invincibleRecovery = false;
      this.emit("recoveryComplete");
    }

    if (this.uniqueSnakeLength() >= this.gridSize * this.gridSize) {
      this.state = "won";
      this.emit("win");
    }
  }

  consumeSpecial(type) {
    this.specials[type] = null;

    if (type === "purple") {
      this.score = Math.max(0, this.score - 5);
      if (this.snake.length > 3) this.snake.pop();
      this.emit("eatPurple");
    }

    if (type === "gold") {
      this.score += 25;
      this.growthPending += 5;
      this.emit("eatGold");
    }

    if (type === "star") {
      this.invincibleRemaining = 10_000;
      this.invincibleRecovery = false;
      this.emit("eatStar");
    }
  }

  rollSpecialItems() {
    for (const type of Object.keys(ITEM_CONFIG)) {
      if (!this.specials[type] && this.random() < ITEM_CONFIG[type].chance) {
        this.spawnSpecial(type);
      }
    }
  }

  spawnSpecial(type) {
    const cell = this.findEmptyCell(4);
    if (!cell) return false;
    this.specials[type] = {
      ...cell,
      type,
      duration: ITEM_CONFIG[type].duration,
      remaining: ITEM_CONFIG[type].duration,
    };
    this.emit("itemSpawned", { item: type });
    return true;
  }

  spawnRedApple() {
    let cell = this.findEmptyCell(0);
    if (!cell) {
      this.specials = { purple: null, gold: null, star: null };
      cell = this.findEmptyCell(0);
    }
    if (!cell) {
      if (this.uniqueSnakeLength() >= this.gridSize * this.gridSize) {
        this.state = "won";
        this.emit("win");
      }
      return false;
    }
    this.redApple = cell;
    return true;
  }

  findEmptyCell(minHeadDistance = 0) {
    const occupied = new Set(this.snake.map(keyFor));
    if (this.redApple) occupied.add(keyFor(this.redApple));
    for (const item of Object.values(this.specials)) {
      if (item) occupied.add(keyFor(item));
    }

    const head = this.snake[0];
    const available = [];
    for (let y = 0; y < this.gridSize; y += 1) {
      for (let x = 0; x < this.gridSize; x += 1) {
        if (occupied.has(`${x},${y}`)) continue;
        const distance = Math.abs(head.x - x) + Math.abs(head.y - y);
        if (distance >= minHeadDistance) available.push({ x, y });
      }
    }
    if (!available.length) return null;
    return available[Math.floor(this.random() * available.length)];
  }

  hasSelfOverlap() {
    return this.uniqueSnakeLength() !== this.snake.length;
  }

  uniqueSnakeLength() {
    return new Set(this.snake.map(keyFor)).size;
  }

  finish(reason) {
    this.state = "gameover";
    this.emit("gameover", { reason });
  }

  emit(type, payload = {}) {
    this.events.push({ type, ...payload });
  }

  drainEvents() {
    return this.events.splice(0);
  }
}
