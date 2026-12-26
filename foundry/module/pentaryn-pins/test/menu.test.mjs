// Glue for the GM-side features (plan §3 "Pins tests", glue cases 16–19): the "Pinned to" sheet
// badge, and the GM right-click canvas menu (event order on Windows and macOS, every gate, Prompt
// note through pentaryn-prompts' `place`, Teleport through pentaryn-portals' `teleportToken`,
// Gather through pins' own `gather`: gather plan §4.3 / §5.2 "Menu").
// The DOM is the small stand-in in fixtures/dom.mjs; prompts and portals are stubs of their
// published shapes (portals' is pinned by its describe golden: teleportToken's row).
import { test } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { IDS, flush, pinsWorld } from "./fixtures/actors.mjs";
import { FakeElement, dispatch, installDom } from "./fixtures/dom.mjs";
import { makeToken, makeUser } from "./kit/foundry-stub.mjs";
import { MODULE } from "../pins-core.mjs";
import { tokensByRoots } from "../world-adapter.mjs";

const F = await pinsWorld(MODULE, { settings: { [`${MODULE}.pinning`]: true } });
const consoleLines = [];
for (const level of ["warn", "error"]) console[level] = (...args) => consoleLines.push([level, String(args[0])]);
console.info = () => undefined;
const { doc, board, wrap } = installDom();

const placed = [];
const teleported = [];
let portalsAnswer = null;
/** pentaryn-portals' teleportToken success: the keys the menu toast reads, checked against portals' describe golden below. */
const portalsOk = (token, opts) => ({ ok: true, token: { documentName: "Token", id: token.id, uuid: token.uuid, name: token.name },
  from: token.parent.id, to: { scene: opts.scene, x: opts.x, y: opts.y, level: opts.level },
  followers: [{ id: "spiritTok0000001", name: "Spirit" }], moved: 2 });
game.modules.set("pentaryn-prompts", { id: "pentaryn-prompts", active: true, api: { place: (size, opts) => { placed.push([size, opts]); return {}; } } });
game.modules.set("pentaryn-portals", { id: "pentaryn-portals", active: true, api: {
  teleportToken: async (token, opts) => {
    teleported.push([token.uuid, opts]);
    return portalsAnswer ?? portalsOk(token, opts);
  },
} });

// PIXI's EventSystem: a capture pointerdown on #board added when the renderer is made, long before
// canvasReady. A right press claims the stage's MouseInteractionManager (canvas.currentMouseManager)
// BEFORE any #board listener pins could add later runs; the up releases it.
board.addEventListener("pointerdown", ev => {
  if (ev.button === 2 && canvas.currentMouseManager == null) canvas.currentMouseManager = { stage: true, state: 2 };
}, true);
board.addEventListener("pointerup", ev => {
  if (ev.button === 2 && canvas.currentMouseManager?.stage) canvas.currentMouseManager = null;
}, true);

await import("../pins.mjs");
F.fire("init");
F.fire("setup");
F.fire("ready");
const B = game.scenes.get(IDS.sceneB);
Object.assign(canvas, { ready: true, scene: B, level: { id: IDS.levelB2 } });
F.fire("canvasReady", canvas);

const toasts = () => F.calls.filter(c => c.op === "notify").map(c => [c.level, c.message]);
const menuEl = () => doc.body.querySelector("nav.ppi-menu");
const close = () => dispatch(doc.body, "keydown", { key: "Escape" });

/** A right click at (x, y) released at (x + dx, y + dy), in Windows (up, contextmenu) or macOS (contextmenu, up) order. */
function rightClick({ x = 400, y = 300, dx = 0, dy = 0, order = "win", buttons = 2, target = board } = {}) {
  dispatch(board, "pointerdown", { button: 2, buttons, clientX: x, clientY: y });
  const up = () => dispatch(board, "pointerup", { button: 2, buttons: 0, clientX: x + dx, clientY: y + dy });
  const cm = () => dispatch(target, "contextmenu", { button: 2, clientX: x, clientY: y });
  if (order === "win") { up(); cm(); } else { cm(); up(); }
}

/* ── sheet badge (case 16) ─────────────────────────────────────────────── */

function sheetFor(actorId) {
  const element = new FakeElement("div", doc);
  const header = new FakeElement("header", doc);
  header.className = "window-header";
  const title = new FakeElement("h1", doc);
  title.className = "window-title";
  const toggle = new FakeElement("button", doc);
  toggle.dataset.action = "toggleControls";
  header.append(title, toggle);
  element.appendChild(header);
  const actor = game.actors.get(actorId);
  return { app: { actor, document: actor, element, rendered: true }, header };
}
const render = s => F.fire("renderBaseActorSheet", s.app, s.app.element, {}, {});
const badges = s => s.header.querySelectorAll(".ppi-pinned");

test("16 sheet badge: before the header controls, idempotent, hidden while off, text not HTML, on a form's sheet", async () => {
  const talo = sheetFor(IDS.talo);
  render(talo);
  render(talo);
  assert.equal(badges(talo).length, 1, "one badge across re-renders");
  const [badge] = badges(talo);
  assert.equal(badge.textContent, "Pinned to Talo's player");
  assert.equal(badge.getAttribute("aria-label"), "Pinned to Talo's player");
  assert.equal(talo.header.children.indexOf(badge), 1, "after the title, before the controls");
  assert.equal(talo.header.children[2].dataset.action, "toggleControls");

  const mira = sheetFor(IDS.mira);
  render(mira);
  assert.equal(badges(mira).length, 0, "Mira is not pinned");

  const wolf = sheetFor(IDS.wolf);
  render(wolf);
  assert.equal(badges(wolf)[0]?.textContent, "Pinned to Talo's player", "a wild-shaped form's sheet");

  const user = game.users.get(IDS.taloUser);
  user.name = "<img src=x onerror=alert(1)>";
  render(talo);
  const [b2] = badges(talo);
  assert.equal(b2.textContent, "Pinned to <img src=x onerror=alert(1)>");
  assert.deepEqual(b2.children.map(c => c.tagName), ["I", "SPAN"], "no element made from the name");
  user.name = "Talo's player";

  const r = game.settings.settings.get(`${MODULE}.pinning`);
  const onChange = r.onChange;
  r.onChange = undefined;
  await game.settings.set(MODULE, "pinning", false);
  render(talo);
  assert.equal(badges(talo).length, 0, "hidden while the switch is off");
  await game.settings.set(MODULE, "pinning", true);
  r.onChange = onChange;
  assert.deepEqual(consoleLines, []);
});

