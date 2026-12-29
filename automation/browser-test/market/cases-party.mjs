// Party market tests, groups G, H and I of use-cases.md: the GM, what must still work as before, and who is in (the Party tab).
import { A1_BUY, A1_MONEY, A1_QUESTION, AFTER_A1, GONE, LOOK_AGAIN, add, inBuy, label, sleep, wished } from "./kit.mjs";
import { onAnswer, together, waitFor } from "./people.mjs";
import { LISTS, L, MAPS, PEOPLE, REAL, SHOPS } from "./layout.mjs";
import { ALL, S0, S0_BARS, STILL } from "./cases-lists.mjs";

const RAISE = (total, power, coins, shared) => `The party could raise ${total} gp: buying power ${power}, own coins ${coins}, shared and not for sale ${shared}.`;
const FOUR = ["Silver Ewer", "Oil Painting", "Garnet ×10", "Spare Longsword"], shut = p => p.ev(`for (const w of Object.values(ui.windows ?? {})) await w.close().catch(() => {}); return true`);
const listOf = (b, k) => b.heroes[k].list;

/* ── G. the GM ──────────────────────────────────────────────────────────── */

add("G1", { title: "Joe makes the shops dearer, and one cheaper", online: ["O"], start: { at: { O: "f2" }, wishes: [inBuy("O", "Wonders", "Cloak of Protection"), wished("W", "Arms", "Shortbow +1")] }, before: { power: 2050, buy: 400, left: 1650 } }, async k => {
  const { O, gm } = k.p, box = () => document.querySelector('.pst-ask input[name="pct"]');
  /** Shop prices… on one map: the rows as they are read, some unticked, a new %. The button offers the shops of the map one looks at, so the three floors take three rounds. */
  const prices = async (map, untick, pct) => {
    await gm.view(MAPS[map].id);
    await gm.tab("market");
    await gm.button("prices");
    await gm.question("Shop prices");
    const rows = await gm.ev(`return [...document.querySelectorAll(".pst-ask .pst-shops label")].map(l => l.textContent.trim())`);
    for (const name of untick) await gm.click(n => [...document.querySelectorAll(".pst-ask .pst-shops label")].find(l => l.textContent.trim().startsWith(n))?.querySelector("input"), name, `untick ${name}`);
    if (pct !== null) { await gm.type(box, null, "New prices (%)", pct); await gm.answer("ok"); } else await gm.key("Escape");
    return rows;
  };
  await gm.select("B");
  await O.openShop("Wonders");
  const one = await prices("f1", ["ZZ Arms"], 125);
  k.check(one.join() === "ZZ Arms, now 100 %,ZZ Potions, now 100 %", "each shop of this floor once, with its %", one);
  await k.says("gm", "New prices in 1 shop.");
  await k.shot("shop-prices", "gm");
  await prices("f2", [], 125);
  await k.everywhere(["O"], { buy: 500, prices: { "Cloak of Protection": 500 } }, "the Cloak is dearer by itself");
  k.check((await O.shop()).rows.find(r => r.name === "Cloak of Protection")?.text.replace(/[,\s]/g, "").includes("500GP"), "in the open shop too", (await O.shop()).rows);
  await shut(O);
  await O.buy();
  await k.counted({ fund: { O: 0, W: 0 }, have: { O: { "Cloak of Protection": 1 } }, stock: { "Cloak of Protection": 0 }, T: 6650, buys: 1 }, "100 more than it is listed at");
  k.check(k.now.heroes.O.items.find(i => i.name === "Cloak of Protection").price === 400, "its price on the sheet is still 400");
  const two = await prices("f1", ["ZZ Potions"], 80);
  k.check(two.join() === "ZZ Arms, now 100 %,ZZ Potions, now 125 %", "what they are at now", two);
  await O.tab("market");
  await O.row("Shortbow +1", "add");
  await k.everywhere(["O"], { buy: 320, prices: { "Shortbow +1": 320 } }, "the bow on sale");
  await O.buy();
  await k.counted({ gold: 680, have: { O: { "Cloak of Protection": 1, "Silver Ewer": 0 }, W: { "Shortbow +1": 1 }, I: { "Oil Painting": 0 } }, stock: { "Cloak of Protection": 0, "Shortbow +1": 0 }, sell: ["Garnet ×10", "Spare Longsword"], T: 6650, buys: 2 }, "bought at 320");
  k.check(k.now.heroes.W.items.find(i => i.name === "Shortbow +1").price === 320, "it is worth 320 on her sheet");
  await gm.view(MAPS.fire.id);
  await gm.tab("market");
  await gm.button("prices");
  await k.says("gm", "There is no shop on this map.");
  const level = () => k.forced(`return Object.values(L.SHOPS).map(s => game.actors.get(s.id).flags["item-piles"].data.buyPriceModifier)`), before = await level();
  await prices("f1", ["ZZ Arms", "ZZ Potions"], 200);
  await prices("f1", [], null);
  await sleep(800);
  k.check(JSON.stringify(await level()) === JSON.stringify(before), "nothing ticked, or closed: nothing changes", await level());
  await k.look("gm", "gm-market");
});

add("G2", { title: "What could they raise?", online: ["I"], before: S0 }, async k => {
  const { gm, I } = k.p;
  await gm.select("B");
  await k.everywhere(["gm"], { gm: RAISE("3,650", "2,050", "1,100", "500") }, "at first");
  await k.look("gm", "raise");
  await k.setting("tradeInCut", 20);
  await k.everywhere(["gm"], { gm: RAISE("3,340", "1,740", "1,100", "500") }, "with a cut of 20 %");
  await k.setting("tradeInCut", 0);
  await I.putIn(300);
  await k.everywhere(["gm"], { gm: RAISE("3,650", "2,350", "800", "500") }, "Ilse's 300 only change their place");
  await k.setting("helpers", "Tobbin");
  await k.everywhere(["gm", "I"], { bars: { ...S0_BARS, T: 0 }, next: "T" }, "ZZ Tobbin is no helper");
  await k.setting("helpers", L.SETTINGS.helpers);
  const [, m] = await k.everywhere(["gm", "I"], { bars: S0_BARS, next: "I" }, "and is one again");
  k.check(m.gmLine === "" && !m.actions.includes("prices") && !/could raise/.test(m.text), "a player never sees this line or Shop prices…");
  await k.counted({ fund: { I: 300 }, own: { I: 600 }, purses: { I: 1 }, T: 6750 }, "only the 300 moved");
});

