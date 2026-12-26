/** The new core's side of the table, without playing: what is converted and what is not, its record, and the judge's own answers on maps whose answer is known. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { verdict } from "./baseline.mjs";
import { CHANGED, CONVERTED, toCore, told } from "./convert.mjs";
import { engineOf } from "./engine.mjs";
import { seeded } from "./globals.mjs";
import { BUILDS } from "./key/builds.mjs";
import { CORE_CASES } from "./core-cases.mjs";
import { crossings, sharing, unseenBy } from "./judge-core.mjs";
import { Key } from "./key/answer.mjs";
import { keyFails } from "./key/rules.mjs";
import { surelyReaches } from "./reach.mjs";
import { COUNT, casesOf, jobsOf, kitOf, nameOf, scenarioFor } from "./tiers.mjs";
import { ifHere } from "./vault.mjs";

const OLD_STEPS = s => s.steps.filter(x => ["party", "api", "follow"].includes(x.do) || (x.do === "drag" && x.who.length > 1 && x.with?.length));

test("every old case is there for the new core, by its new rules; only what CHANGED names is expected otherwise; the old ones are as they were", () => {
  const old = casesOf(), core = casesOf("core"), before = JSON.stringify(Object.values(old).map(c => c.runs));
  for (const [id, c] of Object.entries(old)) {
    assert.equal(core[id].runs.length, c.runs.length, id);
    for (const [i, s] of core[id].runs.entries()) {
      assert.deepEqual([s.engine, OLD_STEPS(s), s.found], ["core", [], undefined], `${id}.${i + 1}`);
      assert.equal(s.steps.length, c.runs[i].steps.length, `${id}: a check may count the steps`);
      if (!CHANGED[id]) assert.deepEqual(s.expect, c.runs[i].expect, id);
    }
    if (!CHANGED[id]) assert.equal(core[id].check, c.check, id);
  }
  assert.ok(Object.keys(CHANGED).every(id => old[id] && CHANGED[id].rule && CHANGED[id].was && CHANGED[id].now));
  assert.ok(Object.values(old).every(c => c.runs.every(s => !s.engine)));
  assert.equal(JSON.stringify(Object.values(old).map(c => c.runs)), before);
});

test("CONVERTED.md says what is played (node convert.mjs writes it)", () => assert.equal(readFileSync(CONVERTED, "utf8"), told(casesOf())));

test("the core's tiers hold the old ones' names and its own; the old engine's hold none of the core's", () => {
  const names = (t, engine) => jobsOf(t, { engine }).map(nameOf);
  for (const t of Object.keys(COUNT).filter(t => t !== "category")) {
    const [old, core] = [names(t), names(t, "core")];
    assert.ok(old.every(n => core.includes(n)) && core.length > old.length && new Set(core).size === core.length);
    assert.ok(!old.some(n => n.startsWith("NOGM")));
  }
  for (const j of jobsOf("wide", { engine: "core" })) { const s = ifHere(() => scenarioFor(j)); if (!s) continue; assert.equal(s.engine, "core", nameOf(j)); if (!(j.case in CORE_CASES)) assert.deepEqual(OLD_STEPS(s), [], nameOf(j)); }
  assert.deepEqual([kitOf({ case: "V03", run: 0 }), kitOf({ case: "HEIGHT", run: 0, engine: "core" }).others], [undefined, ["wall-height"]]);
  assert.equal(toCore(toCore(scenarioFor({ case: "V03" }))).steps[0].how, "follow");
  assert.equal(engineOf(new URL("puppet", import.meta.url).pathname), "core");
});

test("what waits for the module is on no record", () => assert.equal(verdict({ covers: {}, cases: ["V01.1"], failing: {} }, "V01.1", { ok: false, waiting: ["new core"], fails: [] }), "waiting"));

test("in each other's circles: a fault where one of them had room, told only where there is none; in a fight whole squares", () => {
  const G = 100, names = ["Hero 1", "Hero 4"], at = (x, y = 0) => ({ x, y, size: 1 }), judged = (far, more = {}) => {
    const out = [];
    sharing({ names, start: { "Hero 1": at(900), "Hero 4": at(0) }, end: { "Hero 1": at(far), "Hero 4": at(0) }, G, hidden: new Set(), moved: n => n === "Hero 1", fail: r => out.push(`fail ${r}`), note: r => out.push(`note ${r}`), at: p => `${p.x}`, ...more });
    return out.join();
  };
  const cell = [[0, 0, 100, 0], [0, 100, 100, 100], [0, 0, 0, 100], [100, 0, 100, 100]];
  assert.deepEqual([judged(70), judged(66), judged(0), judged(30)], ["", "", "fail share", "fail share"]);
  assert.deepEqual([judged(0, { walls: cell }), judged(0, { able: () => false }), judged(0, { unseen: () => true })], ["note share", "note share", ""]);
  assert.deepEqual([judged(80, { fought: true }), judged(100, { fought: true })], ["fail share", ""]);
});

test("surelyReaches says yes only where the answer key finds a way, and says it wherever there is one of whole squares", () => {
  const counts = { yes: 0, no: 0 };
  for (const build of ["maze", "rooms", "pillars", "tunnel", "island", "spiral"]) for (let n = 1; n <= 6; n++) {
    const { grid, from, to } = BUILDS[build](seeded(n * 53), 16, 16), map = grid.table(100), mid = ([r, c]) => ({ x: (c + 0.5) * 100, y: (r + 0.5) * 100 }), at = grid.i(...to);
    const says = surelyReaches(map, { walls: map.walls, shut: map.walls.filter(w => w.door && w.ds !== 1).map(w => w._id), from: mid(from), to: mid(to) }), way = strict => Number.isFinite(new Key(grid, { strict }).walk(from)[at]);
    counts[says ? "yes" : "no"]++;
    if (says) assert.ok(way(false), `${build} ${n}: yes, and no way:\n${grid.art().join("\n")}`);
    else assert.ok(!way(true), `${build} ${n}: no, and there is one:\n${grid.art().join("\n")}`);
  }
  assert.ok(counts.yes > 10 && counts.no > 0, JSON.stringify(counts));
  // A thin wall right across: a place close behind it is not reached by standing close before it.
  const map = { width: 1000, height: 1000, grid: 100 }, from = { x: 550, y: 250 }, ask = y => surelyReaches(map, { walls: [{ _id: "w", move: 20, c: [0, 500, 1000, 500] }], shut: [], from, to: { x: 550, y } });
  assert.deepEqual([ask(490), ask(510)], [true, false]);
});

test("the key by the new rules: up to a shut door and no further, no \"No route\"; a Large through a way one square wide", () => {
  const G = 100, play = (art, size, to, end, says = [], engine = "core") => {
    const start = { "Hero 1": { x: 0, y: 0, size } }, at = ([r, c]) => ({ x: c * G, y: r * G }), scenario = { engine, map: { art }, world: { add: [{ name: "Hero 1" }] }, steps: [{ who: "a", do: "go", how: "here", to }] };
    return keyFails(scenario, { grid: G, walls: [] }, { start, end: { "Hero 1": at(end) }, moves: [], orders: [{ who: "a", at: 0, members: ["Hero 1"], to: at(to) }], told: () => says.join() }).map(f => f.rule);
  };
  const LANE = ["               ", " . . . .+. . . ", "               "];
  assert.deepEqual(play(LANE, 1, [0, 6], [0, 3]), []);
  assert.deepEqual(play(LANE, 1, [0, 6], [0, 0]), ["key-door"], "he stayed where he was");
  assert.deepEqual(play(LANE, 1, [0, 6], [0, 3], ["No route there"]), ["key-door"]);
  assert.ok(play(LANE, 1, [0, 6], [0, 6]).includes("key-refuse"), "through the shut door");
  const neck = ["             ", " . . # # . . ", "             ", " . . . . . . ", "             ", " . . # # . . ", "             "];
  assert.deepEqual(play(neck, 2, [0, 4], [0, 4]), []);
  assert.ok(!play(neck, 2, [1, 4], [0.5, 4]).includes("key-grid"), "off the grid is no fault: heroes rest loosely");
  assert.ok(play(neck, 2, [0, 4], [0, 4], [], "old").includes("key-refuse"), "the old engine's Large had no business there");
  // Beyond rock, and no spot near it: he stays, and is told in the design's words.
  const cut = ["                     ", " . . # # # # # # . . ", "                     "], none = says => play(cut, 1, [0, 9], [0, 0], says);
  assert.deepEqual([none(["No route there."]), none(["Hero 1 stays"]), none([])], [[], ["key-none"], ["key-none"]]);
});

test("through a wall in one step as a page's line comes back: he is put where he is by now; walked through it, or long after, is through it", () => {
  const judged = (crossing, presence = [{ key: "a", at: 1000, on: true }]) => {
    const out = [], s = { key: "a", client: {}, seen: [{ moves: [], crossings: [{ at: 1200, name: "Hero 1", wall: "w", door: false, shutFor: null, ...crossing }] }] };
    crossings({ run: { presence, steps: [] }, seats: [s], fail: r => out.push(`fail ${r}`), note: r => out.push(`note ${r}`), hop: 20, online: () => true, doorName: x => x });
    return out.join();
  };
  assert.deepEqual([judged({ leap: true }), judged({}), judged({ leap: true, at: 1900 }), judged({ leap: true }, []), judged({ leap: true }, [{ key: "b", at: 1000, on: true }])], ["note snap", "fail wall", "fail wall", "fail wall", "fail wall"]);
});

test("back over a one-way wall in one step to where a stop heard late has him: he is put there, however short the step; on through a wall to that place, or back to another, is through it", () => {
  const judged = (xs, { to = 1139, stop = true, heard = 86, ...crossing } = {}) => {
    const out = [], at = 17 * (xs.length - 1), r = { moves: [{ name: "Hero 1", at: heard, stop, to: { x: to - 50, y: -50 }, route: [{ x: 253, y: 0 }, { x: to, y: 0 }] }], tracks: new Map([["Hero 1", xs.map((x, i) => [17 * i, x, 0])]]), crossings: [{ at, name: "Hero 1", wall: "w", door: false, shutFor: null, ...crossing }] };
    crossings({ run: { presence: [], steps: [] }, seats: [{ key: "a", client: {}, seen: [r] }], fail: r => out.push(`fail ${r}`), note: r => out.push(`note ${r}`), hop: 20, online: () => true, doorName: x => x });
    return out.join();
  };
  const past = [1115, 1125, 1135, 1145, 1155, 1139];
  assert.equal(judged(past), "note snap");
  assert.deepEqual([judged([1089, 1099, 1109, 1119, 1129, 1139]), judged(past, { to: 1130 }), judged(past, { stop: false }), judged(past, { heard: 2000 }), judged(past, { route: true })], Array(5).fill("fail wall"));
});

test("somebody the giver did not see as he gave the order: they may rest on each other", () => {
  const order = { members: ["Hero 1"], sees: ["Hero 1", "Ogre"] };
  assert.deepEqual([unseenBy([order], "Hero 1", "Lurker"), unseenBy([order], "Lurker", "Hero 1"), unseenBy([order], "Hero 1", "Ogre"), unseenBy([{ ...order, members: ["Hero 1", "Lurker"] }], "Hero 1", "Lurker"), unseenBy([], "Hero 1", "Lurker")], [true, true, false, false, false]);
});
