// "That move was wrong" (Alt+W): the module's messages in the shapes way/post.mjs's header gives become lines, a start is
// told by the module's own clock, and a report too long loses its oldest lines, not its last.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as report from "../report.mjs";
import * as clock from "../way/clock.mjs";

const HOUR = 3600000, NAMES = { a: "Marrith", b: "Caven" };
const on = {}, filed = [];
globalThis.canvas = { scene: { tokens: { get: id => NAMES[id] && { name: NAMES[id] } } }, tokens: { controlled: [] } };
globalThis.game = {
  time: { serverTime: HOUR - 500 },   // core's clock, half a second behind
  users: { get: id => ({ p: { name: "Pat" } })[id] },
  i18n: { localize: key => key, format: key => key },
  socket: { on: (channel, fn) => { on[channel] = fn; }, off: () => {}, emit: (_, ok) => ok({ serverTime: HOUR + performance.now() }) },
  pentaryn: { feedback: { submit: async entry => { filed.push(entry); return { ok: true }; } } },
};
await clock.start();

let file = null, moved = null;
report.install({ on: (_, fn) => { moved = fn; } }, { late: true, log: null, expose: x => { file = x.fileWrongMove; } });
const hear = msg => on["module.pentaryn-movement"](msg, "p");
const text = async () => { await file(); return filed.at(-1).text; };

test("a go, an end and an answer are a line each; the start by the module's clock", async () => {
  hear({ kind: "go", id: "o1", order: "o1", scene: "s", start: clock.now() + 300, speed: 6, heroes: [{ token: "a", way: [{ x: 100, y: 200 }, { x: 300, y: 200 }], times: [0, 500], ghost: false }], ask: ["b"], to: { x: 300, y: 200 }, how: "follow", boss: null, fight: false, own: false });
  hear({ kind: "end", heroes: [{ token: "a", walk: "o1", u: 250.4 }], clicked: "a", why: "shut" });
  hear({ kind: "answer", id: "o1", token: "b", why: "held" });
  hear({ kind: "line", trip: 40 });
  const lines = (await text()).split("\n").slice(1).map(l => l.replace(/^-[\d.]+s /, ""));
  assert.equal(lines.length, 3);
  const starts = Number(/starts (-?\d+) ms/.exec(lines[0])[1]);
  assert.ok(starts > 250 && starts <= 300, `starts ${starts} ms`);
  assert.equal(lines[0].replace(/starts -?\d+/, "starts N"), "Pat sends (follow, order o1, starts N ms): Marrith 100,200 > 300,200; asks Caven");
  assert.equal(lines[1], "Pat ends (shut): Marrith at 250 ms");
  assert.equal(lines[2], "Pat answers for Caven: held (order o1)");
});

const move = i => moved({ name: `Hero ${i}` }, { method: "dragging", origin: { x: i, y: 0 }, destination: { x: i, y: 100 } }, {}, { name: "Pat" });

test("too much for one report: the oldest lines go, and it says so", async () => {
  for (let i = 1; i <= 200; i++) move(i);
  const said = await text();
  assert.ok(said.length <= 3600, `${said.length} characters`);
  assert.match(said, /Hero 200 moved/);
  assert.doesNotMatch(said, /Hero 1 moved/);
  assert.match(said, /\(older lines left out\)/);
});

test("many tokens selected leave room for the last moves", async () => {
  canvas.tokens.controlled = Array.from({ length: 100 }, (_, i) => ({ document: { name: `Goblin number ${i}`, _source: { x: i, y: i } }, position: { x: i, y: i } }));
  const said = await text();
  assert.ok(said.length <= 3600, `${said.length} characters`);
  assert.match(said, /Goblin number 0 drawn/);
  assert.match(said, /Hero 200 moved/);
  canvas.tokens.controlled = [];
});

test("one line too long for the report is cut, not lost", async () => {
  hear({ kind: "end", heroes: Array.from({ length: 300 }, () => ({ token: "a", walk: "o1", u: 1 })) });
  const said = await text();
  assert.ok(said.length <= 3600, `${said.length} characters`);
  assert.match(said, /Pat ends: Marrith at 1 ms/);
});