add("G3", { title: "Joe helps by hand", online: ["I", "B"], start: { wishes: [wished("B", "Potions", "Potion of Healing", 3), wished("W", "Potions", "Scroll of Web")] }, before: { ...S0, wishes: ["Potion of Healing ×3", "Scroll of Web"] } }, async k => {
  const { gm, I } = k.p;
  await gm.view(MAPS.f3.id);
  const s = await gm.openShop("Tinker");
  k.check(s.rows.every(r => !r.buttons) && !s.power && s.words.some(w => /buy/i.test(w)), "the GM's shop window is as ever: Buy, and no Wish", s.words);
  await k.shot("gm-shop", "gm");
  await shut(gm);
  await k.forced(`const shop = game.actors.get(P.shop), from = shop.items.find(i => i.name === "Thieves' Tools"), a = game.actors.get(P.i), d = from.toObject();
    delete d._id; delete d.flags["item-piles"]; await a.createEmbeddedDocuments("Item", [d]); await from.update({ "system.quantity": 0 }); await a.update({ "system.currency.gp": 875 }); return true`, { shop: SHOPS.Tinker.id, i: PEOPLE.I.hero });
  await gm.select("B");
  await gm.tab("market");
  await gm.row("Potion of Healing", "less");
  await k.everywhere(["I", "B"], { wishes: ["Potion of Healing ×2", "Scroll of Web"], subs: { "Potion of Healing": "The GM changed how many, today" } }, "the GM changes a wish");
  await gm.dragRow("Scroll of Web", { name: "Potion of Healing" });
  await k.everywhere(["I", "B"], { wishes: ["Scroll of Web", "Potion of Healing ×2"], subs: { "Scroll of Web": "The GM moved it, today" } }, "and moves one");
  await gm.menu("Scroll of Web", "Remove");
  await k.everywhere(["I", "B"], { wishes: ["Potion of Healing ×2"] }, "and removes it");
  await gm.closeStash();
  await gm.ev(`game.pentaryn.stash.open({ actor: "Actor." + A }); return true`, PEOPLE.O.hero);      // the button on Odo's sheet does this
  await waitFor(async () => (await gm.market()).open, "the stash as Odo's");
  await gm.tab("stash");
  await gm.click(name => [...document.querySelectorAll('#pentaryn-stash-window [data-action="purseOut"]')].find(b => !b.disabled && b.closest(".pst-row, .pst-item")?.querySelector("img.pst-carrier")?.alt === name), "ZZ Odo", "Take out");
  await gm.box("gp", 100);
  await gm.answer("ok");
  await k.everywhere(["I", "B"], { power: 1950 }, "100 less");
  await k.counted({ fund: { O: 280, W: 120 }, own: { I: 875, O: 250 }, have: { I: { "Thieves' Tools": 1 } }, stock: { "Thieves' Tools": 0 }, T: 6750, buys: 0 }, "after all three");
  await k.item("O", "Party Purse", { "system.currency": { pp: 0, gp: 300, ep: 0, sp: 0, cp: 0 } });
  await k.everywhere(["I", "B"], { power: 1970 }, "a purse changed on the sheet");
  k.want = null;
  await k.look("gm", "gm-stash");
});

/* ── H. what must still work as before ──────────────────────────────────── */

add("H1", { must: true, title: "Three chests at the campfire", online: ALL, minutes: 6,
  start: { chests: [{ name: "Chest 1", spot: "chest1", coins: { gp: 100, sp: 30 }, items: [{ name: "Potion of Healing", k: "potion", price: 50, q: 3 }, { name: "Iron Statue", k: "junk", price: 0, w: 60 }] },
    { name: "Chest 2", spot: "chest2", coins: { gp: 50 }, items: [{ name: "Ruby Ring", k: "ring", price: 100 }] }, { name: "Chest 3", spot: "chest3", coins: { gp: 20 }, items: [{ name: "Dagger", k: "sword", price: 2, w: 1 }] }] }, before: S0 }, async k => {
  const { W, I, B, O } = k.p;
  await O.tab("market");
  await W.openChest(k.chests["Chest 1"]);
  const buttons = await W.lootButtons(), text = await W.ev(`return document.querySelector(".pd-loot-stash").closest(".window-app, .application").innerText`);
  k.check(buttons.share.tip === "Split between everyone in reach, by who can carry it. It goes in the party stash; coins go in the Party Purse.", "the tip of Share the load", buttons.share.tip);
  k.check(!/Buying power|\bWish\b/.test(text), "no Wish and no Buying power in a chest", text);
  await k.shot("chest", "W");
  await W.loot("share");
  await k.everywhere(["O"], { power: 2153 }, "103 gp more");
  await I.openChest(k.chests["Chest 2"]);
  await I.loot("carry");
  await k.everywhere(["O"], { power: 2203 }, "and 50 more");
  await B.openChest(k.chests["Chest 3"]);
  await B.loot("keep");
  await waitFor(async () => (await k.books()).heroes.B.own === 6000, "Brannoc's 20 gp").catch(() => {});
  const b = await k.books(), all = Object.values(b.heroes).flatMap(h => h.items), of = name => all.filter(i => i.name === name);
  const new3 = of("Potion of Healing").reduce((n, i) => n + i.q, 0) - 10;
  k.check(new3 === 3 && of("Potion of Healing").filter(i => i.shared).reduce((n, i) => n + i.q, 0) === 3, "three potions more, shared", of("Potion of Healing"));
  k.check(of("Iron Statue").length === 1 && of("Iron Statue")[0].shared && !b.heroes.B.items.some(i => i.name === "Iron Statue"), "one Statue, shared, and not with Brannoc", of("Iron Statue"));
  k.check(of("Ruby Ring").length === 1 && of("Ruby Ring")[0].shared && b.heroes.I.items.some(i => i.name === "Ruby Ring"), "the Ring with Ilse, shared", of("Ruby Ring"));
  k.check(of("Dagger").length === 1 && !of("Dagger")[0].shared && b.heroes.B.items.some(i => i.name === "Dagger"), "the Dagger is only Brannoc's", of("Dagger"));
  const have = Object.fromEntries(["B", "I", "O", "W", "T"].map(key => [key, Object.fromEntries(["Potion of Healing", "Iron Statue", "Ruby Ring", "Dagger"].map(n => [n, b.heroes[key].items.filter(i => i.name === n).reduce((s, i) => s + i.q, 0)]))]));
  await k.counted({ fund: { O: 380, W: 223, I: 50 }, own: { B: 60 }, purses: { I: 1 }, have, T: 7175, buys: 0 }, "all three chests");
  k.check(Object.values(k.now.chests).every(c => !c.items.length && !c.coins), "the chests are empty", k.now.chests);
  await k.look("O", "after-chests");
  k.note("not scripted", "a vault and a dead body open as before: cases L20 to L39 of ../party-stash");
});

