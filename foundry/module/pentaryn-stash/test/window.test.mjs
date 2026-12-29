// The window, glued: the real templates rendered from the real view of the synthetic party, every
// state it can show, and every button down to the API call it makes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDS, boot, party, settle, toasts } from "./fixtures/window.mjs";
import { CORRIDOR, cut, member, shared, token, wall } from "./fixtures/party.mjs";
import { appRequire } from "./fixtures/dom.mjs";
import { pinHeroes } from "./fixtures/world.mjs";
import { MODULE } from "../stash-core.mjs";

const { F, published, viewApi, fakeApi } = await boot();
const { StashApp, configureStashApp, DRAG_TYPE, SEARCH_MS } = await import("../stash-app.mjs");
const { CardApp } = await import("../card-app.mjs");
const { askCoins, askConfirm, askGroup, askQuantity } = await import("../ask-dialog.mjs");
const log = { notify: (level, message) => ui.notifications[level](message), warn() {} };
const ask = { quantity: askQuantity, coins: askCoins, confirm: askConfirm, group: askGroup };
const { bram, dell, mira, sol, uBram } = IDS;
const DOOR = [...CORRIDOR, wall(4, 3, 5, 3, { door: 1 })];
const uuid = (hero, name) => `Actor.${IDS[hero]}.Item.${name.replace(/[^A-Za-z0-9]/g, "").slice(0, 16).padEnd(16, "0")}`;

/** A fresh window over this api, seen by Bram's player (or the GM), who may look as somebody (`actor`). */
async function show(api = fakeApi(), { as = uBram, actor = null } = {}) {
  await CardApp.closeCard();
  configureStashApp({ api: () => api, log, ask, card: CardApp });
  F.become({ userId: as });
  F.calls.length = 0;
  F.dialogs.length = 0;
  F.answers.length = 0;
  const app = new StashApp();
  app.actor = actor;
  await app.render({ force: true });
  return { app, api };
}
const GM_AS_BRAM = { as: IDS.gm, actor: `Actor.${bram}` };
const tabOf = (app, tab) => app.$$(".pst-tab").find(b => b.dataset.tab === tab);
const rows = app => app.$$(".pst-row").map(r => r.querySelector(".pst-title").text);
const rowEl = (app, name) => app.$$(".pst-row").find(r => r.querySelector(".pst-name").text.startsWith(name));
const takeOf = (app, name) => rowEl(app, name).querySelector(".pst-take");

test("the templates of the window and the card are fetched at load, so the first opening waits for no server", () => {
  const all = [StashApp, CardApp].flatMap(app => Object.values(app.PARTS).map(part => part.template));
  assert.equal(all.length, 4);
  assert.deepEqual(F.preloaded.slice(0, 4), all);
});

test("a player's window: the strip, the lines under it, the tools, the rows in their groups", async () => {
  const { app } = await show();
  assert.deepEqual(app.renders, [["load", "tools", "list"]]);
  assert.deepEqual(app.$$(".pst-member").map(m => m.querySelector(".pst-who").text), ["Bram", "Dell", "Mira", "Sol", "Party"]);
  assert.deepEqual(app.$$(".pst-member").map(m => m.querySelector(".pst-bar").className), ["pst-bar pst-ok", "pst-bar pst-warn", "pst-bar pst-over", "pst-bar pst-ok", "pst-bar pst-ok"]);
  assert.equal(app.$(".pst-overs").text, "Mira is 10 lb over");
  assert.equal(app.$$(".pst-member")[0].getAttribute("data-tooltip-text"), "Bram: 141 of 270 lb");
  assert.deepEqual(app.$$(".pst-head-title").map(h => h.text), ["Unidentified", "Potions & scrolls", "Magic items & wands", "Tools & gear", "Treasure"]);
  assert.deepEqual(rows(app), ["Cold Iron Band (Q7)", "Potion of Healing ×5", "Cloak of Eyes", "Backpack", "Rope", "Party Purse"]);
  assert.ok(app.$('input[name="q"]') && app.$$('input[name="by"]').length === 2);
  assert.doesNotMatch(app.element.textContent, /Ring of Secrets|Love Letter|Garnet/, "nothing private, untold or secret");
});

test("a row: mine, claimable, in use with the reason, New, the carrier", async () => {
  // the pill goes by this client's clock: give the rope yesterday's date
  const cutNow = party();
  cutNow.members[0].items[0].flag.since = Date.now() - 86400000;
  const { app } = await show(fakeApi(cutNow));
  assert.equal(takeOf(app, "Rope"), null, "your own");
  assert.ok(!takeOf(app, "Cold Iron Band").hasAttribute("disabled"));
  assert.ok(takeOf(app, "Cloak of Eyes").hasAttribute("disabled"));
  assert.equal(rowEl(app, "Cloak of Eyes").querySelector(".pst-reason").text, "Dell is using it.");
  assert.ok(rowEl(app, "Cloak of Eyes").classList.contains("pst-blocked"));
  assert.equal(rowEl(app, "Rope").querySelector(".pst-new").text, "New");
  assert.equal(rowEl(app, "Potion of Healing").querySelector(".pst-new"), null, "20 days old");
  assert.equal(rowEl(app, "Party Purse").querySelector(".pst-sub").text, "2 lb · Mira · 100 gp", "a hundred coins are two pounds");
});

test("reach: rows stay put, grey with the reason, the strip greys and leaves them out of the party bar", async () => {
  let walls = CORRIDOR;
  const api = fakeApi(() => party({ walls }));
  const { app } = await show(api);
  const before = rows(app);
  walls = DOOR;
  await app.refresh();
  assert.deepEqual(app.renders.at(-1), ["load", "list"], "the tools stay");
  assert.deepEqual(rows(app), before);
  assert.ok(rowEl(app, "Party Purse").classList.contains("pst-out"));
  assert.equal(rowEl(app, "Party Purse").querySelector(".pst-reason").text, "Mira is out of sight.");
  assert.ok(takeOf(app, "Party Purse").hasAttribute("disabled"));
  assert.ok(rowEl(app, "Party Purse").querySelectorAll("button").filter(b => b.dataset.action?.startsWith("purse")).every(b => b.hasAttribute("disabled")));
  assert.deepEqual(app.$$(".pst-member").map(m => m.classList.contains("pst-out")), [false, false, true, true, false]);
  assert.equal(app.$$(".pst-member").at(-1).getAttribute("data-tooltip-text"), "Party: 311 of 450 lb");
  assert.equal(app.$$(".pst-member")[2].getAttribute("data-tooltip-text"), "Mira is out of sight.", "why, and no pounds");
  assert.equal(app.$$(".pst-member")[2].querySelector(".pst-bar").className, "pst-bar pst-none", "no red bar of somebody nobody can help");
});

