// 0.5.0 — the party stash's three buttons in the loot window, with pentaryn-stash active and without it,
// and the ledger's exception for its moves. The stash here is a stand-in with the shapes of its
// api-manifest.mjs; what is tested is what this module asks, shows and hides.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readJSON } from "./kit/harness.mjs";
import { el } from "./fixtures/dom.mjs";
import { GM, PLAYER, addScene, dropbinWorld, ip, makeActor } from "./fixtures/world.mjs";
import { LOOT_MODES, lootAllState, stashLootGate } from "../loot-core.mjs";
import { shouldCaptureDelete } from "../ledger-core.mjs";

mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.UTC(2026, 11, 21, 12) });

const F = await dropbinWorld();
const menus = [];
class FakeContextMenu {
  constructor(container, selector, menuItems, options) { menus.push({ container, selector, menuItems, options }); }
}
F.foundry.applications.ux = { ContextMenu: FakeContextMenu };

const ann = makeActor(F, { id: "actorAnn00000001", name: "Ann", ownership: { default: 0, [PLAYER]: 3 } }, { items: [{ id: "itemSword0000001", name: "Sword", type: "weapon", system: { quantity: 1 } }] });
Object.defineProperty(ann, "isOwner", { value: true, configurable: true });
const goblin = makeActor(F, { id: "actorGoblin00001", name: "Goblin", type: "npc", flags: ip({ enabled: true, type: "pile" }) },
  { items: [{ id: "itemPotion000001", name: "Potion of Healing", type: "consumable" }, { id: "itemPlate0000001", name: "Plate Armor", type: "equipment" }] });
const scene = addScene(F, { id: "sceneCrypt000001", name: "Crypt", tokens: [{ id: "tokGoblin0000001", name: "Goblin", flags: {} }] });

await import("../dropbin.mjs");
F.fire("init");
F.fire("socketlib.ready");
const flush = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
const keepLog = console.log;
console.log = () => {};
F.fire("ready");
await flush();
console.log = keepLog;

/* ── the stand-in stash ─────────────────────────────────────────────────────────────────────────── */

const yes = { ok: true, code: null };
const no = (code, reason) => ({ ok: false, code, reason });
let may, answer, asked, sent;
const stash = {
  canLoot: q => { asked.push(q); if (may instanceof Error) throw may; return { ...(typeof may === "function" ? may(q) : may), inReach: [] }; },
  loot: async q => { sent.push(q); return typeof answer === "function" ? answer() : answer; },
};
const withStash = (on = true) => {
  may = { share: yes, carry: yes, keep: yes };
  answer = { ok: true, mode: "share", got: [], left: [], emptied: false };
  asked = [];
  sent = [];
  if (on) game.modules.set("pentaryn-stash", { id: "pentaryn-stash", active: true, api: stash });
  else game.modules.delete("pentaryn-stash");
};
const toasts = from => F.calls.slice(from).filter(c => c.op === "notify").map(c => [c.level, c.message]);

/** A loot window as Item Piles 3.3.4 builds it: a row per item, the footer with Split and Leave. */
function openWindow({ actor = goblin, recipient = ann, data = null } = {}) {
  if (data) actor.flags["item-piles"].data = data;
  const row = item => el("div", { className: "item-piles-item-row", children: [el("button", { className: "item-piles-item-take-button" })], dataset: { name: item.name } });
  const rows = [...actor.items].map(item => [item, row(item)]);
  const footer = el("footer", { className: "sheet-footer", children: [el("button", { children: [el("i", { className: "fas fa-handshake" })] }), el("button", { children: [el("i", { className: "fas fa-sign-out-alt" })] })] });
  const root = el("div", { className: "item-pile-inventory", children: [...rows.map(([, r]) => r), footer] });
  root.root = true;
  const app = { actor, element: root, recipient };
  const from = menus.length;
  for (const [item, r] of rows) F.fire("item-piles-renderPileItem", r, item);
  F.fire("renderItemPileInventoryApp", app);
  const box = footer.querySelector(".pd-loot-stash");
  return { app, root, footer, box, rows: rows.map(([, r]) => r), menus: menus.slice(from), buttons: box?.children ?? [] };
}
const looks = w => w.buttons.map(b => [b.dataset.mode, b.disabled, b.dataset.tooltip]);
const refresh = () => { F.fire("pentaryn-stash.changed", { kinds: ["reach"] }); mock.timers.tick(60); };
const asPlayer = async fn => { F.become({ userId: PLAYER }); try { return await fn(); } finally { F.become({ userId: GM }); } };
const PILE = Object.freeze({ enabled: true, type: "pile" });