add("H2", { title: "The stash keeps its dungeon rules", online: ["O", "W"], start: { at: { O: "f1" } }, before: S0 }, async k => {
  const { W, O } = k.p, away = "ZZ Odo is on another map.", row = async (p, name) => (await p.stash()).rows.find(r => r.name === name);
  await W.tab("stash");                                // the window remembers the tab of the case before
  for (const name of ["Bronze Statuette", "Silver Ewer"]) { const r = await row(W, name); k.check(r?.take === "off" && `${r.sub} ${r.reason} ${r.tip}`.includes(away), `${name}: grey, and why`, r); }
  await k.shot("another-map", "W");
  await k.everywhere(["W", "O"], S0, "the Market works for both all the same");
  await k.move("W", "f1");
  await W.tab("stash");
  await waitFor(async () => (await row(W, "Silver Ewer"))?.take === "ok", "the Ewer in reach");
  await W.take("Silver Ewer");
  await k.counted({ have: { O: { "Silver Ewer": 0 }, W: { "Silver Ewer": 1 } }, sell: FOUR, T: 6750 }, "the Ewer is with Wren, still first in To sell");
  await W.tab("sell");
  const m = await W.sees(x => x.sell[0]?.who === "ZZ Wren");
  k.check(m.sell[0].name === "Silver Ewer" && m.sell[0].who === "ZZ Wren", "with her face", m.sell[0]);
  await k.everywhere(["W", "O"], { power: 2050 }, "it counts once");
  const lines = await W.historyTab();
  k.check(lines.filter(l => l.includes("Silver Ewer")).length === 1, "one line in the History", lines);
  await W.tab("stash");
  k.check(!(await W.market()).actions.some(a => ["buy", "undo", "wishGold", "prices"].includes(a)) && !(await W.market()).gear.length, "nothing of the market is left on the Stash tab");
  await W.type(() => document.querySelector('#pentaryn-stash-window input[name="q"]'), null, "the search", "statuette");
  await W.waitStash(s => s.rows.length === 1, "one row found");
  await W.type(() => document.querySelector('#pentaryn-stash-window input[name="q"]'), null, "the search", " ");
  await W.waitStash(s => s.rows.length > 2, "all rows again");
  for (const by of ["carrier", "kind"]) { await W.click(b => document.querySelector(`#pentaryn-stash-window input[name="by"][value="${b}"]`)?.closest("label"), by, `by ${by}`); await sleep(300); k.check((await W.stash()).rows.length > 2, `by ${by}: all rows`); }
  k.check((await W.openCard("Bronze Statuette")).includes("Bronze Statuette"), "the description card");
  await W.ev(`await foundry.applications.instances.get("pentaryn-stash-card")?.close(); return true`);
  const purses = await W.ev(`return [...document.querySelectorAll("#pentaryn-stash-window [data-action=purseIn], #pentaryn-stash-window [data-action=purseOut]")].map(b => b.dataset.action)`);
  k.check(purses.includes("purseIn") && !purses.includes("purseOut"), "Put in, and no Take out", purses);
  // private and shared again: To sell does not care
  await W.openSheet();
  await W.itemMenu("Silver Ewer");
  await W.menuClick("Make private");
  await waitFor(async () => !(await k.books()).heroes.W.items.find(i => i.name === "Silver Ewer").shared, "private");
  await k.everywhere(["O"], { power: 2050 }, "private, still in To sell");
  await W.itemMenu("Silver Ewer");
  await W.menuClick("Share with party");
  await W.closeSheet();
  await k.counted({ have: { O: { "Silver Ewer": 0 }, W: { "Silver Ewer": 1 } }, sell: FOUR, T: 6750 }, "shared again");
  // a buy leaves no line in the History and none in the lost-item log (R looks at that one)
  const before = (await W.historyTab()).length;
  await W.wishGold(10);
  await W.row("10 gold", "add");
  await W.sees(x => x.canBuy);
  await W.buy();
  await k.counted({ gold: 490, own: { W: 20 }, have: { O: { "Silver Ewer": 0 }, W: { "Silver Ewer": 1 } }, sell: FOUR, T: 6750, buys: 1 }, "ten gold bought");
  k.check((await W.historyTab()).length === before, "no line in the History");
  await k.look("W", "stash");
  k.note("not scripted here", "Move to…, Tell them, the weight strip, New pills and eye signs: ../party-stash");
});

