// The character sheet: the header button, the icon on an inventory row and the item menu, down to
// the query that reaches the GM; and the four questions the window asks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDS, boot, settle, toasts } from "./fixtures/window.mjs";
import { El } from "./fixtures/dom.mjs";
import { pinHeroes } from "./fixtures/world.mjs";
import { MODULE } from "../stash-core.mjs";

const { F, published } = await boot();
const { askCoins, askConfirm, askGroup, askQuantity } = await import("../ask-dialog.mjs");
const { bram, dell, uBram, uDell } = IDS;
pinHeroes();

const body = new El("body");
globalThis.HTMLElement = El;   // what the kit's htmlRoot() asks a render hook's element to be
globalThis.document = { createElement: tag => new El(tag), querySelectorAll: selector => body.querySelectorAll(selector) };

const sent = [];
let reply = { ok: true };
for (const path of ["share", "unshare"]) {
  CONFIG.queries[`${MODULE}.${path}`] = async data => {
    sent.push([path, data.items]);
    return reply;
  };
}

CONFIG.queries[`${MODULE}.sell.set`] = async data => {
  sent.push(["sell.set", data.item, data.on]);
  return { ok: true };
};

/** A hero's actor with the collection and ownership a sheet relies on. */
function actorOf(id, type = "character") {
  const actor = game.actors.get(id);
  actor.type = type;
  actor.items.get = itemId => actor.items.find(i => i.id === itemId);
  if (!Object.getOwnPropertyDescriptor(actor, "isOwner")) {
    Object.defineProperty(actor, "isOwner", { get: () => actor.testUserPermission(game.user, "OWNER"), configurable: true });
  }
  return actor;
}
const item = (hero, name) => actorOf(hero).items.find(i => i.name === name);

/** What dnd5e draws, as far as this module looks: a bag is a picture above the rows, never a row (dnd5e 6 containers.hbs). */
function sheet(actor) {
  const root = new El("div", { class: "application" });
  body.append(root);
  const header = new El("header", { class: "window-header" });
  header.append(new El("h1"), new El("button", { "data-action": "toggleControls" }));
  const inventory = new El("dnd5e-inventory", { class: "inventory-element" });
  const bags = new El("ul", { class: "containers" });
  const used = [];
  for (const doc of actor.items) {
    if (doc.type === "container") {
      const tile = new El("li", { class: "container", "data-item-id": doc.id });
      const open = new El("a", { class: "item-action", "data-action": "showDocument" });
      tile.addEventListener("click", () => used.push(doc.name));
      tile.append(open);
      bags.append(tile);
      continue;
    }
    const li = new El("li", { class: "item", "data-item-id": doc.id });
    const row = new El("div", { class: "item-row" });
    const name = new El("div", { class: "item-name item-action", "data-action": "use" });
    name.addEventListener("click", () => used.push(doc.name));
    row.append(name);
    li.append(row);
    inventory.append(li);
  }
  root.append(header, bags, inventory);
  const app = { actor, document: actor, element: root };
  const render = () => F.fire("renderBaseActorSheet", app, root);
  const icon = name => root.querySelector(`[data-item-id="${actor.items.find(i => i.name === name).id}"]`).querySelector(".pst-share");
  return { root, header, used, render, icon };
}

test("the header button: once, before the controls, owners' characters only; it opens that character's stash", async () => {
  F.become({ userId: uBram });
  const opened = [];
  const mine = sheet(actorOf(bram));
  mine.render();
  mine.render();
  const buttons = mine.header.querySelectorAll(".pst-sheet-open");
  assert.equal(buttons.length, 1);
  assert.deepEqual(mine.header.children.map(c => c.tag), ["h1", "button", "button"]);
  assert.equal(mine.header.children[1], buttons[0]);
  assert.equal(buttons[0].dataset.tooltipText, "Party stash");
  const { StashApp } = await import("../stash-app.mjs");
  const render = StashApp.prototype.render;
  StashApp.prototype.render = function (options) { opened.push(this.actor); return render.call(this, options); };
  buttons[0].fire("click");
  await settle(5);
  StashApp.prototype.render = render;
  assert.deepEqual(opened, [`Actor.${bram}`], "the window, as this character");
  let reached = false;
  mine.header.addEventListener("dblclick", () => { reached = true; });
  buttons[0].fire("dblclick");
  assert.equal(reached, false, "a double press does not minimise the sheet");

  const theirs = sheet(actorOf(dell));
  theirs.render();
  assert.equal(theirs.header.querySelector(".pst-sheet-open"), null, "not an owner");
  assert.equal(theirs.root.querySelector(".pst-share"), null);
  const monster = sheet(actorOf(IDS.sol, "npc"));
  F.become({ userId: IDS.gm });
  monster.render();
  assert.equal(monster.root.querySelector(".pst-sheet-open"), null);
  assert.equal(monster.root.querySelector(".pst-share"), null);
  actorOf(IDS.sol);
});