/* ── the rules ──────────────────────────────────────────────────────────────────────────────────── */

test("stashLootGate: Loot all's rules, but a player keeps grey buttons on a chest locked under their eyes; a closed lid hides nothing", () => {
  const chest = { enabled: true, type: "container" };
  const rows = [
    [{ pileData: PILE, hasRecipient: true }, true, ""],
    [{ pileData: PILE, hasRecipient: true, isGM: true }, true, ""],
    [{ pileData: PILE }, true, "noCharacter"],
    [{ pileData: PILE, isGM: true }, false, ""],
    [{ pileData: { ...chest, locked: true }, hasRecipient: true }, true, ""],
    [{ pileData: { ...chest, locked: true }, hasRecipient: true, isGM: true }, false, ""],
    [{ pileData: { ...chest, closed: true }, hasRecipient: true, isGM: true }, true, ""],
    [{ pileData: { ...chest, closed: true }, hasRecipient: true }, true, ""],
    [{ pileData: { ...chest, closed: true, locked: true }, hasRecipient: true, isGM: true }, false, ""],
    [{ pileData: { enabled: true, type: "merchant" }, hasRecipient: true }, false, ""],
    [{ pileData: { enabled: true, type: "vault" }, hasRecipient: true }, false, ""],
    [{ pileData: { enabled: false, type: "pile" }, hasRecipient: true }, false, ""],
    [undefined, false, ""],
  ];
  for (const [input, show, reason] of rows) assert.deepEqual(stashLootGate(input), { show, reason }, JSON.stringify(input));
  // where Loot all may be pressed, the three may too
  for (const isGM of [true, false]) for (const type of ["pile", "container", "merchant"]) for (const locked of [true, false]) for (const closed of [true, false]) {
    const q = { pileData: { enabled: true, type, locked, closed }, hasRecipient: true, isGM };
    if (lootAllState(q).show) assert.equal(stashLootGate(q).show, true, JSON.stringify(q));
  }
});

test("the ledger: a stash move is no loss, whatever the option carries; any other delete still is", () => {
  const base = { userId: "u", selfId: "u", actor: { documentName: "Actor", type: "character" }, item: { system: { quantity: 1 } }, characterType: "character", isPile: () => false };
  assert.equal(shouldCaptureDelete({ ...base, options: { pentarynStash: "request000000001" } }), false);
  assert.equal(shouldCaptureDelete({ ...base, options: { pentarynStash: true } }), false, "the importer clearing a copy a sync put back");
  assert.equal(shouldCaptureDelete({ ...base, options: {} }), true);
  assert.equal(shouldCaptureDelete({ ...base, options: undefined }), true);
});

test("the ledger, through preDeleteItem: the stash's delete writes nothing, the next one is recorded", async () => {
  const writes = () => F.calls.filter(c => c.op === "settings.set").length;
  const before = writes();
  console.log = () => {};
  try {
    assert.equal(Hooks.call("preDeleteItem", ann.items.get("itemSword0000001"), { pentarynStash: "request000000001" }, GM), true, "never a veto");
    await flush();
    assert.equal(writes(), before);
    Hooks.call("preDeleteItem", ann.items.get("itemSword0000001"), {}, GM);
    await flush();
    assert.equal(writes(), before + 2, "counter and log");
  } finally {
    console.log = keepLog;
  }
});

/* ── without the stash ──────────────────────────────────────────────────────────────────────────── */

