import test from "node:test";
import assert from "node:assert/strict";
import { SnakeEngine } from "../game-engine.js";

function runningEngine(random = () => 0.99) {
  const engine = new SnakeEngine({ random });
  engine.reset("classic");
  engine.start();
  engine.drainEvents();
  return engine;
}

test("starts with a five-cell snake in the center", () => {
  const engine = runningEngine();
  assert.equal(engine.snake.length, 5);
  assert.deepEqual(engine.direction, { x: 1, y: 0 });
  assert.equal(engine.redApple !== null, true);
});

test("red apple adds five points and schedules one growth cell", () => {
  const engine = runningEngine();
  const head = engine.snake[0];
  engine.redApple = { x: head.x + 1, y: head.y };
  engine.step();
  assert.equal(engine.score, 5);
  assert.equal(engine.growthPending, 1);
  const lengthBeforeGrowth = engine.snake.length;
  engine.step();
  assert.equal(engine.snake.length, lengthBeforeGrowth + 1);
});

test("purple apple never makes score negative or snake shorter than three", () => {
  const engine = runningEngine();
  engine.score = 3;
  engine.snake = engine.snake.slice(0, 3);
  const head = engine.snake[0];
  engine.specials.purple = {
    x: head.x + 1,
    y: head.y,
    type: "purple",
    duration: 10_000,
    remaining: 10_000,
  };
  engine.step();
  assert.equal(engine.score, 0);
  assert.equal(engine.snake.length, 3);
});

test("gold apple adds 25 points and grows across five later moves", () => {
  const engine = runningEngine();
  const head = engine.snake[0];
  engine.specials.gold = {
    x: head.x + 1,
    y: head.y,
    type: "gold",
    duration: 5_000,
    remaining: 5_000,
  };
  engine.step();
  assert.equal(engine.score, 25);
  assert.equal(engine.growthPending, 5);
  const length = engine.snake.length;
  for (let index = 0; index < 5; index += 1) engine.step();
  assert.equal(engine.snake.length, length + 5);
  assert.equal(engine.growthPending, 0);
});

test("star refreshes invincibility to ten seconds and enables wall wrapping", () => {
  const engine = runningEngine();
  engine.invincibleRemaining = 2_000;
  engine.specials.star = {
    x: engine.snake[0].x + 1,
    y: engine.snake[0].y,
    type: "star",
    duration: 5_000,
    remaining: 5_000,
  };
  engine.step();
  assert.equal(engine.invincibleRemaining, 10_000);
  engine.snake[0] = { x: 29, y: 8 };
  engine.direction = { x: 1, y: 0 };
  engine.directionQueue = [];
  engine.step();
  assert.deepEqual(engine.snake[0], { x: 0, y: 8 });
  assert.equal(engine.state, "running");
});

test("normal play ends at the wall", () => {
  const engine = runningEngine();
  engine.snake[0] = { x: 29, y: 8 };
  engine.direction = { x: 1, y: 0 };
  engine.step();
  assert.equal(engine.state, "gameover");
  assert.equal(engine.drainEvents().some((event) => event.type === "gameover" && event.reason === "wall"), true);
});

test("direction queue rejects direct reversal and keeps at most two turns", () => {
  const engine = runningEngine();
  assert.equal(engine.queueDirection("left"), false);
  assert.equal(engine.queueDirection("up"), true);
  assert.equal(engine.queueDirection("left"), true);
  assert.equal(engine.queueDirection("down"), false);
  assert.equal(engine.directionQueue.length, 2);
});

test("special item timers stop changing while paused", () => {
  const engine = runningEngine();
  engine.spawnSpecial("purple");
  const before = engine.specials.purple.remaining;
  engine.pause();
  engine.advance(5_000);
  assert.equal(engine.specials.purple.remaining, before);
});

test("independent special rolls can spawn all three items", () => {
  const engine = runningEngine(() => 0);
  engine.rollSpecialItems();
  assert.ok(engine.specials.purple);
  assert.ok(engine.specials.gold);
  assert.ok(engine.specials.star);
});

test("special items are placed at least four cells from the head", () => {
  const engine = runningEngine(() => 0);
  engine.spawnSpecial("gold");
  const item = engine.specials.gold;
  const head = engine.snake[0];
  const distance = Math.abs(item.x - head.x) + Math.abs(item.y - head.y);
  assert.ok(distance >= 4);
});