test("the lines under the strip keep their place when there is nothing to say", async () => {
  const { app } = await show(fakeApi(party({ members: [member("bram", { tokens: [token(0, 0)], items: [cut("Rope", { flag: shared([bram]) })] })] })));
  assert.ok(app.$(".pst-overs") && app.$(".pst-tell") && app.$(".pst-status"));
  assert.deepEqual([app.$(".pst-overs").text, app.$(".pst-tell").text, app.$(".pst-status").text], ["", "", ""]);
});

test("in a fight: the line says so and nothing can be pressed; no GM says so too", async () => {
  const { app } = await show(fakeApi(party({ members: party().members.map(m => ({ ...m, inCombat: m.id === bram })) })));
  assert.equal(app.$(".pst-status").text, "In a fight, ask the GM.");
  assert.ok(app.$$(".pst-take").every(b => b.hasAttribute("disabled")));
  assert.equal(rowEl(app, "Party Purse").querySelector(".pst-reason"), null, "said once, at the top");
  assert.ok(app.$$(".pst-take").every(b => /^(In a fight, ask the GM|Dell is using it)\.$/.test(b.getAttribute("data-tooltip-text"))), "and on every button");
  game.users.get(IDS.gm).active = false;
  await app.refresh();
  assert.match(app.$(".pst-status").text, /^No GM connected\./);
  game.users.get(IDS.gm).active = true;
});

test("your own token gone: the line says it about you, and every other row is grey", async () => {
  const members = party().members.map(m => (m.id === bram ? { ...m, tokens: [] } : m));
  const { app } = await show(fakeApi(party({ members })));
  assert.equal(app.$(".pst-status").text, "Bram has no token on any map.");
  assert.equal(rowEl(app, "Party Purse").querySelector(".pst-reason").text, "Bram has no token on any map.");
});

test("no party: the message instead of an empty stash", async () => {
  const off = await show(fakeApi(party({ enabled: false })));
  assert.equal(off.app.$(".pst-message").text, "Pinning is switched off, so there is no party. Ask the GM to switch it on.");
  assert.deepEqual([off.app.$$(".pst-row").length, off.app.$(".pst-strip"), off.app.$(".pst-empty")], [0, null, null]);
  const stranger = await show(fakeApi(), { as: IDS.gm });
  F.become({ userId: uBram });
  await off.app.close();
  const unpinned = await show(fakeApi(party({ members: party().members.filter(m => m.id !== bram) })));
  assert.equal(unpinned.app.$(".pst-message").text, "Only a character pinned to a player is in the party.");
  await stranger.app.close();
});

test("nothing shared, and nothing matching", async () => {
  const none = await show(fakeApi(party({ members: [member("bram", { tokens: [token(0, 0)] })] })));
  assert.match(none.app.$(".pst-empty").text, /^Nothing is shared yet/);
  const { app } = await show();
  app.search("zzzz");
  await settle(SEARCH_MS * 2);
  assert.equal(app.$(".pst-empty").text, "Nothing matches.");
});

test("search: typing redraws all but the tools, so the box keeps its focus and text; redraws keep the filter", async () => {
  const { app } = await show();
  const box = app.$('input[name="q"]');
  box.value = "pot";
  box.fire("input");
  box.value = "potion";
  box.fire("input");
  await settle(SEARCH_MS * 2);
  assert.deepEqual(app.renders.slice(1), [["load", "list"]], "one redraw for the burst");
  assert.equal(app.$('input[name="q"]'), box, "the very same box");
  assert.deepEqual(rows(app), ["Potion of Healing ×5"]);
  await app.refresh();
  assert.equal(app.$('input[name="q"]'), box);
  assert.deepEqual(rows(app), ["Potion of Healing ×5"]);
  await app.render({ force: true });
  assert.equal(app.$('input[name="q"]').getAttribute("value"), "potion", "a full redraw puts the text back");
});

test("the switch: by carrier with loads, remembered for the user, read back by the next window", async () => {
  const { app } = await show();
  const radio = app.$$('input[name="by"]')[1];
  radio.value = "carrier";
  radio.fire("change");
  await settle(5);
  assert.deepEqual(app.$$(".pst-head-title").map(h => h.text), ["Bram", "Dell", "Mira", "Sol"].filter(n => n !== "Sol"));
  assert.equal(app.$(".pst-head-load").text, "· 141 of 270 lb");
  assert.deepEqual(app.$$(".pst-head").map(h => h.dataset.dropActor), [bram, dell, mira]);
  assert.deepEqual(game.user.flags[MODULE].layout, { by: "carrier" });
  assert.equal(new StashApp().by, "carrier");
  delete game.user.flags[MODULE];
});

test("a bag opens in place, and what is inside has its own button", async () => {
  const { app, api } = await show();
  assert.equal(app.$(".pst-contents"), null);
  await app.click(rowEl(app, "Backpack").querySelector('[data-action="expand"]'));
  assert.deepEqual(app.$$(".pst-inner .pst-name").map(n => n.text), ["Bedroll"]);
  await app.click(app.$(".pst-inner .pst-take"));
  assert.deepEqual(api.calls, [["claim", { item: uuid("dell", "Bedroll"), actor: bram, quantity: 1 }]]);
  await app.click(rowEl(app, "Backpack").querySelector('[data-action="expand"]'));
  assert.equal(app.$(".pst-contents"), null);
});

test("I'll carry it: one thing goes at once; a stack asks how many; dismissing asks for nothing", async () => {
  const { app, api } = await show();
  await app.click(takeOf(app, "Cold Iron Band"));
  assert.deepEqual(api.calls.pop(), ["claim", { item: uuid("mira", "Ring of Secrets"), actor: bram, quantity: 1 }]);
  assert.equal(F.dialogs.length, 0);
  assert.deepEqual(toasts(F), []);

  const stack = await show(fakeApi(party({ members: party().members.map(m => (m.id === bram ? { ...m, items: [] } : m.id === mira ? { ...m, items: [cut("Arrows", { quantity: 20, weight: 0.05, flag: shared([bram, mira]) })] } : m)) })));
  F.answers.push(undefined);
  await stack.app.click(takeOf(stack.app, "Arrows"));
  assert.deepEqual([stack.api.calls.length, F.dialogs.length], [0, 1]);
  assert.match(F.dialogs[0].content, /value="20"/);
  assert.match(F.dialogs[0].content, /How many of Arrows\? \(1 to 20\)/);
  F.answers.push({ n: "3" });
  await stack.app.click(takeOf(stack.app, "Arrows"));
  assert.equal(stack.api.calls[0][1].quantity, 3);
  F.answers.push({ n: "21" });
  await stack.app.click(takeOf(stack.app, "Arrows"));
  assert.equal(stack.api.calls.length, 1, "more than there is: nothing sent");
});

