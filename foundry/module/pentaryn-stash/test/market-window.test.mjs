// The To sell and Market tabs, glued: the real templates on the worked example (fixtures/market.mjs), every button, drag and
// question down to the API call it makes. The rules behind the numbers have their own files.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDS, boot, party, settle, toasts } from "./fixtures/window.mjs";
import * as X from "./fixtures/market.mjs";

const { F, published, fakeApi } = await boot();
const { StashApp, DRAG_TYPE, configureStashApp } = await import("../stash-app.mjs");
const { askCoins } = await import("../ask-dialog.mjs");
const { askBuy, askGold, askUndo } = await import("../buy-dialog.mjs");
const { marketPane, sellPane, whenText } = await import("../market-pane.mjs");
const { gmLine, priceLabels } = await import("../gm-market.mjs");
const { sayMarket } = await import("../text-adapter.mjs");
const { bram, uBram, gm } = IDS;
const { ROW } = X;
const EWER = X.uuidOf("dell", "Silver Ewer"), RUBY = X.uuidOf("mira", "Ruby"), ROPE = X.uuidOf("bram", "Rope");

/** The window on `tab` over this market (a function: what it is now); `reply`: what a write answers. */
async function show(market, { tab = "market", as = uBram, reply = {} } = {}) {
  const api = fakeApi(party()), asked = [];
  const write = path => async request => { api.calls.push([path, request]); return reply[path]?.(request) ?? { ok: true }; };
  Object.assign(api, { market: opts => { asked.push(opts); return sayMarket(typeof market === "function" ? market() : market); },
    wish: { add: write("wish.add"), set: write("wish.set") }, sell: { set: write("sell.set") }, buy: write("buy"), undo: write("undo") });
  configureStashApp({ api: () => api, log: { notify: (level, message) => ui.notifications[level](message), warn: (...a) => assert.fail(a.join(" ")) }, ask: { coins: askCoins },
    market: { marketPane, sellPane, askBuy, askGold, askUndo, gmLine, priceLabels, askPrices: async () => "New prices in 2 shops." }, card: { show() {}, sync() {}, closeCard() {} } });
  F.become({ userId: as });
  for (const list of [F.calls, F.dialogs, F.answers]) list.length = 0;
  const app = new StashApp();
  app.tab = tab;
  await app.render({ force: true });
  return { app, api, asked };
}
const wish = (app, w) => app.$(`[data-wish="${ROW[w]}"]`);
const button = (el, action) => el.querySelector(`[data-action="${action}"]`);
const names = app => app.$$(".pst-row").map(r => r.querySelector(".pst-title").text);
const list = (app, id) => app.$(`[data-drop-list="${id}"]`);

/** Drag `row` onto `target`, into its lower half when `below`; what was marked on the way. */
async function drag(row, target, { below = false, data = {} } = {}) {
  const dataTransfer = { setData: (k, v) => { data[k] = v; }, getData: k => data[k] ?? "", get types() { return Object.keys(data); } };
  row?.fire("dragstart", { dataTransfer });
  const over = target.fire("dragover", { dataTransfer, clientY: below ? 30 : 10 });
  const mark = /pst-drop-\w+(?!.*pst-drop-here)/.exec(target.className)?.[0] ?? null;
  target.fire("drop", { dataTransfer, clientY: below ? 30 : 10 });
  row?.fire("dragend", {});
  await settle(5);
  return [over.prevented, mark];
}

test("Market at a glance: the money, the bars, both lists, and the line between what the money reaches and the rest", async () => {
  const { app, asked } = await show(X.MARKET);
  assert.deepEqual(asked, [{}]);
  assert.deepEqual(app.$$(".pst-figure").map(f => f.text), ["Buying power2,010 gp", "This buy1,050 gp", "Left960 gp"]);
  assert.equal(app.$(".pst-sum").text, "Party gold 460 + things to sell 1,550");
  assert.match(app.$(".pst-tell").text, /^You hold 30 gp of your own\. Put some in$/);
  assert.deepEqual(app.$$(".pst-gear-row").map(r => r.text.replace(/\s+/g, " ")), ["Bram 22% Next big item gets 24% of this buy", "Sol 61% gets 38% of this buy", "Mira 74% gets 38% of this buy", "Dell 100%"]);
  assert.equal(app.$(".pst-gear .pst-head-more").text, "After this buy, next: Bram");
  assert.deepEqual(list(app, "buy").querySelectorAll(".pst-title").map(t => t.text), ["Cloak of Protection", "Shortbow +1", "Potion of Healing ×3", "100 gold"]);
  assert.deepEqual(list(app, "wish").querySelector(".pst-rows").children.map(c => c.querySelector(".pst-title")?.text ?? c.text), ["Bag of Holding", "the money reaches this far", "Wand of the War Mage", "Lamp of Revealing"]);
  assert.deepEqual(app.$$(".pst-beyond").map(r => r.dataset.wish), [ROW.wand, ROW.lamp], "paler, not gone");
  assert.deepEqual([wish(app, "lamp").querySelector(".pst-sub").text, wish(app, "lamp").querySelector(".pst-price").text], ["Not in the shop now.", ""]);
  assert.match(wish(app, "cloak").querySelector(".pst-sub").text, /^Sol added it, /);
  assert.deepEqual(app.$$(".pst-row").filter(r => button(r, "more") || button(r, "changeGold")).map(r => r.dataset.wish), [ROW.potion, ROW.gold, ROW.wand], "− and + on your own");
  assert.ok(!button(app.element, "buy").hasAttribute("disabled"));
  assert.deepEqual([app.$('[data-action="prices"]'), app.$('[data-action="undo"]')], [null, null]);
});

