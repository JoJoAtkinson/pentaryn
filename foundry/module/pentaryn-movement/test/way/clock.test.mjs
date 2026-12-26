// The clock (way/clock.mjs): the server's time by the quickest answer, whatever this page counts from.
import { test } from "node:test";
import assert from "node:assert/strict";
import { again, now, start, stop, trip } from "../../way/clock.mjs";

test("server time by the question whose answer had least on its way; core's own until the first is in", async () => {
  const lines = [[40, 40], [5, 5], [300, 20], [60, 200], [50, 50]], SERVER = 7e12, real = globalThis.performance, away = 1234;
  let t = 0;
  Object.defineProperty(globalThis, "performance", { configurable: true, value: { now: () => t } });
  globalThis.game = { time: { serverTime: 42 }, socket: { emit: (_kind, answer) => { const [there, back] = lines.shift(); t += there; const server = SERVER + away + t; t += back; answer({ serverTime: server }); } } };
  try {
    assert.equal(now(), 42);
    let told = 0;
    await start(() => told++);
    assert.deepEqual([now() - (SERVER + away + t), trip(), told], [0, 10, 1]);
  } finally { stop(); Object.defineProperty(globalThis, "performance", { configurable: true, value: real }); }
});

test("the machine slept and this page's count stood still: the first answer after it counts, however good the older ones; a slow answer alone changes nothing", async () => {
  const real = globalThis.performance;
  let t = 0, slept = 0, way = 5, told = 0;
  Object.defineProperty(globalThis, "performance", { configurable: true, value: { now: () => t } });
  globalThis.game = { time: { serverTime: 42 }, socket: { emit: (_kind, answer) => { t += way; const serverTime = 7e12 + slept + t; t += way; answer({ serverTime }); } } };
  const off = () => now() - (7e12 + slept + t);
  try {
    await start(() => told++);
    globalThis.game.socket.emit = (_kind, answer) => { t += 200; const serverTime = 7e12 + slept + t; t += 20; answer({ serverTime }); };
    await again();
    assert.deepEqual([off(), told], [0, 2]);
    globalThis.game.socket.emit = (_kind, answer) => { t += 60; const serverTime = 7e12 + slept + t; t += 60; answer({ serverTime }); };
    slept = 600000;
    assert.equal(off(), -600000);
    await again();
    assert.deepEqual([off(), trip()], [0, 120]);
  } finally { stop(); Object.defineProperty(globalThis, "performance", { configurable: true, value: real }); }
});