test("without pentaryn-stash: Loot all as ever, no class, no Take…, no menu for a player", async () => {
  for (const gone of [() => withStash(false), () => { withStash(); game.modules.set("pentaryn-stash", { id: "pentaryn-stash", active: false }); },
    () => { withStash(); game.modules.set("pentaryn-stash", { id: "pentaryn-stash", active: true, api: { version: "0.0.1" } }); }]) {
    gone();
    const w = openWindow({ data: PILE });
    assert.equal(w.box, null);
    assert.equal(w.root.className, "item-pile-inventory");
    assert.equal(w.root.querySelector(".pd-loot-more"), null);
    const all = w.footer.querySelector(".pd-loot-all");
    assert.deepEqual([all.innerHTML, all.disabled, all.dataset.tooltip, w.footer.children.indexOf(all)], ['<i class="fas fa-hand-holding"></i> Loot all', false, "Take everything into Ann's inventory", 1]);
    assert.deepEqual(w.menus.map(m => [m.selector, m.menuItems.map(e => e.label), m.options]), [[".item-piles-item-row[data-pd-item-uuid]", ["Never loot this"], { jQuery: false, fixed: true }]]);
    const p = await asPlayer(() => openWindow());
    assert.equal(p.menus.length, 0);
    assert.deepEqual(p.rows.map(r => [Object.keys(r.dataset), r.children.length]), [[["name"], 1], [["name"], 1]], "a player's rows are untouched");
  }
});

/* ── the footer ─────────────────────────────────────────────────────────────────────────────────── */

test("with the stash: three buttons on a line of their own, no Loot all, Item Piles' own controls hidden by a class", async () => {
  withStash();
  const w = await asPlayer(() => openWindow({ data: PILE }));
  assert.equal(w.footer.querySelector(".pd-loot-all"), null);
  assert.equal(w.footer.children[0], w.box);
  assert.equal(w.footer.children.length, 3, "Item Piles' buttons are hidden by the class, not taken out");
  assert.deepEqual(w.buttons.map(b => b.innerHTML.replace(/<.*> /, "")), ["Share the load", "I'll carry it", "Keep it"]);
  assert.deepEqual(looks(w), [
    ["share", false, "Split between everyone in reach, by who can carry it. It goes in the party stash; coins go in the Party Purse."],
    ["carry", false, "You carry it for the party. It goes in the party stash; coins go in the Party Purse."],
    ["keep", false, "Yours alone, not shared with the party. Coins go in your own purse."],
  ]);
  assert.deepEqual([w.root.classList.contains("pd-stash-window"), w.root.classList.contains("pd-stash-rows"), w.root.classList.contains("pd-stash-heap")], [true, true, true]);
  const chest = await asPlayer(() => openWindow({ data: { enabled: true, type: "container" } }));
  assert.equal(chest.root.classList.contains("pd-stash-heap"), false, "coins may still be put into a chest");
  await asPlayer(() => openWindow({ data: PILE }));
  assert.deepEqual(asked.at(-1), { pile: goblin, actor: ann, items: null });
  F.fire("renderItemPileInventoryApp", w.app);
  assert.equal(w.footer.querySelectorAll(".pd-loot-stash").length, 1, "a second render adds none");
});

test("each button is grey with the stash's own reason, and changes when the stash says something changed", async () => {
  withStash();
  may = { share: no("IN_COMBAT", "In a fight, ask the GM."), carry: yes, keep: yes };
  await asPlayer(() => {
    const w = openWindow({ data: PILE });
    assert.deepEqual(looks(w).map(([m, off]) => [m, off]), [["share", true], ["carry", false], ["keep", false]]);
    assert.equal(w.buttons[0].dataset.tooltip, "In a fight, ask the GM.");
    may = { share: yes, carry: no("BAD_ARGS", ""), keep: yes };
    refresh();
    assert.deepEqual(looks(w).map(([m, off]) => [m, off]), [["share", false], ["carry", true], ["keep", false]]);
    assert.equal(w.buttons[1].dataset.tooltip, "BAD_ARGS", "a refusal without a sentence still says something");
  });
});

test("a closed, unlocked chest keeps the buttons, for a player and for a GM, with the stash and without", async () => {
  const chest = { enabled: true, type: "container", closed: true };
  for (const as of [asPlayer, fn => fn()]) {
    withStash();
    const w = await as(() => openWindow({ data: chest }));
    assert.deepEqual([w.box.hidden, ...w.buttons.map(b => b.disabled)], [false, false, false, false]);
    withStash(false);
    const all = (await as(() => openWindow({ data: chest }))).footer.querySelector(".pd-loot-all");
    assert.deepEqual([all.hidden, all.disabled], [false, false]);
  }
});