test("over budget, a cut, nothing yet, no GM: what it says and what to do next", async () => {
  const over = (await show(X.MARKET_OVER)).app;
  assert.equal(over.$(".pst-short").text, "Short by3,040 gp");
  assert.equal(over.$(".pst-buy").text, "Add gold, put more in To sell, or take something off. Buy all of this");
  assert.ok(button(over.element, "buy").hasAttribute("disabled"));
  assert.equal(list(over, "buy").querySelectorAll(".pst-reach").length, 1);
  assert.equal((await show(X.MARKET_CUT)).app.$(".pst-sum").text, "Party gold 460 + things to sell 1,550 (less 10 %)");
  const empty = (await show(X.MARKET_EMPTY)).app;
  assert.deepEqual(empty.$$(".pst-empty").map(p => p.text), ["Drag a wish here.", "Nothing here yet. Open a shop and press Wish."]);
  assert.equal(button(empty.element, "buy"), null);
  await empty.setTab("sell");
  assert.equal(empty.$(".pst-empty").text, "Nothing to sell yet. Right-click a thing on your sheet or in the Stash.");
  const gone = { ...X.MARKET, buy: [{ ...X.MARKET.buy[0], state: "out", why: "NOT_IN_SHOP", cp: 0 }] };
  game.users.get(gm).active = false;
  const { app } = await show(gone);
  game.users.get(gm).active = true;
  assert.equal(wish(app, "cloak").querySelector(".pst-sub").text, "Not in the shop now. Take it off for now.");
  assert.equal(wish(app, "cloak").querySelector(".pst-sub").getAttribute("data-tooltip-text"), "Not in the shop now. Take it off for now.", "a cut-off line is read by pointing at it");
  assert.match(app.$(".pst-buy").text, /^No GM connected\./);
});

test("own coins only to oneself; a GM reads what the party could raise and sets the prices, and may change any wish", async () => {
  const { app } = await show(X.MARKET_GM, { as: gm });
  assert.doesNotMatch(app.element.textContent, /of your own/);
  assert.deepEqual([button(app.element, "putOwn"), button(app.element, "wishGold")], [null, null]);
  assert.match(app.$(".pst-last").text, /^The party could raise 2,960 gp: .* Shop prices…$/);
  await app.click(button(app.element, "prices"));
  assert.deepEqual(toasts(F), [["info", "New prices in 2 shops."]]);
  assert.equal(app.$$('[data-action="more"]').length, 6);
});

test("somebody without a bar, but with something in this buy, still shows their share", () => {
  const helper = { ...X.MARKET, gear: X.MARKET.gear.filter(g => g.id !== bram) };
  const row = marketPane(helper, { now: 0, gm: false, noGM: false, busy: new Set() }).gear.at(-1);
  assert.deepEqual([row.name, row.bar, row.share], ["Bram", false, "gets 24% of this buy"]);
});

