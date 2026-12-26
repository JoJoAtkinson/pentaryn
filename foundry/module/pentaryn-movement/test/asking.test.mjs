// 0.13: the right-click lines, the cat's card and the three Follow modes, with a stand-in for the core's command and plan.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { CARD_MS, hereState, linesFor, modeOf, nextMode } from "../core/asking.mjs";
import * as menu from "../menu.mjs";
import * as card from "../card.mjs";
import * as follow from "../follow.mjs";
import { plan } from "../way/moves.mjs";

/* ── pure ── */
test("the stored flag: absent and 0.12's true follow, 0.12's false never; the button goes sheep, cat, wolf", () => {
  assert.deepEqual([undefined, true, "follow", "ask", "never", false].map(modeOf), ["follow", "follow", "follow", "ask", "never", "never"]);
  assert.deepEqual(["follow", "ask", "never"].map(nextMode), ["ask", "never", "follow"]);
});

test("Move here: the distance; in a fight what is left, too far only warns; greyed when paused; a reason still sends", () => {
  const plan = more => ({ ok: true, walkers: [{ name: "Marwen", length: 25, ...more }] }), key = s => s.note?.[0]?.split(".").at(-1);
  assert.deepEqual([key(hereState({ plan: plan() })), hereState({ plan: plan() }).enabled], ["distance", true]);
  assert.deepEqual(hereState({ plan: plan({ left: 5 }) }).note[1], { n: 25, units: "ft", left: 5 });
  assert.deepEqual(hereState({ plan: plan({ left: -5 }) }), { enabled: true, note: ["PENTARYN_MOVEMENT.way.why.far", { names: "Marwen" }] });
  assert.deepEqual([key(hereState({ paused: true, plan: plan() })), hereState({ paused: true }).enabled], ["paused", false]);
  assert.deepEqual(hereState({ plan: { ok: false, reason: "No route there" } }), { enabled: true, note: "No route there" });
  // Who has somebody along reads of his own way all the same, and who of them stays.
  const pet = { name: "Cat", length: 9 }, two = more => ({ ok: true, walkers: [pet, { name: "Marwen", length: 25, lead: true, ...more }] });
  assert.deepEqual([hereState({ plan: two() }).note[1].n, key(hereState({ plan: two({ why: "door" }) })), key(hereState({ plan: plan({ why: "door" }) }))], [25, "toDoor", "toDoor"]);
  assert.deepEqual(hereState({ plan: { ...plan({ lead: true }), stays: [{ reason: "Cat: No route there." }] } }).more, "Cat: No route there.");
  assert.equal(hereState({ plan: { ok: true, walkers: [pet], stays: [{ reason: "Marwen: dead." }] } }).note, "Marwen: dead.");
  assert.equal(hereState({ plan: { ok: true, walkers: [pet, pet] } }).note, null, "many who converge");
});

test("who gets which lines", () => {
  const hows = o => linesFor(o).map(l => l.how), others = [1];
  assert.deepEqual(hows({ mine: true, others }), ["here", "follow", "ahead", "one"]);
  assert.deepEqual(hows({ mine: true, others, fight: true }), [], "in a fight a player drags");
  assert.deepEqual(hows({ mine: true, others, party: false }), ["here"]);
  assert.deepEqual(hows({ isGM: true, others }), ["follow", "ahead", "one"], "a GM with nothing selected calls the party");
  assert.deepEqual(hows({ isGM: true, selected: 1, others }), ["converge", "follow", "ahead", "one"]);
  assert.deepEqual(hows({ isGM: true, selected: 3, others }), ["converge", "ahead", "one"]);
  assert.deepEqual(hows({ isGM: true, selected: 3, others, fight: true }), ["converge"]);
  assert.deepEqual(hows({ isGM: true, others, fight: true }), []);
  assert.equal(linesFor({ others })[1].missing, true, "no hero here: greyed");
});

/* ── the features, on a page made of stubs ── */
const node = tag => ({ tag, children: [], attrs: {}, style: {}, listeners: {}, textContent: "", removed: false,
  setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(k, fn) { this.listeners[k] = fn; }, append(...c) { this.children.push(...c); }, remove() { this.removed = true; } });