test("a chest locked under a player's eyes: grey with the reason; the GM's window goes back to Item Piles' own", async () => {
  withStash();
  const shut = no("PILE_LOCKED", "Goblin is locked.");
  const chest = { enabled: true, type: "container" };
  await asPlayer(() => {
    const w = openWindow({ data: chest });
    goblin.flags["item-piles"].data = { ...chest, locked: true };
    may = { share: shut, carry: shut, keep: shut };
    refresh();
    assert.deepEqual(looks(w), LOOT_MODES.map(m => [m, true, "Goblin is locked."]));
    assert.equal(w.root.classList.contains("pd-stash-window"), true, "Item Piles' Take does not come back");
  });
  const w = openWindow();
  assert.deepEqual([w.box.hidden, w.root.classList.contains("pd-stash-window"), w.root.classList.contains("pd-stash-rows")], [true, false, false]);
});

test("nobody to loot into: a player's buttons say so without asking the stash; a GM sees none", async () => {
  withStash();
  const isOwner = v => Object.defineProperty(ann, "isOwner", { value: v, configurable: true });
  isOwner(false);
  try {
    const p = await asPlayer(() => openWindow({ recipient: null, data: PILE }));
    assert.deepEqual(looks(p), LOOT_MODES.map(m => [m, true, "You need a character of your own to loot into. Ask the GM to assign one."]));
    assert.equal(openWindow({ recipient: null }).box.hidden, true);
    assert.deepEqual(asked, []);
  } finally {
    isOwner(true);
  }
});

test("Item Piles' editing window (no recipient) keeps its Remove and quantity boxes", async () => {
  withStash();
  const w = await asPlayer(() => openWindow({ recipient: null, data: PILE }));
  assert.deepEqual([w.root.classList.contains("pd-stash-window"), w.root.classList.contains("pd-stash-rows")], [true, false]);
});

test("a stash that cannot answer leaves the window to Item Piles, with one warning", async () => {
  withStash();
  may = new Error("NOT_BUILT");
  const warns = [];
  const keep = console.warn;
  console.warn = (...a) => warns.push(a[0]);
  try {
    await asPlayer(() => {
      const w = openWindow({ data: PILE });
      refresh();
      assert.deepEqual([w.box.hidden, w.root.classList.contains("pd-stash-window")], [true, false]);
    });
  } finally {
    console.warn = keep;
  }
  assert.equal(warns.length, 1);
  assert.match(warns[0], /^pentaryn-dropbin \| /);
});

test("another character picked in the window (Item Piles' Change): the buttons are asked for and painted again", async () => {
  const bea = makeActor(F, { id: "actorBea00000001", name: "Bea", ownership: { default: 0, [PLAYER]: 3 } });
  Object.defineProperty(bea, "isOwner", { value: true, configurable: true });
  const pick = (w, actor) => { w.app.recipient = actor; w.root.fire("change"); mock.timers.tick(60); };
  withStash(false);
  await asPlayer(() => {
    const w = openWindow({ data: PILE });
    pick(w, bea);
    assert.equal(w.footer.querySelector(".pd-loot-all").dataset.tooltip, "Take everything into Bea's inventory");
  });
  withStash();
  const { canLoot } = stash;
  const far = no("PILE_FAR", "Goblin is too far away.");
  stash.canLoot = q => { may = q.actor === bea ? { share: yes, carry: yes, keep: yes } : { share: far, carry: far, keep: far }; return canLoot(q); };
  try {
    await asPlayer(() => {
      const w = openWindow({ data: PILE });
      F.fire("renderItemPileInventoryApp", w.app);
      assert.deepEqual(w.buttons.map(b => b.disabled), [true, true, true]);
      assert.equal(w.root.listeners.change?.length, 1, "one listener, however often the window renders");
      pick(w, bea);
      assert.deepEqual(w.buttons.map(b => b.disabled), [false, false, false]);
    });
  } finally {
    stash.canLoot = canLoot;
  }
  F.game.actors.delete(bea.id);
});