test("the buttons: Add, Take off, how many, gold, own coins", async () => {
  const { app, api } = await show(X.MARKET);
  const press = async (el, action, answer) => { if (answer) F.answers.push(answer); await app.click(button(el, action)); return api.calls.pop() ?? null; };
  assert.deepEqual(await press(wish(app, "bag"), "add"), ["wish.set", { wish: ROW.bag, list: "buy" }]);
  assert.deepEqual(await press(wish(app, "cloak"), "takeOff"), ["wish.set", { wish: ROW.cloak, list: "wish" }]);
  assert.deepEqual(await press(wish(app, "potion"), "more"), ["wish.set", { wish: ROW.potion, quantity: 4 }]);
  assert.deepEqual(await press(wish(app, "potion"), "less"), ["wish.set", { wish: ROW.potion, quantity: 2 }]);
  assert.ok(button(wish(app, "wand"), "less").hasAttribute("disabled"), "the last one goes by Remove, not by a press too many");
  assert.deepEqual(await press(wish(app, "wand"), "remove"), ["wish.set", { wish: ROW.wand, quantity: 0 }]);
  assert.deepEqual(await press(wish(app, "gold"), "remove"), ["wish.set", { wish: ROW.gold, gold: 0 }]);
  assert.equal(button(wish(app, "bag"), "remove"), null, "Dell's own to take back");
  assert.deepEqual(await press(wish(app, "gold"), "changeGold", { n: "250" }), ["wish.set", { wish: ROW.gold, gold: 250 }]);
  assert.match(F.dialogs[0].content, /value="100"/);
  assert.equal(await press(wish(app, "gold"), "changeGold", { n: "2.5" }), null);
  assert.deepEqual(await press(app.element, "wishGold", { n: "40" }), ["wish.add", { gold: 40, actor: bram }]);
  assert.deepEqual(await press(app.element, "putOwn", { gp: "20" }), ["purse.put", { coins: { gp: 20 }, actor: bram }]);
  await app.setTab("sell");
  assert.deepEqual(await press(app.$(`[data-sell="${EWER}"]`), "keep"), ["sell.set", { item: EWER, on: false }]);
  assert.deepEqual(toasts(F), []);
});

test("dragging a wish: into the other list, within its own, onto its own place; the mark shows where", async () => {
  const { app, api } = await show(X.MARKET);
  const set = (id, to, before) => ["wish.set", { wish: ROW[id], list: to, before }];
  assert.deepEqual(await drag(wish(app, "wand"), wish(app, "bow")), [true, "pst-drop-before"]);
  assert.deepEqual(await drag(wish(app, "wand"), wish(app, "gold"), { below: true }), [true, "pst-drop-after"]);
  assert.deepEqual(await drag(wish(app, "cloak"), list(app, "wish")), [true, "pst-drop-into"]);
  await drag(wish(app, "cloak"), wish(app, "bow"), { below: true });
  assert.deepEqual(api.calls.splice(0), [set("wand", "buy", ROW.bow), set("wand", "buy", null), set("cloak", "wish", null), set("cloak", "buy", ROW.potion)]);
  await drag(wish(app, "cloak"), wish(app, "bow"));
  await drag(wish(app, "gold"), wish(app, "gold"), { below: true });
  assert.deepEqual(await drag(wish(app, "gold"), app.$('[data-tab="sell"]')), [false, null], "a wish is nothing to sell");
  assert.deepEqual([api.calls, app.dragging, app.$(".pst-drop-before")], [[], null, null], "it is there already");
});

test("onto To sell: a row of the Stash, an item from a sheet; its list sorts by dragging", async () => {
  const { app, api } = await show(X.MARKET, { tab: "stash" });
  const tab = app.$('[data-tab="sell"]'), sheet = uuid => ({ "text/plain": JSON.stringify({ type: "Item", uuid }) });
  assert.deepEqual(await drag(app.$(`.pst-row[data-uuid="${ROPE}"]`), tab), [true, "pst-drop-into"]);
  await drag(null, tab, { data: sheet(RUBY) });
  await drag(null, tab, { data: { "text/plain": "some words" } });
  assert.deepEqual(api.calls.splice(0), [["sell.set", { item: ROPE }], ["sell.set", { item: RUBY }]]);
  assert.deepEqual(toasts(F).map(([level, text]) => [level, /is in To sell now\.$/.test(text)]), [["info", true], ["info", true]], "the Stash does not show it");
  await app.setTab("sell");
  assert.deepEqual(names(app), ["Silver Ewer", "Oil Painting", "Cloak of Eyes", "Ruby", "Longsword", "Old Coffer", "Cold Iron Band"]);
  assert.deepEqual(app.$$(".pst-out .pst-sub").map(s => s.text), ["Mira is using it.", "Dell · Empty it first.", "Mira · No price yet. Ask the GM."]);
  assert.equal(app.$(`[data-sell="${EWER}"] .pst-name`).getAttribute("data-tooltip-text"), "Silver Ewer");
  const row = uuid => app.$(`[data-sell="${uuid}"]`);
  await drag(row(RUBY), row(EWER));
  await drag(null, row(EWER), { data: sheet(ROPE), below: true });
  await drag(row(RUBY), app.$('[data-tab="sell"]'));
  assert.deepEqual(api.calls, [["sell.set", { item: RUBY, before: EWER }], ["sell.set", { item: ROPE, before: X.uuidOf("sol", "Oil Painting") }]]);
});