const body = node("body");
const sent = [], told = [], hooks = {}, exposed = {}, flags = {};
const reg = { on: (name, fn) => (hooks[name] ??= []).push(fn), once: (name, fn) => (hooks[name] ??= []).push(fn) };
const ctx = { reg, log: { warn: () => undefined }, late: false, exposed, expose: more => Object.assign(exposed, more) };
const me = { id: "me", isGM: false, flags: { "pentaryn-movement": flags }, async setFlag(_scope, key, v) { flags[key] = v; } };
Object.assign(globalThis, {
  document: { body, createElement: node },
  ui: { notifications: { info: text => told.push(text) } },
  game: { user: me, users: new Map(), i18n: { localize: k => k, format: k => k }, pentaryn: { movement: {} } },
  canvas: { scene: { id: "s1", grid: { isSquare: true, size: 100, units: "ft" }, tokens: { get: id => (id === "t1" ? { name: "Marwen" } : null), find: () => undefined } } }
});
const core = () => Object.assign(game.pentaryn.movement, { command: o => sent.push(o), plan: () => null });
for (const feature of [menu, card, follow]) feature.install(reg, ctx);
const buttons = () => body.children.at(-1).children.filter(c => c.tag === "button");
const order = { by: "gm", how: "follow", token: "t1", x: 350, y: 250 };

test("the card: Go and Stay are what the one who waits hears, and the card sends nothing itself; a late answer finds no card", async () => {
  core();
  const first = exposed.askCard(order);
  buttons()[0].listeners.click();
  assert.equal(await first, "go");
  const second = exposed.askCard(order);
  assert.equal(card.answer(false), true);
  assert.equal(await second, "stay");
  assert.equal(card.answer(true), false);
  assert.deepEqual(sent, []);
});

test("the card goes: a newer card, its time, a fight, the player moving him; never anybody else's move", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const older = exposed.askCard(order), newer = exposed.askCard({ ...order, x: 1 });
  assert.equal(await older, "newer");
  hooks.updateToken.forEach(fn => fn({ id: "t1" }, { x: 5 }, {}, "gm"));
  mock.timers.tick(CARD_MS - 1);
  assert.equal(body.children.at(-1).removed, false);
  mock.timers.tick(1);
  assert.equal(await newer, "gone");
  const fought = exposed.askCard(order);
  const fight = sceneId => { game.combats = [{ started: true, combatants: [{ sceneId }] }]; hooks.updateCombat.forEach(fn => fn(game.combats[0], {})); };
  fight("another map");
  assert.equal(body.children.at(-1).removed, false, "a fight on another map leaves the card");
  fight("s1");
  assert.equal(await fought, "gone");
  const moved = exposed.askCard(order);
  hooks.updateToken.forEach(fn => fn({ id: "t1" }, { y: 5 }, {}, "me"));
  assert.equal(await moved, "gone");
  assert.equal(exposed.dropCard("t1"), false);
  mock.timers.reset();
});

test("an order for a map not in view asks nothing: the card's spot and Go would be on the wrong one", async () => {
  core();
  const cards = body.children.length;
  assert.equal(await Promise.race([exposed.askCard({ ...order, token: "elsewhere" }), "open"]), "gone");
  assert.equal(body.children.length, cards);
  assert.equal(card.answer(true), false);
  assert.deepEqual(sent, []);
  const here = exposed.askCard(order);
  await exposed.askCard({ ...order, token: "elsewhere" });
  assert.equal(body.children.at(-1).removed, false, "the card open for the map in view stays");
  card.answer(false);
  assert.equal(await here, "stay");
});

test("Follow: the button shows the stored mode and a click goes to the next", async () => {
  core();
  const seen = [];
  for (let i = 0; i < 3; i++) { const t = exposed.followTool(); seen.push(t.icon); t.onChange(); await null; }
  assert.deepEqual(seen, ["pm-icon pm-sheep", "pm-icon pm-cat", "pm-icon pm-wolf"]);
  assert.equal(flags.follow, "follow");
  await assert.rejects(follow.setMode("goat"), /BAD_ARGS/);
});

test("his own Follow button closes its tooltip before the toolbar is drawn anew", () => {
  const done = [];
  game.tooltip = { deactivate: () => done.push("tooltip") };
  ui.controls = { rendered: true, render: opts => done.push(opts) };
  const change = user => hooks.updateUser.forEach(fn => fn(user, { flags: { "pentaryn-movement": { follow: "ask" } } }));
  change({ id: "another" });
  assert.deepEqual(done, []);
  change(me);
  assert.deepEqual(done, ["tooltip", { reset: true }]);
  delete game.tooltip;
  delete ui.controls;
});

