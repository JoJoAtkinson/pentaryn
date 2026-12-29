// 0.7.0 — a shop's window with the party market of pentaryn-stash: no buyer, Wish on every row, the money on top,
// and a gift that leaves To sell. The hook arguments are those Item Piles 3.3.4 gave in the trial
// (context/plans/party-market-2026-12/trial.md); the stash is a stand-in with the shapes of its api-manifest.mjs.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readJSON } from "./kit/harness.mjs";
import { el } from "./fixtures/dom.mjs";
import { GM, PLAYER, dropbinWorld, ip, makeActor } from "./fixtures/world.mjs";

mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.UTC(2026, 11, 29, 12) });

const F = await dropbinWorld();
const goods = [{ id: "itemCloak0000001", name: "Cloak of Protection", type: "equipment" }, { id: "itemFortune00001", name: "Fortune Telling", type: "loot" }];
const shop = makeActor(F, { id: "actorShop0000001", name: "Curios", type: "npc", flags: ip({ enabled: true, type: "merchant" }) }, { items: goods });
const chest = makeActor(F, { id: "actorChest000001", name: "Chest", type: "npc", flags: ip({ enabled: true, type: "container" }) });
const ann = makeActor(F, { id: "actorAnn00000001", name: "Ann" }, { items: [{ id: "itemRuby00000001", name: "Ruby", type: "loot" }, { id: "itemRope00000001", name: "Rope", type: "loot" }] });
const bob = makeActor(F, { id: "actorBob00000001", name: "Bob" });
const [cloak, fortune] = shop.items, [ruby, rope] = ann.items;

await import("../dropbin.mjs");
F.fire("init");
const flush = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
const keepLog = console.log;
console.log = () => {};
F.fire("ready");
await flush();
console.log = keepLog;

/* ── the stand-in stash: one wish list, one refusal ─────────────────────────────────────────────── */

let wished, asked, sent, refuse, power;
const WISH = "actorAnn00000001.wishCloak0000001";
const stash = {
  market: () => { asked.push("market"); return { power }; },
  canWish: ({ item }) => {
    asked.push(item.name);
    if (item === fortune) return { ok: false, code: "ASK_GM", reason: "Ask the GM for this one.", wish: null };
    return { ok: true, code: null, wish: wished ? WISH : null };
  },
  wish: {
    add: async q => { sent.push(["add", q.item.uuid]); if (refuse) return typeof refuse === "function" ? refuse() : refuse; wished = true; return { ok: true, wish: WISH }; },
    set: async q => { sent.push(["set", q]); wished = false; return { ok: true, wish: WISH }; },
  },
  item: doc => ({ selling: doc === ruby }),
  sell: { set: async q => { sent.push(["sell", q.item.uuid, q.on]); return { ok: true }; } },
  open: async q => { sent.push(["open", q]); return { ok: true, open: true }; },
};
function withStash(api = stash) {
  [wished, asked, sent, refuse, power] = [false, [], [], null, 201000];
  if (api) game.modules.set("pentaryn-stash", { id: "pentaryn-stash", active: true, api });
  else game.modules.delete("pentaryn-stash");
}
const asPlayer = async fn => { F.become({ userId: PLAYER }); try { return await fn(); } finally { F.become({ userId: GM }); } };
const toasts = from => F.calls.slice(from).filter(c => c.op === "notify").map(c => [c.level, c.message]);

/** Item Piles' words, which this stub does not have: _loc answers the key. */
const BUY = _loc("ITEM-PILES.Merchant.BuyItems"), SERVICES = _loc("ITEM-PILES.Merchant.BuyServices");

/** A shop window as Item Piles builds it: the hook of the constructor, each row three times, then the drawn window. */
let last = null;
function openShop(actor = shop) {
  if (last) last.root = false;                            // closed
  const app = { merchant: actor, recipient: ann, options: { classes: [], svelte: { props: { merchant: actor, recipient: ann } } } };
  F.fire("item-piles-openInterface", app, actor, ann, {}, {});
  const rows = [...actor.items].map(() => el("div", { className: "item-piles-item-row", children: [el("div", { className: "item-piles-flexrow sidebar-buttons" })] }));
  const top = el("div", { className: "item-piles-flexrow merchant-top-bar" });
  const tabs = [BUY, SERVICES, "Description"].map(data => Object.assign(el("div", { className: "item item-piles-flexrow", dataset: { tab: "rest" } }), { childNodes: [{ nodeType: 1 }, { nodeType: 3, data: ` ${data} ` }] }));
  const root = el("div", { className: "item-piles-merchant-sheet", children: [el("div", { children: [top, ...tabs, ...rows] })] });
  root.root = true;
  last = root;
  app.elementTarget = root;
  for (let i = 0; i < 3; i++) for (const [n, item] of [...actor.items].entries()) F.fire("item-piles-renderMerchantItem", rows[n], item);
  F.fire("renderMerchantApp", app, [el("div")], {});
  mock.timers.tick(60);
  return { app, root, rows, tabs, wishes: root.querySelectorAll(".pd-shop-wish"), bars: root.querySelectorAll(".pd-shop-bar") };
}
const looks = b => [b.textContent, b.disabled, b.hidden];