test("a window whose footer is not where Item Piles 3.3.4 has it: one warning a page load; none for a window that is closed by then", () => {
  withStash();
  const open = () => {
    const root = el("div", { className: "item-pile-inventory" });
    root.root = true;
    F.fire("renderItemPileInventoryApp", { actor: goblin, element: root, recipient: ann });
    return root;
  };
  const wait = () => { for (let i = 0; i < 21; i++) mock.timers.tick(100); };
  const warns = [];
  const keep = console.warn;
  console.warn = (...a) => warns.push(a[0]);
  try {
    open().root = false;
    wait();
    assert.deepEqual(warns, []);
    open();
    wait();
    open();
    wait();
  } finally {
    console.warn = keep;
  }
  assert.equal(warns.length, 1);
  assert.match(warns[0], /^pentaryn-dropbin \| loot window not recognised: no "footer\.sheet-footer" \(Item Piles .+\); no loot buttons$/);
});

/* ── a press ────────────────────────────────────────────────────────────────────────────────────── */

test("a press asks for the whole pile, coins too; all three wait until the answer is there", async () => {
  withStash();
  await asPlayer(async () => {
    const w = openWindow({ data: PILE });
    const from = F.calls.length;
    let done;
    answer = () => new Promise(r => { done = r; });
    w.buttons[0].click();
    w.buttons[2].click();
    assert.deepEqual(sent, [{ pile: goblin, mode: "share", actor: ann, items: null }], "one press, one request");
    assert.deepEqual(w.buttons.map(b => b.disabled), [true, true, true]);
    done({ ok: true, mode: "share", got: [], left: [], emptied: true });
    await flush();
    assert.deepEqual(w.buttons.map(b => b.disabled), [false, false, false]);
    assert.deepEqual(toasts(from), [], "the stash whispers who got what");
    assert.equal(F.calls.slice(from).some(c => c.op === "transferEverything"), false);
  });
});

test("after a press: a refusal in the stash's words, what stayed behind by name, a throw as an error", async () => {
  withStash();
  await asPlayer(async () => {
    const w = openWindow({ data: PILE });
    const say = async (a, i = 1) => { const from = F.calls.length; answer = a; w.buttons[i].click(); await flush(); return toasts(from); };
    assert.deepEqual(await say(no("NO_GM", "No GM connected.")), [["warn", "No GM connected."]]);
    assert.deepEqual(await say({ ok: true, got: [], left: [{ name: "Plate Armor", quantity: 1 }, { name: "Iron Bar", quantity: 4 }], emptied: false }, 0), [["info", "Left behind: Plate Armor, 4 × Iron Bar"]]);
    const keep = console.warn;
    console.warn = () => {};
    try {
      assert.deepEqual((await say(() => { throw new Error("socket"); })).map(t => t[0]), ["error"]);
    } finally {
      console.warn = keep;
    }
    assert.equal(w.buttons[0].disabled, false, "and it can be pressed again");
  });
});

test("kept more than they can carry: a warning on their own screen, since the whisper goes to the GM alone; the other buttons whisper it", async () => {
  withStash();
  await asPlayer(async () => {
    const w = openWindow({ data: PILE });
    const got = over => ({ ok: true, got: [{ id: ann.id, name: "Ann", items: [], coins: {}, over }], left: [], emptied: true });
    const say = async (i, over) => { const from = F.calls.length; answer = got(over); w.buttons[i].click(); await flush(); return toasts(from); };
    assert.deepEqual(await say(2, 12.5), [["warn", "Ann is now 12.5 lb over the carrying limit."]]);
    assert.deepEqual([await say(2, 0), await say(1, 12.5)], [[], []]);
  });
});

test("greyed between the paint and the press: the reason, and nothing is sent", async () => {
  withStash();
  await asPlayer(async () => {
    const w = openWindow({ data: PILE });
    may = { share: no("PILE_FAR", "Goblin is too far away."), carry: yes, keep: yes };
    const from = F.calls.length;
    w.buttons[0].click();
    await flush();
    assert.deepEqual([toasts(from), sent], [[["warn", "Goblin is too far away."]], []]);
  });
});

test("a body with its own token is named by the token; a linked one by its actor", async () => {
  withStash();
  const token = scene.tokens.get("tokGoblin0000001");
  const own = Object.create(goblin);
  Object.defineProperties(own, { isToken: { value: true }, token: { value: token }, items: { value: goblin.items } });
  await asPlayer(async () => {
    const w = openWindow({ actor: own, data: PILE });
    w.buttons[2].click();
    await flush();
  });
  assert.equal(asked[0].pile, token);
  assert.equal(sent[0].pile, token);
});