test("a GM's right-click keeps two or more selected: not with one, not on one of them, not for a player, not with the movement off", () => {
  const a = {}, b = {}, other = {}, on = { gm: true, assist: true };
  Object.assign(globalThis, {
    canvas: { grid: { isSquare: true }, tokens: { controlled: [a, b] } },
    game: { user: { get isGM() { return on.gm; } }, modules: new Map([["pentaryn-pins", { active: true }]]), settings: { get: () => on.assist, settings: new Map() } }
  });
  assert.deepEqual([other, a].map(menu.keepsSelection), [true, false]);
  canvas.tokens.controlled = [a];
  assert.equal(menu.keepsSelection(other), false);
  canvas.tokens.controlled = [a, b];
  on.gm = false;
  assert.equal(menu.keepsSelection(other), false);
});

test("the open menu plans again only for its own map, one plan at a time, and once more for what changed meanwhile", async () => {
  const scene = { grid: { isSquare: true, size: 100, units: "ft" }, tokens: [] }, chosen = [{ document: { id: "a" } }];
  const done = [], over = [], settle = () => new Promise(resolve => setImmediate(resolve));
  Object.assign(globalThis, {
    canvas: { scene, level: { id: "l" }, grid: { isSquare: true }, tokens: { controlled: chosen, placeables: [] } },
    game: { user: { id: "gm", isGM: true }, users: new Map(), actors: {}, combats: [], paused: false, modules: new Map(),
      settings: { get: () => undefined, settings: new Map() }, i18n: { localize: k => k, format: k => k },
      pentaryn: { movement: { plan: opts => { over.push(opts.over); return new Promise(resolve => done.push(resolve)); } } } }
  });
  const change = async (name, parent) => { hooks[name].forEach(fn => fn({ parent }, {})); await settle(); };
  const shown = menu.moveMenu({ x: 150, y: 150 });
  assert.equal(done.length, 1);
  await change("updateToken", { id: "another map" });
  done[0](null);
  await settle();
  assert.equal(done.length, 1, "a token of another map changes nothing here");
  await change("updateToken", scene);
  assert.equal(done.length, 2);
  await change("updateToken", scene);
  await change("updateWall", scene);
  assert.equal(done.length, 2, "one plan at a time");
  done[1](null);
  await settle();
  assert.equal(done.length, 3, "and once more");
  done[2](null);
  await settle();
  assert.equal(done.length, 3);
  // A plan nobody waits for any more is given up.
  assert.deepEqual(over.map(is => is()), [false, false, false]);
  shown.close();
  assert.equal(over[2](), true, "closed");
  menu.moveMenu({ x: 150, y: 150 });
  const last = menu.moveMenu({ x: 250, y: 150 });
  assert.deepEqual(over.slice(3).map(is => is()), [true, false], "another in its place");
  last.close();
});

test("a player who looks at another floor: the menu's portraits are of the floor his hero stands on, whom an order would send", () => {
  const players = ["me", "ann", "bob"].map((id, i) => ({ id, isGM: false, flags: {}, character: { id: `A${i}` } }));
  const scene = { grid: { isSquare: true, size: 100, units: "ft" } };
  scene.tokens = Object.assign(players.map((u, i) => ({ id: `t${i}`, name: u.id, actorId: `A${i}`, parent: scene, hidden: false, flags: {}, actor: { statuses: new Set(), flags: {}, _source: {} }, _source: { level: i < 2 ? "A" : "B" }, testUserPermission: v => v === u })), { has: () => true });
  Object.assign(globalThis, {
    CONFIG: { specialStatusEffects: { DEFEATED: "dead" } },
    canvas: { scene, level: { id: "B" }, grid: { isSquare: true }, tokens: { controlled: [], placeables: [] } },
    game: { user: players[0], users: players, actors: {}, combats: [], paused: true, modules: new Map(), settings: { get: (_m, key) => ({ assist: true, partyMoves: "everyone" })[key], settings: new Map() }, i18n: { localize: k => k, format: k => k } }
  });
  const { items, close } = menu.moveMenu({ x: 150, y: 150 });
  close();
  assert.deepEqual(items.find(i => i.row).row.map(p => p.label), ["ann"]);
  assert.equal(items.find(i => i.how === "follow").enabled, true);
});