test("16 open sheets refresh their badge by themselves, in place (review F2: never a full app.render): the switch flips, the pin changes, the pinned user is renamed, promoted or deleted", async () => {
  const talo = sheetFor(IDS.talo);
  const wolf = sheetFor(IDS.wolf);
  let renders = 0;
  for (const s of [talo, wolf]) s.app.render = () => { renders++; render(s); };
  const closed = sheetFor(IDS.talo);
  Object.assign(closed.app, { rendered: false, render: () => assert.fail("a closed sheet is not rendered") });
  const journal = { document: { documentName: "JournalEntry" }, rendered: true, render: () => assert.fail("only actor sheets") };
  foundry.applications.instances = new Map([["a", talo.app], ["b", wolf.app], ["c", closed.app], ["d", journal]]);
  const r = game.settings.settings.get(`${MODULE}.pinning`);
  const flip = async value => {
    const onChange = r.onChange;
    r.onChange = undefined;
    await game.settings.set(MODULE, "pinning", value);
    r.onChange = onChange;
    onChange(value, {}, IDS.gm);
  };
  const user = game.users.get(IDS.taloUser);
  const text = s => badges(s).map(b => b.textContent);
  try {
    render(talo);
    render(wolf);
    await flip(false);
    assert.deepEqual([text(talo), text(wolf)], [[], []], "switched off: both badges gone");
    await flip(true);
    assert.deepEqual([text(talo), text(wolf)], [["Pinned to Talo's player"], ["Pinned to Talo's player"]]);
    const pin = user.flags[MODULE];
    delete user.flags[MODULE];
    F.fire("updateUser", user, { flags: { [MODULE]: { "-=actor": null } } }, {}, IDS.gm);
    assert.deepEqual(text(talo), [], "unpinned");
    user.flags[MODULE] = pin;
    F.fire("updateUser", user, { flags: { [MODULE]: { actor: IDS.talo } } }, {}, IDS.gm);
    assert.deepEqual(text(talo), ["Pinned to Talo's player"], "pinned again");
    user.name = "Talo (Sam)";
    F.fire("updateUser", user, { name: "Talo (Sam)" }, {}, IDS.gm);
    assert.deepEqual(text(talo), ["Pinned to Talo (Sam)"], "renamed");
    user.name = "Talo's player";
    F.fire("updateUser", user, { name: "Talo's player" }, {}, IDS.gm);
    user.isGM = true;
    F.fire("updateUser", user, { role: 4 }, {}, IDS.gm);
    assert.deepEqual(text(talo), [], "promoted to GM: not a pinned player");
    user.isGM = false;
    F.fire("updateUser", user, { role: 1 }, {}, IDS.gm);
    game.users.delete(IDS.taloUser);
    F.fire("deleteUser", user, {}, IDS.gm);
    assert.deepEqual(text(talo), [], "deleted");
    game.users.set(IDS.taloUser, user);
    F.fire("updateUser", user, { flags: { [MODULE]: { actor: IDS.talo } } }, {}, IDS.gm);
    const [kept] = badges(talo);
    F.fire("updateUser", game.users.get(IDS.miraUser), { name: "Mira" }, {}, IDS.gm);
    F.fire("updateUser", user, { flags: { other: {} } }, {}, IDS.gm);
    assert.equal(badges(talo)[0], kept, "an unpinned user renamed, another flag scope: no refresh");
    render(talo);
    assert.deepEqual(text(talo), ["Pinned to Talo's player"]);
    assert.equal(renders, 0, "F2: no open sheet was fully re-rendered");
    assert.equal(badges(closed).length, 0, "a closed sheet is not touched");
  } finally {
    delete foundry.applications.instances;
  }
});

/* ── the menu (cases 17–19) ────────────────────────────────────────────── */

const pins = () => ({ root: doc.documentElement.listeners });
test("17 binding: capture pointerdown/pointermove ABOVE #board (before PIXI's), capture pointerup on #board, a bubble contextmenu on its parent; once per board", () => {
  assert.deepEqual(board.listeners.slice(2).map(l => [l.type, l.capture]), [["pointerup", true]]);
  assert.deepEqual(pins().root.filter(l => l.capture).map(l => l.type).sort(), ["keydown", "pointerdown", "pointerdown", "pointermove", "wheel"]);
  assert.deepEqual(wrap.listeners.filter(l => l.type === "contextmenu").map(l => l.capture), [false]);
  F.fire("canvasReady", canvas);
  assert.equal(board.listenerCount("pointerup"), 2, "dataset.ppiBound: bound once (PIXI's and pins')");
  assert.equal(pins().root.filter(l => l.type === "pointermove").length, 1);
});

test("17 Windows order (down, up, contextmenu) with no drag opens it, although PIXI claimed the stage's mouse manager first", () => {
  rightClick({ order: "win" });
  const nav = menuEl();
  assert.ok(nav, "the menu is open");
  assert.deepEqual([nav.style.left, nav.style.top], ["400px", "300px"]);
  const ev = close();
  assert.equal(menuEl(), null, "Escape closes it");
  assert.equal(ev.stopped, true, "… and stops there: core's Dismiss would close every open window");
  assert.equal(ev.defaultPrevented, true);
  assert.equal(close().stopped, false, "with no menu open, Escape is core's");
});

test("17 macOS order (down, contextmenu, up) opens it at the up", () => {
  dispatch(board, "pointerdown", { button: 2, buttons: 2, clientX: 50, clientY: 60 });
  dispatch(board, "contextmenu", { button: 2, clientX: 50, clientY: 60 });
  assert.equal(menuEl(), null, "not at the contextmenu: the up decides the distance");
  dispatch(board, "pointerup", { button: 2, clientX: 52, clientY: 61 });
  assert.deepEqual([menuEl()?.style.left, menuEl()?.style.top], ["52px", "61px"]);
  dispatch(doc.body, "pointerdown", { button: 0 });
  assert.equal(menuEl(), null, "a pointerdown outside closes it");
});