add("H3", { title: "Every other way out of a shop", online: ["B"], start: { at: { B: "f2" } }, before: S0 }, async k => {
  const { B } = k.p, cloak = n => [...document.querySelectorAll(".item-piles-item-row")].find(r => r.querySelector(".item-piles-name")?.textContent.trim().startsWith(n))?.querySelector(".item-piles-name") ?? null;
  const plain = async what => { const s = await B.shop(); k.check(s.rows.length && s.rows.every(r => r.buttons === 1) && !s.words.some(w => /\b(buy|sell)\b/i.test(w)), `${what}: Wish on every row, no Buy and no Sell`, s.words.filter(w => /\b(buy|sell)\b/i.test(w))); };
  await B.openSheet();
  await B.ev(`game.actors.get(A).sheet.setPosition({ left: 0, top: 20 }); return true`, PEOPLE.B.hero);
  const open = async (key = "Wonders") => { const s = await B.openShop(key); await B.ev(`for (const w of Object.values(ui.windows ?? {})) w.setPosition?.({ left: 800, top: 60 }); return true`); return s; };
  await B.closeSheet();
  await open();
  await B.key("KeyC");
  await sleep(800);
  await B.ev(`game.actors.get(A).sheet.setPosition({ left: 0, top: 20, height: 900 }); return true`, PEOPLE.B.hero);
  await B.clearMarks();
  await B.dragTo(cloak, "Cloak of Protection", a => game.actors.get(a).sheet.element.querySelector(".window-content"), PEOPLE.B.hero, 0.6, "the Cloak onto his sheet");
  await sleep(1000);
  k.note("what he reads after the drag onto his sheet", await B.toasts());
  await B.closeSheet();
  await B.clearMarks();
  await B.dragTo(cloak, "Cloak of Protection", null, null, 0.9, "the Cloak onto the map");
  await sleep(1000);
  const said = await B.toasts();
  k.check(said.every(t => !/error|undefined/i.test(t)), "no odd words after the drag onto the map", said);
  await k.counted({ ...STILL, sell: FOUR, buys: 0 }, "nothing was taken");
  // his hero from the sidebar onto the shop
  await B.ev(`ui.sidebar.changeTab?.("actors", "primary"); ui.sidebar.expand?.(); return true`);
  await sleep(500);
  await B.ev('for (let f = document.querySelector(`#actors [data-entry-id="${A}"]`)?.closest(".folder"); f; f = f.parentElement.closest(".folder")) f.classList.add("expanded"); return true', PEOPLE.B.hero);      // the folder starts closed
  await B.ev(`for (const w of Object.values(ui.windows ?? {})) w.setPosition?.({ left: 100, top: 60 }); return true`);      // the shop lies over the sidebar
  await B.dragTo(id => document.querySelector(`#actors [data-entry-id="${id}"]`), PEOPLE.B.hero, () => document.querySelector(".merchant-top-bar"), null, 0.5, "his hero onto the shop");
  await sleep(1000);
  await plain("his hero dropped on it");
  await B.type(() => document.querySelector(".merchant-top-bar").closest(".window-app, .application").querySelector('input[type="text"], input[type="search"]'), null, "the shop's search", "cloak");
  await sleep(500);
  await plain("after a search");
  await k.forced(`await game.itempiles.API.updateItemPile(game.actors.get(P.id), { buyPriceModifier: 1.1 }); return true`, { id: SHOPS.Wonders.id });
  await sleep(1000);
  await plain("after a price change");
  await k.shot("no-way-out", "B");
  await B.doubleClick(cloak, "Cloak of Protection", "a row of the shop");
  await sleep(800);
  await k.counted({ ...STILL, sell: FOUR, buys: 0 }, "a double click takes nothing");
  k.none(await B.faults(), "the look of the shop");
  for (const theme of ["light", "dark"]) { await B.theme(theme); await k.shot(`shop-${theme}`, "B"); k.none(await B.faults(), `the look of the shop, ${theme}`); }
  await B.closeWindows();
  // a copy is not for sale
  await k.forced(`const i = game.actors.get(P.id).items.find(i => i.name === "Spare Longsword"); await i.clone({}, { save: true, addSource: true }); return true`, { id: PEOPLE.B.hero });
  await k.counted({ ...STILL, have: { B: { "Spare Longsword": 2 } }, sell: FOUR, T: 6800 }, "ZZ GM's copy");
  await k.everywhere(["B"], { power: 2050 }, "the copy is not in To sell");
  // a new shop that nobody has set up
  const stall = await k.forced(`
    const [c, r] = L.SPOTS.f2.extra, G = L.GRID;
    const res = await game.itempiles.API.createItemPile({ sceneId: P.map, position: { x: c * G, y: r * G }, createActor: true, actor: "ZZ Market Stall", items: [{ name: "Tin Cup", type: "loot", system: { quantity: 2, price: { value: 3, denomination: "gp" } } }], itemPileFlags: { enabled: true, type: "merchant", distance: 5 } });
    const t = await fromUuid(res.tokenUuid ?? res);
    for (let n = 0; n < 40 && !t.actor.items.size; n++) await new Promise(r => setTimeout(r, 100));
    return { x: t.x + G / 2, y: t.y + G / 2 };`, { map: MAPS.f2.id });
  await B.closeStash();
  await sleep(500);
  await B.canvasClick(stall.x, stall.y, { times: 2 });
  await waitFor(async () => { const { rows } = await B.shop(); return rows.some(r => r.buttons) && rows.every(r => r.wish || !r.buttons); }, "the new shop, painted");
  await plain("a new shop nobody has set up");
  await k.shot("new-shop", "B");
});

/* ── I. who is in ───────────────────────────────────────────────────────── */

const tickState = async (p, k) => (await p.market()).people.find(x => x.id === PEOPLE[k].hero);
/** Somebody without a tick: no lists and no sums on the Market tab, only the word what to do; on the tab Party nobody but themselves. */
async function outside(k, key, by = null) {
  const p = k.p[key], bare = m => !Object.keys(m.money).length && !m.gear.length && !m.sell.length && !m.wishes.length && !m.buy.length;
  await p.openStash();
  for (const t of ["market", "sell"]) { await p.tab(t); const m = await p.sees(bare); k.check(bare(m) && m.message === "Tick yourself on the Party tab first.", `${p.label}, ${t}: no lists, no sums, and what to do`, { message: m.message, money: m.money }); }
  await p.tab("party");
  const m = await p.sees(x => x.people.length === 1 && !x.people[0].on);
  k.check(m.people.length === 1 && m.people[0].id === PEOPLE[key].hero && !m.people[0].on, `${p.label}, Party: only the own tick, empty`, m.people);
  if (by) k.check(m.people[0]?.sub === `ZZ ${by} changed this today`, `${p.label} reads who changed it`, m.people[0]?.sub);
  return m;
}
const noReal = (k, text, what) => k.check(!REAL.some(n => new RegExp(`\\b${n}\\b`).test(text)), `${what}: no name of the real party`, REAL.filter(n => new RegExp(`\\b${n}\\b`).test(text)));
const tick = async (k, by, who, on) => { await k.p[by].tab("party"); await k.p[by].tick(who); await waitFor(async () => Boolean(listOf(await k.books(), who)) === on, `${who} ${on ? "ticked" : "unticked"}`, { timeout: 10_000 }); };