test("a refusal is the GM's sentence, escaped; over the limit is a warning; one press at a time", async () => {
  const refused = await show(fakeApi(party(), { claim: { ok: false, code: "ALREADY_TAKEN", reason: "<b>Dell</b> already took it." } }));
  await refused.app.click(takeOf(refused.app, "Cold Iron Band"));
  assert.deepEqual(toasts(F), [["warn", "&lt;b&gt;Dell&lt;/b&gt; already took it."]]);

  const heavy = await show(fakeApi(party(), { claim: { ok: true, over: 12, to: { id: bram, name: "Bram" } } }));
  await heavy.app.click(takeOf(heavy.app, "Cold Iron Band"));
  assert.deepEqual(toasts(F), [["warn", "Bram is now 12 lb over the carrying limit."]]);

  let release;
  const slow = await show(fakeApi(party()));
  const calls = [];
  slow.api.claim = request => { calls.push(request); return new Promise(resolve => { release = resolve; }); };
  const first = slow.app.take(uuid("mira", "Ring of Secrets"));
  await settle(5);
  assert.ok(takeOf(slow.app, "Cold Iron Band").hasAttribute("disabled"), "greyed while it is on its way");
  assert.equal(await slow.app.take(uuid("mira", "Ring of Secrets")), null);
  release({ ok: true });
  await first;
  assert.equal(calls.length, 1);
  assert.ok(!takeOf(slow.app, "Cold Iron Band").hasAttribute("disabled"));
});

test("closed and opened again while a claim is on its way: its button stays off until the answer", async () => {
  const { app, api } = await show();
  const calls = [];
  let release;
  api.claim = request => { calls.push(request); return new Promise(resolve => { release = resolve; }); };
  const first = app.take(uuid("mira", "Ring of Secrets"));
  await settle(5);
  await app.close();
  await app.render({ force: true });
  assert.ok(takeOf(app, "Cold Iron Band").hasAttribute("disabled"));
  assert.equal(await Promise.race([app.take(uuid("mira", "Ring of Secrets")), settle(5).then(() => "sent")]), null);
  assert.equal(calls.length, 1);
  release({ ok: true });
  await first;
  assert.ok(!takeOf(app, "Cold Iron Band").hasAttribute("disabled"));
});

test("a double press asks once: the second one brings the open question to the front; dismissed, it can be asked again", async () => {
  const stack = () => fakeApi(party({ members: party().members.map(m => (m.id === bram ? { ...m, items: [] } : m.id === mira ? { ...m, items: [...m.items, cut("Arrows", { quantity: 20, weight: 0.05, flag: shared([bram, mira]) })] } : m)) }));
  const flows = [
    ["I'll carry it", app => takeOf(app, "Arrows"), { n: "3" }, ["claim", { item: uuid("mira", "Arrows"), actor: bram, quantity: 3 }], undefined],
    ["Put in", app => rowEl(app, "Party Purse").querySelector('[data-action="purseIn"]'), { gp: "5" }, ["purse.put", { coins: { gp: 5 }, purse: uuid("mira", "Party Purse"), actor: bram }], undefined],
    ["Take out", app => rowEl(app, "Party Purse").querySelector('[data-action="purseOut"]'), { gp: "5" }, ["purse.take", { coins: { gp: 5 }, purse: uuid("mira", "Party Purse"), actor: bram }], undefined],
    ["Tell them", app => app.$('[data-action="tell"]'), true, ["tell", { actor: bram }], false],
  ];
  for (const [label, button, answer, want, dismiss] of flows) {
    const { app, api } = await show(stack(), label === "Take out" ? GM_AS_BRAM : {});
    let reply;
    F.answers.push(new Promise(resolve => { reply = resolve; }));
    const first = app.click(button(app));
    await settle(5);
    await Promise.all([app.click(button(app)), app.click(button(app))]);
    assert.deepEqual([F.dialogs.length, F.dialogs[0].dialog.fronts, api.calls.length], [1, 2, 0], label);
    const box = F.dialogs[0].dialog.element.querySelector("[autofocus]");
    if (dismiss === undefined) assert.equal(box.focused, 3, "and the keyboard goes back to it each time, or a typed 3 would be the hotbar's");
    reply(answer);
    await first;
    assert.deepEqual(api.calls, [want], `${label}: done once`);
    F.answers.push(dismiss);
    await app.click(button(app));
    assert.deepEqual([F.dialogs.length, api.calls.length, app.asking.size], [2, 1, 0], `${label}: asked again afterwards`);
  }
});

test("the question marks its number, and OK over a wrong one stays in the dialog", async () => {
  const { app } = await show(fakeApi(party({ members: party().members.map(m => (m.id === mira ? { ...m, items: [cut("Arrows", { quantity: 20, weight: 0.05, flag: shared([bram, mira]) })] } : m)) })));
  await app.click(takeOf(app, "Arrows"));
  const { element } = F.dialogs[0].dialog;
  const input = element.querySelector('input[name="n"]'), form = element.querySelector("form");
  assert.deepEqual([input.selected, input.getAttribute("max"), input.hasAttribute("required")], [true, "20", true], "typing replaces the 20");
  const reached = [];
  element.addEventListener("click", () => reached.push("core"));   // where ApplicationV2 listens
  let asked = 0, fine = false;
  form.reportValidity = () => { asked++; return fine; };
  const event = element.querySelector('[data-action="ok"] span').fire("click");
  assert.deepEqual([asked, reached, event.prevented], [1, [], true], "121 of 20: the browser says what is wrong, the dialog stays");
  fine = true;
  element.querySelector('[data-action="ok"]').fire("click");
  assert.deepEqual([asked, reached], [2, ["core"]]);
  input.fire("click");
  assert.deepEqual([asked, reached.length], [2, 2], "only OK is held back");
});

test("a long name gives way to its code and its number; a reason that names the carrier says so once", async () => {
  const long = "Supercalifragilisticexpialidocious".repeat(3);
  const { app } = await show(fakeApi(party({ walls: DOOR, members: party().members.map(m => (m.id === mira ? { ...m, name: "Wilhelmina of Ashford", items: [cut("Truename", { identified: false, unidentified: { name: long }, flags: { world: { idCode: "Q7" } }, quantity: 3, weight: 1, flag: shared([bram, mira]) })] } : m)) })));
  const row = rowEl(app, long);
  assert.deepEqual(row.querySelector(".pst-title").children.map(c => [c.className, c.text]), [["pst-name", long], ["pst-code", "Q7"], ["pst-qty", "×3"]], "beside the name that is cut, not inside it");
  assert.equal(row.querySelector(".pst-sub").text, "3 lb · Wilhelmina of Ashford is out of sight.");
  assert.equal(row.querySelector(".pst-text").getAttribute("data-tooltip-text"), null, "no tooltip over the next row or an open menu");
});