test("17 refusals: a right-drag pan, a chord, a live drag, a stale record, a token, a badge, a player, off, another layer", async () => {
  const refuse = (why, opts = {}) => {
    rightClick(opts);
    assert.equal(menuEl(), null, why);
  };
  refuse("a 30 px drag, Windows order", { dx: 30 });
  refuse("a 10 px drag (core pans from 10 px)", { dx: 10 });
  refuse("a 30 px drag, macOS order", { dx: 0, dy: 30, order: "mac" });
  refuse("a right press chorded into a left drag", { buttons: 3 });

  canvas.currentMouseManager = { state: 2 };
  dispatch(board, "pointerdown", { button: 2, buttons: 2, clientX: 1, clientY: 1 });
  canvas.currentMouseManager = null;                 // core cancels the drag at contextmenu, first
  dispatch(board, "pointerup", { button: 2, clientX: 1, clientY: 1 });
  dispatch(board, "contextmenu", {});
  assert.equal(menuEl(), null, "a drag live at the down");

  dispatch(board, "pointerdown", { button: 2, buttons: 2, clientX: 400, clientY: 300 });
  dispatch(board, "pointermove", { clientX: 700, clientY: 300 });
  dispatch(board, "pointerup", { button: 2, clientX: 401, clientY: 300 });
  dispatch(board, "contextmenu", {});
  assert.equal(menuEl(), null, "a 300 px pan that came back to where it started");

  canvas.tokens._placementContext = { index: 0 };     // dnd5e TokenPlacement → canvas.tokens.placeTokens
  refuse("core's token placement: the right click skipped a summon preview");
  delete canvas.tokens._placementContext;
  canvas.regions = { _placementContext: { shape: "circle" } };
  refuse("core's region placement");
  delete canvas.regions;

  rightClick({ dx: 40 });                             // refused and cleared …
  dispatch(board, "contextmenu", {});                 // … so a later lone contextmenu cannot pass
  dispatch(board, "pointerup", { button: 2, clientX: 400, clientY: 300 });
  assert.equal(menuEl(), null, "a stale record after a refused contextmenu");

  const under = (x, y) => x === 400 && y === 300;
  canvas.tokens.placeables = [{ bounds: { contains: under } }];
  refuse("on a token (the HUD's)");
  canvas.tokens.placeables = [{ bounds: { contains: under }, document: { hidden: true, level: IDS.levelB2 }, visible: true, isVisible: true }];
  refuse("on a hidden token the GM sees");
  canvas.tokens.placeables = [];

  canvas.walls.placeables = [{ isDoor: true, doorControl: { visible: true }, midpoint: [410, 310] }];
  refuse("on a door control");
  canvas.walls.placeables = [];

  // live R1 D-5: pentaryn-aoe's wall break disc (an interactive control in a non-interactive-children
  // container on the controls layer) repairs the wall on a right press; the menu must not open too,
  // even when the repair has redrawn the disc away before the release.
  const savedControls = canvas.controls;
  const disc = { eventMode: "static", visible: true, interactiveChildren: false, hitArea: { contains: (x, y) => Math.hypot(x - 400, y - 300) <= 11 },
    toLocal: p => ({ x: p.x, y: p.y }), children: [{ eventMode: "static", hitArea: { contains: () => { throw new Error("never walked"); } } }] };
  canvas.controls = { children: [{ eventMode: "passive", children: [disc] }] };
  dispatch(board, "pointerdown", { button: 2, buttons: 2, clientX: 400, clientY: 300 });
  canvas.controls = { children: [] };                 // the repair redrew the controls before the release
  dispatch(board, "pointerup", { button: 2, buttons: 0, clientX: 400, clientY: 300 });
  dispatch(board, "contextmenu", { button: 2, clientX: 400, clientY: 300 });
  assert.equal(menuEl(), null, "on a wall break disc");
  canvas.controls = { children: [{ eventMode: "passive", children: [{ ...disc, hitArea: { contains: () => false } }] }] };
  rightClick();
  assert.notEqual(menuEl(), null, "beside the disc: the menu opens");
  close();
  canvas.controls = savedControls;

  const stop = ev => ev.stopPropagation();          // pentaryn-portals' badge listener (capture, stops)
  board.addEventListener("contextmenu", stop, true);
  refuse("on a portal badge (propagation stopped before the parent)");
  board.removeEventListener("contextmenu", stop, true);

  F.become({ userId: IDS.taloUser });
  refuse("a player");
  F.become({ userId: IDS.gm });

  canvas.tokens.active = false;
  refuse("another layer");
  canvas.tokens.active = true;

  const r = game.settings.settings.get(`${MODULE}.pinning`);
  const onChange = r.onChange;
  r.onChange = undefined;
  await game.settings.set(MODULE, "pinning", false);
  // review F4: with a cheap gate closed the hit test (a walk of every token and door) never runs
  const tokensLayer = canvas.tokens;
  let walked = 0;
  const placeables = Object.getOwnPropertyDescriptor(tokensLayer, "placeables");
  Object.defineProperty(tokensLayer, "placeables", { configurable: true, get: () => { walked++; return placeables?.get ? placeables.get.call(tokensLayer) : placeables?.value ?? []; } });
  try {
    refuse("the switch is off");
    assert.equal(walked, 0, "F4: no hit test while the switch is off");
  } finally {
    if (placeables) Object.defineProperty(tokensLayer, "placeables", placeables);
    else delete tokensLayer.placeables;
  }
  await game.settings.set(MODULE, "pinning", true);
  r.onChange = onChange;

  rightClick();
  assert.ok(menuEl(), "and a plain right click still opens it");
  close();
});

test("17 opens on what the GM sees as empty floor: a token on another level, one not drawn here; a 7 px drift", () => {
  const under = { contains: (x, y) => x === 400 && y === 300 };
  const opens = (why, opts = {}) => {
    rightClick(opts);
    assert.ok(menuEl(), why);
    close();
  };
  canvas.tokens.placeables = [{ bounds: under, document: { level: IDS.levelB1 }, visible: false, isVisible: false }];
  opens("a ground-floor goblin under the upper floor the GM views");
  canvas.tokens.placeables = [{ bounds: under, document: { level: IDS.levelB2 }, visible: false, isVisible: false }];
  opens("a monster out of the controlled PC's sight, or filtered out");
  canvas.tokens.placeables = [];
  opens("a press that drifted 7 px (core does not pan below 10)", { dx: 7 });
});

test("17 the menu closes on a canvas pan (wheel zoom, keyboard pan): its items act on the point it opened at", () => {
  for (const byHand of [() => dispatch(board, "wheel", { deltaY: 100 }), () => dispatch(doc.body, "keydown", { key: "d" })]) {
    rightClick();
    assert.ok(menuEl());
    byHand();
    F.fire("canvasPan", canvas, { x: 0, y: 0, scale: 1 });
    assert.equal(menuEl(), null);
  }
});

test("17 the map pans by itself just as the menu opens (Foundry follows a token that an order sends off): the menu stays, and acts on the point he clicked", async () => {
  dispatch(board, "wheel", { deltaY: 100 });               // before the menu was there
  rightClick();
  F.fire("canvasPan", canvas, { x: 900, y: 900, scale: 1 });
  assert.ok(menuEl());
  close();
});

test("17 the map pans under a hand that holds the button down: the menu acts on the point that was pressed", async () => {
  const was = canvas.offset, at = canvas.canvasCoordinatesFromClient({ x: 400, y: 300 });
  dispatch(board, "pointerdown", { button: 2, buttons: 2, clientX: 400, clientY: 300 });
  canvas.offset = { x: at.x + 300, y: at.y - 250 };
  dispatch(board, "pointerup", { button: 2, buttons: 0, clientX: 400, clientY: 300 });
  dispatch(board, "contextmenu", { button: 2, clientX: 400, clientY: 300 });
  canvas.offset = was;
  dispatch(menuEl().querySelector("a[data-i]"), "click");
  await flush();
  assert.deepEqual(placed.splice(0).map(([, o]) => o.at), [at]);
});

test("17 near the window's edge: the menu is shifted inside and the submenu flips left and up", () => {
  FakeElement.sizes.NAV = { w: 220, h: 80 };          // four rows of 20 px (0.4.0: Teleport single… is the fourth)
  game.users.set("zedUser000000001", makeUser({ id: "zedUser000000001", name: "Zed" }));   // a third Teleport ▸ row
  try {
    rightClick({ x: 1800, y: 1050 });
    const nav = menuEl();
    assert.deepEqual([nav.style.left, nav.style.top], ["1696px", "996px"]);
    assert.deepEqual(["ppi-flip-x", "ppi-flip-y"].map(c => nav.classList.contains(c)), [true, true]);
    close();
    rightClick({ x: 400, y: 300 });
    assert.deepEqual([menuEl().style.left, menuEl().style.top], ["400px", "300px"]);
    assert.deepEqual(["ppi-flip-x", "ppi-flip-y"].map(c => menuEl().classList.contains(c)), [false, false]);
    close();
  } finally {
    delete FakeElement.sizes.NAV;
    game.users.delete("zedUser000000001");
  }
});

const items = () => menuEl().querySelectorAll("a.ppi-item");
const labelOf = a => a.querySelector("span.ppi-label")?.textContent;
const click = a => dispatch(a, "click", {});