add("I1", { must: true, title: "The new friend", online: ["O", "I", "L"], start: { second: true, at: { K: null, M: null, L: null }, met: [["O", "L"]] }, before: { ...S0, gm: undefined } }, async k => {
  const { O, I, L: loner, gm } = k.p;
  await outside(k, "L");
  await k.shot("no-party", "L");
  await O.tab("party");
  const names = m => m.people.map(p => `${p.name}${p.on ? " ✓" : ""}`).sort();
  const m = await O.sees(x => x.people.length === 6);
  k.check(names(m).join() === ["ZZ Brannoc ✓", "ZZ Ilse ✓", "ZZ Loner", "ZZ Odo ✓", "ZZ Tobbin ✓", "ZZ Wren ✓"].join(), "Odo's list: the five, and Loner without a tick; no Kestrel", names(m));
  await I.tab("party");
  k.check(!(await I.market()).people.some(p => p.name === "ZZ Loner"), "Ilse has not met Loner");
  await k.shot("before", ["O", "I"]);
  await tick(k, "O", "L", true);
  await loner.tab("market");
  const seen = await k.everywhere(["O", "I", "L"], { power: 2140, buy: 0, left: 2140, sum: "Party gold 590 + things to sell 1,550", bars: { ...S0_BARS, L: 4 }, next: "L" }, "with Loner");
  seen.forEach((x, n) => noReal(k, x.text, `Market, ${["Odo", "Ilse", "Loner"][n]}`));
  await gm.select("O");
  await k.everywhere(["gm"], { gm: RAISE("3,745", "2,140", "1,105", "500") }, "what the GM reads");
  await I.tab("party");
  const t = await waitFor(async () => { const x = await tickState(I, "L"); return x?.on ? x : null; }, "Loner on Ilse's tab").catch(() => null);
  k.check(t?.sub === "ZZ Odo changed this today", "Ilse sees Loner's tick and who changed it", t);
  for (const key of ["O", "I", "L"]) { await k.p[key].tab("party"); noReal(k, (await k.p[key].market()).text, `Party, ${key}`); }
  await k.look("I", "party-tab");
  await k.counted({ party: ["B", "I", "O", "W", "T", "L"], T: 6920 }, "only the tick moved");
  // the first fill, read only
  const real = await k.hands(`const list = game.actors.party?.id; return { members: game.actors.filter(a => list && a.flags["pentaryn-stash"]?.party?.list === list).map(a => a.name).sort() }`);
  k.check(real.members.length >= 5 && ["Bazgar", "Duggar", "Marwen", "Sabriel", "Tobbin"].every(n => real.members.some(x => x.startsWith(n))) && !real.members.some(x => /^ZZ|Caven|Marrith|Talo/.test(x)), "the real list: the five of the party sheet, nobody else", real.members);
  // two tick the same person in the same second
  await Promise.all([O.tab("party"), I.tab("party")]);
  const box = id => document.querySelector(`#pentaryn-stash-window [data-person="${id}"] [data-action="tick"]`);
  await together([[O, box, PEOPLE.L.hero, "Loner's tick"], [I, box, PEOPLE.L.hero, "Loner's tick"]]);
  await sleep(2000);
  const b = await k.books(), [x, y] = [await tickState(O, "L"), await tickState(I, "L")];
  k.check(Boolean(listOf(b, "L")) === Boolean(x?.on) && Boolean(x?.on) === Boolean(y?.on), "one state, the same on every screen", { server: listOf(b, "L"), x, y });
  await k.counted({ party: ["B", "I", "O", "W", "T", "L"], gold: 590, T: 6920 }, "whichever tick won, the party gold is all there");      // unticked, Loner passes his 90 on
});

add("I2", { must: true, title: "ZZ Ilse keeps her savings to herself", online: ["W", "O", "I"], minutes: 8, start: { wishes: A1_BUY }, before: A1_MONEY }, async k => {
  const { W, O, I, gm } = k.p, without = { power: 1300, buy: 950, left: 350, rows: A1_MONEY.rows.slice(0, 3), share: { W: 42, O: 42, B: 16 }, bars: { O: 30, W: 40, B: 100 }, next: "O", sum: "Party gold 500 + things to sell 800" };
  const full = { ...A1_MONEY, bars: S0_BARS, next: "I", sum: "Party gold 500 + things to sell 1,550" };
  await gm.select("O");
  await k.everywhere(["gm"], { gm: RAISE("3,650", "2,050", "1,100", "500") }, "before");
  await tick(k, "W", "I", false);
  const seen = await k.everywhere(["W", "O"], without, "without Ilse");
  k.check(!seen.some(m => /ZZ Ilse|Someone/.test([...m.buy, ...m.wishes].map(r => r.who).concat(m.gear.map(g => g.name)).join())), "no trace of her in the lists");
  await k.everywhere(["gm"], { gm: RAISE("2,000", "1,300", "200", "500") }, "what the GM reads");
  await outside(k, "I", "Wren");
  await k.shot("without-ilse", ["W", "I"]);
  await k.look("W", "without-ilse");
  await k.counted({ sell: FOUR, T: 6750, buys: 0 }, "her things are all hers");
  await tick(k, "W", "I", true);
  await k.everywhere(["W", "O", "I"], full, "ticked again, all is back in its place");
  await k.selling(["W"], ["Silver Ewer 250 gp", "Oil Painting 750 gp", "Garnet ×10 500 gp", "Spare Longsword 50 gp"], "the Painting on place 2 again");
  await tick(k, "W", "I", false);
  await k.everywhere(["O"], without);
  const chat = (await I.chat()).length;
  k.asked({ buy: A1_QUESTION.buy.slice(0, 3), sell: ["Silver Ewer, 250 gp, from ZZ Odo", "Garnet ×4, 200 gp, from ZZ Wren"], gold: 0 }, await O.askBuy());
  await O.answer("yes");
  const four = { gold: 0, own: {}, have: { W: { "Shortbow +1": 1, Garnet: 6 }, O: { "Cloak of Protection": 1, "Silver Ewer": 0 }, B: { "Potion of Healing": 12 } }, stock: AFTER_A1.stock, sell: ["Oil Painting", "Garnet ×6", "Spare Longsword"], T: 6750, buys: 1 };
  await k.counted(four, "nothing of hers was sold");
  k.check((await I.chat()).length === chat, "she got no chat line", await I.chat());
  await k.everywhere(["W", "O"], { power: 350, buy: 0, left: 350 }, "after the buy");
  await tick(k, "W", "I", true);
  await k.everywhere(["W", "O", "I"], { power: 1100, buy: 100, left: 1000, rows: ["100 gold"] }, "they make up");
  // the tick goes while the question is open
  await k.restart(k.c.start);
  await O.askBuy();
  await tick(k, "W", "I", false);
  await sleep(500);
  await O.answer("yes");
  await k.says("O", LOOK_AGAIN);
  const q = await O.question(null, x => x.lists?.[0]?.[1].length === 3).catch(() => O.ask());
  k.asked({ buy: A1_QUESTION.buy.slice(0, 3), sell: ["Silver Ewer, 250 gp, from ZZ Odo", "Garnet ×4, 200 gp, from ZZ Wren"], gold: 0 }, q, "it comes back with the new numbers");
  await O.answer("no");
  await k.counted({ sell: FOUR, T: 6750, buys: 0 }, "Not yet");
});

add("I3", { must: true, title: "\"Count me out this time\"", online: ["B", "W"], start: { at: { B: "f1" }, wishes: A1_BUY }, before: A1_MONEY }, async k => {
  const { B, W } = k.p;
  await tick(k, "B", "B", false);
  await k.everywhere(["W"], { power: 2000, buy: 900, left: 1100, sum: "Party gold 500 + things to sell 1,500", share: { W: 44, O: 44, I: 11 }, bars: { W: 100, O: 75, I: 63 }, next: "I" }, "without Brannoc");
  await W.tab("party");
  const t = await tickState(W, "B");
  k.check(t && !t.on && t.sub === "ZZ Brannoc changed this today", "his tick is empty, changed by himself", t);
  await k.look("W", "party-tab");
  await outside(k, "B");
  k.check(!(await W.toasts()).length && !(await W.chat()).length && !(await B.toasts()).length, "no question, no message to anybody", [await W.toasts(), await W.chat(), await B.toasts()]);
  await k.counted({ sell: FOUR, T: 6750, buys: 0 }, "his things are untouched");
  await B.closeStash();
  const s = await B.openShop("Potions");
  k.check(s.power === "" && s.rows.every(r => r.off && r.tip === "Tick yourself on the Party tab first."), "he can look into a shop; Wish says what to do", s);
  await k.shot("shop-unticked", "B");
  await shut(B);
  await tick(k, "B", "B", true);
  await k.everywhere(["W", "B"], { ...A1_MONEY, bars: S0_BARS }, "back again, all in the old order");
  await k.selling(["W"], ["Silver Ewer 250 gp", "Oil Painting 750 gp", "Garnet ×10 500 gp", "Spare Longsword 50 gp"], "his Longsword last");
  await k.counted({ sell: FOUR, T: 6750, buys: 0 }, "nothing moved");
});