test("the strip keeps its order while the window is open, and is sorted anew when it opens again", async () => {
  let walls = DOOR;
  const { app } = await show(fakeApi(() => party({ walls })));
  const names = () => app.$$(".pst-member").map(m => m.querySelector(".pst-who").text);
  assert.deepEqual(names(), ["Bram", "Dell", "Party", "Mira", "Sol"], "those in reach, the party, the rest");
  walls = CORRIDOR;
  await app.refresh();
  assert.deepEqual(names(), ["Bram", "Dell", "Party", "Mira", "Sol"]);
  await app.close();
  await app.render({ force: true });
  assert.deepEqual(names(), ["Bram", "Dell", "Mira", "Sol", "Party"]);
});

test("one line for what is wrong, none of the lines on History", async () => {
  const { app } = await show();
  assert.deepEqual(app.$$(".pst-line").map(l => l.className), ["pst-line pst-note", "pst-line pst-tell"]);
  assert.ok(app.$(".pst-note .pst-status") && app.$(".pst-note .pst-overs i"), "status and red words share it");
  await app.click(tabOf(app, "history"));
  await settle(5);
  assert.ok(app.$(".pst-top").classList.contains("pst-on-history"));
  await app.render({ parts: ["load", "list"] });
  assert.ok(app.$(".pst-top").classList.contains("pst-on-history"), "a redraw keeps it");
  await app.click(tabOf(app, "stash"));
  await settle(5);
  assert.ok(!app.$(".pst-top").classList.contains("pst-on-history"));
});

test("too few left: the sentence fits the number", async () => {
  const { refusalText } = await import("../text-adapter.mjs");
  assert.deepEqual([2, 1, 0].map(left => refusalText("NOT_ENOUGH", { left })), ["There are only 2 left.", "There is only 1 left.", "There is none left."]);
  assert.equal(refusalText("ALREADY_LOOTED"), "Somebody already took that.");
  for (const code of ["ALREADY_LOOTED", "EMPTY"]) assert.equal(refusalText(code, { name: "Heap", unseen: true }), "The GM's side doesn't see that in the pile. If it is still there, ask the GM to reload.");
});

test("Tell them: names who, asks once, tells, and says who knows now", async () => {
  const api = fakeApi(party(), { tell: { ok: true, count: 2, who: [{ id: sol, name: "Sol" }] } });
  const { app } = await show(api);
  assert.equal(app.$(".pst-tell-text").text, "Mira and Sol don't know about 1 of these");
  assert.equal(app.$(".pst-tell button").text, "Tell them");
  F.answers.push(false);
  await app.click(app.$('[data-action="tell"]'));
  assert.deepEqual([api.calls.length, F.dialogs.length], [0, 1]);
  F.answers.push(true);
  await app.click(app.$('[data-action="tell"]'));
  assert.deepEqual(api.calls, [["tell", { actor: bram }]]);
  assert.deepEqual(toasts(F), [["info", "Told Sol about 2 things."]]);
});

test("the crossed-out eye names who does not know, on that row only", async () => {
  const { app } = await show();
  assert.equal(rowEl(app, "Backpack").querySelector(".pst-eye").getAttribute("data-tooltip-text"), "Mira and Sol don't know about this");
  assert.equal(app.$$(".pst-eye").length, 1);
  assert.equal(app.$$(".pst-eye-slot").length, app.$$(".pst-row").length, "the slot is there with or without it");
});

test("what is only an icon or a bar has a name", async () => {
  const { app } = await show();
  const named = (el, name) => assert.deepEqual([el.getAttribute("role"), el.getAttribute("aria-label")], ["img", name]);
  assert.equal(rowEl(app, "Backpack").querySelector('[data-action="expand"]').getAttribute("aria-label"), "Show what is inside");
  named(rowEl(app, "Backpack").querySelector(".pst-eye"), "Mira and Sol don't know about this");
  const bars = app.$$(".pst-bar");
  named(bars[0], "Bram: 141 of 270 lb");
  named(bars.at(-1), "Party: 491 of 720 lb");
  assert.equal(app.$(".pst-switch").getAttribute("aria-label"), "Sort the list");
  assert.deepEqual(app.$$(".pst-tab").map(b => [b.text, b.getAttribute("aria-pressed")]), [["Stash", "true"], ["To sell", "false"], ["Market", "false"], ["History", "false"]]);
});

test("the party purse: put in and take out ask for coins and send them; a player has only Put in", async () => {
  const player = await show();
  assert.deepEqual(rowEl(player.app, "Party Purse").querySelectorAll(".pst-purse button").map(b => b.text), ["Put in"]);
  const api = fakeApi();
  const { app } = await show(api, GM_AS_BRAM);
  const button = action => rowEl(app, "Party Purse").querySelector(`[data-action="${action}"]`);
  F.answers.push({ gp: "5", sp: "0" });
  await app.click(button("purseIn"));
  assert.match(F.dialogs[0].content, /You have nothing\./, "the hero documents hold no coins here");
  F.answers.push({ gp: "7" });
  await app.click(button("purseOut"));
  assert.match(F.dialogs[1].content, /The purse holds 100 gp\./);
  F.answers.push({});
  await app.click(button("purseIn"));
  assert.deepEqual(api.calls, [
    ["purse.put", { coins: { gp: 5 }, purse: uuid("mira", "Party Purse"), actor: bram }],
    ["purse.take", { coins: { gp: 7 }, purse: uuid("mira", "Party Purse"), actor: bram }],
  ]);
});

test("the menu: Move to… and, for the carrier only, Make private", async () => {
  const api = fakeApi();
  const { app } = await show(api);
  assert.equal(app.menu.selector, ".pst-row");
  const [move, priv] = app.menu.entries;
  assert.deepEqual([move.visible(rowEl(app, "Rope")), priv.visible(rowEl(app, "Rope")), priv.visible(rowEl(app, "Party Purse"))], [true, true, false]);
  assert.equal(move.visible(rowEl(app, "Cold Iron Band")), false, "an unidentified thing stays in Unidentified");
  F.answers.push({ group: "treasure" });
  move.onClick(null, rowEl(app, "Rope"));
  await settle(5);
  F.answers.push({ group: "guess" });
  move.onClick(null, rowEl(app, "Party Purse"));
  await settle(5);
  priv.onClick(null, rowEl(app, "Rope"));
  await settle(5);
  assert.deepEqual(api.calls, [
    ["setGroup", { item: uuid("bram", "Rope"), group: "treasure", actor: bram }],
    ["setGroup", { item: uuid("mira", "Party Purse"), group: null, actor: bram }],
    ["unshare", { items: uuid("bram", "Rope") }],
  ]);
  assert.match(F.dialogs[0].content, /<option value="gear" selected>/);
});