test("18 Prompt note calls prompts' place(null, { at }) with the clicked CANVAS point; hidden without prompts", async () => {
  canvas.offset = { x: 1000, y: 2000 };
  rightClick({ x: 400, y: 300 });
  const prompt = items().find(a => labelOf(a) === "Prompt note");
  assert.ok(prompt);
  click(prompt);
  assert.equal(menuEl(), null, "closed before the action runs");
  await flush();
  assert.deepEqual(placed, [[null, { at: { x: 1400, y: 2300 } }]]);
  canvas.offset = { x: 0, y: 0 };

  const prompts = game.modules.get("pentaryn-prompts");
  game.modules.delete("pentaryn-prompts");
  rightClick();
  assert.equal(items().some(a => labelOf(a) === "Prompt note"), false, "hidden without prompts");
  assert.equal(items().some(a => labelOf(a) === "Teleport pinned character"), true);
  close();
  game.modules.set("pentaryn-prompts", prompts);
});

test("19 Teleport ▸ lists only logged-in players; a pick calls portals teleportToken with { x, y, scene, level, pull: [the player] }", async () => {
  game.users.get(IDS.miraUser).active = false;
  game.users.set("zedUser000000001", makeUser({ id: "zedUser000000001", name: "Zed" }));
  rightClick({ x: 700, y: 800 });
  const sub = menuEl().querySelector("div.ppi-sub").querySelectorAll("a.ppi-item");
  assert.deepEqual(sub.map(labelOf), ["Talo's player — Talo", "Zed"]);
  assert.equal(sub[1].classList.contains("ppi-disabled"), true);
  assert.equal(sub[1].querySelector("span.ppi-note").textContent, "no pin");
  click(sub[1]);
  assert.ok(menuEl(), "a disabled row does nothing");
  click(sub[0]);
  assert.equal(menuEl(), null);
  await flush();
  await flush();
  assert.deepEqual(teleported, [[`Scene.${IDS.sceneB}.Token.${IDS.taloTok}`,
    { x: 700, y: 800, scene: IDS.sceneB, level: IDS.levelB2, pull: [IDS.taloUser], dryRun: false }]]);
  assert.deepEqual(toasts().at(-1), ["info", "Talo (+1) → Lighthouse"]);
  game.users.delete("zedUser000000001");
  game.users.get(IDS.miraUser).active = true;
});

test("19 a wild-shaped PC is still offered, under the original's name, and its form token is the one moved", async () => {
  const tok = B.tokens.get(IDS.taloTok);
  tok.actorId = IDS.wolf;
  tok.flags = { dnd5e: { originalActor: IDS.talo } };
  teleported.length = 0;
  rightClick();
  const row = menuEl().querySelector("div.ppi-sub").querySelectorAll("a.ppi-item").find(a => labelOf(a).startsWith("Talo's player"));
  assert.equal(labelOf(row), "Talo's player — Talo");
  assert.equal(row.classList.contains("ppi-disabled"), false);
  click(row);
  await flush();
  await flush();
  assert.equal(teleported[0][0], tok.uuid);
  tok.actorId = IDS.talo;
  tok.flags = {};
});

test("19 a failed teleport toasts why (reason, else code); the success keys the toast reads are portals' documented ones", async () => {
  const pickTalo = async () => {
    rightClick();
    click(menuEl().querySelector("div.ppi-sub").querySelectorAll("a.ppi-item").find(a => labelOf(a).startsWith("Talo's player")));
    await flush();
    await flush();
  };
  portalsAnswer = { ok: false, code: "CONFLICT", reason: "another session moved it first" };
  await pickTalo();
  assert.deepEqual(toasts().at(-1), ["warn", "Talo's player — Talo not moved: another session moved it first"]);
  portalsAnswer = { ok: false, code: "REFUSED" };
  await pickTalo();
  assert.deepEqual(toasts().at(-1), ["warn", "Talo's player — Talo not moved: REFUSED"]);
  portalsAnswer = null;
  assert.equal(consoleLines.filter(([level, line]) => level === "warn" && /not moved/.test(line)).length, 2);
  consoleLines.length = 0;                           // the two expected warn toasts, logged
});

test("contract: the portals stub's success keys are the ones portals' describe golden documents for teleportToken", t => {
  const golden = new URL("../../pentaryn-portals/test/golden/describe.json", import.meta.url);
  if (!existsSync(golden)) return t.skip("pentaryn-portals is not beside this module");
  const row = JSON.parse(readFileSync(golden, "utf8")).methods.find(m => m.path === "teleportToken");
  const ok = row.returns.split(" | { ok: false")[0];
  const stub = portalsOk({ id: "x", uuid: "x", name: "x", parent: { id: "s" } }, {});
  for (const key of Object.keys(stub)) assert.match(ok, new RegExp(`\\b${key}\\b`), key);
  for (const key of Object.keys(stub.token)) assert.match(ok, new RegExp(`\\b${key}\\b`), `token.${key}`);
  assert.match(ok, /followers: \[\{ id, name \}\]/, "the menu counts followers");
});

test("19 wild-shaped the dnd5e 6.0.6 linked way (token → form actor, actorLink, NO token flag): still offered, the form token moved", async () => {
  const tok = B.tokens.get(IDS.taloTok);
  tok.actorId = IDS.wolf;
  tok.actorLink = true;
  tok.flags = {};
  teleported.length = 0;
  rightClick();
  const row = menuEl().querySelector("div.ppi-sub").querySelectorAll("a.ppi-item").find(a => labelOf(a).startsWith("Talo's player"));
  assert.equal(labelOf(row), "Talo's player — Talo");
  assert.equal(row.classList.contains("ppi-disabled"), false);
  click(row);
  await flush();
  await flush();
  assert.equal(teleported[0]?.[0], tok.uuid);
  tok.actorId = IDS.talo;
});

/* ── Gather logged-in players here (gather plan §4.3, §5.2 "Menu") ───── */

const topItems = () => items().filter(a => a.dataset.j === undefined);
const gatherItem = () => topItems().find(a => labelOf(a) === "Gather logged-in players here");
const noteOf = a => a.querySelector("span.ppi-note")?.textContent ?? null;
const settle = async () => {
  for (let i = 0; i < 6; i++) await flush();
};
const dialogs = [];
let dialogAnswer = false;
foundry.applications.api.DialogV2 = { confirm: async opts => { dialogs.push(opts); return dialogAnswer; } };
/** A started (or not) combat whose combatant stands for `tokenId` on `sceneId`; `scene` null like an unlinked combat. */
function addCombat({ sceneId, tokenId, started = true }) {
  const id = "combatGather0001";
  game.combats.set(id, { id, documentName: "Combat", scene: null, started, round: started ? 1 : 0, active: true,
    combatants: new Map([["combatantGath001", { id: "combatantGath001", sceneId, tokenId }]]) });
  return () => game.combats.delete(id);
}
/** View another scene on the GM canvas (a cross-scene gather: Talo's token is on Lighthouse). */
function viewScene(id, level = null) {
  Object.assign(canvas, { scene: game.scenes.get(id), level: level ? { id: level } : null });
}
const viewLighthouse = () => viewScene(IDS.sceneB, IDS.levelB2);

/* ── Teleport single… (0.4.0): any pinned character, logged in or not ──── */

