// What the players see (way/eyes.mjs): asked of Foundry only when somebody wants to know, once for each of their tokens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playersSee } from "../../way/eyes.mjs";

/** A scene of tokens; `sees`: { name: [names] }, what each of them sees. */
function page(tokens, sees) {
  let made = 0, looking = null;
  const scene = { tokenVision: true, tokens: tokens.map(({ name, ...more }) => ({ name, parent: null, _source: { level: "l" }, hasPlayerOwner: false, hidden: false, sight: { enabled: true }, getVisibilityTestPoints: () => name, ...more })) };
  for (const t of scene.tokens) Object.assign(t, { parent: scene, object: { sourceId: t.name, _getVisionBlindedStates: () => ({}), _getVisionSourceData: () => ({}), detectionFilter: null } });
  globalThis.foundry = { utils: { Collection: Map } };
  globalThis.canvas = { scene, level: { id: "l" }, effects: { visionSources: "its own" }, visibility: { testVisibility: name => !!sees[looking]?.includes(name) } };
  globalThis.CONFIG = { Canvas: { visionSourceClass: class { blinded = {}; constructor({ sourceId }) { made++; looking = sourceId; } initialize() {} add() {} destroy() {} } } };
  return { scene, made: () => made, of: name => scene.tokens.find(t => t.name === name) };
}
const hero = (name, more) => ({ name, hasPlayerOwner: true, ...more });

test("nothing is worked out before the first question, one source for each player's token at it, none more after", () => {
  const p = page([hero("A"), hero("B"), { name: "Orc" }, { name: "Rat" }], { A: ["Orc"], B: ["Orc", "Rat"] }), see = playersSee(p.scene, "l"), [orc, rat] = ["Orc", "Rat"].map(p.of);
  assert.equal(p.made(), 0);
  // A sees the orc and not the rat: a step of the orc's gives the rat away, one of the rat's out of the orc does not.
  assert.deepEqual([see(orc, rat), see(rat, orc), p.made(), globalThis.canvas.effects.visionSources], [false, true, 2, "its own"]);
});
test("a hidden token of a player's is no eye; with none of theirs there, or without token vision, all is seen", () => {
  const p = page([hero("A", { hidden: true }), hero("B"), { name: "Orc" }, { name: "Rat" }], { A: ["Orc", "Rat"], B: ["Rat"] }), [orc, rat] = ["Orc", "Rat"].map(p.of);
  assert.deepEqual([playersSee(p.scene, "l")(rat, orc), playersSee(p.scene, "l")(orc, rat), p.made()], [false, true, 2]);
  assert.equal(playersSee({ ...p.scene, tokenVision: false }, "l")(rat, orc), true);
  p.of("B").hidden = true;
  assert.deepEqual([playersSee(p.scene, "l")(rat, orc), p.made()], [true, 2]);
});