test("row icons: lit when shared, faint when private, none for what cannot be in the stash", () => {
  F.become({ userId: uBram });
  const s = sheet(actorOf(bram));
  s.render();
  s.render();
  assert.equal(s.root.querySelectorAll(".pst-share").length, 2, "once each, and none on natural claws");
  assert.ok(s.icon("Rope").classList.contains("pst-on"));
  assert.equal(s.icon("Rope").dataset.tooltipText, "Shared with the party. Click to make private.");
  assert.ok(!s.icon("Love Letter").classList.contains("pst-on"));
  assert.equal(s.icon("Love Letter").dataset.tooltipText, "Share with party");
  assert.equal(s.icon("Claws"), null);

  F.become({ userId: uDell });
  const d = sheet(actorOf(dell));
  d.render();
  assert.deepEqual([d.icon("Bedroll").classList.contains("pst-on"), d.icon("Bedroll").classList.contains("pst-locked")], [true, true]);
  assert.equal(d.icon("Bedroll").dataset.tooltipText, "It is in Backpack, which is shared. Take it out first.");
  assert.equal(d.icon("Cloak").dataset.tooltipText, "Take it off first: something equipped or attuned cannot be shared.");
});

test("a bag has its icon on its picture, once, and a press shares it without opening it", async () => {
  F.become({ userId: uDell });
  sent.length = 0;
  reply = { ok: true };
  const d = sheet(actorOf(dell));
  d.render();
  d.render();
  const tile = d.root.querySelector(`.containers [data-item-id="${item(dell, "Backpack").id}"]`);
  assert.equal(tile.querySelectorAll(".pst-share").length, 1);
  const icon = d.icon("Backpack");
  assert.deepEqual([icon.classList.contains("pst-on"), icon.classList.contains("pst-on-bag")], [true, true]);
  icon.fire("click");
  await settle(5);
  assert.deepEqual(sent, [["unshare", item(dell, "Backpack").uuid]]);
  assert.deepEqual(d.used, []);
});

test("pressing an icon shares or unshares through the GM, and never uses the item", async () => {
  F.become({ userId: uBram });
  F.calls.length = 0;
  sent.length = 0;
  const s = sheet(actorOf(bram));
  s.render();
  reply = { ok: true, shared: ["x"], refused: [], knownBy: [{ id: bram, name: "Bram" }, { id: dell, name: "Dell" }] };
  const event = s.icon("Love Letter").fire("click");
  await settle(5);
  assert.equal(event.prevented, true);
  assert.deepEqual(s.used, []);
  assert.deepEqual(sent, [["share", item(bram, "Love Letter").uuid]]);
  assert.deepEqual(toasts(F), [["info", "Shared. Dell can see it."]]);
  F.calls.length = 0;
  reply = { ok: true, shared: [], unchanged: ["x"], refused: [], knownBy: [] };
  s.icon("Love Letter").fire("click");
  await settle(5);
  assert.deepEqual(toasts(F), [], "it was shared already when the press got there: nobody to name");
  sent.pop();
  reply = { ok: true };
  s.icon("Rope").fire("click");
  await settle(5);
  assert.deepEqual(sent[1], ["unshare", item(bram, "Rope").uuid]);
});

test("a locked icon says why and sends nothing; a refusal from the GM is the toast", async () => {
  F.become({ userId: uDell });
  F.calls.length = 0;
  sent.length = 0;
  const d = sheet(actorOf(dell));
  d.render();
  d.icon("Bedroll").fire("click");
  d.icon("Cloak").fire("click");
  await settle(5);
  assert.equal(sent.length, 0);
  assert.deepEqual(toasts(F).map(t => t[1]), ["It is in Backpack, which is shared. Take it out first.", "Take it off first: something equipped or attuned cannot be shared."]);

  F.become({ userId: uBram });
  const s = sheet(actorOf(bram));
  s.render();
  F.calls.length = 0;
  reply = { ok: false, code: "NO_GM", reason: "No GM connected." };
  s.icon("Love Letter").fire("click");
  await settle(5);
  assert.deepEqual(toasts(F), [["warn", "No GM connected."]]);
});