test("the right-click menu does what a drag does: up, down, Remove for your own, Put in To sell, Keep", async () => {
  const { app, api } = await show(X.MARKET);
  const entry = end => app.menu.entries.find(e => e.label.endsWith(end));
  const offered = target => app.menu.entries.filter(e => e.visible(target)).map(e => e.label.split(".").at(-1));
  assert.deepEqual([offered(wish(app, "cloak")), offered(wish(app, "potion")), offered(wish(app, "wand"))], [["down"], ["up", "down", "Remove"], ["up", "down", "Remove"]]);
  for (const [label, w] of [["up", "potion"], ["down", "cloak"], ["down", "potion"], ["Remove", "potion"], ["Remove", "gold"]]) { entry(label).onClick(null, wish(app, w)); await settle(5); }
  assert.deepEqual(api.calls.splice(0).map(c => c[1]), [{ wish: ROW.potion, before: ROW.bow }, { wish: ROW.cloak, before: ROW.potion }, { wish: ROW.potion, before: null }, { wish: ROW.potion, quantity: 0 }, { wish: ROW.gold, gold: 0 }]);
  await app.setTab("sell");
  assert.deepEqual(offered(app.$(`[data-sell="${EWER}"]`)), ["Keep", "down"]);
  await app.setTab("stash");
  const rope = app.$(`.pst-row[data-uuid="${ROPE}"]`), read = api.item;
  assert.ok(offered(rope).includes("Sell") && !offered(rope).includes("Keep"));
  api.item = () => ({ selling: true });
  assert.ok(!offered(rope).includes("Sell") && offered(rope).includes("Keep"));
  api.item = read;
  assert.ok(!offered(app.$$(".pst-row").find(r => r.text.startsWith("Party Purse"))).includes("Sell"));
});

test("Keep from the Stash tab's menu says so, for the list is not in view there", async () => {
  const { app, api } = await show(X.MARKET, { tab: "stash", reply: { "sell.set": () => ({ ok: true, on: false }) } });
  api.item = () => ({ selling: true });
  app.menu.entries.find(e => e.label.endsWith("Keep")).onClick(null, app.$(`.pst-row[data-uuid="${ROPE}"]`));
  await settle(5);
  assert.deepEqual(api.calls, [["sell.set", { item: ROPE, on: false }]]);
  assert.deepEqual(toasts(F), [["info", "Rope is not in To sell any more."]]);
});

test("a thing in a shared bag: its right-click menu offers Sell or Keep alone, and they are about the thing itself", async () => {
  const { app, api } = await show(X.MARKET, { tab: "stash" });
  assert.equal(app.menu.selector, ".pst-row, .pst-inner");
  const offered = target => app.menu.entries.filter(e => e.visible(target)).map(e => e.label.split(".").at(-1));
  const bag = () => app.$$(".pst-row").find(r => r.text.startsWith("Backpack"));
  const before = offered(bag());
  await app.click(bag().querySelector('[data-action="expand"]'));
  assert.deepEqual(offered(bag()), before, "the bag itself is offered what it was before");
  const inner = app.$(".pst-inner"), uuid = inner.dataset.uuid, read = api.item;
  assert.notEqual(uuid, bag().dataset.uuid);
  assert.deepEqual(offered(inner), ["Sell"]);
  app.menu.entries.find(e => e.label.endsWith("Sell")).onClick(null, inner);
  await settle(5);
  assert.deepEqual(api.calls, [["sell.set", { item: uuid }]]);
  api.item = asked => ({ ...read(asked), selling: asked === uuid });
  assert.deepEqual(offered(inner), ["Keep"]);
});

