// One walk in Foundry (way/walk.mjs) over the thinnest page that will do: who writes it, and what a page learns as its line is back.
import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import * as ends from "../../way/ends.mjs";
import { install, relink, take, uninstall, walkOf, writerOf } from "../../way/walk.mjs";

const hooks = {}, said = [];
afterEach(() => { ends.uninstall(); uninstall(); });

/** Two GMs, of whom `gm` is active first, and a player `a` who owns the hero and is not there. */
function page() {
  const user = (id, isGM, active) => ({ id, isGM, active, character: null, isSelf: id === "gm" }), all = [user("gm", true, true), user("gm2", true, true), user("a", false, false)];
  const users = Object.assign(new Map(all.map(u => [u.id, u])), { [Symbol.iterator]: () => all[Symbol.iterator]() });
  Object.defineProperty(users, "activeGM", { get: () => all.find(u => u.isGM && u.active) ?? null });
  const token = { id: "t", _source: { x: 0, y: 0 }, testUserPermission: u => u.isGM || u.id === "a", constructor: { MOVEMENT_FIELDS: ["x", "y", "elevation"] }, movement: { state: "completed" }, updateSource(d) { const changed = Object.fromEntries(Object.entries(d).filter(([k, v]) => v !== undefined && v !== this._source[k])); Object.assign(this._source, changed); return changed; } };
  const scene = { id: "s", grid: { size: 100 }, tokens: new Map([["t", token]]), walls: new Map() };
  token.parent = scene;
  globalThis.game = { users, user: users.get("gm"), scenes: Object.assign(new Map([["s", scene]]), { active: scene }), time: { serverTime: 1000 } };
  globalThis.document = { hidden: false, removeEventListener() {} };
  globalThis.canvas = { scene };
  const reg = { on: (name, fn) => { hooks[name] = fn; }, once() {} }, ctx = { log: { warn: text => said.push(text), error: assert.fail }, exposed: {}, expose() {} };
  install(reg, ctx);
  ends.install(reg, ctx);
  return { user: id => users.get(id), token };
}
const walk = more => ({ id: "w", order: "w", by: "a", boss: null, scene: "s", token: "t", start: 1000, way: [{ x: 0, y: 0 }, { x: 600, y: 0 }], times: [0, 1000], speed: 6, ...more });

test("the page that writes a walk stays, though the hero's player logs in; with it gone whoever answers for him does, also when it is back", () => {
  const { user, token } = page();
  assert.ok(take(walk()));
  const w = walkOf(token), who = () => writerOf(w)?.id, goes = (id, on = false) => { user(id).active = on; hooks.userConnected(user(id), on); };
  assert.equal(who(), "gm");
  goes("a", true);
  assert.equal(who(), "gm");
  // (He walks no more, so nothing is sent.)
  globalThis.game.time.serverTime = 3000;
  goes("gm");
  assert.equal(who(), "a");
  goes("gm", true);
  assert.equal(who(), "a");
  goes("a");
  goes("gm");
  assert.equal(who(), "gm2");
  token.parent.tokens.delete("t");
  assert.equal(writerOf(w), null);
});

test("the line is back: the tokens are put right as they come in, and what is written before the walls are in stays; without core's own handler to borrow the rest goes on", async () => {
  const { token } = page(), Token = class {}, Wall = class {};
  let walls;
  globalThis.CONFIG = { Token: { documentClass: Token }, Wall: { documentClass: Wall }, DatabaseBackend: { _activateSocketListeners() {}, get: async Doc => (Doc === Token ? [{ id: "t", _source: { x: 300, y: 0, elevation: 10, _movementHistory: "20 ft" } }] : new Promise(ok => { walls = ok; })) } };
  const done = relink();
  await new Promise(ok => { setTimeout(ok); });
  assert.deepEqual(token._source, { x: 300, y: 0, elevation: 10, _movementHistory: "20 ft" });
  token._source.x = 500;
  walls([]);
  assert.deepEqual([await done, token._source.x, said.length], [[], 500, 1]);
});