const singleItem = () => items().filter(a => a.dataset.j === undefined).find(a => labelOf(a) === "Teleport single…");
/** The dialog's checkbox rows as `{ value, disabled, text }` (the content is an HTML string; names are escaped, so the text is decoded here). 0.4.1: checkboxes, not `<option>`s. */
const unescape = t => t.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const optionsOf = dialog => [...String(dialog?.content ?? "").matchAll(/<input type="checkbox" name="user" value="([^"]*)"( disabled)?><span>([^<]*)<\/span>/g)]
  .map(m => ({ value: m[1], disabled: !!m[2], text: unescape(m[3]) }));
/** Open the menu, click Teleport single…, answer the dialog with `answer` (what the yes callback returned: the ticked user ids, false = Cancel, null = closed). */
async function pickSingle(answer, at = { x: 700, y: 800 }) {
  dialogAnswer = answer;
  rightClick(at);
  const item = singleItem();
  assert.ok(item, "the item is there");
  click(item);
  assert.equal(menuEl(), null, "closed before the dialog opens");
  for (let i = 0; i < 6; i++) await flush();
  dialogAnswer = false;
  return dialogs.at(-1);
}

test("single: the item follows Teleport ▸, its note counts EVERY pinned character (an offline one too); the dialog lists them by character name with the player and online/offline", async () => {
  const talo = game.users.get(IDS.taloUser);
  talo.active = false;                              // Talo's player logged off: Teleport ▸ loses them …
  rightClick();
  const top = items().filter(a => a.dataset.j === undefined);
  assert.equal(labelOf(top.at(-1)), "Teleport single…", "the last item");
  assert.ok(singleItem().querySelector("i.fa-person-walking-dashed-line-arrow-right"), "its icon");
  assert.equal(singleItem().classList.contains("ppi-disabled"), false);
  assert.equal(noteOf(singleItem()), "1", "Talo is pinned, offline or not");
  const sub = menuEl().querySelector("div.ppi-sub").querySelectorAll("a.ppi-item").map(labelOf);
  assert.deepEqual(sub, ["Mira's player"], "… Teleport ▸ keeps today's rule: logged-in players only");
  close();
  dialogs.length = 0;
  teleported.length = 0;
  const d = await pickSingle(null);                 // closed with the X: nothing moves
  assert.equal(dialogs.length, 1, "one DialogV2.confirm");
  assert.equal(d.window.title, "Teleport pinned characters");
  assert.equal(d.rejectClose, false);
  assert.equal(d.yes.label, "Teleport");
  assert.equal(d.no.label, "Cancel");
  assert.deepEqual(optionsOf(d), [{ value: IDS.taloUser, disabled: false, text: "Talo — Talo's player (offline)" }]);
  assert.match(d.content, /class="form-fields ppi-checks"/);
  assert.doesNotMatch(d.content, /<select/, "0.4.1: checkboxes, no dropdown");
  // the yes callback reads the ticked boxes: one input, or a RadioNodeList-like list; unticked and disabled rows are left out
  assert.deepEqual(d.yes.callback(null, { form: { elements: { user: { value: IDS.taloUser, checked: true } } } }), [IDS.taloUser], "one checkbox");
  assert.deepEqual(d.yes.callback(null, { form: { elements: { user: { value: IDS.taloUser, checked: false } } } }), [], "one, unticked");
  assert.deepEqual(d.yes.callback(null, { form: { elements: { user: [{ value: "a", checked: true }, { value: "b", checked: false }, { value: "c", checked: true, disabled: true }, { value: "d", checked: true }] } } }), ["a", "d"], "several");
  assert.deepEqual(d.yes.callback(null, { form: { elements: {} } }), [], "no rows at all");
  assert.deepEqual(teleported, []);
  talo.active = true;
});

test("single: the pick is pins.teleport at the clicked point — an OFFLINE player's character moves with pull [] (lands there at login), an online one's with pull [the player]; Cancel moves nothing", async () => {
  const talo = game.users.get(IDS.taloUser);
  teleported.length = 0;
  talo.active = false;
  await pickSingle([IDS.taloUser], { x: 700, y: 800 });
  assert.deepEqual(teleported, [[`Scene.${IDS.sceneB}.Token.${IDS.taloTok}`,
    { x: 700, y: 800, scene: IDS.sceneB, level: IDS.levelB2, pull: [], dryRun: false }]]);
  assert.deepEqual(toasts().at(-1), ["info", "Talo (+1) → Lighthouse"]);
  talo.active = true;
  teleported.length = 0;
  await pickSingle([IDS.taloUser], { x: 300, y: 200 });
  assert.deepEqual(teleported, [[`Scene.${IDS.sceneB}.Token.${IDS.taloTok}`,
    { x: 300, y: 200, scene: IDS.sceneB, level: IDS.levelB2, pull: [IDS.taloUser], dryRun: false }]]);
  assert.deepEqual(optionsOf(dialogs.at(-1)), [{ value: IDS.taloUser, disabled: false, text: "Talo — Talo's player (online)" }]);
  teleported.length = 0;
  await pickSingle(false);                          // Cancel
  assert.deepEqual(teleported, []);
  await pickSingle([]);                             // Teleport with nothing ticked: nothing
  assert.deepEqual(teleported, []);
  await pickSingle(["nobody0000000001"]);           // a value that is no row
  assert.deepEqual(teleported, []);
  await pickSingle(IDS.taloUser, { x: 300, y: 200 }); // a bare string (an older callback) still counts as one tick
  assert.equal(teleported.length, 1);
});

test("single (0.4.1): several ticks move several characters, in list order, each to the clicked point with its own toast; a disabled row ticked by force is skipped", async () => {
  const mira = game.users.get(IDS.miraUser);
  mira.flags[MODULE] = { actor: IDS.mira };
  mira.active = false;
  const talo = game.users.get(IDS.taloUser);
  try {
    teleported.length = 0;
    const d = await pickSingle([IDS.taloUser, IDS.miraUser], { x: 500, y: 600 });   // ticked Talo first; the list is Mira, Talo
    assert.deepEqual(optionsOf(d).map(o => o.value), [IDS.miraUser, IDS.taloUser], "rows by character name");
    assert.deepEqual(teleported.map(([uuid, o]) => [uuid, o.x, o.y, o.pull]), [
      [`Scene.${IDS.sceneA}.Token.${IDS.miraTok}`, 500, 600, []],                    // Mira (offline): list order wins, pull []
      [`Scene.${IDS.sceneB}.Token.${IDS.taloTok}`, 500, 600, [IDS.taloUser]],        // Talo (online): pulled
    ]);
    const last2 = toasts().slice(-2);
    assert.equal(last2.length, 2);
    assert.ok(last2.every(([lvl]) => lvl === "info"), "one toast per character");
    // Mira with two tokens is a disabled row: a forced tick of it moves only Talo
    const A = game.scenes.get(IDS.sceneA);
    const extra = makeToken({ id: "miraTok000000002", name: "Mira", actorId: IDS.mira, actorLink: true }, A);
    A.tokens.set(extra.id, extra);
    teleported.length = 0;
    await pickSingle([IDS.miraUser, IDS.taloUser], { x: 500, y: 600 });
    A.tokens.delete(extra.id);
    assert.deepEqual(teleported.map(([uuid]) => uuid), [`Scene.${IDS.sceneB}.Token.${IDS.taloTok}`]);
  } finally {
    delete mira.flags[MODULE];
    mira.active = true;
    talo.active = true;
  }
});