test("the GM: every shared row, no buttons, rows drag onto a carrier in the strip or a header", async () => {
  const api = fakeApi();
  const { app } = await show(api, { as: IDS.gm });
  assert.equal(app.$$(".pst-take").length, 0);
  assert.ok(rows(app).includes("Garnet ×3"));
  assert.equal(app.$(".pst-tell").text, "");
  assert.ok(app.$$(".pst-row").every(r => r.getAttribute("draggable") === "true"));

  const data = {};
  const dataTransfer = { setData: (k, v) => { data[k] = v; }, getData: k => data[k] ?? "", get types() { return Object.keys(data); } };
  rowEl(app, "Rope").querySelector(".pst-text").fire("dragstart", { dataTransfer });
  assert.deepEqual(data, { [DRAG_TYPE]: uuid("bram", "Rope") });
  const target = app.$$(".pst-member")[1].querySelector(".pst-face");
  assert.equal(target.fire("dragover", { dataTransfer }).prevented, true);
  target.fire("drop", { dataTransfer });
  await settle(5);
  assert.deepEqual(api.calls, [["claim", { item: uuid("bram", "Rope"), actor: dell, quantity: 1 }]]);
  app.$$(".pst-member")[0].fire("drop", { dataTransfer });
  await settle(5);
  assert.equal(api.calls.length, 1, "onto its own carrier: nothing");
  app.$$(".pst-member").at(-1).fire("drop", { dataTransfer });
  assert.equal(api.calls.length, 1, "the party bar is no carrier");
});

/** Bram and Dell play; Mira and Sol are another group, who come (`on`) and go. `apart`: nobody plays, and theirs is another map. */
function twoGroups({ apart = false } = {}) {
  const state = { on: apart ? [] : [bram, dell] };
  const met = { [bram]: [dell], [dell]: [bram], [mira]: [sol], [sol]: [mira] };
  const known = i => (i.flag.shared ? { ...i, flag: { ...i.flag, knownBy: [] } } : i);
  const api = fakeApi(() => party({ walls: DOOR, members: party().members.map(m => ({ ...m, met: met[m.id], online: state.on.includes(m.id),
    tokens: apart && [mira, sol].includes(m.id) ? [token(0, 0, { scene: IDS.other })] : m.tokens, items: m.items.map(known) })) }));
  return { state, api };
}
const strip = app => app.$$(".pst-member").map(m => m.querySelector(".pst-who").text + (m.classList.contains("pst-out") ? "-" : ""));
const control = app => app._getHeaderControls().find(c => c.label.startsWith("PENTARYN_STASH."));

test("the GM's window is the party that plays; it follows them, and who is away is grey", async () => {
  const { state, api } = twoGroups();
  const { app } = await show(api, { as: IDS.gm });
  assert.deepEqual([strip(app), rows(app).length], [["Bram", "Dell", "Party"], 4]);
  assert.ok(!rows(app).includes("Garnet ×3"));
  state.on = [bram];
  await app.refresh();
  assert.deepEqual(strip(app), ["Bram", "Dell-", "Party"]);
  assert.match(app.$$(".pst-member")[1].getAttribute("data-tooltip-text"), /170 of 180 lb.*Dell is not here today\./);
  state.on = [mira, sol];
  await app.refresh();
  assert.deepEqual([strip(app), rows(app).includes("Garnet ×3")], [["Mira", "Sol", "Party"], true]);
});

test("Show everyone: in the window's menu for a GM only, both ways, off again the next time", async () => {
  const { api } = twoGroups();
  const { app } = await show(api, { as: IDS.gm });
  assert.deepEqual([control(app).visible, control(app).label], [true, "PENTARYN_STASH.Menu.everyone"]);
  control(app).onClick();
  await settle(5);
  assert.deepEqual(strip(app), ["Bram", "Dell", "Mira-", "Sol-", "Party"]);
  assert.ok(rows(app).includes("Garnet ×3"));
  assert.equal(control(app).label, "PENTARYN_STASH.Menu.party");
  control(app).onClick();
  await settle(5);
  assert.deepEqual(strip(app), ["Bram", "Dell", "Party"]);
  await app.showEveryone(true);
  await app.close();
  await app.render({ force: true });
  assert.deepEqual(strip(app), ["Bram", "Dell", "Party"]);
  assert.equal(control((await show(api)).app).visible, false, "not for a player");
});

test("a row in the GM's hand: nothing is redrawn until it is let go; then the window catches up", async () => {
  const { state, api } = twoGroups();
  const { app } = await show(api, { as: IDS.gm });
  const dataTransfer = { setData() {}, getData: () => uuid("bram", "Rope"), types: [DRAG_TYPE] };
  const held = rowEl(app, "Rope"), renders = app.renders.length;
  held.querySelector(".pst-text").fire("dragstart", { dataTransfer });
  state.on = [mira, sol];
  await app.refresh();
  assert.equal(app.renders.length, renders);
  assert.equal(rowEl(app, "Rope"), held, "the very same element");
  app.$$(".pst-member")[1].fire("drop", { dataTransfer });
  await settle(5);
  assert.deepEqual(api.calls, [["claim", { item: uuid("bram", "Rope"), actor: dell, quantity: 1 }]], "it lands where it was let go");
  assert.deepEqual(strip(app), ["Mira", "Sol", "Party"]);
  state.on = [bram, dell];
  rowEl(app, "Garnet").querySelector(".pst-text").fire("dragstart", { dataTransfer });
  await app.refresh();
  assert.deepEqual(strip(app), ["Mira", "Sol", "Party"]);
  rowEl(app, "Garnet").querySelector(".pst-text").fire("dragend", {});
  await settle(5);
  assert.deepEqual(strip(app), ["Bram", "Dell", "Party"], "let go anywhere else");
});

test("a question is open: the GM's window keeps its party until it is answered", async () => {
  const { state, api } = twoGroups();
  const { app } = await show(api, { as: IDS.gm });
  let answer;
  F.answers.push(new Promise(resolve => { answer = resolve; }));
  const given = app.give(uuid("bram", "Potion of Healing"), dell);
  await settle(5);
  state.on = [mira, sol];
  await app.refresh();
  assert.deepEqual([strip(app).map(n => n.replace("-", "")), rows(app).length], [["Bram", "Dell", "Party"], 4]);
  answer({ n: "2" });
  await given;
  await settle(5);
  assert.deepEqual(api.calls, [["claim", { item: uuid("bram", "Potion of Healing"), actor: dell, quantity: 2 }]]);
  assert.deepEqual(strip(app), ["Mira", "Sol", "Party"]);
});