/* ── one item ───────────────────────────────────────────────────────────────────────────────────── */

test("each row gets one Take… and one menu, for a player too; the GM's keeps Never loot this", async () => {
  withStash();
  const p = await asPlayer(() => openWindow({ data: PILE }));
  assert.equal("tooltip" in p.rows[0].querySelector(".pd-loot-more").dataset, false, "core would show it again, over the menu");
  assert.deepEqual(p.rows.map(r => [r.dataset.pdItemUuid, r.querySelectorAll(".pd-loot-more").length]), [...goblin.items].map(i => [i.uuid, 1]));
  await asPlayer(() => F.fire("item-piles-renderPileItem", p.rows[0], [...goblin.items][0]));
  assert.equal(p.rows[0].querySelectorAll(".pd-loot-more").length, 1, "Item Piles fires a row's hook on every change");
  assert.deepEqual(p.menus.map(m => [m.selector, m.options.eventName, m.menuItems.map(e => e.label)]), [
    [".item-piles-item-row[data-pd-item-uuid]", "contextmenu", ["Share the load", "I'll carry it", "Keep it"]],
    [".pd-loot-more", "click", ["Share the load", "I'll carry it", "Keep it"]],
  ]);
  const g = openWindow();
  assert.deepEqual(g.menus.map(m => m.menuItems.map(e => e.label)), Array(2).fill(["Share the load", "I'll carry it", "Keep it", "Never loot this"]));
  const more = g.rows[0].querySelector(".pd-loot-more");
  assert.deepEqual(g.menus[1].menuItems.slice(3).map(e => e.visible(more)), [true], "from the button as well");
});

test("a choice in the menu: that item only, no coins; grey ones say why and send nothing", async () => {
  withStash();
  may = { share: no("IN_COMBAT", "In a fight, ask the GM."), carry: yes, keep: yes };
  await asPlayer(async () => {
    const w = openWindow({ data: PILE });
    for (const [menu, target] of [[w.menus[0], w.rows[0]], [w.menus[1], w.rows[0].querySelector(".pd-loot-more")]]) {
      menu.options.onOpen(target);
      assert.deepEqual(menu.menuItems.map(e => [e.label, e.classes, e.visible(target)]), [
        ["Share the load: In a fight, ask the GM.", "pd-loot-off", true], ["I'll carry it", "", true], ["Keep it", "", true]]);
      sent = [];
      const from = F.calls.length;
      menu.menuItems[0].onClick({}, target);
      await flush();
      assert.deepEqual([sent, toasts(from)], [[], [["warn", "In a fight, ask the GM."]]]);
      menu.menuItems[2].onClick({}, target);
      await flush();
      assert.deepEqual(sent, [{ pile: goblin, mode: "keep", actor: ann, items: ["itemPotion000001"] }]);
    }
    may = { share: yes, carry: yes, keep: yes };
    w.menus[0].options.onOpen(w.rows[0]);
    assert.deepEqual([w.menus[0].menuItems[0].label, w.menus[0].menuItems[0].classes], ["Share the load", ""], "asked again each time it opens");
  });
});

test("an item that can never be loot is grey in the menu, in the stash's words, and sends nothing; one that is gone offers nothing and loses its Take…", async () => {
  withStash();
  const never = no("NOT_LOOTABLE", "That cannot be taken from here.");
  may = ({ items }) => Object.fromEntries(LOOT_MODES.map(mode => [mode, items?.includes("itemRend00000001") ? never : yes]));
  const body = makeActor(F, { id: "actorWolf0000001", name: "Wolf", type: "npc", flags: ip(PILE) }, { items: [{ id: "itemRend00000001", name: "Rend", type: "weapon" }] });
  await asPlayer(async () => {
    const w = openWindow({ actor: body });
    const [menu] = w.menus;
    assert.deepEqual(w.buttons.map(b => b.disabled), [false, false, false], "the pile as a whole may be looted");
    menu.options.onOpen(w.rows[0]);
    assert.deepEqual(asked.at(-1), { pile: body, actor: ann, items: ["itemRend00000001"] });
    assert.deepEqual(menu.menuItems.map(e => e.label), ["Share the load", "I'll carry it", "Keep it"].map(l => `${l}: That cannot be taken from here.`));
    const from = F.calls.length;
    menu.menuItems[2].onClick({}, w.rows[0]);
    await flush();
    assert.deepEqual([sent, toasts(from)], [[], [["warn", "That cannot be taken from here."]]]);
    assert.equal(w.rows[0].classList.contains("pd-loot-gone"), false);
    body.items.delete("itemRend00000001");
    F.fire("deleteItem", {}, {}, GM);
    mock.timers.tick(60);
    assert.equal(w.rows[0].classList.contains("pd-loot-gone"), true);
    menu.options.onOpen(w.rows[0]);
    assert.deepEqual(menu.menuItems.map(e => e.visible(w.rows[0])), [false, false, false]);
  });
});