test("single: a second pinned character (its player offline, two tokens) is a disabled option saying why; rows sort by character name; a failed move toasts", async () => {
  const mira = game.users.get(IDS.miraUser);
  mira.flags[MODULE] = { actor: IDS.mira };
  mira.active = false;
  const A = game.scenes.get(IDS.sceneA);
  const extra = makeToken({ id: "miraTok000000002", name: "Mira", actorId: IDS.mira, actorLink: true }, A);
  A.tokens.set(extra.id, extra);
  try {
    rightClick();
    assert.equal(noteOf(singleItem()), "2");
    close();
    teleported.length = 0;
    const d = await pickSingle([IDS.miraUser]);   // a disabled row's value: refused, nothing moves
    assert.deepEqual(optionsOf(d), [
      { value: IDS.miraUser, disabled: true, text: "Mira — Mira's player (offline) — 2 tokens" },
      { value: IDS.taloUser, disabled: false, text: "Talo — Talo's player (online)" },
    ]);
    assert.deepEqual(teleported, []);
    A.tokens.delete(extra.id);
    const d2 = await pickSingle(null);
    assert.deepEqual(optionsOf(d2)[0], { value: IDS.miraUser, disabled: false, text: "Mira — Mira's player (offline)" });
    portalsAnswer = { ok: false, code: "CONFLICT", reason: "another session moved it first" };
    await pickSingle([IDS.miraUser]);
    assert.deepEqual(toasts().at(-1), ["warn", "Mira — Mira's player not moved: another session moved it first"]);
    portalsAnswer = null;
    consoleLines.length = 0;                        // the expected warn toast, logged
  } finally {
    A.tokens.delete(extra.id);
    delete mira.flags[MODULE];
    mira.active = true;
  }
});

test("single: with no pin anywhere the item is disabled with \"no pinned characters\" and a click does nothing", async () => {
  const talo = game.users.get(IDS.taloUser);
  const pin = talo.flags[MODULE];
  delete talo.flags[MODULE];
  dialogs.length = 0;
  try {
    rightClick();
    const item = singleItem();
    assert.equal(item.classList.contains("ppi-disabled"), true);
    assert.equal(item.getAttribute("aria-disabled"), "true");
    assert.equal(noteOf(item), "no pinned characters");
    click(item);
    assert.ok(menuEl(), "a disabled item does nothing");
    await flush();
    assert.deepEqual(dialogs, []);
    close();
  } finally {
    talo.flags[MODULE] = pin;
  }
});

test("gather: the item sits between Prompt note and Teleport ▸; without prompts it comes first", () => {
  rightClick();
  assert.deepEqual(topItems().map(labelOf), ["Prompt note", "Gather logged-in players here", "Teleport pinned character", "Teleport single…"]);
  assert.ok(gatherItem().querySelector("i.fa-people-group"), "fa-people-group icon");
  close();
  const prompts = game.modules.get("pentaryn-prompts");
  game.modules.delete("pentaryn-prompts");
  try {
    rightClick();
    assert.deepEqual(topItems().map(labelOf), ["Gather logged-in players here", "Teleport pinned character", "Teleport single…"]);
    close();
  } finally {
    game.modules.set("pentaryn-prompts", prompts);
  }
});

test("gather: enabled with the member count as its note; disabled with \"no one to gather\" when nobody qualifies", async () => {
  rightClick();
  assert.equal(gatherItem().classList.contains("ppi-disabled"), false);
  assert.equal(noteOf(gatherItem()), "1", "Talo's player is the one member (Mira's player has no pin)");
  close();
  const talo = game.users.get(IDS.taloUser);
  talo.active = false;
  try {
    teleported.length = 0;
    rightClick();
    const item = gatherItem();
    assert.equal(item.classList.contains("ppi-disabled"), true);
    assert.equal(item.getAttribute("aria-disabled"), "true");
    assert.equal(noteOf(item), "no one to gather");
    click(item);
    assert.ok(menuEl(), "a disabled Gather does nothing");
    await settle();
    assert.deepEqual(teleported, []);
    close();
  } finally {
    talo.active = true;
  }
});

test("gather: one read of the pin world per menu open (code review G9) — one tokensByRoots walk, each pin flag read once — shared by Gather's count, the Teleport ▸ rows and the Teleport single… rows (0.4.0)", () => {
  const tokens = game.scenes.get(IDS.sceneC).tokens;
  let reads = 0;
  Object.defineProperty(tokens, "contents", { configurable: true, get() { reads++; return [...this.values()]; } });
  const talo = game.users.get(IDS.taloUser);
  const flags = talo.flags;
  let flagReads = 0;
  Object.defineProperty(talo, "flags", { configurable: true, get() { flagReads++; return flags; } });
  try {
    tokensByRoots([IDS.talo]);
    const perWalk = reads;
    assert.ok(perWalk > 0, "a walk reads every scene's tokens");
    reads = 0;
    flagReads = 0;
    rightClick();
    assert.ok(menuEl());
    assert.equal(reads, perWalk, "one walk");
    assert.equal(flagReads, 1, "Talo's pin read once (no second builder for the Gather count)");
    close();
  } finally {
    delete tokens.contents;
    delete talo.flags;
    talo.flags = flags;
  }
});

test("gather: a click calls pins.gather with the clicked CANVAS point, the canvas scene and level; no dialog; toasts who moved and who did not", async () => {
  teleported.length = 0;
  dialogs.length = 0;
  canvas.offset = { x: 100, y: 50 };
  try {
    rightClick({ x: 640, y: 360 });
    click(gatherItem());
    assert.equal(menuEl(), null, "closed before the action runs");
    await settle();
  } finally {
    canvas.offset = { x: 0, y: 0 };
  }
  assert.deepEqual(teleported, [[`Scene.${IDS.sceneB}.Token.${IDS.taloTok}`,
    { x: 740, y: 410, scene: IDS.sceneB, level: IDS.levelB2, pull: [IDS.taloUser], dryRun: false, gather: { later: [] } }]],
  "the same-scene member, onto the level the GM views");
  assert.deepEqual(dialogs, [], "one click: no confirm outside combat");
  const last = toasts().slice(-2);
  assert.deepEqual(last, [["info", "Gathered Talo → Lighthouse"], ["warn", "Not gathered: Mira's player: no pin"]]);
  assert.equal(toasts().some(([, m]) => /did not follow/.test(m)), false, "a same-scene member's view follows (pullToPin)");
  consoleLines.length = 0;                           // the expected warn toast, logged
});

