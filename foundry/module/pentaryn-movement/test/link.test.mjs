/** Who follows whom (way/link.mjs), and the button that says so. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildApiFor } from "../api.mjs";
import { alone, follow, followersOf, install, leaderOf, onTop, uninstall } from "../way/link.mjs";

const M = "pentaryn-movement", scene = { tokens: null };
const token = (id, { actor = id.toUpperCase(), link = false, walk = "30", origin = null, leader, ...more } = {}) => ({
  id, name: id, actorId: actor, actorLink: link, parent: scene, isOwner: true, hidden: false, _source: { level: null },
  flags: leader === undefined ? {} : { [M]: { leader } },
  actor: { uuid: link ? `Actor.${actor}` : `Scene.s.Token.${id}.Actor.${actor}`, flags: { dnd5e: origin ? { summon: { origin } } : {} }, _source: { system: { attributes: { movement: { speeds: { walk } } } } } }, ...more
});
const place = (...docs) => { scene.tokens = Object.assign(new Map(docs.map(d => [d.id, d])), { [Symbol.iterator]: () => docs[Symbol.iterator]() }); return docs; };
const ids = list => list.map(d => d.id);

test("a summon that walks follows its summoner, a spell put there does not, a told one whom it was told, a chain comes whole", () => {
  const spell = "Actor.HERO.Item.x.Activity.y";
  const [hero, wolf] = place(token("hero", { link: true }), token("wolf", { origin: spell }), token("blade", { origin: spell, walk: "0" }), token("cat", { leader: "wolf" }), token("dog"), token("free", { origin: spell, leader: "" }));
  assert.deepEqual([...scene.tokens].map(t => leaderOf(t)?.id ?? null), [null, "hero", null, "wolf", null, null]);
  assert.deepEqual(ids(followersOf(hero)), ["wolf", "cat"]);
  wolf.hidden = true;
  assert.deepEqual(ids(followersOf(hero)), ["cat"]);
});

test("a leader who has just left the map (a portal) still has his followers", () => {
  const hero = token("hero", { link: true });
  place(token("wolf", { origin: "Actor.HERO.Item.x" }), token("cat", { leader: "HERO" }), token("dog"));
  assert.deepEqual(ids(followersOf(hero)), ["wolf", "cat"]);
  assert.equal(leaderOf([...scene.tokens][0]), null);
});

test("a leader on another floor: who followed him from the old one is still known, and who is moved there alone goes on following", async () => {
  const [hero, wolf] = place(token("hero", { link: true, _source: { level: "B" } }), token("wolf", { origin: "Actor.HERO.Item.x", _source: { level: "A" } })), wrote = [];
  assert.deepEqual([ids(followersOf(hero)), ids(followersOf(hero, { level: "A" }))], [[], ["wolf"]]);
  scene.updateEmbeddedDocuments = async (_type, list) => { wrote.push(...list); };
  globalThis.game = { combats: [], i18n: { localize: k => k, format: k => k } };
  globalThis.ui = { notifications: { info() {} } };
  try {
    alone(wolf);
    assert.deepEqual(wrote, []);
    hero._source.level = "A";
    assert.deepEqual(ids([hero].flatMap(followersOf)), ["wolf"]);
    alone(wolf);
    assert.deepEqual(wrote, [{ _id: "wolf", [`flags.${M}.leader`]: "" }]);
    await new Promise(ok => { setTimeout(ok); });
  } finally { delete globalThis.game; delete globalThis.ui; }
});

test("who can have no leader is answered without reading the scene's tokens", () => {
  let reads = 0;
  place(token("hero", { link: true }), token("cat", { leader: "" }), token("blade", { origin: "Actor.HERO.Item.x", walk: "0" }));
  const list = [...scene.tokens];
  scene.tokens = { [Symbol.iterator]: () => { reads++; return list[Symbol.iterator](); } };
  assert.deepEqual(list.map(t => leaderOf(t)), [null, null, null]);
  assert.equal(reads, 0);
});

test("nobody is told to follow who leads the leader", async () => {
  const [hero, cat] = place(token("hero", { link: true }), token("cat", { leader: "HERO" })), wrote = [];
  scene.updateEmbeddedDocuments = async (_type, list) => { wrote.push(...list); };
  assert.deepEqual(await follow([hero], cat), []);
  assert.deepEqual(ids(await follow([cat], hero)), ["cat"]);
  assert.deepEqual(wrote, [{ _id: "cat", [`flags.${M}.leader`]: "HERO" }]);
  await follow([cat], null);
  assert.equal(wrote[1][`flags.${M}.leader`], "");
});

test("one is on another where his circle is in the other's, by a hair, and never on another floor", () => {
  const at = (x, level = null) => ({ parent: { grid: { size: 100 } }, getCenterPoint: () => ({ x: 50, y: 50 }), _source: { x, y: 0, width: 1, level } });
  globalThis.game = { settings: { get: (_module, key) => (key === "restCircle" ? 70 : undefined) } };
  try { assert.deepEqual([onTop(at(0), at(64)), onTop(at(0), at(66)), onTop(at(0), at(0, "B")), onTop(at(0), at(300), { x: 0, y: 0 }, { x: 20, y: 0 })], [true, false, false, true]); }
  finally { delete globalThis.game; }
});

test("the button on a token's controls: Follow me on a pet, Stop following on who follows, none on one's hero alone", async () => {
  class El {}
  globalThis.HTMLElement = El;
  globalThis.ui = { notifications: { info() {} } };
  const hooks = {}, brought = [], [hero, cat] = place(token("hero", { link: true }), token("cat"));
  scene.id = "s";
  scene.updateEmbeddedDocuments = async (_type, list) => { for (const { _id, ...flag } of list) scene.tokens.get(_id).flags = { [M]: { leader: Object.values(flag)[0] } }; };
  globalThis.game = { user: { id: "u", character: { id: "HERO" } }, i18n: { localize: k => k, format: k => k }, combats: [] };
  globalThis.canvas = { tokens: { controlled: [] }, scene };
  install({ on: (name, fn) => { hooks[name] = fn; }, once() {} }, { expose() {}, exposed: { bring: async (d, { list }) => brought.push([d.id, ids(list)]) } });
  const show = doc => {
    const made = [], col = Object.assign(new El(), { querySelector: () => null, append: b => made.push(b), ownerDocument: { createElement: () => ({ dataset: {}, setAttribute() {}, addEventListener(_n, fn) { this.click = fn; } }) } });
    hooks.renderTokenHUD({ object: { document: doc } }, Object.assign(new El(), { querySelector: () => col }));
    return made[0];
  };
  const press = async b => { b.click({ preventDefault() {}, stopPropagation() {} }); await new Promise(ok => { setTimeout(ok); }); };
  try {
    assert.equal(show(hero), undefined);
    assert.match(show(cat).dataset.tooltipText, /follow\.me/);
    await press(show(cat));
    assert.deepEqual([leaderOf(cat)?.id, brought], ["hero", [["hero", ["cat"]]]]);
    assert.match(show(cat).dataset.tooltipText, /follow\.stop/);
    await press(show(cat));
    assert.equal(leaderOf(cat), null);
    canvas.tokens.controlled = [{ document: cat }];
    assert.match(show(hero).dataset.tooltipText, /follow\.these/);
    game.settings = { get: (_module, key) => key !== "assist" };
    assert.equal(show(hero), undefined, "no Follow me with Movement help off");
    canvas.tokens.controlled = [];
    assert.equal(show(cat), undefined, "nor on the pet itself");
    delete game.settings;
    cat.isOwner = false;
    canvas.tokens.controlled = [];
    assert.equal(show(cat), undefined, "not one's own");
  } finally { uninstall(); for (const k of ["game", "canvas", "ui", "HTMLElement"]) delete globalThis[k]; }
});

test("a leader given by name is looked for on the map of the one who is to follow him", async () => {
  const S = ["s1000000000000000", "s2000000000000000"].map(id => ({ id, tokens: [{ documentName: "Token", id, name: "Hero" }] })), pet = { documentName: "Token", id: "pet", name: "Pet", parent: S[1] }, told = [];
  globalThis.game = { scenes: Object.assign([...S], { get: id => S.find(s => s.id === id) }) };
  const names = ["status", "ghostFor", "combatActive", "walkStop", "fileWrongMove", "command", "plan", "moveMenu", "keepsSelection", "answer", "setMode"];
  try {
    const { follow: say } = buildApiFor({ exposed: { ...Object.fromEntries(names.map(n => [n, () => {}])), follow: async (docs, leader) => { told.push([docs[0], leader]); return docs; } } });
    assert.equal(await say(pet, "Hero"), true);
    assert.ok(told[0][0] === pet && told[0][1] === S[1].tokens[0]);
  } finally { delete globalThis.game; }
});