test("the item menu offers the one that applies, for physical things on a character you own", async () => {
  F.become({ userId: uBram });
  sent.length = 0;
  reply = { ok: true, shared: ["x"], knownBy: [] };
  const entries = doc => {
    const list = [];
    F.fire("dnd5e.getItemContextOptions", doc, list);
    return list;
  };
  assert.deepEqual(entries(item(bram, "Rope")).map(e => e.label), ["PENTARYN_STASH.Menu.private", "PENTARYN_STASH.Market.Sell"]);
  const [share] = entries(item(bram, "Love Letter"));
  assert.equal(share.label, "PENTARYN_STASH.Menu.share");
  F.calls.length = 0;
  share.onClick();
  await settle(5);
  assert.deepEqual(sent, [["share", item(bram, "Love Letter").uuid]]);
  assert.deepEqual(toasts(F), [["info", "Shared. Nobody else is in reach to hear of it."]]);
  assert.deepEqual(entries(item(bram, "Claws")), []);
  assert.deepEqual(entries(item(dell, "Backpack")), [], "not yours");
  assert.deepEqual(entries({ ...item(bram, "Rope"), type: "spell", parent: actorOf(bram), isOwner: true }), []);
  assert.deepEqual(entries({ type: "loot", parent: null, isOwner: true }), [], "a world item");
});

test("the item menu puts a thing in To sell, or keeps it; the Party Purse has no such entry", async () => {
  F.become({ userId: uBram });
  const rope = item(bram, "Rope"), flag = rope.flags[MODULE];
  const entry = () => { const list = []; F.fire("dnd5e.getItemContextOptions", rope, list); return list[1]; };
  sent.length = 0;
  F.calls.length = 0;
  entry().onClick();
  await settle(5);
  flag.sell = { rank: 1, by: bram, at: 1, of: rope.uuid };
  assert.equal(entry().label, "PENTARYN_STASH.Market.Keep");
  entry().onClick();
  await settle(5);
  assert.deepEqual(sent, [["sell.set", rope.uuid, true], ["sell.set", rope.uuid, false]]);
  assert.deepEqual(toasts(F), [["info", "Rope is in To sell now."], ["info", "Rope is not in To sell any more."]]);
  flag.sell = { ...flag.sell, of: "Actor.other.Item.x" };
  assert.equal(entry().label, "PENTARYN_STASH.Market.Sell", "a copy is not marked");
  delete flag.sell;
  flag.purse = true;
  assert.equal(entry(), undefined);
  delete flag.purse;
});

test("a double press on the icon is one change, whether the answer is there already or not", async () => {
  F.become({ userId: uBram });
  const s = sheet(actorOf(bram));
  s.render();
  sent.length = 0;
  F.calls.length = 0;
  let done;
  reply = new Promise(resolve => { done = resolve; });
  s.icon("Love Letter").fire("click", { detail: 1 });
  s.icon("Love Letter").fire("click", { detail: 1 });
  await settle(5);
  assert.equal(sent.length, 1, "one on its way");
  done({ ok: true, shared: ["x"], refused: [], knownBy: [{ id: bram, name: "Bram" }, { id: dell, name: "Dell" }] });
  await settle(5);
  s.icon("Love Letter").fire("click", { detail: 2 });
  await settle(5);
  assert.equal(sent.length, 1, "the second half of a double click");
  assert.deepEqual(toasts(F), [["info", "Shared. Dell can see it."]]);
  reply = { ok: true };
});

test("a pressed icon says at once that it is on its way, on a sheet drawn again too, until the answer: yes, no, an error, none", async () => {
  F.become({ userId: uBram });
  const s = sheet(actorOf(bram));
  s.render();
  const icon = () => s.icon("Love Letter"), pending = () => [icon().classList.contains("pst-pending"), icon().getAttribute("aria-busy")];
  const answers = [["shared", r => r({ ok: true, shared: ["x"], refused: [], knownBy: [] })], ["refused", r => r({ ok: false, code: "IN_COMBAT", reason: "No." })],
    ["the GM's side broke", (_r, no) => no(new Error("disk full"))], ["nobody answered", (_r, no) => no(new Error("operation has timed out"))]];
  for (const [what, end] of answers) {
    let settled;
    reply = new Promise((resolve, reject) => { settled = () => end(resolve, reject); });
    reply.catch(() => {});
    icon().fire("click", { detail: 1 });
    assert.deepEqual(pending(), [true, "true"], `${what}: in the very press`);
    const first = icon();
    first.remove();
    s.render();
    assert.notEqual(icon(), first);
    assert.deepEqual(pending(), [true, "true"], `${what}: drawn again`);
    settled();
    await settle(5);
    assert.deepEqual([...pending(), first.classList.contains("pst-pending")], [false, "false", false], what);
  }
  reply = { ok: true };
  F.become({ userId: uDell });
  const d = sheet(actorOf(dell));
  d.render();
  d.icon("Bedroll").fire("click", { detail: 1 });
  await settle(5);
  assert.equal(d.icon("Bedroll").classList.contains("pst-pending"), false, "refused on the spot");
});