add("I4", { must: true, title: "Split over two maps", online: ["O", "B", "I"], start: { at: { O: "f1", B: "f1", W: "hut" }, sell: ["Garnet", "Silver Ewer", "Oil Painting", "Spare Longsword"], wishes: A1_BUY }, before: A1_MONEY }, async k => {
  const { O, B, I, W } = k.p, statuette = async () => (await I.stash()).rows.find(r => r.name === "Bronze Statuette");
  const seen = await k.everywhere(["O", "B", "I"], { ...A1_MONEY, bars: S0_BARS }, "all four count");
  for (const m of seen) k.check(!/another map|out of sight|not here|offline/i.test(m.text), "no word about sight, maps or who is online");
  await O.tab("party");
  k.check((await tickState(O, "W"))?.on, "Wren is listed too");
  await I.tab("stash");
  const r = await statuette();
  k.check(r?.take === "off" && r.carrier === "ZZ Odo" && `${r.sub} ${r.reason} ${r.tip}`.includes("ZZ Odo is on another map."), "Ilse can read who has it, and why not", r);
  await k.shot("statuette", "I");
  k.asked({ ...A1_QUESTION, sell: ["Garnet ×10, 500 gp, from ZZ Wren", "Silver Ewer, 250 gp, from ZZ Odo"], gold: 200 }, await O.askBuy());
  await O.answer("yes");
  const want = { fund: { O: 200, W: 0 }, own: { I: 1000 }, have: { W: { "Shortbow +1": 1, Garnet: 0 }, O: { "Cloak of Protection": 1, "Silver Ewer": 0 }, B: { "Potion of Healing": 12 } }, stock: AFTER_A1.stock, sell: ["Oil Painting", "Spare Longsword"], T: 6750, buys: 1 };
  await k.counted(want, "after the buy, Wren offline and behind a wall");
  await k.everywhere(["O", "B", "I"], { power: 1000 }, "after the buy");
  await k.move("I", "f1");
  await I.tab("stash");
  await waitFor(async () => (await statuette())?.take === "ok", "the Statuette in reach");
  await I.take("Bronze Statuette");
  await k.counted({ ...want, have: { ...want.have, O: { ...want.have.O, "Bronze Statuette": 0 }, I: { "Bronze Statuette": 1 } } }, "Ilse has the Statuette");
  await k.come("W");
  await k.everywhere(["W"], { last: "ZZ Odo bought 3 things and 100 gold, today.", power: 1000 }, "Wren logs in");
  await k.chats("W", "ZZ Odo bought for the party:");
  await k.look("W", "logged-in");
});

/** The real party, only read, by Bazgar's id: who is on his list, their own coins, and nothing of ours in it. */
async function realSide(k, when) {
  const r = await k.hands(`
    const api = game.pentaryn.stash, m = api.market({ actor: "Actor.ep1NnwjAhSB74iP8" }), five = m.party.map(p => game.actors.get(p.id));
    return { names: five.map(a => a.name).sort(), coins: five.map(a => a.system.currency).reduce((n, c) => n + c.pp * 1000 + c.gp * 100 + c.ep * 50 + c.sp * 10 + c.cp, 0), ours: /ZZ |zzMkt/.test(JSON.stringify(m)) };`);
  k.check(r.names.length === 5 && !r.names.some(n => n.startsWith("ZZ")) && !r.ours, `${when}: the real side has the real five and nothing of ours`, r);
  k.realCoins ??= r.coins;
  k.check(r.coins === k.realCoins, `${when}: their own coins, to the copper`, [r.coins, k.realCoins]);
  return r;
}
const TWO = [inBuy("M", "Potions", "Potion of Greater Healing"), inBuy("K", "Potions", "Scroll of Web")];
const CLEAN = /ZZ (Kestrel|Mort|Loner)/, CLEAN2 = /ZZ (Brannoc|Ilse|Odo|Wren|Tobbin|Loner)/;