test("a player's shop has no buyer, one Wish on each row at its end, and the buying power on top", () => asPlayer(async () => {
  withStash();
  const w = openShop();
  assert.equal(w.app.recipient, false);
  assert.equal(w.app.options.svelte.props.recipient, false);
  assert.deepEqual(w.wishes.map(looks), [["Wish", false, false], ["Ask the GM for this one.", true, false]]);
  assert.ok(w.wishes.every(b => b.parent.matches(".sidebar-buttons")));
  assert.equal(w.bars.length, 1);
  assert.equal(w.root.querySelector(".pd-shop-power").textContent, "Buying power 2,010 gp");
  assert.deepEqual(asked, ["market", "Cloak of Protection", "Fortune Telling"], "the stash is asked once a row, not once a hook");
  F.fire("renderMerchantApp", w.app, [el("div")], {});
  assert.equal(w.root.querySelectorAll(".pd-shop-bar").length, 1, "brought to the front");
  assert.equal(w.root.listeners.drop.length, 1);
  w.root.querySelector(".pd-shop-list").click();
  assert.deepEqual(sent, [["open", { tab: "market" }]]);
}));

test("the tabs do not say Buy, also after Item Piles has written them again; Joe's do", () => asPlayer(async () => {
  withStash();
  const w = openShop(), titles = () => w.tabs.map(t => t.childNodes[1].data.trim());
  assert.deepEqual(titles(), ["Goods", "Services", "Description"]);
  w.tabs[0].childNodes[1].data = BUY;
  F.fire("pentaryn-stash.changed", { kinds: ["market"] });
  mock.timers.tick(60);
  assert.equal(titles()[0], "Goods");
  F.become({ userId: GM });
  assert.equal(openShop().tabs[0].childNodes[1].data.trim(), BUY);
}));

test("a hero who is not ticked: goods and prices as ever, no buying power, and Wish says what to do", () => asPlayer(async () => {
  withStash({ ...stash, market: () => { throw new Error("NOT_TICKED"); }, canWish: () => ({ ok: false, code: "NOT_TICKED", reason: "Tick yourself on the Party tab first.", wish: null }) });
  const { root, wishes: [btn] } = openShop();
  assert.deepEqual([root.querySelector(".pd-shop-power").textContent, looks(btn), btn.dataset.tooltip], ["", ["Wish", true, false], "Tick yourself on the Party tab first."]);
}));

test("Wish puts it on the list, pressing again takes it back; two clicks are one wish", () => asPlayer(async () => {
  withStash();
  const { wishes: [btn] } = openShop();
  btn.click();
  btn.click();
  assert.equal(btn.disabled, true);
  await flush();
  mock.timers.tick(60);
  assert.deepEqual(looks(btn), ["Wished ✓", false, false]);
  btn.click();
  await flush();
  mock.timers.tick(60);
  assert.deepEqual(looks(btn), ["Wish", false, false]);
  assert.deepEqual(sent, [["add", cloak.uuid], ["set", { wish: WISH, quantity: 0 }]]);
}));

test("what the stash answers is said in its words, a crash in ours; the button is back", () => asPlayer(async () => {
  withStash();
  const { wishes: [btn] } = openShop(), from = F.calls.length, warn = console.warn;
  refuse = { ok: false, code: "NO_GM", reason: "No GM connected." };
  btn.click();
  await flush();
  refuse = () => { throw new Error("gone"); };
  console.warn = () => {};
  try { btn.click(); await flush(); } finally { console.warn = warn; }
  mock.timers.tick(60);
  assert.deepEqual(toasts(from), [["warn", "No GM connected."], ["error", "That did not work. Look at the party list before you try again; the console says more."]]);
  assert.deepEqual(looks(btn), ["Wish", false, false]);
}));