test("gather: a cross-scene member in a started combat asks first (names escaped); Cancel moves nothing, Gather goes ahead", async () => {
  viewScene(IDS.sceneA);
  const removeCombat = addCombat({ sceneId: IDS.sceneB, tokenId: IDS.taloTok });
  const talo = game.actors.get(IDS.talo);
  const name = talo.name;
  talo.name = "<b>X</b>";
  try {
    teleported.length = 0;
    dialogs.length = 0;
    dialogAnswer = false;
    const before = toasts().length;
    rightClick({ x: 200, y: 220 });
    click(gatherItem());
    await settle();
    assert.equal(dialogs.length, 1, "the combat confirm");
    const [d] = dialogs;
    assert.equal(d.window.title, "Gather during combat?");
    assert.deepEqual([d.yes.label, d.no.label], ["Gather", "Cancel"]);
    assert.match(d.content, /&lt;b&gt;X&lt;\/b&gt; will leave the combat tracker \(moved to another scene\)\./);
    assert.equal(d.content.includes("<b>X</b>"), false, "never the raw name in the dialog's HTML");
    assert.ok(teleported.length > 0 && teleported.every(([, o]) => o.dryRun === true), "Cancel: only the dry run reached portals");
    assert.equal(toasts().length, before, "Cancel: no toast");

    teleported.length = 0;
    dialogAnswer = true;
    rightClick({ x: 200, y: 220 });
    click(gatherItem());
    await settle();
    assert.equal(dialogs.length, 2);
    const moves = teleported.filter(([, o]) => o.dryRun === false);
    assert.deepEqual(moves, [[`Scene.${IDS.sceneB}.Token.${IDS.taloTok}`,
      { x: 200, y: 220, scene: IDS.sceneA, level: null, pull: [IDS.taloUser], dryRun: false, gather: { later: [] } }]]);
    assert.ok(toasts().some(t => t[0] === "info" && t[1] === "Gathered <b>X</b> → Harbour"), "a toast is text, not HTML");
    // the portals stub reports no `pulled`: the cross-scene view did not follow
    assert.deepEqual(toasts().at(-1), ["warn", "Gathered, but the view did not follow for: Talo's player"]);
  } finally {
    talo.name = name;
    removeCombat();
    viewLighthouse();
    dialogAnswer = false;
    consoleLines.length = 0;
  }
});

test("gather: no dialog for a combat that has not started, nor for a same-scene member in combat", async () => {
  const cases = [
    () => { viewScene(IDS.sceneA); return addCombat({ sceneId: IDS.sceneB, tokenId: IDS.taloTok, started: false }); },
    () => { viewLighthouse(); return addCombat({ sceneId: IDS.sceneB, tokenId: IDS.taloTok }); },
  ];
  for (const setup of cases) {
    const remove = setup();
    try {
      teleported.length = 0;
      dialogs.length = 0;
      rightClick();
      click(gatherItem());
      await settle();
      assert.deepEqual(dialogs, []);
      assert.deepEqual(teleported.map(([, o]) => o.dryRun), [false], "no dry run either: the cheap gate said no");
    } finally {
      remove();
      viewLighthouse();
    }
  }
  consoleLines.length = 0;
});

test("gather: an ok:false result toasts GatherFailed; a member portals refuses is listed as not moved", async () => {
  const portals = game.modules.get("pentaryn-portals");
  game.modules.delete("pentaryn-portals");
  try {
    rightClick();
    click(gatherItem());
    await settle();
  } finally {
    game.modules.set("pentaryn-portals", portals);
  }
  const [level, message] = toasts().at(-1);
  assert.equal(level, "warn");
  assert.match(message, /^Gather failed: \S/, "the refusal's reason (or its code)");

  portalsAnswer = { ok: false, code: "CONFLICT", reason: "another session moved it first" };
  try {
    const before = toasts().length;
    rightClick();
    click(gatherItem());
    await settle();
    assert.deepEqual(toasts().slice(before), [["warn", "Not gathered: Mira's player: no pin · Talo not moved: another session moved it first"]],
      "nobody moved: no Gathered toast");
  } finally {
    portalsAnswer = null;
    consoleLines.length = 0;
  }
});

test("gather: an audit-code skip is worded as the switch-on audit words it (MANY_TOKENS names the scenes)", async () => {
  const mira = game.users.get(IDS.miraUser);
  const cave = game.scenes.get(IDS.sceneC);
  const copy = makeToken({ id: "taloTok000000002", name: "Talo", actorId: IDS.talo, actorLink: true }, cave);
  cave.tokens.set(copy.id, copy);
  mira.flags = { ...mira.flags, [MODULE]: { actor: IDS.mira } };
  try {
    teleported.length = 0;
    rightClick();
    assert.equal(noteOf(gatherItem()), "1", "Mira's player only: Talo has two tokens");
    click(gatherItem());
    await settle();
    assert.deepEqual(teleported.map(([uuid]) => uuid), [`Scene.${IDS.sceneA}.Token.${IDS.miraTok}`]);
    const recent = toasts().slice(-3);
    assert.deepEqual(recent, [
      ["info", "Gathered Mira → Lighthouse"],
      ["warn", "Not gathered: Talo (Talo's player) has several tokens: Lighthouse, Cave"],
      ["warn", "Gathered, but the view did not follow for: Mira's player"],
    ]);
  } finally {
    cave.tokens.delete(copy.id);
    delete mira.flags[MODULE];
    consoleLines.length = 0;
  }
});

test("gather (code review G2): SHARED_ACTOR is printed ONCE per actor, naming every co-pinned player — an offline one too", async () => {
  const mira = game.users.get(IDS.miraUser);
  const ned = makeUser({ id: "nedShared0000001", name: "Ned", flags: { [MODULE]: { actor: IDS.talo } } });
  const olga = makeUser({ id: "olgaShared000001", name: "Olga", active: false, flags: { [MODULE]: { actor: IDS.talo } } });
  game.users.set(ned.id, ned);
  game.users.set(olga.id, olga);
  mira.flags = { ...mira.flags, [MODULE]: { actor: IDS.mira } };
  try {
    rightClick();
    assert.equal(noteOf(gatherItem()), "1", "Mira's player only: Talo is pinned to three players");
    click(gatherItem());
    await settle();
    const skipped = toasts().filter(([, m]) => m.startsWith("Not gathered:"));
    assert.deepEqual(skipped.at(-1), ["warn", "Not gathered: Talo is pinned to several players: Talo's player, Ned, Olga"],
      "one line for the actor (not one per online sharer), with the audit's own list (Olga is offline)");
  } finally {
    game.users.delete(ned.id);
    game.users.delete(olga.id);
    delete mira.flags[MODULE];
    consoleLines.length = 0;
  }
});

/* ── the movement lines (0.7.0): pentaryn-movement's `moveMenu`, one shared gate ─────────── */

const sent = [], asked = [];
let closed = 0, none = false;
const movementApi = { moveMenu: at => { asked.push(at); return none ? null : { items: [{ label: "Move here", run: () => sent.push(at) }, { label: "Follow me here", enabled: false, run: () => sent.push("no") }], close: () => { closed++; } }; } };
const withMovement = () => game.modules.set("pentaryn-movement", { id: "pentaryn-movement", active: true, api: movementApi });
const withoutMovement = () => game.modules.delete("pentaryn-movement");
const labels = () => (menuEl() ? items().map(labelOf) : []), LINES = ["Move here", "Follow me here"];
const setPinning = async value => {
  const r = game.settings.settings.get(`${MODULE}.pinning`);
  const onChange = r.onChange;
  r.onChange = undefined;
  await game.settings.set(MODULE, "pinning", value);
  r.onChange = onChange;
};