add("I5", { must: true, title: "Two parties, one market", online: ["O", "B", "K", "M", "L"], minutes: 30, start: { second: true, at: { O: "f1", B: "f1", K: "f1", M: "f1", L: "f1" }, met: [["O", "K"]], wishes: [...A1_BUY, ...TWO] }, before: A1_MONEY }, async k => {
  const { O, B, K, M, L: loner } = k.p, two = { power: 500, buy: 350, left: 150, share: { K: 57, M: 43 }, bars: { K: 53, M: 100 }, next: "K", rows: ["Potion of Greater Healing", "Scroll of Web"] };
  const texts = async (keys, re, what) => { for (const key of keys) for (const t of ["market", "sell"]) { await k.p[key].tab(t); const { text } = await k.p[key].market(); k.check(!re.test(text), `${what}, ${key}, ${t}: nothing of the other party`, re.exec(text)?.[0]); noReal(k, text, `${what}, ${key}, ${t}`); } };
  await k.times(20, async run => {
    if (!run) await realSide(k, "before");
    await k.everywhere(["O", "B"], { ...A1_MONEY, bars: S0_BARS }, "Party One");
    await k.everywhere(["K", "M"], two, "Party Two");
    if (!run) {
      await texts(["O", "B"], CLEAN, "Party One");
      await texts(["K", "M"], CLEAN2, "Party Two");
      await outside(k, "L");
      for (const key of ["O", "K", "L"]) await k.p[key].closeStash();
      for (const [key, power] of [["O", "Buying power 2,050 gp"], ["K", "Buying power 500 gp"], ["L", ""]]) { const s = await k.p[key].openShop("Potions"); k.check(s.power === power, `the shop's top line for ${key}`, s.power); await k.shot("shop", key); await shut(k.p[key]); }
    }
    const [q1, q2] = await Promise.all([O.askBuy(), K.askBuy()]);
    k.asked(A1_QUESTION, q1, "Odo's question");
    k.asked({ buy: ["Potion of Greater Healing → ZZ Mort", "Scroll of Web → ZZ Kestrel"], sell: ["Jade Mask, 200 gp, from ZZ Mort"], gold: 150 }, q2, "Kestrel's question");
    await together([[O, ...onAnswer("yes")], [K, ...onAnswer("yes")]]);
    const have = { ...AFTER_A1.have, M: { "Potion of Greater Healing": 1, "Jade Mask": 0 }, K: { "Scroll of Web": 1 } }, stock = { ...AFTER_A1.stock, "Potion of Greater Healing": 3, "Scroll of Web": 1 };
    const both = { ...AFTER_A1, fund: { ...AFTER_A1.fund, K: 150 }, have, stock, buys: 2 };
    await k.counted(both, `run ${run + 1}: both buys`);
    await k.counted({ ...both, party: ["K", "M"], sell: [], T: 1700 }, "Party Two's sum");
    await k.counted({ ...both, party: ["L"], sell: [], T: 170 }, "Loner's sum");
    const users = Object.fromEntries(Object.entries(PEOPLE).map(([key, p]) => [p.user, key])), gms = await k.hands("return game.users.filter(u => u.isGM).map(u => u.id)");
    for (const r of k.now.receipts) k.check(r.whisper.every(u => gms.includes(u) || (users[u] && PEOPLE[users[u]].party === (r.list === LISTS[1] ? 1 : 2))), "each line only to its own party and the GMs", r.whisper);
    if (run) return;
    await k.everywhere(["K", "M"], { bars: { K: 67, M: 100 }, last: "ZZ Kestrel bought 2 things, today." }, "Party Two, after");
    await k.look("K", "party-two");
    await realSide(k, "after both buys");
    const then = (await k.books()).heroes;
    await O.undo();
    const after = { ...both, fund: { K: 150 }, own: {}, have: { M: have.M, K: have.K }, rows: {}, stock: { "Potion of Greater Healing": 3, "Scroll of Web": 1 }, undos: 1 };
    await k.counted({ ...after, party: ["B", "I", "O", "W", "T"], gold: 500, fund: { K: 150 }, sell: FOUR, T: 6750 }, "Party One took it back");
    k.check(JSON.stringify([k.now.heroes.K, k.now.heroes.M]) === JSON.stringify([then.K, then.M]), "Party Two has not changed at all");
    await k.everywhere(["K", "M"], { last: "ZZ Kestrel bought 2 things, today." }, "its Undo line still stands there");
    await tick(k, "K", "M", false);
    await tick(k, "K", "M", true);
    await k.everywhere(["O", "B"], { ...A1_MONEY, bars: S0_BARS }, "Party One has not moved");
    await O.tab("party");
    const kestrel = await tickState(O, "K");
    k.check(!kestrel?.on, "Kestrel's tick is none of Party One's", kestrel);
    await k.shot("odo-party-tab", "O");
    for (const p of [O, B, K, M, loner]) noReal(k, (await p.chat()).join(" "), `${p.label}'s chat lines`);
    await realSide(k, "at the end");
    await k.counted({ ...after, gold: 500, sell: FOUR, T: 6750 }, "at the end of the first run");
  });
});

add("I6", { must: true, title: "The last cloak, and the GM's eyes", online: ["O", "K"], minutes: 6, start: { second: true, at: { O: "f2", K: "f2" }, wishes: [inBuy("O", "Wonders", "Cloak of Protection"), inBuy("K", "Wonders", "Cloak of Protection")] }, before: { power: 2050, buy: 400, left: 1650 } }, async k => {
  const { O, K, gm } = k.p, cloak = "Cloak of Protection";
  await O.askBuy();
  await gm.select("K", "f2");
  const [kes] = await k.everywhere(["gm"], { gm: RAISE("550", "500", "50", "0"), bars: { K: 53, M: 100 }, rows: [cloak] }, "Kestrel selected: only Party Two");
  k.check(!CLEAN2.test(kes.text), "nothing of Party One", CLEAN2.exec(kes.text)?.[0]);
  await k.look("gm", "party-two");
  await gm.select("L");
  const lone = await gm.sees(m => !m.gmLine && !m.gear.length);
  k.check(!lone.gmLine && !lone.gear.length && !lone.buy.length, "Loner selected: no party", { gm: lone.gmLine, message: lone.message });
  await gm.select("B");
  const [bra] = await k.everywhere(["gm"], { gm: RAISE("3,650", "2,050", "1,100", "500"), bars: S0_BARS, rows: [cloak] }, "Brannoc selected: only Party One");
  k.check(!CLEAN.test(bra.text), "nothing of Party Two", CLEAN.exec(bra.text)?.[0]);
  // the real party, to read only: nothing is pressed in these two windows
  const real = await realSide(k, "read");
  await gm.closeStash();
  await gm.ev(`game.pentaryn.stash.open({ actor: "Actor.ep1NnwjAhSB74iP8", tab: "market" }); return true`);
  const baz = await gm.sees(m => m.gmLine);
  k.check(!/ZZ /.test(baz.text) && baz.gmLine.includes(`own coins ${new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(real.coins / 100)}`), "opened for Bazgar: the real five, their own coins, no ZZ name", baz.gmLine);
  await k.shot("bazgar", "gm");
  await gm.closeStash();
  await gm.ev(`game.pentaryn.stash.open({ actor: "Talo", tab: "market" }); return true`);
  const talo = await gm.sees(m => m.message && !m.gmLine);
  k.check(!talo.gmLine && !talo.gear.length, "opened for Talo, who is on nobody's list: no party", talo.gmLine);
  await gm.closeStash();
  await K.buy();
  const got = { fund: { O: 380, W: 120, K: 100 }, have: { K: { [cloak]: 1 }, M: { "Jade Mask": 0 } }, stock: { [cloak]: 0 }, buys: 1 };
  await k.counted({ ...got, party: ["K", "M"], sell: [], T: 1700 }, "Party Two has the cloak");
  await k.counted({ ...got, sell: FOUR, T: 6750 }, "and Party One everything it had");
  await gm.select("K", "f2");
  await k.everywhere(["gm"], { gm: RAISE("150", "100", "50", "0") }, "Kestrel selected again");
  await O.answer("yes");
  await k.says("O", LOOK_AGAIN);
  const [m] = await k.everywhere(["O"], { buy: 0, rows: [cloak], subs: { [cloak]: GONE }, can: false }, "Odo's cloak is gone");
  k.check(!/Kestrel/.test([...await O.toasts(), m.text].join(" ")), "he learns nothing about who bought it");
  // the GM's hands touch only the party he looks at
  await k.restart({ second: true, wishes: [wished("K", "Potions", "Scroll of Web"), wished("O", "Potions", "Scroll of Web")] });
  await gm.select("K");
  await gm.tab("market");
  await gm.sees(x => x.wishes.length === 1);
  await gm.row("Scroll of Web", "add");
  await k.everywhere(["K"], { buy: 200, subs: { "Scroll of Web": "The GM added it, today" } }, "the GM's Add");
  await k.everywhere(["O"], { buy: 0, wishes: ["Scroll of Web"] }, "Party One's wish stays");
  await gm.row("Scroll of Web", "takeOff");
  await gm.sees(x => !x.buy.length && x.wishes.every(r => !r.busy));
  await gm.row("Scroll of Web", "add");
  await gm.sees(x => x.canBuy);
  await gm.buy();
  await k.counted({ party: ["K", "M"], gold: 100, have: { K: { "Scroll of Web": 1 } }, stock: { "Scroll of Web": 1 }, sell: ["Jade Mask"], T: 1700, buys: 1 }, "bought by the GM, for Party Two alone");
  const half = await gm.ev(`return game.pentaryn.stash.sell.set({ item: game.actors.get(A).items.find(i => i.name === "Half Plate") })`, PEOPLE.M.hero);
  k.note("Put in To sell on Mort's sheet", half);
  await K.tab("sell");
  k.check((await K.sees(x => x.sell.length === 2)).sell.map(r => r.name).join() === "Jade Mask,Half Plate", "it lands in Party Two's list");
  await O.tab("sell");
  k.check((await O.market()).sell.length === 4, "and not in Party One's");
  k.want = null;
});

