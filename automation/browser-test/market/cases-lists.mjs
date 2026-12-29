// Party market tests, groups A to D of use-cases.md: a full table, alone at odd hours, two at a time, money.
import { A1_BUY, A1_MONEY, A1_QUESTION, AFTER_A1, GONE, LIST_MOVED, LONG, LOOK_AGAIN, add, goldFor, inBuy, label, sleep, wished } from "./kit.mjs";
import { onRow, together, waitFor } from "./people.mjs";
import { PEOPLE } from "./layout.mjs";

const ALL = ["W", "I", "B", "O"], S0_BARS = { B: 100, W: 40, O: 30, I: 25 };
const S0 = { power: 2050, buy: 0, left: 2050, sum: "Party gold 500 + things to sell 1,550", rows: [], bars: S0_BARS, next: "I" };
const GAUNTLETS = [inBuy("I", "Wonders", LONG)];
/** Nothing moved: S0's books. */
const STILL = { gold: 500, fund: { O: 380, W: 120 }, T: 6750 };

/* ── A. everybody there ─────────────────────────────────────────────────── */

add("A1", { must: true, title: "The big round after the dragon", online: ALL,
  start: { at: { W: "f1", I: "f1", B: "f2" }, wishes: [...A1_BUY.map(w => ({ ...w, list: "wish" })), wished("B", "Wonders", "Bag of Holding"), wished("I", "Wonders", "Wand of the War Mage")] },
  before: { ...S0, wishes: ["Shortbow +1", "Cloak of Protection", "Potion of Healing ×3", "100 gold", "Bag of Holding", "Wand of the War Mage"], line: "Wand of the War Mage" } }, async k => {
  const o = k.p.O;
  await k.everywhere(ALL, k.before, "before anybody presses");
  for (const name of ["Shortbow +1", "Cloak of Protection", "Potion of Healing", "100 gold"]) { await o.row(name, "add"); await o.sees(m => m.buy.some(r => r.name === name && !r.busy)); }
  const seen = await k.everywhere(ALL, { ...A1_MONEY, wishes: ["Bag of Holding", "Wand of the War Mage"], whose: ["W", "O", "B", "I", "B", "I"], after: "I", line: "Wand of the War Mage", can: true,
    subs: Object.fromEntries(["Shortbow +1", "Cloak of Protection", "Potion of Healing", "100 gold"].map(n => [n, "ZZ Odo added it, today"])) }, "This buy is full");
  ALL.forEach((key, n) => k.check(seen[n].own === `You hold ${PEOPLE[key].gp} gp of your own.`, `${k.p[key].label} reads only the own gold`, seen[n].own));
  k.check(seen.every(m => m.wishes.at(-1).paler && !m.wishes[0].paler), "the Wand is paler, the Bag is not");
  await k.shot("this-buy", ALL);
  await k.look("O", "full-list");
  k.asked(A1_QUESTION, await o.askBuy());
  k.none(await o.faults(), "the look of the question");
  await k.shot("question", "O");
  await o.answer("yes");
  await k.counted({ ...AFTER_A1, buys: 1, undos: 0 }, "after the buy");
  await k.everywhere(ALL, { power: 1000, buy: 0, left: 1000, rows: [], last: "ZZ Odo bought 3 things and 100 gold, today.", bars: { I: 23, O: 47, W: 56, B: 100 }, next: "I" }, "after the buy");
  for (const key of ALL) await k.chats(key, "ZZ Odo bought for the party:");
  k.check((await o.market()).empty.includes("Drag a wish here."), "This buy is empty and says what to do");
  await k.selling(["I"], ["Garnet ×10 500 gp", "Spare Longsword 50 gp"]);
  await k.shot("bought", ["O", "W"]);
});