test("move: a player gets the movement lines alone; a click runs one and the menu ends them; a greyed one does nothing", async () => {
  withMovement();
  F.become({ userId: IDS.taloUser });
  try {
    rightClick();
    assert.deepEqual([labels(), asked.at(-1)], [LINES, { x: 400, y: 300 }]);
    const [here, follow] = menuEl().querySelectorAll("a.ppi-item"), was = closed;
    click(follow);
    await flush();
    assert.deepEqual(sent, []);
    click(here);
    await flush();
    assert.deepEqual([sent, menuEl(), closed], [[{ x: 400, y: 300 }], null, was + 1]);
  } finally {
    F.become({ userId: IDS.gm });
  }
});

test("move: a GM with pinning on gets the full menu and the lines last; with pinning off the lines alone", async () => {
  withMovement();
  rightClick();
  const l = labels();
  for (const want of ["Prompt note", "Gather logged-in players here", "Teleport pinned character", "Teleport single…"]) assert.ok(l.includes(want), want);
  assert.deepEqual(l.slice(-2), LINES);
  close();
  await setPinning(false);
  try {
    rightClick();
    assert.deepEqual(labels(), LINES);
    close();
  } finally {
    await setPinning(true);
  }
});

test("move: no movement module, or one with no lines here: a player gets no menu, nor a GM with pinning off", async () => {
  try {
    for (const off of [withoutMovement, () => { withMovement(); none = true; }]) {
      off();
      rightClick();
      assert.ok(menuEl() && !labels().includes("Move here"), "the GM menu without them");
      close();
      F.become({ userId: IDS.taloUser });
      rightClick();
      assert.equal(menuEl(), null, "a player");
      F.become({ userId: IDS.gm });
      await setPinning(false);
      rightClick();
      assert.equal(menuEl(), null, "GM, pinning off");
      await setPinning(true);
    }
  } finally {
    none = false;
    F.become({ userId: IDS.gm });
    await setPinning(true);
    withoutMovement();
  }
});

test("move: where core answers a right-click no menu opens: a token of one's own (a GM: any, and a door); a drag-pan never opens it", () => {
  withMovement();
  const under = (x, y) => x === 400 && y === 300;
  for (const who of [IDS.taloUser, IDS.gm]) {
    F.become({ userId: who });
    canvas.tokens.placeables = [{ bounds: { contains: under }, isOwner: true }];
    rightClick();
    assert.equal(menuEl(), null, `on a token, ${who}`);
    canvas.tokens.placeables = [];
    canvas.walls.placeables = [{ isDoor: true, doorControl: { visible: true }, midpoint: [410, 310] }];
    const { controls } = canvas, doors = { children: [{ eventMode: "static", hitArea: { contains: () => true }, toLocal: p => p }] };
    canvas.controls = { doors, children: [doors] };
    rightClick();
    canvas.controls = controls;
    assert.equal(!!menuEl(), who === IDS.taloUser, `on a door only a GM's right-click does something (its lock), ${who}`);
    close();
    canvas.walls.placeables = [];
    rightClick({ dx: 30 });
    assert.equal(menuEl(), null, `a right-drag pan, ${who}`);
    dispatch(board, "pointerdown", { button: 2, buttons: 2, clientX: 400, clientY: 300 });
    dispatch(board, "pointermove", { clientX: 700, clientY: 300 });
    dispatch(board, "pointerup", { button: 2, clientX: 401, clientY: 300 });
    dispatch(board, "contextmenu", {});
    assert.equal(menuEl(), null, `a pan that came back to its start, ${who}`);
    canvas.tokens.active = false;
    rightClick();
    assert.equal(menuEl(), null, `another layer, ${who}`);
    canvas.tokens.active = true;
    canvas.tokens._placementContext = { index: 0 };
    rightClick();
    assert.equal(menuEl(), null, `core's placement, ${who}`);
    delete canvas.tokens._placementContext;
  }
  F.become({ userId: IDS.gm });
  withoutMovement();
});

test("move: a player gets the menu on anybody else's token, and on his own while it walks (the press does not reach core, whose HUD it would open)", () => {
  withMovement();
  F.become({ userId: IDS.taloUser });
  const bounds = { contains: (x, y) => x === 400 && y === 300 };
  const opens = token => { canvas.tokens.placeables = [{ bounds, ...token }]; rightClick(); const open = !!menuEl(); close(); return open; };
  assert.equal(opens({ isOwner: false }), true, "a friend, a foe or a corpse");
  assert.equal(opens({ isOwner: true, animationContexts: new Map() }), false, "his own at rest");
  let reached = 0;
  board.addEventListener("pointerdown", () => { reached++; }, { capture: true });
  assert.equal(opens({ isOwner: true, animationContexts: new Map([["movement", {}]]) }), true, "his own on its way");
  assert.equal(reached, 0);
  assert.equal(opens({ isOwner: false }), true);
  assert.equal(reached, 1);
  canvas.tokens.placeables = [];
  F.become({ userId: IDS.gm });
  withoutMovement();
});

test("move: where tokens overlap the one on top decides: the menu over one that keeps the GM's selection, not over a selected one", () => {
  const bounds = { contains: (x, y) => x === 400 && y === 300 }, selected = { bounds }, other = { bounds };
  movementApi.keepsSelection = t => t === other;
  withMovement();
  const opens = (...tokens) => { canvas.tokens.placeables = tokens; rightClick(); const open = !!menuEl(); close(); return open; };
  try {
    assert.equal(opens(selected, other), true);
    assert.equal(opens(other, selected), false);
  } finally {
    canvas.tokens.placeables = [];
    delete movementApi.keepsSelection;
    withoutMovement();
  }
});

test("move (review): a token right-click, a pan or another layer never asks for the lines; a player without movement records no press", () => {
  withMovement();
  F.become({ userId: IDS.taloUser });
  try {
    const n = asked.length;
    canvas.tokens.placeables = [{ bounds: { contains: (x, y) => x === 400 && y === 300 }, isOwner: true }];
    rightClick();
    canvas.tokens.placeables = [];
    rightClick({ dx: 30 });
    canvas.tokens.active = false;
    rightClick();
    canvas.tokens.active = true;
    assert.equal(menuEl(), null);
    assert.equal(asked.length, n, "the lines are asked for only by a click that would open the menu");
    rightClick();
    assert.equal(asked.length, n + 1, "and read once for one that does");
    close();
    withoutMovement();
    let walked = 0;
    canvas.tokens.placeables = [{ get bounds() { walked++; return { contains: () => false }; } }];
    rightClick();
    assert.equal(menuEl(), null);
    assert.equal(walked, 0, "no hit test for a user who can get no menu");
  } finally {
    canvas.tokens.placeables = [];
    F.become({ userId: IDS.gm });
    withoutMovement();
  }
});

test("canvasTearDown closes the menu; no errors on the way", () => {
  rightClick();
  assert.ok(menuEl());
  F.fire("canvasTearDown", canvas);
  assert.equal(menuEl(), null);
  assert.deepEqual(F.hookErrors, []);
  assert.deepEqual(consoleLines, []);
});

test("uninstall removes the board listeners", () => {
  game.modules.get(MODULE).api.uninstall();
  assert.equal(board.listenerCount("pointerup"), 1, "only PIXI's stand-in is left");
  assert.equal(doc.documentElement.listeners.length, 0);
  assert.equal(wrap.listenerCount("contextmenu"), 0);
  assert.equal(board.dataset.ppiBound, undefined);
});