test("nobody plays: the map the GM looks at decides, and the window follows it", async () => {
  const { api } = twoGroups({ apart: true });
  const before = canvas.scene;
  try {
    canvas.scene = null;
    const { app } = await show(api, { as: IDS.gm });
    assert.equal(strip(app).length, 5, "no scene: everybody");
    canvas.scene = { id: IDS.scene };
    await app.refresh();
    assert.deepEqual(strip(app), ["Bram", "Dell", "Party"]);
    canvas.scene = { id: IDS.other };
    await app.refresh();
    assert.deepEqual(strip(app), ["Mira", "Sol", "Party"]);
  } finally {
    canvas.scene = before;
  }
});

test("a GM's window opened from a character's sheet offers no Show everyone: it is that character's", async () => {
  const { app } = await show(twoGroups().api, { as: IDS.gm });
  app.actor = `Actor.${bram}`;
  await app.refresh();
  assert.equal(control(app).visible, false);
  assert.deepEqual(strip(app).map(n => n.replace("-", "")), ["Bram", "Dell", "Party"]);
});

test("the window is another character's when the question is answered: it is still about the one it was asked for", async () => {
  const api = fakeApi(party(), { tell: { ok: true, count: 0, who: [] } });
  const { app } = await show(api);
  const later = () => { let answer; F.answers.push(new Promise(resolve => { answer = resolve; })); return v => answer(v); };
  const turn = async () => { app.actor = `Actor.${sol}`; await app.render({ force: true }); assert.equal(app.viewer, sol); };
  const yes = later(), told = app.tell();
  await turn();
  yes(true);
  await told;
  app.actor = null;
  await app.render({ force: true });
  const pick = later(), moved = app.move(uuid("bram", "Rope"));
  await turn();
  pick({ group: "treasure" });
  await moved;
  assert.deepEqual(api.calls, [["tell", { actor: bram }], ["setGroup", { item: uuid("bram", "Rope"), group: "treasure", actor: bram }]]);
});

test("a redraw that was under way when the drag began takes the row out of the hand: the window lives on", async () => {
  const { state, api } = twoGroups();
  const { app } = await show(api, { as: IDS.gm });
  let go;
  const wait = new Promise(resolve => { go = resolve; });
  const prepare = app._prepareContext;
  app._prepareContext = async function (options) { const context = await prepare.call(this, options); await wait; return context; };
  const drawing = app.render({ parts: ["load", "list"] });
  app._prepareContext = prepare;
  const held = rowEl(app, "Rope");
  held.querySelector(".pst-text").fire("dragstart", { dataTransfer: { setData() {} } });
  assert.equal(app.dragging, held);
  state.on = [mira, sol];
  go();
  await drawing;
  await settle(5);
  assert.ok(!app.element.contains(held));
  assert.equal(app.dragging, null, "its dragend can never come");
  assert.deepEqual(strip(app), ["Mira", "Sol", "Party"], "and it has caught up");
});

test("closed with a question open: the next opening works its party out anew", async () => {
  const { state, api } = twoGroups();
  const { app } = await show(api, { as: IDS.gm });
  let answer;
  F.answers.push(new Promise(resolve => { answer = resolve; }));
  const given = app.give(uuid("bram", "Potion of Healing"), dell);
  await settle(5);
  await app.close();
  state.on = [mira, sol];
  await app.render({ force: true });
  assert.deepEqual(strip(app), ["Mira", "Sol", "Party"]);
  answer(undefined);
  await given;
});

test("a redraw that fails before the request goes out leaves no dead button", async () => {
  const api = fakeApi();
  const { app } = await show(api);
  const { render } = app;
  let fails = 1;
  app.render = function (options) { if (fails-- > 0) throw new Error("no template"); return render.call(this, options); };
  await assert.rejects(app.take(uuid("mira", "Party Purse")), /no template/);
  delete app.render;
  assert.equal(app.busy.size, 0);
  assert.equal(takeOf(app, "Party Purse").hasAttribute("disabled"), false);
  await app.take(uuid("mira", "Party Purse"));
  assert.equal(api.calls.length, 1, "it can be pressed again");
});

test("a change is read once for its redraw, and what is drawn is never older than the last look", async () => {
  let members = party().members, reads = 0;
  const named = name => { members = party().members.map(m => (m.id === mira ? { ...m, name } : m)); };
  const real = fakeApi(() => party({ members }));
  const api = { ...real, view: o => { reads++; return real.view(o); } };
  const { app } = await show(api);
  const face = () => app.$$(".pst-member")[2].querySelector(".pst-who").text;
  reads = 0;
  named("Anna");
  await app.refresh();
  assert.deepEqual([reads, face()], [1, "Anna"]);
  await app.refresh();
  assert.equal(reads, 2, "nothing new: one look, no redraw");

  // held up before it draws, as behind another redraw; meanwhile it changes back and is looked at again
  const prepare = app._prepareContext;
  let go;
  const wait = new Promise(resolve => { go = resolve; });
  app._prepareContext = async function (options) { await wait; return prepare.call(this, options); };
  named("Berta");
  const first = app.refresh();
  app._prepareContext = prepare;
  named("Anna");
  assert.equal(app.refresh(), undefined, "as it is drawn");
  go();
  await first;
  assert.equal(face(), "Anna", "not the Berta it was asked to draw");
  // a later redraw of its own reads for itself
  named("Clara");
  await app.render({ parts: ["load", "list"] });
  assert.equal(face(), "Clara");
});

test("a player's drag gives nothing to anybody: a drop on a carrier does nothing", async () => {
  const api = fakeApi();
  const { app } = await show(api);
  const data = { [DRAG_TYPE]: uuid("mira", "Party Purse") };
  const dataTransfer = { getData: k => data[k], types: [DRAG_TYPE], setData() {} };
  rowEl(app, "Party Purse").fire("dragstart", { dataTransfer });
  assert.equal(app.$$(".pst-member")[0].fire("dragover", { dataTransfer }).prevented, false);
  app.$$(".pst-member")[0].fire("drop", { dataTransfer });
  await settle(5);
  assert.equal(api.calls.length, 0);
});

test("a click on a row opens the read-only card with the description", async () => {
  game.actors.get(bram).items[0].system.description = { value: "<p>Fifty feet of hemp.</p>" };
  const { app } = await show();
  F.enriched = null;
  await app.click(rowEl(app, "Rope").querySelector(".pst-text"));
  await settle(5);
  assert.equal(F.enriched.secrets, false, "GM secrets are stripped");
  assert.equal(F.enriched.relativeTo, game.actors.get(bram).items[0]);
  F.enriched = null;
  await app.click(rowEl(app, "Rope").querySelector(".pst-icon"));
  await settle(5);
  assert.ok(F.enriched, "anywhere on the row, not only its words");
});