test("an order nobody knows, or for a token that is not here, is for nobody: not for the party, not for the caller's own hero", async () => {
  Object.assign(canvas, { ready: true, dimensions: { sceneRect: { contains: () => true } } });
  Object.assign(game, { paused: false, socket: { connected: true } });
  canvas.scene.tokens.get = id => canvas.scene.tokens.find(t => t.id === id);
  for (const order of [{ how: "gather" }, { how: "here", token: "nosuchtoken00000" }, { how: "one", token: "nosuchtoken00000" }]) {
    const { ok, walkers, stays } = await plan({ ...order, x: 150, y: 150 });
    assert.deepEqual([ok, walkers, stays], [false, [], []], JSON.stringify(order));
  }
});

test("the GM's button on a player's hero: his animal, the next on a click, his own change shown; nowhere else, for no player", async () => {
  class El {}
  globalThis.HTMLElement = El;
  const icon = {}, made = [], user = (id, name, isGM, mine = {}) => ({ id, name, isGM, documentName: "User", flags: { "pentaryn-movement": mine }, async setFlag(_s, key, v) { mine[key] = v; hooks.updateUser.forEach(fn => fn(this, { flags: { "pentaryn-movement": { [key]: v } } })); } });
  const gm = user("gm", "Claude", true), ann = user("ann", "Ann", false), bob = user("bob", "Bob", false);
  const hero = { id: "h", actorId: "A" }, other = { id: "o", actorId: "M" }, scene = { tokens: [hero, other] };
  hero.parent = other.parent = scene;
  ann.character = { id: "A" };
  const col = Object.assign(new El(), { querySelector: () => null, append: b => made.push(b), ownerDocument: { createElement: () => ({ dataset: {}, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(_n, fn) { this.click = fn; }, querySelector: () => icon }) } });
  const element = Object.assign(new El(), { querySelector: () => col });
  const users = Object.assign([gm, ann, bob], { get: id => [gm, ann, bob].find(u => u.id === id) });
  Object.assign(globalThis, {
    game: { user: gm, users, i18n: { localize: k => k, format: (k, d) => (d?.name ? `${k} ${d.name} ${d.mode}` : k) } },
    canvas: { hud: { token: { element: { querySelector: () => made.at(-1) } } } }, ui: {}
  });
  const show = doc => { made.length = 0; hooks.renderTokenHUD.forEach(fn => fn({ object: { document: doc }, render: () => assert.fail("the keyboard would lose the button") }, element)); return made[0]; };
  const press = async b => { b.click({ preventDefault() {}, stopPropagation() {} }); await new Promise(ok => { setImmediate(ok); }); };
  assert.equal(show(other), undefined, "nobody's hero");
  const btn = show(hero), looks = () => [icon.className, btn.attrs["aria-label"]];
  assert.deepEqual([btn.type, icon.className], ["button", "pm-icon pm-sheep"]);
  assert.match(looks()[1], /modeOf Ann .*ask\.mode\.follow$/);
  assert.equal(btn.dataset.tooltipText, btn.attrs["aria-label"]);
  const seen = [];
  for (let i = 0; i < 3; i++) { await press(btn); seen.push([ann.flags["pentaryn-movement"].follow, icon.className]); }
  assert.deepEqual(seen, [["ask", "pm-icon pm-cat"], ["never", "pm-icon pm-wolf"], ["follow", "pm-icon pm-sheep"]]);
  await ann.setFlag("pentaryn-movement", "follow", "never");
  assert.equal(icon.className, "pm-icon pm-wolf", "his own change, with the buttons open");
  await bob.setFlag("pentaryn-movement", "follow", "ask");
  assert.equal(icon.className, "pm-icon pm-wolf", "another's is not this button's");
  assert.equal(await follow.setMode("ask", "Ann"), "ask");
  assert.equal(await follow.setMode("follow", ann), "follow");
  await assert.rejects(follow.setMode("ask", "nobody"), /NOT_FOUND/);
  await assert.rejects(follow.setMode("goat", "ann"), /BAD_ARGS/);
  bob.character = ann.character;
  const both = show(hero);
  assert.equal(both.dataset.user, "ann", "of two players with one hero the first, whom an order goes by");
  await press(both);
  assert.deepEqual([ann, bob].map(u => u.flags["pentaryn-movement"].follow), ["ask", "ask"]);
  await ann.setFlag("pentaryn-movement", "follow", "follow");
  game.user = bob;
  assert.equal(show(hero), undefined, "not for a player");
  await assert.rejects(follow.setMode("never", ann), /NOT_GM/);
  assert.equal(ann.flags["pentaryn-movement"].follow, "follow");
});