add("A2", { title: "Four hands in one list", online: ALL, minutes: 25,
  start: { at: { W: "f1", I: "f2", B: "f3" }, wishes: [inBuy("B", "Wonders", "Bag of Holding"), inBuy("W", "Arms", "Shortbow +1"), inBuy("O", "Wonders", "Cloak of Protection"), wished("I", "Wonders", LONG),
    wished("W", "Potions", "Scroll of Web"), wished("I", "Wonders", "Wand of the War Mage")] },
  before: { power: 2050, buy: 1200, left: 850, rows: ["Bag of Holding", "Shortbow +1", "Cloak of Protection"] } }, async k => {
  await k.times(20, async run => {
    for (const key of ALL) await k.p[key].tab("market");
    // Both drags are held (a held window is not drawn again), then the two presses fall at the same instant: a row that another's change moved under a resting mouse would be pressed in its place.
    let holding = 0, pressed;
    const presses = new Promise(r => { pressed = r; });
    const hold = async () => { if (++holding === 2) pressed(together([[k.p.I, ...k.p.I.at(LONG, "add")], [k.p.O, ...k.p.O.at("Bag of Holding", "takeOff")]])); await presses; };
    await Promise.all([k.p.B.dragRow("Cloak of Protection", { name: "Shortbow +1" }, { hold }), k.p.W.dragRow("Wand of the War Mage", { name: "Scroll of Web" }, { hold })]);
    await k.everywhere(ALL, { power: 2050, buy: 1400, left: 650, rows: ["Cloak of Protection", "Shortbow +1", LONG], wishes: ["Wand of the War Mage", "Scroll of Web", "Bag of Holding"], share: { I: 43, O: 29, W: 29 }, after: "O",
      line: "Wand of the War Mage", subs: { "Cloak of Protection": "ZZ Brannoc moved it, today", [LONG]: "ZZ Ilse added it, today", "Wand of the War Mage": "ZZ Wren moved it, today", "Bag of Holding": "ZZ Odo took it off, today" } }, `run ${run + 1}`);
    if (run) return;
    const w = k.p.W, m = await w.market();
    k.check(m.wishes.every(r => r.paler), "everything below the line is paler, also the cheap Scroll", m.wishes.map(r => [r.name, r.paler]));
    await k.shot("four-hands", ALL);
    await k.look("W", "four-hands");
    const top = await w.menu("Wand of the War Mage"), end = await w.menu("Bag of Holding");
    k.check(!top.includes("Move up") && top.includes("Move down"), "the first row has no Move up", top);
    k.check(!end.includes("Move down") && end.includes("Move up"), "the last row has no Move down", end);
    for (const at of [1, 2]) { await w.menu("Wand of the War Mage", "Move down"); await w.sees(x => x.wishes[at]?.name === "Wand of the War Mage"); }
    await k.everywhere(ALL, { wishes: ["Scroll of Web", "Bag of Holding", "Wand of the War Mage"], line: "Wand of the War Mage" }, "after Move down twice");
    // somebody else's change while a row is held: the window waits for the hand
    let held = null;
    const [from, fromArg] = w.at("Scroll of Web"), [to, toArg] = w.at("Bag of Holding");
    await w.dragTo(from, fromArg, to, toArg, 0.85, "the Scroll below the Bag", { hold: async () => {
      const marks = await w.ev(`return document.querySelectorAll(".pst-drop-before, .pst-drop-after, .pst-drop-into").length`);
      await k.p.O.row("Shortbow +1", "takeOff");
      await sleep(1000);
      held = { marks, rows: (await w.market()).buy.length };
      await k.shot("held", "W");
    } });
    k.check(held.rows === 3, "the window under the hand is not drawn again", held);
    k.check(held.marks === 1, "the drop mark shows exactly one place", held.marks);
    await k.everywhere(["W", "O"], { rows: ["Cloak of Protection", LONG] }, "it catches up when they let go");
    await k.counted(STILL, "sorting moves nothing");
  });
});

add("A3", { title: "All over the market, and a very long list", online: ALL, minutes: 10, start: { at: { B: "f1", O: "f1", I: "f2", W: "f3" } }, before: { ...S0, wishes: [], line: null } }, async k => {
  const { B, I, O, W } = k.p, potion = "Potion of Healing";
  const shops = { B: await B.openShop("Potions"), O: await O.openShop("Potions"), I: await I.openShop("Wonders"), W: await W.openShop("Tinker") };
  for (const [key, s] of Object.entries(shops)) {
    k.check(!s.words.some(w => /\b(buy|sell)\b/i.test(w)), `${k.p[key].label}: no Buy and no Sell on any row or tab`, s.words.filter(w => /\b(buy|sell)\b/i.test(w)));
    k.check(s.power === "Buying power 2,050 gp", `${k.p[key].label}: the buying power on top`, s.power);
    k.check(s.rows.every(r => r.buttons === 1), `${k.p[key].label}: one Wish button per row`);
  }
  await k.shot("shops", ALL);
  const ask = (s, name) => { const r = s.rows.find(x => x.name.startsWith(name)); k.check(r?.off === true && r.wish === "Ask the GM for this one.", `${name} can only be had from the GM`, r); };
  ask(shops.I, "Strange Idol");
  ask(shops.W, "Traveller's Chest");
  await I.click(() => [...document.querySelectorAll(".item[data-tab]")].find(t => t.textContent.trim() === "Services"), null, "the tab Services");
  ask(await waitFor(async () => { const s = await I.shop(); return s.rows.some(r => r.name.startsWith("Identify")) && s.rows.every(r => r.wish || !r.buttons) ? s : null; }, "the services"), "Identify an Item");
  await I.click(() => [...document.querySelectorAll(".item[data-tab]")].find(t => t.textContent.trim() === "Goods"), null, "the tab Goods");
  await I.wish("Gauntlets");
  k.check(await waitFor(async () => (await I.shop()).rows.find(r => r.name.startsWith("Gauntlets")).wish === "Wished ✓", "Wished").catch(() => false), "Wish becomes Wished ✓");
  const names = Array.from({ length: 40 }, (_, n) => `Trinket ${String(n + 1).padStart(2, "0")}`);
  for (const name of names) await W.wish(name);
  await waitFor(async () => (await W.shop()).rows.filter(r => r.wish === "Wished ✓").length === 40, "forty times Wished", { timeout: 20_000 }).then(() => k.check(true, "forty trinkets wished for"), e => k.check(false, e.message));
  await k.shot("trinkets", "W");
  for (const key of ["I", "W"]) { await k.p[key].closeWindows(); await k.move(key, "f1"); await k.p[key].openShop("Potions"); }
  await together(ALL.map(key => [k.p[key], ...k.p[key].wishButton(potion)]));
  for (const key of ALL) k.check(await waitFor(async () => (await k.p[key].shop()).rows.find(r => r.name === potion).wish === "Wished ✓", "Wished").catch(() => false), `${k.p[key].label}: Wished ✓`);
  await W.type(() => document.querySelector('.merchant-top-bar')?.closest(".window-app, .application").querySelector('input[type="text"], input[type="search"]'), null, "the shop's search", "potion");
  await sleep(500);
  k.check((await W.shop()).rows.every(r => r.buttons === 1), "still one Wish button per row after a search", await W.shop());
  for (const key of ALL) await k.p[key].click(() => document.querySelector(".pd-shop-list"), null, "Open the party list");
  const seen = await k.everywhere(ALL, { ...S0, line: null, prices: { [LONG]: 600, "Trinket 01": 1 } }, "the long list");
  seen.forEach((m, n) => {
    k.check(m.wishes.length === 45 && m.empty.includes("Drag a wish here."), `45 wishes and an empty This buy, ${k.p[ALL[n]].label}`, m.wishes.length);
    k.check(m.wishes.filter(r => r.name === potion).map(r => r.who).sort().join() === ALL.map(x => PEOPLE[x].name).sort().join(), "a potion for each, with their own face", m.wishes.filter(r => r.name === potion));
  });
  for (const p of Object.values(k.p)) if (p.online && !p.gm) await p.ev(`for (const w of Object.values(ui.windows ?? {})) await w.close(); return true`);
  // the scroll place stays when somebody else adds a row, and the money line stays in sight
  const at = `const r = document.querySelector("${"#pentaryn-stash-window"}"); const s = [...r.querySelectorAll("*")].find(e => e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY));`;
  await B.ev(`${at} s.scrollTop = 900; return true`);
  await O.wishGold(5);
  await B.sees(m => m.wishes.length === 46);
  const after = await B.ev(`${at} const f = document.querySelector("#pentaryn-stash-window .pst-figure").getBoundingClientRect(); return { top: s.scrollTop, money: f.top >= 0 && f.bottom <= innerHeight && document.elementFromPoint(f.x + 5, f.y + 5)?.closest(".pst-figure") !== null }`);
  k.check(Math.abs(after.top - 900) < 3, "the scroll place stays", after);
  k.check(after.money, "the money line stays in sight", after);
  await k.look("I", "long-list");
  await k.counted(STILL, "wishing moves nothing");
});

