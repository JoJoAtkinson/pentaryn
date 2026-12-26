// Which one page writes a token, whichever page asks (way/post.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { answererOf, playersOf } from "../../way/post.mjs";

const user = (id, more = {}) => ({ id, active: true, isGM: false, character: null, ...more }), hero = owners => ({ actorId: "hero", testUserPermission: u => owners.includes(u.id) });
const at = (users, f) => { const { game } = globalThis; globalThis.game = { users: Object.assign([...users], { activeGM: users.find(u => u.isGM && u.active) ?? null }) }; try { return f(); } finally { globalThis.game = game; } };

test("a token two players own is written by the one whose hero it is, else by the first by id, on every page the same; with none of them there by the GM's", () => {
  const a = user("a"), b = user("b", { character: { id: "hero" } }), c = user("c"), gm = user("gm", { isGM: true }), who = (users, owners) => at(users, () => answererOf(hero(owners))?.id);
  assert.deepEqual([who([c, a, b, gm], "abc"), who([b, a, c, gm], "abc"), who([c, a, gm], "ac"), who([a, c, gm], "ac"), who([gm, a], "b"), who([a], "b")], ["b", "b", "a", "a", "gm", undefined]);
  assert.deepEqual(at([gm, c, { ...a, active: false }], () => playersOf(hero("ac")).map(u => u.id)), ["c"]);
});