test("an open shop follows the party's list and money, not everybody's steps; a closed one asks nothing", () => asPlayer(async () => {
  withStash();
  const { root, wishes: [btn] } = openShop();
  [wished, power, asked] = [true, 5, []];
  F.fire("pentaryn-stash.changed", { kinds: ["reach"] });
  mock.timers.tick(60);
  assert.deepEqual(asked, []);
  F.fire("pentaryn-stash.changed", { kinds: ["load"] });
  mock.timers.tick(60);
  assert.equal(btn.textContent, "Wished ✓");
  assert.equal(root.querySelector(".pd-shop-power").textContent, "Buying power 0.05 gp");
  power = 7;
  F.fire("pentaryn-stash.changed", { kinds: ["market"] });              // the shop's own goods or prices
  mock.timers.tick(60);
  assert.equal(root.querySelector(".pd-shop-power").textContent, "Buying power 0.07 gp");
  root.root = false;
  asked = [];
  F.fire("pentaryn-stash.changed", { kinds: ["load"] });
  mock.timers.tick(60);
  assert.deepEqual(asked, []);
}));

test("a hero dropped on the window does not become the buyer; anything else goes on", () => asPlayer(async () => {
  withStash();
  const { root } = openShop();
  const drop = text => {
    const did = [];
    root.listeners.drop[0]({ dataTransfer: { getData: () => text }, preventDefault: () => did.push("prevent"), stopPropagation: () => did.push("stop") });
    return did;
  };
  assert.deepEqual(drop(JSON.stringify({ type: "Actor", uuid: ann.uuid })), ["prevent", "stop"]);
  for (const text of [JSON.stringify({ type: "Item" }), "hello", ""]) assert.deepEqual(drop(text), [], text);
}));

test("unchanged: Joe's window, a chest, and every shop without the party market", async () => {
  const untouched = w => {
    assert.equal(w.app.recipient, ann);
    assert.equal(w.app.options.svelte.props.recipient, ann);
    assert.deepEqual([w.wishes.length, w.bars.length, w.root.listeners.drop], [0, 0, undefined]);
  };
  withStash();
  untouched(openShop());
  await asPlayer(() => {
    untouched(openShop(chest));
    withStash(null);
    untouched(openShop());
    withStash({ canLoot() {}, loot() {} });
    untouched(openShop());
  });
});

test("goods dragged from a shop onto a sheet: press Wish", () => asPlayer(async () => {
  withStash({ ...stash, canLoot() {}, loot() {} });
  const from = F.calls.length;
  assert.equal(Hooks.call("dropActorSheetData", ann, {}, { type: "Item", uuid: cloak.uuid }), false);
  assert.deepEqual(toasts(from), [["info", "Press Wish, and it goes on the party list."]]);
}));

test("a gift comes out of To sell first and goes on; found by uuid, or by id as the sheet's Give sends it", () => {
  withStash();
  const give = data => Hooks.call("item-piles-preGiveItem", ann, bob, data, PLAYER);
  assert.equal(give({ uuid: ruby.uuid, item: { _id: ruby.id }, quantity: 1 }), true);
  assert.equal(give({ item: { _id: ruby.id }, quantity: 1 }), true);
  assert.equal(give({ uuid: rope.uuid, item: { _id: rope.id }, quantity: 1 }), true);
  assert.deepEqual(sent, Array(2).fill(["sell", ruby.uuid, false]), "the rope was not for sale");
  withStash(null);
  assert.equal(give({ uuid: ruby.uuid }), true);
});

test("selftest names a hook Item Piles no longer has", () => {
  const check = () => game.pentaryn.dropbin.selftest().checks.find(c => c.label.includes("shop window"));
  assert.deepEqual([check().ok, check().detail], [true, null]);
  const { RENDER_MERCHANT_ITEM: name } = game.itempiles.hooks;
  delete game.itempiles.hooks.RENDER_MERCHANT_ITEM;
  assert.deepEqual([check().ok, check().detail], [false, name]);
  game.itempiles.hooks.RENDER_MERCHANT_ITEM = name;
});

const CONTRACT = new URL("../../pentaryn-stash/test/golden/describe.json", import.meta.url);
test("the real stash publishes what is asked of it", { skip: !existsSync(CONTRACT) }, () => {
  const rows = Object.fromEntries(readJSON(CONTRACT).methods.map(m => [m.path, m]));
  assert.match(rows.canWish.returns, /ok, code, reason\?, wish/);
  const takes = { "wish.add": /item: Item\|uuid/, "wish.set": /wish: WishRow id, quantity\?/, "sell.set": /item: Item\|uuid, on\?/, open: /market/ };
  for (const [path, args] of Object.entries(takes)) assert.match(rows[path].params[0].type, args);
  assert.ok(rows.market && rows.item.returns.includes("selling"));
});