test("the card: an unidentified thing shows only what the finder may read; it closes when the row goes", async () => {
  const ring = game.actors.get(mira).items[1];
  ring.system.description = { value: "<p>The Ring of Secrets, said aloud.</p>" };
  ring.system.unidentified.description = "<p>A cold band.</p>";
  let members = party().members;
  const api = fakeApi(() => party({ members }));
  const { app } = await show(api);
  let shown = null;
  const show0 = CardApp.show.bind(CardApp);
  CardApp.show = info => { shown = info; return show0(info); };
  await app.click(rowEl(app, "Cold Iron Band"));
  await settle(5);
  CardApp.show = show0;
  const card = await CardApp.show(shown);
  assert.match(card.element.textContent, /A cold band\./);
  assert.doesNotMatch(card.element.textContent, /Secrets/);
  assert.equal(card.element.querySelector(".pst-card-meta").text, "Unidentified · 0 lb");
  assert.match(card.element.textContent, /Carried by Mira/);
  assert.ok(!F.enriched.relativeTo, "no item context for an unidentified thing");
  members = members.map(m => (m.id === mira ? { ...m, items: [] } : m));
  await app.refresh();
  assert.equal(card.rendered, false);
});

test("the card of a thing in a bag names its own group, and a bag in the bag what is in it", async () => {
  const cutNow = party();
  cutNow.members[1].items.push(cut("Potion of Speed", { type: "consumable", subtype: "potion", container: "Backpack00000000" }),
    cut("Pouch", { type: "container", container: "Backpack00000000" }), cut("Ruby", { subtype: "gem", container: "Pouch00000000000" }));
  const { app } = await show(fakeApi(cutNow));
  const card = name => app.cardInfo(uuid("dell", name));
  assert.deepEqual([card("Potion of Speed").group, card("Ruby").group, card("Backpack").group], ["Potions & scrolls", "Treasure", "Tools & gear"]);
  assert.deepEqual([card("Pouch").contents.map(c => c.name), card("Ruby").contents], [["Ruby"], []]);
});

test("the open card is drawn again only when something on it changed", async () => {
  const pack = game.actors.get(dell).items[0];
  pack.system.description = { value: "<p>Old leather.</p>" };
  let members = party().members, walls = CORRIDOR;
  const { app } = await show(fakeApi(() => party({ members, walls })));
  const change = items => { members = members.map(m => (m.id === dell ? { ...m, items: items(m.items) } : m)); };
  const card = await app.showCard(uuid("dell", "Backpack"));
  const body = () => card.element.querySelector(".pst-card");
  const first = body();
  assert.match(first.text, /Bedroll.*Old leather\./);
  await app.refresh();
  await settle(5);
  assert.equal(body(), first, "nothing new");
  app.search("back");
  await settle(SEARCH_MS * 2);
  assert.equal(body(), first, "a search");
  walls = DOOR;
  await app.refresh();
  await settle(5);
  assert.equal(body(), first, "somebody else out of reach");
  members = members.map(m => (m.id === bram ? { ...m, inCombat: true } : m));
  await app.refresh();
  await settle(5);
  assert.ok(takeOf(app, "Backpack").hasAttribute("disabled"));
  assert.equal(body(), first, "what the bag holds can be claimed no more: the card does not say so");

  change(items => items.map(i => (i.name === "Bedroll" ? { ...i, quantity: 2 } : i)));
  await app.refresh();
  await settle(5);
  const second = body();
  assert.notEqual(second, first);
  assert.match(second.text, /Bedroll ×2/);
  pack.system.description.value = "<p>New leather.</p>";
  pack._stats = { ...pack._stats, modifiedTime: Date.now() + 1000 };
  await app.refresh();
  await settle(5);
  assert.match(body().text, /New leather\./, "a new description is in no row, but it is a later change of the item");
  change(items => items.filter(i => i.name !== "Backpack"));
  await app.refresh();
  assert.equal(card.rendered, false);
});

test("History: the events the reader may see, in words", async () => {
  const at = Date.UTC(2026, 11, 20, 18, 0);
  const api = fakeApi(party(), { history: [
    { id: "1", at, kind: "taken", by: bram, from: mira, to: [bram], items: [{ name: "Cold Iron Band (Q7)", quantity: 1 }], coins: {}, knownBy: [] },
    { id: "2", at, kind: "looted", by: dell, from: "Old chest", to: [dell, sol], items: [{ name: "Rope", quantity: 2 }], coins: { gp: 4 }, knownBy: [] },
  ] });
  const { app } = await show(api);
  await app.click(tabOf(app, "history"));
  await settle(5);
  assert.deepEqual(app.$$(".pst-history li span").map(s => s.text), ["Bram took Cold Iron Band (Q7) from Mira.", "Dell and Sol looted Rope ×2, 4 gp from Old chest."]);
  assert.equal(app.$$(".pst-row").length, 0);
  assert.ok(app.$(".pst-tools").classList.contains("pst-tabs-only"));
  assert.deepEqual(app.$$(".pst-tab").map(b => b.getAttribute("aria-pressed")), ["false", "false", "false", "true"]);
  await app.click(tabOf(app, "stash"));
  await settle(5);
  assert.ok(app.$$(".pst-row").length > 0);
});

test("History with nothing in it says so", async () => {
  const { app } = await show();
  await app.setTab("history");
  assert.equal(app.$(".pst-empty").text, "Nothing has happened yet.");
});

test("names from items and characters are text, never markup", async () => {
  const evil = '<img src=x onerror="alert(1)">';
  const members = [member("bram", { name: evil, tokens: [token(0, 0)], items: [cut(evil, { flag: shared([bram]) })] })];
  const { app } = await show(fakeApi(party({ members })));
  assert.deepEqual(app.$$("img").filter(i => i.hasAttribute("onerror")), []);
  assert.equal(app.$(".pst-row .pst-name").text, evil);
});

test("the templates never use an unescaped value but the card's cleaned, enriched description", async () => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const dir = new URL("../templates/", import.meta.url);
  const raw = readdirSync(dir).flatMap(f => [...readFileSync(new URL(f, dir), "utf8").matchAll(/\{\{\{[^}]*\}\}\}/g)].map(m => `${f}: ${m[0]}`));
  assert.deepEqual(raw, ["card.hbs: {{{description}}}"]);
  assert.ok(appRequire("handlebars"));
});