test("the window's hidden controls are the ones Item Piles has (SELECTORS), and every rule needs a class of ours", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../styles/dropbin.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap(m => m[1].split(/,\s*\n/)).map(s => s.trim());
  assert.ok(selectors.length > 8);
  for (const s of selectors) assert.match(s, /^\.pd-/, s);
  const { SELECTORS } = await import("../piles.mjs");
  for (const part of [SELECTORS.footer, SELECTORS.nativeTakeAllIcon, SELECTORS.itemRow]) assert.ok(css.includes(part), part);
});

const CONTRACT = new URL("../../pentaryn-stash/test/golden/describe.json", import.meta.url);
test("the real stash publishes what is asked of it", { skip: !existsSync(CONTRACT) }, () => {
  const rows = Object.fromEntries(readJSON(CONTRACT).methods.map(m => [m.path, m]));
  for (const mode of LOOT_MODES) assert.ok(rows.canLoot.returns.includes(`${mode}: { ok`), mode);
  assert.match(rows.loot.params[0].type, /pile: Token\|Actor\|uuid, mode: share\|carry\|keep.*items\?: ids\|null/);
  assert.match(rows.loot.returns, /left: \[\{ name, quantity \}\]/);
  assert.match(rows.canLoot.params[0].type, /pile: Token\|Actor\|uuid.*items\?: ids\|null/);
});

test("a pile's thing dragged onto a sheet or into a bag is refused with a word: the sheet would copy it and leave the pile full", async () => {
  const potion = { type: "Item", uuid: [...goblin.items][0].uuid }, own = { type: "Item", uuid: ann.items.get("itemSword0000001").uuid };
  const bag = { documentName: "Item", parent: ann };
  const drop = (data, onto = ann) => Hooks.call("dropActorSheetData", onto, {}, data);
  goblin.flags["item-piles"].data = PILE;
  withStash();
  await asPlayer(() => {
    const from = F.calls.length;
    assert.equal(drop(potion), false);
    assert.equal(Hooks.call("dnd5e.dropItemSheetData", bag, {}, potion), false);
    assert.deepEqual(toasts(from), Array(2).fill(["warn", "Dragging does not take it. Press Take… on it, and choose: share it, carry it for the party, or keep it."]));
    for (const type of ["merchant", "vault"]) {
      goblin.flags["item-piles"].data = { enabled: true, type };
      assert.equal(drop(potion), false, type);
    }
    goblin.flags["item-piles"].data = PILE;
    withStash(false);
    assert.equal(drop(potion), false);
    assert.deepEqual(toasts(from).slice(2), Array(3).fill(["warn", "Dragging does not take it. Use the buttons in its window."]), "a shop's window, and every window without the stash");
    // everything else is the sheet's own business
    const quiet = F.calls.length;
    for (const data of [own, { type: "Item", uuid: "Compendium.dnd5e.items.Item.gone000000000000" }, { type: "Item" }, { type: "ActiveEffect", uuid: potion.uuid }, null]) assert.equal(drop(data), true, JSON.stringify(data));
    assert.equal(drop(potion, goblin), true, "the pile's own sheet");
    assert.deepEqual(toasts(quiet), []);
  });
  assert.equal(drop(potion), true, "the GM copies as before");
});

test("uninstall forgets the windows and leaves no hook", () => {
  game.pentaryn.dropbin.uninstall();
  assert.deepEqual(F.listeners(), {});
  withStash();
  mock.timers.tick(100);
  assert.deepEqual(asked, []);
});