/* ── B. alone ───────────────────────────────────────────────────────────── */

add("B1", { title: "The night owl, the early bird and the evening", start: { at: { I: "f1" } }, before: { ...S0, wishes: [] } }, async k => {
  const { I, W, O } = k.p, wishedFor = name => waitFor(async () => (await I.shop()).rows.find(r => r.name.startsWith(name))?.wish === "Wished ✓", `${name} wished for`);
  await k.come("I");
  await I.openShop("Potions");
  await I.wish("Scroll of Web");
  await wishedFor("Scroll of Web");
  await I.closeWindows();
  await k.move("I", "f2");
  await I.openShop("Wonders");
  await I.wish("Gauntlets");
  await wishedFor("Gauntlets");
  await I.closeWindows();
  await k.move("I", "f1");
  await I.openShop("Potions");
  await I.wish("Scroll of Web");
  k.check(await waitFor(async () => (await I.shop()).rows.find(r => r.name === "Scroll of Web").wish === "Wish", "Wish again").catch(() => false), "Wished ✓ pressed again goes back to Wish");
  await I.closeWindows();
  await I.wishGold(75);
  await I.sees(m => m.wishes.length === 2);
  await k.leave("I");
  const back = days => k.forced(`const a = game.actors.get(P.id); await a.update(Object.fromEntries(Object.entries(a.flags["pentaryn-stash"].wishes).map(([id, w]) => ["flags.pentaryn-stash.wishes." + id + ".last.at", Date.now() - P.days * 86400000]))); return true`, { id: PEOPLE.I.hero, days });
  await back(1);
  await k.come("W");
  const [w] = await k.everywhere(["W"], { ...S0, wishes: [LONG, "75 gold"], prices: { [LONG]: 600, "75 gold": 75 }, subs: { [LONG]: "ZZ Ilse wished for it, yesterday" } }, "the early bird");
  k.check(w.wishes.every(r => !["less", "more", "changeGold", "remove"].some(a => r.can.includes(a) || r.off.includes(a))), "no − + and no pencil on somebody else's rows", w.wishes);
  await k.shot("yesterday", "W");
  await W.row(LONG, "add");
  await k.everywhere(["W"], { buy: 600, left: 1450, share: { I: 100 } }, "after Add");
  await k.leave("W");
  await k.come("O");
  await k.everywhere(["O"], { subs: { [LONG]: "ZZ Wren added it, today" } }, "in the evening");
  await O.row(LONG, "takeOff");
  await k.everywhere(["O"], { ...S0, wishes: ["75 gold", LONG], subs: { [LONG]: "ZZ Odo took it off, today" } }, "after Take off");
  await k.look("O", "evening");
  for (const [days, re] of [[3, /^ZZ Ilse wished for it, (Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day$/], [9, /^ZZ Ilse wished for it, [A-Z][a-z]{2} \d{1,2}$/]]) {
    await back(days);
    const m = await O.sees(x => re.test(x.wishes.find(r => r.name === "75 gold")?.sub));
    k.check(re.test(m.wishes.find(r => r.name === "75 gold").sub), `the day word after ${days} days`, m.wishes.map(r => r.sub));
  }
  await k.counted(STILL, "nothing moved");
  k.check(k.now.heroes.I.wishes === 2 && ["B", "O", "W", "T"].every(x => !k.now.heroes[x].wishes), "exactly two wishes, both Ilse's");
});

add("B2", { must: true, title: "Agreed in Discord, one comes on and confirms", online: ["O"], start: { at: { I: "f3", B: null }, wishes: [...GAUNTLETS, inBuy("B", "Potions", "Potion of Greater Healing", 2)] },
  before: { power: 2050, buy: 900, left: 1150, share: { I: 67, B: 33 }, after: "O", can: true } }, async k => {
  const [m] = await k.everywhere(["O"], k.before);
  k.check(!/offline|another map|out of sight|not here|too far/i.test(m.text), "no word about being offline, far away or out of sight", m.text);
  k.asked({ buy: [`${LONG} → ZZ Ilse`, "Potion of Greater Healing ×2 → ZZ Brannoc"], sell: A1_QUESTION.sell, gold: 600 }, await k.p.O.askBuy());
  await k.shot("question", "O");
  await k.p.O.answer("yes");
  await k.counted({ fund: { O: 600, W: 0 }, have: { I: { [LONG]: 1, "Oil Painting": 0 }, O: { "Silver Ewer": 0 }, B: { "Potion of Greater Healing": 2 } }, stock: { [LONG]: 0, "Potion of Greater Healing": 2 },
    sell: ["Garnet ×10", "Spare Longsword"], T: 6750, buys: 1 }, "after the buy");
  await k.leave("O");
  for (const key of ["I", "B", "W"]) {
    await k.come(key);
    const p = k.p[key];
    await k.everywhere([key], { power: 1150, buy: 0, left: 1150, last: "ZZ Odo bought 2 things, today.", bars: { O: 26, W: 35, I: 48, B: 100 }, next: "O" }, "logged in afterwards, at the first look");
    k.check((await p.market()).actions.includes("undo"), `${p.label} has Undo`);
    await k.chats(key, "ZZ Odo bought for the party:");
    k.none(await p.faults(), `the look for ${p.label}`);
    await p.openSheet();
    const sheet = await p.ev(`return game.actors.get(A).sheet.element.innerText`, PEOPLE[key].hero);
    if (key === "I") k.check(sheet.includes("Gauntlets") && !sheet.includes("Oil Painting"), "Ilse's sheet has the Gauntlets and no Painting");
    if (key === "B") k.check(sheet.includes("Potion of Greater Healing"), "Brannoc's sheet has the potions");
    await k.shot("logged-in", key);
  }
  k.check(!k.now.heroes.I.items.find(i => i.name === LONG).worn, "the new thing is not worn");
});

add("B3", { title: "Everything from the campfire", online: ["W"], start: { wishes: [wished("W", "Arms", "Shortbow +1")] }, before: { ...S0, wishes: ["Shortbow +1"] } }, async k => {
  const w = k.p.W;
  await w.openSheet();
  await w.itemMenu("Fine Lute");
  await w.menuClick("Put in To sell");
  await k.says("W", "Fine Lute is in To sell now.");
  await k.everywhere(["W"], { power: 2390, sum: "Party gold 500 + things to sell 1,890", bars: { B: 100, O: 30, I: 25, W: 23 }, next: "W" }, "with the lute");
  await w.closeSheet();
  await w.tab("sell");
  const names = async order => { const m = await w.sees(x => x.sell.map(r => r.name).join() === order.join()); k.check(m.sell.map(r => r.name).join() === order.join(), `To sell: ${order.join(", ")}`, m.sell.map(r => r.name)); };
  const four = ["Silver Ewer", "Oil Painting", "Garnet", "Spare Longsword"];
  await names([...four, "Fine Lute"]);
  await w.dragRow("Fine Lute", { name: "Oil Painting", sell: true }, { sell: true });
  await names(["Silver Ewer", "Fine Lute", ...four.slice(1)]);
  await k.shot("second-place", "W");
  await w.dragRow("Fine Lute", { name: "Spare Longsword", sell: true, below: true }, { sell: true });
  await names([...four, "Fine Lute"]);
  await w.tab("market");
  await w.dragRow("Shortbow +1", { list: "buy" });
  await k.everywhere(["W"], { buy: 400, left: 1990, after: "I", rows: ["Shortbow +1"] }, "with the bow");
  k.asked({ buy: ["Shortbow +1 → ZZ Wren"], sell: null, gold: 100 }, await w.askBuy(), "the question, without You sell");
  await k.shot("question", "W");
  await w.answer("yes");
  await k.counted({ fund: { O: 0, W: 100 }, have: { W: { "Shortbow +1": 1 } }, stock: { "Shortbow +1": 0 }, sell: ["Silver Ewer", "Oil Painting", "Garnet ×10", "Spare Longsword", "Fine Lute"], T: 6750 }, "after the buy");
  await k.everywhere(["W"], { power: 1990, buy: 0, left: 1990, bars: { I: 25, O: 30, W: 43, B: 100 }, next: "I" }, "after the buy");
  await k.look("W", "market");
});

/* ── C. two at a time ───────────────────────────────────────────────────── */

add("C1", { title: "Two hands on the same row", online: ["W", "O", "I"], minutes: 20, start: { wishes: [wished("W", "Arms", "Shortbow +1"), wished("W", "Potions", "Scroll of Web")] }, before: { ...S0, wishes: ["Shortbow +1", "Scroll of Web"] } }, async k => {
  const { W, O, I } = k.p, remove = l => [...document.querySelectorAll(".context-item")].find(e => e.textContent.trim() === l) ?? null;
  await k.times(20, async run => {
    for (const p of [W, O]) await p.tab("market");
    await W.click(...W.at("Shortbow +1"), { button: "right" });
    await together([[W, remove, "Remove", "Remove"], [O, ...onRow("Shortbow +1", "add")]]);
    const [m] = await k.everywhere(["O", "W"], { rows: [], wishes: ["Scroll of Web"] }, `run ${run + 1}: the bow is gone, whoever was first`);
    const read = (await O.toasts()).filter(t => /Something changed/.test(t));
    k.check(read.every(t => t.includes(LIST_MOVED)), "what the loser reads", read);
    k.check(m.wishes.every(r => r.who && !r.busy), "no half row, no row without a face, none still pale");
    await together([[W, ...onRow("Scroll of Web", "add")], [O, ...onRow("Scroll of Web", "add")]]);
    await k.everywhere(["O", "W"], { buy: 200, left: 1850, rows: ["Scroll of Web"], wishes: [] }, `run ${run + 1}: the Scroll once`);
    // To sell: Ilse drags the garnets to the top, Wren presses Keep on them, at the same moment
    for (const p of [I, W]) await p.tab("sell");
    await W.hover(...W.at("Garnet", "keep", { sell: true }));
    await I.dragTo(...I.at("Garnet", null, { sell: true }).slice(0, 2), ...I.at("Silver Ewer", null, { sell: true }).slice(0, 2), 0.15, "the garnets to the top", { hold: () => { setTimeout(() => void W.press(), 40); } });
    await sleep(1500);
    const read2 = async p => (await p.market()).sell.map(r => r.name), [a, b] = [await read2(I), await read2(W)];
    const top = a[0] === "Garnet" && a.length === 4, out = !a.includes("Garnet") && a.length === 3;
    k.check(a.join() === b.join() && (top || out), `run ${run + 1}: both see the same: on top, or out, never twice`, { a, b });
    await k.everywhere(["I", "W"], { power: top ? 2050 : 1550 }, "and the money fits");
    if (top) { await W.tab("sell"); await W.row("Garnet", "keep", { sell: true }); }
    await k.everywhere(["I", "W"], { power: 1550, sum: "Party gold 500 + things to sell 1,050", bars: { I: 25, O: 30, W: 65, B: 100 } }, "without the garnets");
    if (!run) await k.look("W", "after-keep");
    await k.counted({ ...STILL, sell: ["Silver Ewer", "Oil Painting", "Spare Longsword"] }, `run ${run + 1}: nothing moved`);
  });
});

add("C2", { must: true, title: "The last cloak, and more potions than there are", online: ["W", "O"],
  start: { at: { W: "f2", O: "f2" }, wishes: [inBuy("O", "Wonders", "Cloak of Protection"), inBuy("W", "Wonders", "Cloak of Protection"), wished("B", "Potions", "Potion of Greater Healing", 3), wished("I", "Potions", "Potion of Greater Healing", 2)] },
  before: { power: 2050, buy: 400, left: 1650 } }, async k => {
  const { W } = k.p, cloak = "Cloak of Protection", TAKEN = "The rows above take all the shop has. Take it off for now.";
  const two = async (upper, what) => { const seen = await k.everywhere(["W", "O"], { buy: 400, left: 1650 }, what); for (const m of seen) k.check(m.buy[0].who === upper && m.buy[0].price === "400 gp" && m.buy[1].price === "" && m.buy[1].sub === TAKEN, `${what}: only the upper one costs`, m.buy); };
  await two("ZZ Odo", "two wishes for one cloak");
  await W.dragRow(cloak, { name: cloak, who: "ZZ Odo" }, { who: "ZZ Wren" });
  await W.sees(m => m.buy[0].who === "ZZ Wren");
  await two("ZZ Wren", "Wren's on top");
  await k.shot("wren-on-top", "W");
  await W.dragRow(cloak, { name: cloak, who: "ZZ Odo", below: true }, { who: "ZZ Wren" });
  await W.sees(m => m.buy[0].who === "ZZ Odo");
  k.asked({ buy: ["Cloak of Protection → ZZ Odo"], sell: null, gold: 100 }, await W.askBuy());
  await W.answer("yes");
  const bought = { fund: { O: 0, W: 100 }, have: { O: { [cloak]: 1 } }, stock: { [cloak]: 0 }, T: 6750, buys: 1 };
  await k.counted(bought, "one cloak");
  const seen = await k.everywhere(["W", "O"], { power: 1650, buy: 0, left: 1650, rows: [cloak], subs: { [cloak]: GONE }, can: false }, "Wren's wish waits");
  k.check(seen.every(m => m.hint), "words beside the grey button", seen.map(m => m.hint));
  await k.look("W", "sold-out");
  await W.row(cloak, "takeOff");
  await W.sees(m => !m.buy.length);
  for (const who of ["ZZ Brannoc", "ZZ Ilse"]) { await W.row("Potion of Greater Healing", "add", { who, list: "wish" }); await W.sees(m => m.buy.some(r => r.who === who)); }
  const [m] = await k.everywhere(["W", "O"], { buy: 450, rows: ["Potion of Greater Healing ×3", "Potion of Greater Healing ×2"] }, "three and two of four");
  k.check(m.buy[0].price === "450 gp" && m.buy[1].price === "" && m.buy[1].sub.startsWith("Only 1 in the shop."), "Ilse's row says what is left", m.buy);
  await k.shot("only-one-left", "W");
  await k.counted(bought, "sorting moved nothing");
});

add("C3", { must: true, title: "\"Wait, one more\" while the question is open", online: ["B", "I"], start: { wishes: [inBuy("O", "Wonders", "Cloak of Protection"), wished("I", "Wonders", LONG), wished("B", "Wonders", "Bag of Holding")] },
  before: { power: 2050, buy: 400, left: 1650 } }, async k => {
  const { B, I } = k.p, first = { buy: ["Cloak of Protection → ZZ Odo"], sell: null, gold: 100 };
  k.asked(first, await B.askBuy());
  await I.tab("market");
  await I.row(LONG, "add");
  await I.sees(m => m.buy.length === 2);
  const then = await k.books();
  await B.answer("yes");
  await k.says("B", LOOK_AGAIN);
  const second = { buy: ["Cloak of Protection → ZZ Odo", `${LONG} → ZZ Ilse`], sell: A1_QUESTION.sell, gold: 500 };
  const q = await B.question(null, x => x.lists?.[0]?.[1].length === 2).catch(() => B.ask());
  k.asked(second, q, "the question comes back by itself");
  await k.unmoved(then, "nothing has moved yet");
  await k.shot("again", "B");
  await B.answer("yes");
  await k.counted({ fund: { O: 500, W: 0 }, have: { O: { "Cloak of Protection": 1, "Silver Ewer": 0 }, I: { [LONG]: 1, "Oil Painting": 0 } }, stock: { "Cloak of Protection": 0, [LONG]: 0 }, sell: ["Garnet ×10", "Spare Longsword"], T: 6750, buys: 1 }, "after the second Yes");
  await k.everywhere(["B", "I"], { power: 1050, buy: 0, left: 1050 }, "after the buy");
  // what does not change this buy does not stop it
  await k.restart();
  k.asked(first, await B.askBuy());
  await I.tab("market");
  await I.dragRow("Bag of Holding", { name: LONG });
  await I.sees(m => m.wishes[0].name === "Bag of Holding");
  await I.openSheet();
  await I.itemMenu("Grappling Hook");
  await I.menuClick("Put in To sell");
  await k.says("I", "Grappling Hook is in To sell now.");
  await B.answer("yes");
  await k.counted({ fund: { O: 0, W: 100 }, have: { O: { "Cloak of Protection": 1 } }, stock: { "Cloak of Protection": 0 }, sell: ["Silver Ewer", "Oil Painting", "Garnet ×10", "Spare Longsword", "Grappling Hook ×2"], T: 6750, buys: 1 }, "the first Yes goes through");
  k.check((await B.ask()).open === 0, "no question is left open");
});

/* ── D. money ───────────────────────────────────────────────────────────── */

add("D1", { title: "Ilse shares her savings", online: ["I", "O", "W"], before: S0 }, async k => {
  const { I, O, W } = k.p;
  await k.everywhere(["I"], { own: 900 });
  await I.button("putOwn");
  const q = await I.question("Put coins into the party purse");
  k.check(q.lines.includes("You have 900 gp."), "what she has", q.lines);
  await I.answer("ok");
  await sleep(800);
  await k.counted(STILL, "OK with nothing filled in moves nothing");
  if ((await I.ask()).open) await I.key("Escape");
  await I.putIn(300);
  await k.everywhere(["I", "O", "W"], { power: 2350, sum: "Party gold 800 + things to sell 1,550" }, "300 more");
  await k.counted({ fund: { I: 300 }, own: { I: 600 }, purses: { I: 1 }, T: 6750 }, "after Ilse's 300");
  await W.putIn(20);
  await k.says("W", "There are not enough coins.");
  await k.shot("not-enough", "W");
  await k.counted({ fund: { I: 300 }, own: { I: 600 }, purses: { I: 1 }, T: 6750 }, "Wren's 20 moved nothing");
  if ((await W.ask()).open) await W.key("Escape");
  await O.putIn(25);
  await k.counted({ fund: { O: 405, I: 300, W: 120 }, own: { I: 600, O: 125 }, purses: { I: 1 }, T: 6750 }, "with Odo's 25 in the purse he has");
  k.check(k.now.heroes.I.here, "Ilse's coins live in Foundry from now on (coinsHere)");
  await k.everywhere(["I", "O", "W"], { power: 2375 }, "at the end");
  const lines = await I.historyTab();
  k.check(lines.some(l => l.includes("ZZ Ilse put 300 gp into the party purse.")) && lines.some(l => l.includes("ZZ Odo put 25 gp into the party purse.")), "both in the History", lines);
  await I.tab("history");
  await k.shot("history", "I");
  for (const theme of ["dark", "light"]) {
    await I.theme(theme);
    await I.tab("market");
    await I.button("putOwn");
    await I.question();
    const c = await I.contrast('.pst-ask input[name="gp"]');
    k.check(c === null || c >= 4.5, `the number boxes are readable, ${theme}`, c);
    await k.shot(`boxes-${theme}`, "I");
    await I.key("Escape");
  }
});

add("D2", { must: true, title: "Eight hundred gold for the temple", online: ["W", "B"], before: S0 }, async k => {
  const { W, B } = k.p;
  await W.tab("market");
  await W.button("wishGold");
  const q = await W.question("Wish for gold");
  k.check(q.lines.includes("How much gold?"), "the question", q.lines);
  for (const bad of ["0", "2.5"]) { await W.box("n", bad); await W.answer("ok"); await sleep(400); const now = await W.ask(); k.check(now.open === 1 && now.invalid, `${bad} is stopped at the box and the question stays`, now); }
  await k.shot("stopped", "W");
  await W.box("n", 700);
  await W.answer("ok");
  await W.sees(m => m.wishes[0]?.name === "700 gold");
  await W.row("700 gold", "changeGold");
  await W.box("n", 800);
  await W.answer("ok");
  const [m] = await k.everywhere(["W", "B"], { wishes: ["800 gold"], prices: { "800 gold": 800 } }, "800 gold");
  k.check(m.wishes[0].coin, "with a coin picture");
  await W.dragRow("800 gold", { list: "buy" });
  await k.everywhere(["W", "B"], { buy: 800, left: 1250, share: { W: 100 }, bars: S0_BARS, next: "I", after: "I" }, "gold moves no bar");
  k.asked({ buy: ["800 gold → ZZ Wren"], sell: A1_QUESTION.sell, gold: 700 }, await B.askBuy());
  await B.answer("yes");
  await k.counted({ fund: { O: 700, W: 0 }, own: { W: 810 }, have: { O: { "Silver Ewer": 0 }, I: { "Oil Painting": 0 } }, sell: ["Garnet ×10", "Spare Longsword"], T: 6750, buys: 1 }, "after the buy");
  await k.everywhere(["W", "B"], { power: 1250, last: "ZZ Brannoc bought 800 gold, today." }, "after the buy");
  for (const p of [W, B]) { await p.tab("stash"); k.check(!(await p.market()).actions.includes("purseOut"), `${p.label} has no Take out`); }
  await k.look("W", "temple");
});

add("D3", { must: true, title: "Eyes bigger than the purse", online: ALL,
  start: { wishes: [inBuy("B", "Arms", "Longsword +1"), inBuy("W", "Arms", "Shortbow +1"), inBuy("O", "Wonders", "Cloak of Protection"), ...GAUNTLETS] },
  before: { power: 2050, buy: 2400, short: 350, line: LONG, can: false, hint: "Add gold, put more in To sell, or take something off." } }, async k => {
  const { I, O, W } = k.p;
  await k.everywhere(ALL, k.before, "350 short");
  await k.look("I", "short");
  await I.row(LONG, "takeOff");
  await k.everywhere(ALL, { left: 250, can: true }, "without the Gauntlets");
  await I.row(LONG, "add");
  await k.everywhere(ALL, k.before, "and short again");
  await I.button("putOwn");
  await I.question("Put coins into the party purse");
  await I.key("Escape");
  k.check(await waitFor(async () => (await I.ask()).open === 0, "closed").catch(() => false), "Put some in closes again");
  await O.tab("stash");
  await O.click(n => [...document.querySelectorAll("#pentaryn-stash-window .pst-row")].find(r => r.querySelector(".pst-name")?.childNodes[0].textContent.trim() === n)?.querySelector(".pst-text"), "Bronze Statuette", "the Statuette", { button: "right" });
  await O.menuClick("Put in To sell");
  await k.says("O", "Bronze Statuette is in To sell now.");
  await k.everywhere(ALL, { power: 2550, buy: 2400, left: 150, share: { B: 42, I: 25, W: 17, O: 17 }, bars: S0_BARS, can: true }, "with the Statuette");
  await k.shot("enough", "O");
  const q = await W.askBuy();
  k.check(q.lists[1]?.[1].length === 5, "five things are sold", q.lists);
  await W.answer("yes");
  await k.counted({ gold: 150, have: { B: { "Longsword +1": 1, "Spare Longsword": 0 }, W: { "Shortbow +1": 1, Garnet: 0 }, O: { "Cloak of Protection": 1, "Silver Ewer": 0, "Bronze Statuette": 0 }, I: { [LONG]: 1, "Oil Painting": 0 } },
    stock: { "Longsword +1": 0, "Shortbow +1": 0, "Cloak of Protection": 0, [LONG]: 0 }, sell: [], T: 6750, buys: 1 }, "after the buy");
  await k.everywhere(ALL, { bars: { O: 33, I: 37, W: 40, B: 100 }, next: "O" }, "after the buy");
  await W.tab("sell");
  k.check((await W.market()).empty.includes("Nothing to sell yet. Right-click a thing on your sheet or in the Stash."), "To sell is empty and says what to do");
});

add("D4", { title: "Garnets first, and only as many as needed", online: ["W", "B"], start: { wishes: [inBuy("O", "Wonders", "Cloak of Protection"), inBuy("B", "Potions", "Potion of Healing"), inBuy("W", "Potions", "Scroll of Web")] },
  before: { power: 2050, buy: 650, left: 1400, share: { O: 62, W: 31, B: 8 } } }, async k => {
  const { W, B } = k.p;
  await k.everywhere(["W", "B"], k.before);
  await W.tab("sell");
  k.check((await W.market()).text.toLowerCase().includes("the top one is sold first."), "how the order works");
  await W.dragRow("Garnet", { name: "Silver Ewer", sell: true }, { sell: true });
  await k.selling(["W", "B"], ["Garnet ×10 500 gp", "Silver Ewer 250 gp", "Oil Painting 750 gp", "Spare Longsword 50 gp"]);
  k.asked({ buy: ["Cloak of Protection → ZZ Odo", "Potion of Healing → ZZ Brannoc", "Scroll of Web → ZZ Wren"], sell: ["Garnet ×3, 150 gp, from ZZ Wren"], gold: 0 }, await B.askBuy());
  await B.answer("yes");
  await k.counted({ fund: { O: 0, W: 0 }, have: { O: { "Cloak of Protection": 1 }, B: { "Potion of Healing": 10 }, W: { "Scroll of Web": 1, Garnet: 7 } }, rows: { W: { Garnet: [7] } }, stock: { "Cloak of Protection": 0, "Scroll of Web": 1 },
    sell: ["Garnet ×7", "Silver Ewer", "Oil Painting", "Spare Longsword"], T: 6750, buys: 1 }, "three garnets sold");
  await k.selling(["W", "B"], ["Garnet ×7 350 gp", "Silver Ewer 250 gp", "Oil Painting 750 gp", "Spare Longsword 50 gp"], "after the buy");
  await k.look("W", "to-sell");
  await k.everywhere(["W", "B"], { power: 1400, left: 1400 }, "after the buy");
});

add("D5", { must: true, title: "Joe's trade-in cut", online: ["O", "I"], start: { wishes: A1_BUY }, before: { ...A1_MONEY, sum: "Party gold 500 + things to sell 1,550" } }, async k => {
  const { O, gm } = k.p;
  await k.everywhere(["O", "I"], k.before);
  await gm.ev(`await game.settings.sheet.render({ force: true }); return true`);
  await gm.click(() => document.querySelector('#settings-config [data-action="tab"][data-tab="pentaryn-stash"]'), null, "Pentaryn Stash in the settings");
  await gm.type(() => document.querySelector('[name="pentaryn-stash.tradeInCut"] input[type="number"]'), null, "Trade-in cut (%)", 10);
  await gm.click(() => document.querySelector('#settings-config button[type="submit"]'), null, "Save");
  const at = Date.now();
  await k.everywhere(["O", "I"], { power: 1895, buy: 1050, left: 845, sum: "Party gold 500 + things to sell 1,550 (less 10 %)" }, "10 % less, without a reload");
  k.note("ms until both windows showed it", Date.now() - at);
  await k.selling(["O"], ["Silver Ewer 250 gp", "Oil Painting 750 gp", "Garnet ×10 500 gp", "Spare Longsword 50 gp"], "no row has another price");
  await k.look("O", "cut");
  const q = await O.askBuy();
  k.asked({ ...A1_QUESTION, gold: 350 }, q);
  k.check(q.lists[1][0] === "You sell (less 10 %)", "the cut stands over what is sold", q.lists[1][0]);
  await k.shot("question", "O");
  await O.answer("yes");
  await k.counted({ ...AFTER_A1, fund: { O: 350, W: 0 }, T: 6650 }, "100 less, 10 % of the 1,000 sold");
  await k.everywhere(["O", "I"], { power: 845, left: 845 }, "after the buy");
  await k.setting("tradeInCut", 0);
  await k.everywhere(["O", "I"], { power: 900, sum: "Party gold 350 + things to sell 550" }, "the cut is off again");
});

add("D6", { title: "Arrows by the twenty", online: ["I", "O"], start: { at: { I: "f1" }, wishes: [wished("O", "Tinker", "Healer's Kit")] }, before: { ...S0, wishes: ["Healer's Kit"] } }, async k => {
  const { I, O } = k.p, own = { who: "ZZ Ilse" };
  await I.openStash();
  await I.openSheet();
  await I.sheetToSell("Arrows");
  await k.says("I", "Arrows is in To sell now.");
  await I.closeSheet();
  await k.everywhere(["I", "O"], { power: 2051 }, "twenty old arrows are 1 gp");
  await I.closeStash();
  await I.openShop("Arms");
  await I.wish("Arrows");
  await waitFor(async () => (await I.shop()).rows.find(r => r.name.startsWith("Arrows")).wish === "Wished ✓", "the arrows wished for");
  await I.closeWindows();
  const [m] = await k.everywhere(["I"], { wishes: ["Healer's Kit", "Arrows ×20"], prices: { Arrows: 1 } }, "one bundle");
  k.check(m.wishes[1].off.includes("less"), "− is grey at one bundle", m.wishes[1]);
  await I.row("Arrows", "more", own);
  await k.everywhere(["I", "O"], { wishes: ["Healer's Kit", "Arrows ×40"], prices: { Arrows: 2 } }, "two bundles");
  for (const name of ["Healer's Kit", "Arrows"]) { await O.row(name, "add"); await O.sees(x => x.buy.some(r => r.name === name)); }
  await O.buy();
  await k.counted({ fund: { O: 373, W: 120 }, have: { O: { "Healer's Kit": 1 }, I: { Arrows: 60 } }, rows: { I: { Arrows: [20, 40] } }, stock: { Arrows: 160, "Healer's Kit": 9 },
    sell: ["Silver Ewer", "Oil Painting", "Garnet ×10", "Spare Longsword", "Arrows ×20"], T: 6750, buys: 1 }, "after the buy");
  const coins = await k.forced(`return game.actors.get(P.id).items.find(i => i.name === "Party Purse").system.toObject().currency`, { id: PEOPLE.O.hero });
  k.check(coins.pp === 37 && coins.gp === 3 && !coins.ep && !coins.sp && !coins.cp, "Odo's purse: 37 pp 3 gp", coins);
  await k.everywhere(["I", "O"], { power: 2044 }, "after the buy");
  await I.closeStash();
  await I.openShop("Arms");
  await I.wish("Arrows");
  await I.closeWindows();
  await I.tab("market");
  for (let n = 2; n <= 9; n++) { await I.sees(x => x.wishes.some(r => r.name === "Arrows" && !r.busy)); await I.row("Arrows", "more", own); await I.sees(x => x.wishes.some(r => r.qty === `×${n * 20}`)); }
  await I.row("Arrows", "add", own);
  const [last] = await k.everywhere(["I"], { buy: 0, rows: ["Arrows ×180"], can: false }, "nine bundles of eight");
  k.check(last.buy[0].sub.startsWith("Only 160 in the shop."), "it says how many there are, in arrows", last.buy[0].sub);
  await k.look("I", "arrows");
});
export { ALL, S0, S0_BARS, STILL, label, goldFor };