test("Buy all of this: the question names everything; Not yet asks for nothing; a list that changed brings it back with the new numbers", async () => {
  let now = X.MARKET;
  const { app, api } = await show(() => now, { reply: { buy: ({ digest }) => {
    if (digest !== "example") return { ok: true, receipt: X.LAST.id };
    now = X.MARKET_CUT;
    return { ok: false, code: "LIST_CHANGED", reason: "Something changed. Nothing was bought or sold. Look again." };
  } } });
  await app.click(button(app.element, "buy"));
  const { config, dialog } = F.dialogs[0];
  assert.deepEqual(dialog.element.querySelectorAll("li").map(r => r.text), ["Cloak of Protection → Mira", "Shortbow +1 → Sol", "Potion of Healing ×3 → Bram", "100 gold → Bram", "Silver Ewer, 250 gp, from Dell", "Oil Painting, 750 gp, from Sol"]);
  assert.match(dialog.element.text, /Party gold after this: 410 gp ?Are you sure all party members agree\?/);
  assert.deepEqual([config.yes.label, config.no.label, api.calls.length], ["Yes, buy it", "Not yet", 0]);
  F.answers.push(true, true);
  await app.click(button(app.element, "buy"));
  assert.deepEqual(api.calls, [["buy", { digest: "example", actor: bram }], ["buy", { digest: "cut", actor: bram }]]);
  assert.match(F.dialogs[2].content, /Party gold after this: 310 gp/);
  assert.deepEqual(toasts(F), [["warn", "Something changed. Nothing was bought or sold. Look again."]]);
});

test("a trade-in cut stands beside You sell; with nothing to be had, the grey button says why", async () => {
  await show(X.MARKET);
  await askBuy({ market: X.MARKET_CUT });
  assert.match(F.dialogs[0].content, /You sell \(less 10 %\)/);
  await askBuy({ market: X.MARKET });
  assert.match(F.dialogs[1].content, /You sell</);
  const out = X.MARKET.wishes[2], { app } = await show({ ...X.MARKET_EMPTY, buy: [{ ...out, list: "buy" }] });
  assert.match(app.$(".pst-buy").text, /^Not in the shop now\./);
  assert.ok(button(app.element, "buy").hasAttribute("disabled"));
});

test("names in a question are text, never markup", async () => {
  const evil = "<img src=x onerror=alert(1)>";
  await show(X.MARKET);
  await askBuy({ market: { ...X.MARKET, buy: [{ ...X.MARKET.buy[0], name: evil }] } });
  await askUndo({ last: { ...X.LAST, text: evil } });
  assert.deepEqual(F.dialogs.map(d => d.dialog.element.querySelector("img")), [null, null]);
});

test("the last buy stands there with its Undo, which asks once and names it; one press on its way greys both", async () => {
  const at = Date.now() - 86400000;
  let done;
  const { app, api } = await show({ ...X.MARKET, last: { ...X.LAST, at } }, { reply: { undo: () => new Promise(resolve => { done = resolve; }) } });
  assert.equal(app.$(".pst-last span").text, "Bram bought 3 things and 100 gold, yesterday.");
  await app.click(button(app.element, "undo"));
  assert.match(F.dialogs[0].content, /Bram bought 3 things and 100 gold\. Take all of it back\?/);
  assert.equal(api.calls.length, 0);
  F.answers.push(true);
  const sent = app.click(button(app.element, "undo"));
  await settle(5);
  assert.ok(["undo", "buy"].every(a => button(app.element, a).hasAttribute("disabled")));
  done({ ok: false, code: "CANNOT_UNDO", reason: "Potion is used up or gone. Ask the GM." });
  await sent;
  assert.deepEqual([api.calls, toasts(F)], [[["undo", { receipt: X.LAST.id }]], [["warn", "Potion is used up or gone. Ask the GM."]]]);
});

test("when: today, yesterday, the weekday, then the date", () => {
  const now = new Date(2026, 11, 29, 9).getTime(), ago = days => whenText(new Date(2026, 11, 29 - days, 23, 30).getTime(), now);
  assert.deepEqual([0, 1, 2, 6, 7].map(ago), ["today", "yesterday", "Sunday", "Wednesday", "Dec 22"]);
});

test("the window opens on a market tab, and a market that cannot be read says so", async () => {
  await show(X.MARKET);
  assert.deepEqual(await published.open({ tab: "sell" }), { ok: true, open: true });
  await published.open({ toggle: true });
  const { app } = await show(() => { throw Object.assign(new Error("x"), { code: "NO_GM" }); });
  assert.deepEqual([app.$(".pst-message").text, app.$$(".pst-row").length], ["No GM connected.", 0]);
});

test("the second half of a double click that lands on another button, because the rows moved, does not reach the actions", async () => {
  const { app } = await show(X.MARKET);
  const heard = [];
  app.element.addEventListener("click", event => heard.push(event.target.dataset.action));      // where the actions listen
  const add = button(app.element, "add"), other = button(app.element, "wishGold");
  add.fire("click", { detail: 1 });
  other.fire("click", { detail: 2 });
  add.fire("click", { detail: 2 });                       // the same button twice, as − and + pressed fast
  other.fire("click", { detail: 0 });                     // the keyboard
  assert.deepEqual(heard, ["add", "add", "wishGold"]);
});