test("no icon and no menu where a press can only be refused: an unpinned character, pinning off, a wild-shaped form", () => {
  F.become({ userId: uBram });
  const entries = doc => { const list = []; F.fire("dnd5e.getItemContextOptions", doc, list); return list; };
  body.nodes.length = 0;
  const s = sheet(actorOf(bram));
  s.render();
  const icons = () => s.root.querySelectorAll(".pst-share").length;
  assert.equal(icons(), 2);
  foundry.applications.instances = new Map([["x", { actor: actorOf(bram), element: s.root }], ["y", { element: new El("div") }], ["z", {}]]);
  const { api } = game.modules.get("pentaryn-pins");
  const { pins, settings } = api;
  const changed = kinds => F.fire("pentaryn-stash.changed", { kinds });
  api.pins = () => pins().filter(p => p.actor.id !== bram);
  changed(["items"]);
  assert.equal(icons(), 2, "asked only when the party changed");
  changed(["party"]);
  assert.deepEqual([icons(), entries(item(bram, "Rope")).length, s.root.querySelectorAll(".pst-sheet-open").length], [0, 0, 1], "the window's button stays: it says why");
  api.pins = pins;
  changed(["party"]);
  assert.equal(icons(), 2, "pinned again");
  api.settings = () => ({ pinning: false });
  changed(["party"]);
  assert.equal(icons(), 0);
  api.settings = settings;
  // pinned by a player who does not own it: their own flag, no member of the party
  api.pins = () => pins().map(p => (p.actor.id === bram ? { ...p, user: { id: uDell } } : p));
  changed(["party"]);
  assert.equal(icons(), 0);
  api.pins = pins;
  const form = actorOf(IDS.sol);
  const flags = form.flags;
  form.flags = { dnd5e: { originalActor: bram } };
  Object.assign(form.ownership, { [uBram]: 3 });
  form.items.push(item(bram, "Rope"));
  const wolf = sheet(form);
  wolf.render();
  assert.equal(wolf.root.querySelectorAll(".pst-share").length, 0, "the beast's own things");
  form.items.pop();
  form.flags = flags;
  delete form.ownership[uBram];
  delete foundry.applications.instances;
});

test("uninstall takes the button and the icons off open sheets", () => {
  F.become({ userId: uBram });
  body.nodes.length = 0;
  const s = sheet(actorOf(bram));
  s.render();
  assert.ok(body.querySelector(".pst-share"));
  published.uninstall();
  assert.equal(body.querySelector(".pst-share"), null);
  assert.equal(body.querySelector(".pst-sheet-open"), null);
  assert.equal(F.listeners("renderBaseActorSheet"), 0);
  assert.equal(F.listeners("dnd5e.getItemContextOptions"), 0);
});

test("the questions: a quantity in range, coins above zero, yes only for yes, a group or back to the guess", async () => {
  F.dialogs.length = 0;
  const q = () => askQuantity({ title: "t", name: "<b>Arrows</b>", max: 5 });
  F.answers.push({ n: "5" });
  assert.equal(await q(), 5);
  assert.doesNotMatch(F.dialogs[0].content, /<b>/, "an item's name is text");
  for (const n of ["0", "6", "2.5", ""]) {
    F.answers.push({ n });
    assert.equal(await q(), null, n);
  }
  assert.equal(await q(), null, "dismissed");
  F.answers.push({ gp: "3", sp: "-1", cp: "2.9" });
  assert.deepEqual(await askCoins({ title: "t", have: "h" }), { gp: 3, cp: 2 });
  F.answers.push({});
  assert.equal(await askCoins({ title: "t", have: "h" }), null);
  F.answers.push(true);
  assert.equal(await askConfirm({ title: "t", content: "c" }), true);
  assert.equal(await askConfirm({ title: "t", content: "c" }), false);
  F.answers.push({ group: "guess" });
  assert.equal(await askGroup({ title: "t", label: "l", groups: [{ id: "unidentified", title: "U" }, { id: "gear", title: "G" }], current: "gear" }), "guess");
  assert.doesNotMatch(F.dialogs.at(-1).content, /unidentified/, "nothing moves into Unidentified");
});