test("the toolbar button toggles the window; api.open and the key do the same", async () => {
  F.become({ userId: uBram });
  const controls = { tokens: { tools: {} } };
  F.fire("getSceneControlButtons", controls);
  const tool = controls.tokens.tools.pentarynStash;
  assert.deepEqual([tool.button, tool.icon], [true, "pst-tug"]);
  assert.match(tool.title, /^Party stash/);
  const keys = game.keybindings, apps = foundry.applications.sidebar;
  try {
    game.keybindings = { get: (module, action) => (module === MODULE && action === "open" ? [{ key: "KeyK", modifiers: ["Shift"] }] : []) };
    foundry.applications.sidebar = { apps: { ControlsConfig: { humanizeBinding: b => `${b.modifiers[0]} + ${b.key.slice(3)}` } } };
    F.fire("getSceneControlButtons", controls);
    assert.equal(controls.tokens.tools.pentarynStash.title, "Party stash (Shift + K)", "the key this user has bound");
    game.keybindings = { get: () => [] };
    F.fire("getSceneControlButtons", controls);
    assert.equal(controls.tokens.tools.pentarynStash.title, "Party stash", "no key: the name alone");
  } finally {
    game.keybindings = keys;
    foundry.applications.sidebar = apps;
  }
  F.fire("getSceneControlButtons", {});

  assert.deepEqual(await published.open({ toggle: true }), { ok: true, open: true });
  assert.deepEqual(await published.open({ toggle: true }), { ok: true, open: false });
  assert.deepEqual(await published.open(), { ok: true, open: true });
  assert.deepEqual(await published.open(), { ok: true, open: true }, "without toggle it stays");
  tool.onChange();
  await settle(5);
  assert.deepEqual(await published.open({ toggle: true }), { ok: true, open: true }, "the button had closed it");
  await published.open({ toggle: true });
  const missing = await published.open({ actor: "nobody at all" });
  assert.deepEqual([missing.ok, missing.code], [false, "NOT_FOUND"]);
});

test("the key asks for a toggle", async () => {
  const { KEYBINDINGS } = await import("../settings.mjs");
  const seen = [];
  const real = game.modules.get(MODULE).api;
  game.modules.get(MODULE).api = { open: o => seen.push(o) };
  KEYBINDINGS[0].onDown();
  game.modules.get(MODULE).api = real;
  assert.deepEqual(seen, [{ toggle: true }]);
});

test("a refresh that shows nothing new leaves every button the same element; a real change draws it", async () => {
  let walls = CORRIDOR;
  const { app } = await show(fakeApi(() => party({ walls })));
  const button = takeOf(app, "Cold Iron Band"), renders = app.renders.length;
  for (let i = 0; i < 3; i++) await app.refresh();
  assert.equal(takeOf(app, "Cold Iron Band"), button, "a press begun on it ends on it");
  assert.equal(app.renders.length, renders);
  walls = DOOR;
  await app.refresh();
  assert.notEqual(takeOf(app, "Cold Iron Band"), button);
  assert.ok(takeOf(app, "Cold Iron Band").hasAttribute("disabled"));
});

test("after a search, a tab change and a bag opened, a refresh with nothing new leaves every button the same element", async () => {
  const { app } = await show();
  const still = async label => {
    const button = takeOf(app, "Potion of Healing"), renders = app.renders.length;
    await app.refresh();
    assert.equal(takeOf(app, "Potion of Healing"), button, label);
    assert.equal(app.renders.length, renders, label);
  };
  app.search("e");
  await settle(SEARCH_MS * 2);
  await still("a search");
  await app.setTab("history");
  await app.setTab("stash");
  await still("a tab change");
  await app.toggleBag(uuid("dell", "Backpack"));
  await still("a bag opened");
  const renders = app.renders.length;
  await app.setTab("stash");
  assert.equal(app.renders.length, renders, "the tab it is on already: nothing to draw");
});

test("a change that came in during typing shows in the strip with the same redraw", async () => {
  let walls = CORRIDOR;
  const { app } = await show(fakeApi(() => party({ walls })));
  walls = DOOR;
  app.search("rope");
  await settle(SEARCH_MS * 2);
  assert.deepEqual(app.renders.slice(1), [["load", "list"]]);
  assert.ok(app.$$(".pst-member")[2].classList.contains("pst-out"));
});

test("a change to the party redraws the open window's strip and list, once per burst; anybody else's does not", async () => {
  F.become({ userId: uBram });
  pinHeroes();
  const step = { id: "t", actorId: dell, flags: {} };
  let walls = CORRIDOR;
  const api = fakeApi(() => party({ walls }));
  configureStashApp({ api: () => api, log, ask, card: CardApp });
  let app = null;
  const render = StashApp.prototype.render;
  StashApp.prototype.render = function (options) { app = this; return render.call(this, options); };
  try {
    await published.open();
    app.renders.length = 0;
    F.fire("updateToken", { ...step, actorId: "guard00000000000" }, { x: 1 });
    F.fire("updateToken", step, { x: 1 });
    await settle(150);
    assert.deepEqual(app.renders, [], "a guard, and a step that changes nobody's reach");
    walls = DOOR;
    F.fire("updateWall", { parent: { id: IDS.scene } }, { ds: 0 });
    F.fire("updateToken", step, { x: 2 });
    await settle(150);
    assert.deepEqual(app.renders, [["load", "list"]]);
    await published.open({ toggle: true });
    app.renders.length = 0;
    walls = CORRIDOR;
    F.fire("updateWall", { parent: { id: IDS.scene } }, { ds: 1 });
    await settle(150);
    assert.deepEqual(app.renders, [], "a closed window stays closed");
  } finally {
    pinHeroes(false);
    StashApp.prototype.render = render;
  }
});

test("the window writes nothing but the reader's own switch", () => {
  assert.ok(!F.calls.some(c => c.op === "settings.set" || c.op === "delete"));
});

test("200 shared things draw well inside 300 ms", async () => {
  const items = Array.from({ length: 200 }, (_x, i) => cut(`Thing number ${i}`, { weight: 1, flag: shared([bram, dell]) }));
  const members = [member("bram", { tokens: [token(0, 0)] }), member("dell", { tokens: [token(4, 0)], items })];
  const api = fakeApi(party({ members }));
  await show(api);
  const started = performance.now();
  const app = new StashApp();
  await app.render({ force: true });
  const ms = performance.now() - started;
  assert.equal(app.$$(".pst-row").length, 200);
  assert.ok(ms < 300, `${Math.round(ms)} ms`);
});

test("uninstall closes the window and leaves no hook", async () => {
  await published.open();
  published.uninstall();
  assert.equal(F.listeners("getSceneControlButtons"), 0);
  assert.equal(F.listeners("pentaryn-stash.changed"), 0);
});