add("I7", { must: true, title: "The party's gold stays with the party", online: ["B", "W"], minutes: 20, start: { wishes: [inBuy("O", "Wonders", "Cloak of Protection")] }, before: { power: 2050, buy: 400, left: 1650 } }, async k => {
  const { B, W, O, gm } = k.p, moved = { fund: { O: 500, W: 0 }, T: 6750, sell: FOUR, buys: 0 };
  /** A window's sums while something happens: every "Party gold …" it showed. */
  const watch = p => p.ev(`window.zzSums = []; clearInterval(window.zzWatch); window.zzWatch = setInterval(() => { const t = document.querySelector("#pentaryn-stash-window .pst-sum")?.textContent.trim(); if (t && window.zzSums.at(-1) !== t) window.zzSums.push(t); }, 10); return true`);
  await gm.select("B");
  await k.everywhere(["gm"], { gm: RAISE("3,650", "2,050", "1,100", "500") }, "before");
  await watch(gm);
  await tick(k, "B", "W", false);
  await k.counted(moved, "Wren unticked: the 120 are with Odo");
  await k.everywhere(["B"], { power: 1550, buy: 400, left: 1150, sum: "Party gold 500 + things to sell 1,050" }, "without Wren");
  await k.everywhere(["gm"], { gm: RAISE("3,140", "1,550", "1,090", "500") }, "what the GM reads");
  await outside(k, "W", "Brannoc");
  await W.openSheet();
  await k.shot("wren", ["W", "B"]);
  await W.closeSheet();
  await tick(k, "B", "W", true);
  await k.counted(moved, "ticked again: the 120 do not come back");
  await k.everywhere(["B", "W"], { power: 2050, buy: 400, left: 1650 }, "ticked again");
  await k.selling(["W"], ["Silver Ewer 250 gp", "Oil Painting 750 gp", "Garnet ×10 500 gp", "Spare Longsword 50 gp"], "the Garnets on place 3 again");
  const sums = await gm.ev("clearInterval(window.zzWatch); return window.zzSums");
  k.check(sums.every(s => s.startsWith("Party gold 500 ")), "the sum never flickers to 380", sums);
  for (const p of [B, W]) k.check(!(await p.toasts()).length && !(await p.chat()).length, `${p.label}: no question, no message`, [await p.toasts(), await p.chat()]);
  await k.look("B", "party-gold");
  // the one with the big purse goes by himself
  await k.restart(k.c.start);
  await k.come("O");
  await tick(k, "O", "O", false);
  await k.counted({ fund: { O: 0, W: 500 }, T: 6750, sell: FOUR, buys: 0 }, "Odo leaves: his 380 are with Wren");
  await k.everywhere(["B", "W"], { power: 1800, buy: 0, sum: "Party gold 500 + things to sell 1,300" }, "without Odo");
  await gm.select("B");
  await k.everywhere(["gm"], { gm: RAISE("2,750", "1,800", "950", "0") }, "what the GM reads");
  // two hands
  for (let run = 0; run < (k.options.runs ?? 5); run++) for (const how of ["both untick", "one unticks, one ticks"]) {
    await k.restart(k.c.start);
    const box = id => document.querySelector(`#pentaryn-stash-window [data-person="${id}"] [data-action="tick"]`), at = ["the tick of Wren"];
    await Promise.all([B.tab("party"), O.tab("party")]);
    if (how === "both untick") await together([[B, box, PEOPLE.W.hero, ...at], [O, box, PEOPLE.W.hero, ...at]]);
    else { await together([[B, box, PEOPLE.W.hero, ...at]]); await O.click(box, PEOPLE.W.hero, ...at); }
    await sleep(1500);
    const now = await k.books(), purse = who => now.heroes[who].items.filter(i => i.purse).reduce((n, i) => n + i.coins, 0) / 100;
    k.check(purse("O") + purse("W") === 500 && [0, 120].includes(purse("W")), `${how}, run ${run + 1}: the 120 moved once at most`, [purse("O"), purse("W")]);
  }
  k.want = null;
  // cut off between the two purses
  for (let steps = 1, of = 2; steps < of; steps++) {
    await k.restart(k.c.start);
    const cut = await k.cut("tick", steps).catch(err => { if (!err.skip) throw err; k.check(false, `part 3 has not run: ${err.message}`); return null; });
    if (!cut) break;
    await B.tab("party");
    await B.tick("W");
    of = await cut();
    await k.p.gm0.open();
    await B.closeStash();
    await B.openStash();
    await k.counted({ gold: 500, T: 6750, sell: FOUR, buys: 0 }, `cut after step ${steps} of ${of}: 500 in the end`);
  }
  if (k.options.restartCmd) {
    await k.restart(k.c.start);
    await B.tab("party");
    await B.tick("W");
    await k.serverRestart(0);
    await gm.open();
    await k.come("B");
    await B.openStash();
    await k.counted({ gold: 500, T: 6750, sell: FOUR, buys: 0 }, "a real restart of the server: 500 in the end");
  } else k.note("not run", "the real server restart of part 3 (give --restart-cmd)");
});
export { label };
