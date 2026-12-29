// Party market tests, groups E and F of use-cases.md: Undo, and when things go wrong.
import { A1_BUY, A1_MONEY, A1_QUESTION, AFTER_A1, AFTER_E1, GONE, LONG, LOOK_AGAIN, add, goldFor, inBuy, sleep, wished } from "./kit.mjs";
import { WRITER, onAnswer, onRow, together, waitFor } from "./people.mjs";
import { GMS, PEOPLE, SHOPS } from "./layout.mjs";
import { ALL, S0, S0_BARS } from "./cases-lists.mjs";

const NOBODY = "No GM connected.", FOUR = ["Silver Ewer", "Oil Painting", "Garnet ×10", "Spare Longsword"];
const BOUGHT = by => `ZZ ${by} bought 3 things and 100 gold, today.`;
/** This buy as in A1, bought by `key`, counted. */
async function boughtA1(k, key = "O") {
  if (!k.p[key].online) await k.come(key);
  await k.p[key].buy();
  await k.counted({ ...AFTER_A1, buys: 1 }, "the buy of A1");
}
/** The Undo of A1 is whole. */
const undone = (k, what = "after the Undo") => k.counted({ ...AFTER_E1, sell: FOUR, buys: 1, undos: 1 }, what);
const noScare = async (k, key) => { const t = await k.p[key].toasts(); k.check(!t.some(x => /F5|repair|part of|half|reload/i.test(x)), `${k.p[key].label} is told nothing about a half, F5 or a repair`, t); };

/* ── E. Undo ────────────────────────────────────────────────────────────── */

add("E1", { must: true, title: "\"Oh no, not that one\"", online: ALL, start: { wishes: A1_BUY }, before: A1_MONEY }, async k => {
  const { W, O } = k.p;
  await boughtA1(k);
  const q = await W.askUndo(), then = await k.books();
  k.check(q.lines.includes("ZZ Odo bought 3 things and 100 gold. Take all of it back?"), "the question", q);
  await k.shot("question", "W");
  await W.answer("no");
  await sleep(800);
  await k.unmoved(then, "No, keep it changes nothing");
  await W.askUndo();
  await W.doubleClick(...onAnswer("yes"));
  await undone(k);
  const [m] = await k.everywhere(ALL, { ...A1_MONEY, bars: S0_BARS, next: "I", last: "" }, "after the Undo");
  k.check(!m.actions.includes("undo"), "the Undo line is gone");
  for (const key of ALL) await k.chats(key, "ZZ Wren took the last buy back. The wishes are in This buy again.");
  await k.selling(["O"], ["Silver Ewer 250 gp", "Oil Painting 750 gp", "Garnet ×10 500 gp", "Spare Longsword 50 gp"], "To sell in the old order");
  k.check(!k.now.heroes.B.items.some(i => i.name === "Potion of Healing" && i.q === 3), "no bought thing is left on anybody");
  await k.look("W", "undone");
  await O.buy();
  await k.counted({ ...AFTER_A1, fund: undefined, gold: 450, buys: 2, undos: 1 }, "bought again");
});

const PARTS = {
  a: { title: "a bought potion is drunk", start: { wishes: A1_BUY }, reads: "Potion of Healing is used up or gone. Ask the GM.", life: k => k.item("B", "Potion of Healing", { "system.quantity": 2 }, 3) },
  b: { title: "the wished gold is spent", start: { wishes: A1_BUY }, reads: "ZZ Ilse does not have the gold any more. Ask the GM.", life: k => k.forced(`await game.actors.get(P.id).update({ "system.currency": { pp: 0, gp: 50, ep: 0, sp: 0, cp: 0 } }); return true`, { id: PEOPLE.I.hero }) },
  c: { title: "the party gold is spent", start: { wishes: [goldFor("W", 800)] }, reads: "The party gold is spent already. Ask the GM.", life: k => k.item("O", "Party Purse", { "system.currency": { pp: 0, gp: 100, ep: 0, sp: 0, cp: 0 } }) },
  d: { title: "a Trinket is in the new Bag", start: { wishes: [inBuy("B", "Wonders", "Bag of Holding")], extra: { B: [{ name: "Loose Trinket", k: "junk", price: 1 }] } }, reads: "Empty the Bag of Holding first.",
    life: k => k.forced(`const a = game.actors.get(P.id), of = n => a.items.find(i => i.name === n); await of("Loose Trinket").update({ "system.container": of("Bag of Holding").id }); return true`, { id: PEOPLE.B.hero }),
    then: async k => {
      await k.item("B", "Loose Trinket", { "system.container": null });
      await k.p.W.undo();
      await k.counted({ gold: 500, T: 6751, sell: FOUR, buys: 1, undos: 1 }, "with the Bag empty it goes through");
      await k.everywhere(["W"], { rows: ["Bag of Holding"], buy: 400 }, "the wish is back");
    } },
  e: { title: "Ilse is unticked", start: { wishes: A1_BUY }, reads: "ZZ Ilse is not in the party now. Tick them on the Party tab first.", life: async k => { await k.p.W.tab("party"); await k.p.W.tick("I"); await waitFor(async () => (await k.books()).heroes.I.list === null, "Ilse unticked"); },
    then: async k => { await k.p.W.tab("party"); await k.p.W.tick("I"); await waitFor(async () => (await k.books()).heroes.I.list !== null, "Ilse ticked"); await k.p.W.undo(); await undone(k, "ticked again, it works"); } },
};
add("E2", { must: true, title: "Too late for Undo", online: ["W"], minutes: 8, start: PARTS.a.start, before: A1_MONEY }, async k => {
  const { W } = k.p;
  for (const [id, part] of Object.entries(PARTS)) {
    await k.restart(part.start);
    const was = k.base;
    await W.buy();
    await waitFor(async () => { const b = await k.books(); return b.receipts.length === 1 && !b.receipts[0].open; }, `${id}: the buy`, { timeout: 15_000 });
    await part.life(k);
    await sleep(700);
    const then = await k.books();
    await W.undo();
    await k.says("W", part.reads, `${id}, ${part.title}: Wren reads "${part.reads}"`);
    await sleep(500);
    await k.unmoved(then, `${id}: nothing at all has moved`);
    k.check((await W.sees(m => m.actions.includes("undo"))).last, `${id}: the Undo line still stands there`);
    k.check(await W.ev(`const n = document.querySelector("#notifications")?.getBoundingClientRect(), w = document.querySelector("#pentaryn-stash-window").getBoundingClientRect(); const e = n && document.elementFromPoint(n.x + n.width / 2, n.y + 20); return !n?.height || !e?.closest("#pentaryn-stash-window")`), `${id}: the message is not covered by the window`);
    await k.shot(`too-late-${id}`, "W");
    await W.ev("ui.notifications.clear(); return true");
    k.base = was;
    await part.then?.(k);
  }
});

const E3_AFTER = { fund: { O: 0, W: 100 }, have: { W: { "Shortbow +1": 1 } }, stock: { "Shortbow +1": 0 }, T: 6750 };
add("E3", { must: true, needs: "cut", title: "The next day, only the last one, and the Undo is cut off", online: ["W"], minutes: 40, start: { wishes: [inBuy("W", "Arms", "Shortbow +1"), wished("O", "Wonders", "Cloak of Protection")] },
  before: { power: 2050, buy: 400, left: 1650 } }, async k => {
  const { O, B, W } = k.p;
  const twoDays = async () => {
    if (!W.online) await k.come("W");
    await W.buy();
    await k.counted({ ...E3_AFTER, buys: 1 }, "yesterday's bow");
    await k.aged(1);
    await k.leave("W");
    await k.come("O");
    await O.tab("market");
    const m = await O.sees(x => x.last);
    k.check(m.last === "ZZ Wren bought 1 thing, yesterday.", "the line from yesterday", m.last);
    await O.row("Cloak of Protection", "add");
    await O.sees(x => x.buy.length === 1 && x.canBuy);
    await O.buy();
    await k.counted({ fund: { O: 0, W: 700 }, have: { W: { "Shortbow +1": 1 }, O: { "Cloak of Protection": 1, "Silver Ewer": 0 }, I: { "Oil Painting": 0 } }, stock: { "Shortbow +1": 0, "Cloak of Protection": 0 }, sell: ["Garnet ×10", "Spare Longsword"], T: 6750, buys: 2 }, "today's cloak");
    await k.everywhere(["O"], { power: 1250, last: "ZZ Odo bought 1 thing, today." });
    await k.leave("O");
    await k.come("B");
  };
  const back = what => k.counted({ ...E3_AFTER, fund: undefined, gold: 100, sell: FOUR, buys: 2, undos: 1 }, what);
  await twoDays();
  await B.undo();
  await back("the cloak is taken back");
  const [m] = await k.everywhere(["B"], { rows: ["Cloak of Protection"], last: "", power: 1650 }, "after the Undo");
  k.check(!m.actions.includes("undo"), "there is no Undo for yesterday's bow");
  await k.look("B", "after-undo");
  // the GM's page dies after each of the steps of the Undo
  for (let steps = 1, of = 2; steps < of; steps++) {
    await k.restart(k.c.start);
    await k.leave("B");
    await twoDays();
    const cut = await k.cut("undo", steps);
    await B.undo();
    of = await cut();
    k.check(k.half.receipts.some(r => r.kind === "undo" && r.open), `cut after step ${steps} of ${of}: the Undo is there and open`, k.half.receipts);
    await k.p.gm0.open();                              // the GM's page starts: that alone finishes it
    await back(`cut after step ${steps} of ${of}: finished by itself`);
    await noScare(k, "B");
    const then = await k.books();
    await B.closeStash();
    await B.tab("market");
    await sleep(1500);
    await k.unmoved(then, "and settled again nothing changes");
  }
  // once with gold and a stack in it, in the middle
  await k.restart({ wishes: A1_BUY });
  await B.buy();
  await k.counted({ ...AFTER_A1, buys: 1 }, "A1, to be undone");
  const cut = await k.cut("undo", 4);
  await B.undo();
  await cut();
  await k.p.gm0.open();
  await undone(k, "the Undo of A1, cut in the middle");
});

add("E4", { title: "Clumsy hands", online: ["B"], start: { at: { B: "f1" }, wishes: [wished("O", "Wonders", "Cloak of Protection"), wished("B", "Potions", "Potion of Healing")] }, before: { ...S0, wishes: ["Cloak of Protection", "Potion of Healing"] } }, async k => {
  const { B } = k.p, cloak = "Cloak of Protection", still = { gold: 500, T: 6750, buys: 0 };
  await B.tab("market");
  await B.doubleClick(...B.at(cloak, "add"));
  await sleep(1200);
  await k.everywhere(["B"], { rows: [cloak], wishes: ["Potion of Healing"] }, "a double click on Add");
  await B.dragRow(cloak, { name: cloak });
  const [from, arg] = B.at(cloak), tokens = await B.ev("return canvas.scene.tokens.size");
  await B.dragTo(from, arg, null, null, 0.7, "the row onto the map");
  await sleep(800);
  await k.everywhere(["B"], { rows: [cloak], wishes: ["Potion of Healing"] }, "dropped where it was, and on the map");
  k.check(await B.ev("return canvas.scene.tokens.size") === tokens, "nothing lies on the map");
  for (const [how, press] of [["Enter", () => B.key("Enter")], ["Escape", () => B.key("Escape")], ["Not yet", () => B.answer("no")]]) {
    await B.askBuy();
    await press();
    k.check(await waitFor(async () => (await B.ask()).open === 0, "closed").catch(() => false), `${how} closes the question`);
    await sleep(500);
    await k.counted(still, `${how} buys nothing`);
    await B.openStash();
  }
  const buy = [() => document.querySelector('#pentaryn-stash-window [data-action="buy"]'), null, "Buy all of this"];
  await B.click(...buy);
  await B.question();
  await B.ev(`document.querySelector('#pentaryn-stash-window [data-action="buy"]').click(); return true`);      // the question lies over the button by now
  await sleep(600);
  k.check((await B.ask()).open === 1, "Buy all of this twice: one question", await B.ask());
  await B.doubleClick(...onAnswer("yes"));
  await k.counted({ fund: { O: 0, W: 100 }, have: { O: { [cloak]: 1 } }, stock: { [cloak]: 0 }, sell: FOUR, T: 6750, buys: 1 }, "one cloak");
  k.check((await B.chat()).length === 1, "one chat line", await B.chat());
  await B.menu("Potion of Healing", "Remove");
  await B.sees(m => !m.wishes.length);
  await B.closeStash();
  await B.openShop("Potions");
  await B.doubleClick(...B.wishButton("Potion of Healing"));
  await sleep(1500);
  const b = await k.books(), shown = (await B.shop()).rows.find(r => r.name === "Potion of Healing").wish;
  k.check((b.heroes.B.wishes === 1 && shown === "Wished ✓") || (b.heroes.B.wishes === 0 && shown === "Wish"), "a double click on Wish: once or not at all, and the button says which", { wishes: b.heroes.B.wishes, shown });
});

/* ── F. when things go wrong ────────────────────────────────────────────── */

add("F1", { must: true, title: "The line drops in the middle of the buy", online: ["W", "O"], minutes: 45, start: { wishes: A1_BUY }, before: A1_MONEY }, async k => {
  const { W, O } = k.p, runs = k.options.runs ?? 10, ends = { bought: 0, not: 0 };
  for (const [part, delay] of [["before it leaves", -1], ["50 ms after", 50], ["300 ms after", 300]]) for (let run = 1; run <= runs; run++) {
    await k.restart(k.c.start);
    await O.tab("market");
    await W.askBuy();
    if (delay < 0) await W.ev("game.socket.disconnect(); return true");
    await W.hoverAnswer("yes");
    await W.press();
    await sleep(Math.max(0, delay));
    await W.close();
    await sleep(3000);
    const bought = (await k.books()).receipts.length > 0, what = `${part}, run ${run}: ${bought ? "bought" : "not bought"}`;
    ends[bought ? "bought" : "not"] += 1;
    if (delay < 0) k.check(!bought, "cut off before it left, nothing is bought");
    const want = bought ? { ...AFTER_A1, buys: 1 } : { gold: 500, sell: FOUR, T: 6750, buys: 0 };
    const window = bought ? { power: 1000, buy: 0, rows: [], last: BOUGHT("Wren") } : A1_MONEY;
    if (!await k.counted(want, what)) return;
    await k.everywhere(["O"], window, `${what}: Odo's window`);
    await k.come("W");
    const [m] = await k.everywhere(["W"], window, `${what}: Wren, back again`);
    k.check(![...m.buy, ...m.wishes].some(r => r.busy) && (await W.ask()).open === 0, "no row stays pale, no question hangs open");
  }
  k.note("ends", ends);
  await k.look("W", "back-again");
});

/** One of the ways to make a cut-off buy go on. */
const TRIGGERS = {
  "the GM's page starts": k => k.p.gm0.open(),
  "somebody opens the party window": async k => { await k.come("W"); await k.p.W.closeStash(); await k.p.W.openStash(); },
};
add("F2", { must: true, needs: "cut", title: "The GM's page dies in the middle, and the buy finishes by itself", online: ["I"], minutes: 60, start: { wishes: A1_BUY, settings: { writer: GMS.gm0.login } }, before: A1_MONEY }, async k => {
  const { I, W } = k.p, done = { ...AFTER_A1, buys: 1 };
  /** Ilse presses Yes and only the first steps are written. Answers how many there are. */
  const cutBuy = async steps => {
    await k.restart(k.c.start);
    const cut = await k.cut("buy", steps);
    await I.buy();
    const of = await cut(), { half } = k;
    if (steps && steps < of) k.check(half.receipts.length === 1 && half.receipts[0].open, `cut after step ${steps} of ${of}: one receipt, open`, half.receipts);
    return of;
  };
  // before the receipt: nothing happened, and she presses again
  await cutBuy(0);
  await k.counted({ gold: 500, sell: FOUR, T: 6750, buys: 0 }, "cut before the receipt: as in S0");
  await sleep(1000);
  await I.waitToast(/It takes a moment longer|No GM connected|Something changed/, "a word about it", { timeout: 15_000 }).catch(() => null);
  k.note("what Ilse reads when nothing was written", await I.toasts());
  await I.closeWindows();
  await I.buy();
  await k.counted(done, "pressed again: one buy");
  for (let steps = 1, of = 2, n = 0; steps < of; steps++, n++) {
    of = await cutBuy(steps);
    const [how, trigger] = Object.entries(TRIGGERS)[n % 2];
    if (n % 2) await I.closeStash();                   // no other window may be the one that asks
    await trigger(k);
    await k.counted(done, `cut after step ${steps} of ${of}, then ${how}`);
    await noScare(k, "I");
    if (n === 1) await k.shot("finished", "I");
    if (W.online) await k.leave("W");
    await k.p.gm0.close();
  }
  await k.everywhere(["I"], { power: 1000, buy: 0, last: BOUGHT("Ilse") }, "what Ilse sees");
  k.check(!(await I.market()).text.includes("undefined"), "no odd words");
  await k.look("I", "finished");
  // the next buy finishes the open one first
  await cutBuy(5);
  await k.come("W");
  const direct = await W.ev(`const api = game.pentaryn.stash, w = await api.wish.add({ item: "Actor." + A.shop + ".Item." + A.id }); if (!w.ok) return w; const b = await api.wish.set({ wish: w.wish, list: "buy" }); if (!b.ok) return b; return api.buy({ digest: api.market().digest })`,
    { shop: SHOPS.Potions.id, id: SHOPS.Potions.items[0].id });
  k.check(direct.ok, "Wren's potion is bought", direct);
  await k.counted({ ...AFTER_A1, fund: undefined, gold: 400, have: { ...AFTER_A1.have, W: { "Shortbow +1": 1, "Potion of Healing": 1 } }, buys: 2 }, "the open buy first, then Wren's potion");
  // life goes on in between: her own ten gold into her purse
  await k.leave("W");
  await cutBuy(6);
  await k.come("W");
  await W.putIn(10);
  await k.counted({ ...AFTER_A1, fund: undefined, gold: 460, own: { I: 1000, W: 0 }, buys: 1 }, "ten gold put in while it was open");
  // Undo on an open buy: finished, then taken back whole
  await k.leave("W");
  await cutBuy(4);
  await k.come("W");
  const res = await W.ev(`return game.pentaryn.stash.undo({ receipt: game.messages.filter(m => m.flags["pentaryn-stash"]?.buy).at(-1).id })`);
  if (!res.ok) { k.note("Undo at once on an open buy", res); await W.undo(); }
  await undone(k, "Undo on an open buy");
  // the page simply closed, at odd moments
  for (let run = 0; run < (k.options.runs ?? 10); run++) {
    await k.restart(k.c.start);
    await k.p.gm0.close();
    await k.p.gm0.open();
    await I.askBuy();
    await I.hoverAnswer("yes");
    await I.press();
    await sleep([0, 20, 100, 300][run % 4]);
    await k.p.gm0.close();
    await sleep(1500);
    await k.p.gm0.open();
    await sleep(2500);
    const bought = (await k.books()).receipts.length > 0;
    await k.counted(bought ? done : { gold: 500, sell: FOUR, T: 6750, buys: 0 }, `closed ${[0, 20, 100, 300][run % 4]} ms after the press: ${bought ? "bought" : "not bought"}`);
  }
  await k.p.gm0.close();
  let restarted = 0;
  for (const delay of [0, 50, 100, 200, 300]) {
    if (!k.options.restartCmd) break;
    await k.restart(k.c.start);
    await I.askBuy();
    await I.hoverAnswer("yes");
    await I.press();
    if (await k.serverRestart(delay)) restarted++;
    await k.p.gm.open();
    await k.come("I");
    await I.openStash();
    await sleep(3000);
    const bought = (await k.books()).receipts.length > 0;
    await k.counted(bought ? done : { gold: 500, sell: FOUR, T: 6750, buys: 0 }, `the server killed ${delay} ms after the press: ${bought ? "bought" : "not bought"}`);
  }
  k.note("real server restarts (with --restart-cmd: 5)", restarted);
});

add("F3", { must: true, title: "Two say yes at once", online: ALL, minutes: 45, start: { wishes: A1_BUY }, before: A1_MONEY }, async k => {
  const { O, B, W, I } = k.p;
  await k.times(50, async run => {
    await Promise.all([O.askBuy(), B.askBuy()]);
    await together([[O, ...onAnswer("yes")], [B, ...onAnswer("yes")]]);
    await k.counted({ ...AFTER_A1, buys: 1 }, `run ${run + 1}: one buy`);
    await sleep(600);
    const read = [...await O.toasts(), ...await B.toasts()].filter(t => /Something changed|buying|moment/.test(t));
    k.check(read.length <= 1 && read.every(t => t.includes(LOOK_AGAIN)), `run ${run + 1}: at most one reads that something changed`, read);
    k.check((await O.ask()).open + (await B.ask()).open === 0, `run ${run + 1}: no new question opens`);
    if (run) return;
    const by = await O.sees(m => m.last), who = by.last.includes("Odo") ? "Odo" : "Brannoc";
    await k.everywhere(ALL, { power: 1000, buy: 0, last: BOUGHT(who) }, "one buy, by whoever was first");
    await k.look("B", "one-buy");
  });
  // the same request twice, and to two GM pages at once
  await k.restart();
  const twice = await O.ev(`
    const digest = game.pentaryn.stash.market().digest, req = { requestId: foundry.utils.randomID(), digest, actor: "Actor." + A, at: Date.now() }, gms = game.users.filter(u => u.active && u.isGM);
    const writer = ${WRITER}, say = u => u.query("pentaryn-stash.buy", req, { timeout: 15000 }).catch(e => ({ ok: false, error: String(e.message ?? e) }));
    const first = await Promise.all([say(writer), say(writer), ...gms.filter(u => u !== writer).map(say)]);
    return [...first, await say(writer)];`, PEOPLE.O.hero);
  k.check(new Set(twice.filter(r => r.ok).map(r => r.receipt)).size === 1 && twice[0].ok && twice.at(-1).ok, "the same answer each time, one receipt", twice);
  await k.counted({ ...AFTER_A1, buys: 1 }, "sent four times: one buy");
  await Promise.all([W.askUndo(), I.askUndo()]);
  await together([[W, ...onAnswer("yes")], [I, ...onAnswer("yes")]]);
  await undone(k, "two take it back at once: one Undo");
});

add("F4", { must: true, title: "The painting walks away", online: ["B", "I", "W"], minutes: 8, start: { wishes: A1_BUY }, before: A1_MONEY }, async k => {
  const { B, I, W } = k.p, was = k.base;
  k.asked(A1_QUESTION, await B.askBuy());
  await I.giveTo("Oil Painting", "W");
  await waitFor(async () => !(await k.books()).heroes.I.items.find(i => i.name === "Oil Painting")?.rank, "the mark to go").then(() => k.check(true, "the Painting leaves To sell as soon as it is offered"), e => k.check(false, e.message));
  await W.acceptGift();
  await waitFor(async () => (await k.books()).heroes.W.items.some(i => i.name === "Oil Painting"), "Wren to have it");
  await B.answer("yes");
  await k.says("B", LOOK_AGAIN);
  const q = await B.question(null, x => x.lists?.[1]?.[1].some(l => l.startsWith("Garnet"))).catch(() => B.ask());
  k.asked({ buy: A1_QUESTION.buy, sell: ["Silver Ewer, 250 gp, from ZZ Odo", "Garnet ×6, 300 gp, from ZZ Wren"], gold: 0 }, q, "the second question");
  await k.shot("second-question", "B");
  await B.answer("yes");
  await k.counted({ ...AFTER_A1, fund: { O: 0, W: 0 }, have: { ...AFTER_A1.have, W: { "Shortbow +1": 1, "Oil Painting": 1, Garnet: 4 } }, sell: ["Garnet ×4", "Spare Longsword"], buys: 1 }, "after the buy", { was });
  await k.everywhere(["B"], { power: 250, left: 250 }, "after the buy");
  // things that are no money now
  await k.restart({ extra: { O: [{ id: "zzMktXCoffer0000", name: "Old Coffer", k: "bag", price: 5 }, { name: "Small Key", k: "junk", price: 0, in: "zzMktXCoffer0000" }], W: [{ name: "Ring of Secrets", k: "ring", price: 2000, hidden: "Cold Iron Band", magic: true, rarity: "rare" }], I: [{ name: "Second Wind", k: "feature" }] } });
  await k.come("O");
  const { O } = k.p, row = async (name, why, power) => {
    await k.everywhere(["B"], { power }, name);
    await B.tab("sell");
    const m = await B.sees(x => x.sell.find(r => r.name === name)?.out === Boolean(why)), r = m.sell.find(x => x.name === name);
    k.check(r && r.out === Boolean(why) && (!why || r.sub.endsWith(why)), `${name}: ${why || "normal"}`, r ?? m.sell.map(x => x.name));
    k.check(!m.text.includes("Ring of Secrets"), "never the ring's real name");
  };
  const sell = async (p, name) => { await p.openSheet(); await p.itemMenu(name); await p.menuClick("Put in To sell"); await sleep(600); await p.closeSheet(); };
  await B.openSheet();
  await B.equip("Spare Longsword");
  await B.closeSheet();
  await row("Spare Longsword", "ZZ Brannoc is using it.", 2000);
  await k.selling(["B"], ["Silver Ewer 250 gp", "Oil Painting 750 gp", "Garnet ×10 500 gp", "Spare Longsword 50 gp"], "a grey row keeps its price and place");
  await O.openStash();
  await O.openSheet();
  const coffer = await O.ev(`return game.pentaryn.stash.sell.set({ item: "Actor." + A + ".Item.zzMktXCoffer0000" })`, PEOPLE.O.hero);      // a bag is a picture on the sheet, not a row with a menu
  k.check(coffer.ok, "the Coffer is put in To sell", coffer);
  await row("Old Coffer", "Empty it first.", 2000);
  await k.forced(`const a = game.actors.get(P.id); await a.items.find(i => i.name === "Small Key").delete(); await a.items.get("zzMktXCoffer0000").update({ "system.currency.cp": 1 }); return true`, { id: PEOPLE.O.hero });
  await row("Old Coffer", "Empty it first.", 2000);
  await sell(W, "Ring of Secrets");
  await row("Cold Iron Band", "No price yet. Ask the GM.", 2000);
  await k.look("B", "grey-rows");
  const purse = `.containers [data-item-id="${PEOPLE.O.items[0].id}"], li[data-item-id="${PEOPLE.O.items[0].id}"]`;
  await O.dragTo(sel => document.querySelector(sel), purse, () => document.querySelector('#pentaryn-stash-window .pst-tab[data-tab="sell"]'), null, 0.5, "the Party Purse onto To sell");
  await k.says("O", "That is party gold already.");
  await I.openStash();
  await I.openSheet();
  await I.click(a => game.actors.get(a).sheet.element.querySelector('[data-action="tab"][data-tab="features"]'), PEOPLE.I.hero, "the Features tab");
  const id = await I.itemId("Second Wind");
  await I.dragTo(a => game.actors.get(a.actor).sheet.element.querySelector(`[data-item-id="${a.id}"] .item-name, [data-item-id="${a.id}"]`), { actor: PEOPLE.I.hero, id }, () => document.querySelector('#pentaryn-stash-window .pst-tab[data-tab="sell"]'), null, 0.5, "a class feature onto To sell");
  await k.says("I", "Only things the heroes carry can go in To sell.");
  await B.openSheet();
  await B.equip("Spare Longsword");
  await B.closeSheet();
  await row("Spare Longsword", "", 2050);
  // a garnet less while the question is open, in a buy that needs none
  await k.restart({ wishes: [inBuy("O", "Wonders", "Cloak of Protection")] });
  await B.askBuy();
  await k.item("W", "Garnet", { "system.quantity": 9 });
  await sleep(500);
  await B.answer("yes");
  await k.counted({ fund: { O: 0, W: 100 }, have: { O: { "Cloak of Protection": 1 }, W: { Garnet: 9 } }, stock: { "Cloak of Protection": 0 }, sell: ["Silver Ewer", "Oil Painting", "Garnet ×9", "Spare Longsword"], T: 6700, buys: 1 }, "the first Yes goes through");
});

add("F5", { title: "Joe restocks while they shop", online: ["W"], start: { wishes: [inBuy("W", "Arms", "Shortbow +1")] }, before: { power: 2050, buy: 400, left: 1650 } }, async k => {
  const { W, gm } = k.p, shop = SHOPS.Arms;
  const restock = async () => {
    await k.forced(`await game.actors.get(P.shop).setFlag("world", "marketGroup", L.RESTOCK.key); await game.folders.get(L.FOLDERS.Item).setFlag("world", "marketGroup", L.RESTOCK.key); return true`, { shop: shop.id });
    await gm.view((await gm.ev(`return game.scenes.find(s => s.tokens.has(A))?.id`, shop.token)));
    await gm.ev(`canvas.tokens.releaseAll(); canvas.tokens.get(A).control(); const m = game.macros.getName("Restock Market Pile"); if (!m) throw new Error("no restock macro"); const only = canvas.tokens.controlled; if (only.length !== 1 || only[0].id !== A) throw new Error("not only ZZ Arms is selected"); void m.execute(); return true`, shop.token);
    await sleep(500);
    const yes = await gm.ev(`return [...document.querySelectorAll('dialog button[data-action="yes"], dialog button[data-action="ok"], .dialog button.yes')].length`);
    if (yes) await gm.click(() => document.querySelector('dialog button[data-action="yes"], dialog button[data-action="ok"], .dialog button.yes'), null, "the macro's question");
  };
  const empty = () => k.forced(`const a = game.actors.get(P.shop); await a.deleteEmbeddedDocuments("Item", a.items.map(i => i.id)); return true`, { shop: shop.id });
  await empty();
  await k.everywhere(["W"], { buy: 0, can: false, prices: { "Shortbow +1": "" }, subs: { "Shortbow +1": GONE } }, "the shelf is empty");
  await k.shot("empty-shelf", "W");
  await restock();
  await k.everywhere(["W"], { buy: 450, left: 1600, prices: { "Shortbow +1": 450 }, can: true }, "filled again, a little dearer");
  const ids = (await k.books()).shops.Arms.map(i => i.id);
  k.check(!ids.includes(shop.items[0].id), "the goods have new ids", ids);
  await W.buy();
  await k.counted({ fund: { O: 0, W: 50 }, have: { W: { "Shortbow +1": 1 } }, stock: { "Shortbow +1": 0 }, T: 6750, buys: 1 }, "bought for 450");
  k.check(k.now.heroes.W.items.find(i => i.name === "Shortbow +1").price === 450, "450 on her sheet");
  await empty();
  await restock();
  await waitFor(async () => (await k.books()).shops.Arms.find(i => i.name === "Shortbow +1")?.q === 1, "the shelf full again");
  await W.undo();
  await k.counted({ gold: 500, T: 6750, stock: { "Shortbow +1": 1 }, buys: 1, undos: 1 }, "taken back; the shop has 1 and not 2");
  await k.everywhere(["W"], { rows: ["Shortbow +1"] }, "the wish is back");
  await k.look("W", "restocked");
  // the whole shop is gone; the reset makes it anew
  await k.forced(`for (const s of game.scenes) if (s.tokens.has(P.token)) await s.deleteEmbeddedDocuments("Token", [P.token]); await game.actors.get(P.shop).delete(); return true`, { shop: shop.id, token: shop.token });
  await k.everywhere(["W"], { buy: 0, subs: { "Shortbow +1": GONE } }, "the shop is gone, the wish stays");
  k.want = null;                                       // the goods of a deleted shop count as none
});

add("F6", { must: true, title: "D&D Beyond syncs over it", online: ["I"], minutes: 8, start: { wishes: [inBuy("O", "Wonders", "Cloak of Protection"), inBuy("I", "Wonders", LONG), goldFor("I", 100)] }, before: { power: 2050, buy: 1100, left: 950 } }, async k => {
  const { I } = k.p, later = [];
  /** What ddb-importer does to a hero, in its order: things that are not frozen follow D&D Beyond, its own missing ones come back, coins and a new import id, then its hook. No real sync: the heroes are made up. */
  const sync = async n => {
    const seen = await I.ev(`
      const actor = game.actors.get(A.hero), src = i => i._source.flags?.ddbimporter, keep = new Set(A.ddb.map(d => d.flags.ddbimporter.id));
      const gone = actor.items.filter(i => !src(i)?.ignoreItemImport && src(i)?.id !== undefined && !keep.has(src(i).id) || (!src(i) && i.type !== "feat"));
      if (gone.length) await actor.deleteEmbeddedDocuments("Item", gone.map(i => i.id));
      const back = A.ddb.filter(d => !actor.items.some(i => src(i)?.id === d.flags.ddbimporter.id)).map(({ _id, ...d }) => d);
      if (back.length) await actor.createEmbeddedDocuments("Item", back);
      const painting = actor.items.find(i => i.name === "Oil Painting");
      await actor.update({ system: { currency: { pp: 0, gp: 900, ep: 0, sp: 0, cp: 0 } }, flags: { ddbimporter: { importId: "zzMktSync" + A.n } } });
      const sold = painting ? await game.pentaryn.stash.sell.set({ item: painting }).catch(e => ({ ok: false, reason: e.message })) : null;
      Hooks.callAll("ddb-importer.characterProcessDataComplete", { actor, ddbCharacter: {} });
      return { back: back.map(d => d.name), sold };`, { hero: PEOPLE.I.hero, ddb: later, n });
    await sleep(3000);
    return seen;
  };
  later.push(...await k.forced(`return game.actors.get(P.id).items.filter(i => i.flags.ddbimporter).map(i => { const d = i.toObject(); delete d.flags["pentaryn-stash"]; return d; })`, { id: PEOPLE.I.hero }));
  await I.putIn(300);
  await k.everywhere(["I"], { power: 2350 }, "300 of her own");
  await I.buy();
  const want = { fund: { O: 700, W: 0, I: 0 }, own: { I: 700 }, purses: { I: 1 }, have: { O: { "Cloak of Protection": 1, "Silver Ewer": 0 }, I: { [LONG]: 1, "Oil Painting": 0 } }, stock: { "Cloak of Protection": 0, [LONG]: 0 }, sell: ["Garnet ×10", "Spare Longsword"], T: 6750, buys: 1 };
  await k.counted(want, "after the buy");
  for (const n of [1, 2]) {
    const seen = await sync(n);
    k.note(`sync ${n}: what D&D Beyond put back, and To sell in that moment`, seen);
    k.check(!seen.sold?.ok, "the copy cannot be put in To sell while it is there", seen.sold);
    await k.counted(want, `after sync ${n}`);
    await k.everywhere(["I"], { power: 1250, left: 1250 }, `after sync ${n}`);
  }
  await k.look("I", "after-sync");
  await I.undo();
  const undone2 = { gold: 800, own: { I: 600 }, purses: { I: 1 }, sell: FOUR, T: 6750, buys: 1, undos: 1 };
  await k.counted(undone2, "the Undo after the syncs");
  await sync(3);
  await k.counted(undone2, "a third sync leaves one Painting");
  // a hero whose coins the stash never touched still gets D&D Beyond's
  await k.restart({});
  await I.ev(`await game.actors.get(A).update({ system: { currency: { pp: 0, gp: 333, ep: 0, sp: 0, cp: 0 } }, flags: { ddbimporter: { importId: "zzMktSyncX" } } }); return true`, PEOPLE.I.hero);
  await k.counted({ own: { I: 333 }, T: 6183 }, "coins the stash never touched follow D&D Beyond");
});

add("F7", { title: "Nobody home at the GM's", online: ["W"], start: { at: { W: "f1" }, wishes: [inBuy("O", "Wonders", "Cloak of Protection"), inBuy("W", "Potions", "Scroll of Web")] }, before: { power: 2050, buy: 600, left: 1450 } }, async k => {
  const { W } = k.p;
  // her page believes that no GM is connected; the real thing needs every GM's page closed, the headless one too
  await W.noGM();
  const no = async (what, act) => { await W.clearMarks(); await act(); await k.says("W", NOBODY, `${what}: "${NOBODY}"`); await sleep(300); };
  await W.openShop("Potions");
  await no("Wish", () => W.wish("Potion of Greater Healing"));
  await W.closeWindows();
  const [m] = await k.everywhere(["W"], { ...k.before, bars: S0_BARS, can: false, hint: NOBODY }, "all lists, bars and sums as always");
  await k.shot("no-gm", "W");
  await no("Take off", () => W.row("Scroll of Web", "takeOff"));
  await no("Put some in", async () => { if (m.actions.includes("putOwn")) { await W.putIn(5); } });
  if ((await W.ask()).open) await W.key("Escape");
  await no("Keep", async () => { await W.tab("sell"); await W.row("Garnet", "keep", { sell: true }); });
  await k.counted({ gold: 500, sell: FOUR, T: 6750, buys: 0 }, "nothing moved");
  await W.noGM(false);
  await W.tab("market");
  await W.row("Scroll of Web", "takeOff");
  await k.everywhere(["W"], { buy: 400, rows: ["Cloak of Protection"], can: true }, "with a GM again, without a reload");
  await k.look("W", "gm-back");
  // not pinned: his own page only
  await W.closeStash();
  await k.forced(`await game.modules.get("pentaryn-pins").api.unpin(game.users.get(P.user)); return true`, { user: PEOPLE.W.user });
  await W.openShop("Potions");
  const s = await waitFor(async () => { const x = await W.shop(); return x.rows[0]?.off ? x : null; }, "a grey Wish").catch(() => W.shop());
  k.check(s.rows.every(r => r.off && r.tip === "Only a character pinned to a player is in the party."), "not pinned: Wish says why and cannot be pressed", s.rows);
  await k.shot("not-pinned", "W");
  await W.closeWindows();
  await k.forced(`const r = await game.modules.get("pentaryn-pins").api.pin(game.users.get(P.user), { actor: game.actors.get(P.hero), replace: true }); return r?.ok !== false`, PEOPLE.W);
  // pinning is a world setting: the real players' pages see it too, so it is only switched off on this page
  await W.ev(`const pins = game.modules.get("pentaryn-pins").api, real = pins.settings; try { Object.defineProperty(pins, "settings", { configurable: true, value: () => ({ ...real(), pinning: false }) }); } catch { return false; } Hooks.callAll("pentaryn-stash.changed", { kinds: ["party"] }); return true`)
    .then(ok => k.note("pinning switched off on her page only", ok));
  await W.openStash();
  k.none(await W.faults(), "the window with pinning off");
  await k.shot("pinning-off", "W");
});

add("F8", { must: true, title: "One bow too many, and what must be left alone", online: ["W", "B", "O"], minutes: 12, start: { wishes: A1_BUY }, before: A1_MONEY }, async k => {
  const { W, B, O, gm } = k.p;
  /** A1 written in full, its receipt open again as it was before the last step. */
  const openAgain = async copies => {
    await k.restart(k.c.start);
    // the receipt as the batch wrote it, kept from the moment it arrives
    await gm.ev(`window.zzOpen = null; Hooks.once("createChatMessage", m => { window.zzOpen = foundry.utils.deepClone(m.toObject().flags["pentaryn-stash"]?.buy?.open ?? null); }); return true`);
    await O.buy();
    await k.counted({ ...AFTER_A1, buys: 1 }, "A1, in full");
    for (const p of [W, B, O]) await p.closeStash();
    await k.forced(`
      const m = game.messages.filter(m => m.flags["pentaryn-stash"]?.buy && /zzMkt/.test(JSON.stringify(m.flags["pentaryn-stash"]))).at(-1);
      if (!window.zzOpen) throw new Error("the open receipt was not seen");
      if (P.copies) for (const [id, name, q] of [[P.w, "Shortbow +1", 1], [P.b, "Potion of Healing", 3]]) {
        const a = game.actors.get(id), i = a.items.find(i => i.name === name && i.system.quantity === q && i.flags["pentaryn-stash"]?.tag), d = i?.toObject();
        if (!d) throw new Error("no tag on " + name);
        delete d._id;
        await a.createEmbeddedDocuments("Item", [d], { pentarynStash: "zzMktCopy" });
      }
      if (P.split) {
        const a = game.actors.get(P.b), i = a.items.find(i => i.name === "Potion of Healing" && i.system.quantity === 3), d = i.toObject();
        delete d._id;
        d.system.quantity = 1;
        await i.update({ "system.quantity": 2 });
        await a.createEmbeddedDocuments("Item", [d], { pentarynStash: "zzMktCopy" });
      }
      await m.update({ "flags.pentaryn-stash.buy.open": window.zzOpen });
      return true;`, { copies: copies === "copies", split: copies === "split", w: PEOPLE.W.hero, b: PEOPLE.B.hero });
  };
  await openAgain("copies");
  await W.openStash();
  await k.counted({ ...AFTER_A1, buys: 1 }, "part 1: the extra copies are gone");
  await k.look("W", "clean");
  const then = await k.books();
  await W.closeStash();
  await W.openStash();
  await W.ev("return game.pentaryn.stash.settle()").catch(() => null);
  await k.leave("O");
  await gm.page.reload({ waitUntil: "domcontentloaded" });
  await gm.ready();
  await sleep(2500);
  await k.unmoved(then, "part 2: settled again three times, nothing is even touched");
  // life after the buy
  await k.come("O");
  await k.item("B", "Potion of Healing", { "system.quantity": 2 }, 3);
  await k.forced(`
    const b = game.actors.get(P.b), i = b.items.find(i => i.name === "Potion of Healing" && i.system.quantity === 2), d = i.toObject();
    delete d._id;
    d.system.quantity = 1;
    await i.update({ "system.quantity": 1 });
    await game.actors.get(P.o).createEmbeddedDocuments("Item", [d]);
    const w = game.actors.get(P.w), bow = w.items.find(i => i.name === "Shortbow +1").toObject();
    delete bow._id;
    await w.createEmbeddedDocuments("Item", [bow]);
    return true;`, { b: PEOPLE.B.hero, o: PEOPLE.O.hero, w: PEOPLE.W.hero });
  const lived = { ...AFTER_A1, have: { ...AFTER_A1.have, W: { "Shortbow +1": 2 }, O: { ...AFTER_A1.have.O, "Potion of Healing": 1 }, B: { "Potion of Healing": 10 } }, rows: { B: { "Potion of Healing": [1, 9] } }, T: 7100, buys: 1 };
  await k.counted(lived, "part 3: drunk, shared, copied by the GM");
  for (const p of [W, B, O]) { await p.closeStash(); await p.openStash(); }
  await O.closeStash();
  await k.move("O", "f3");
  await O.openShop("Tinker");
  await O.wish("Healer's Kit");
  await O.closeWindows();
  await O.tab("market");
  await O.row("Healer's Kit", "add");
  await O.sees(m => m.canBuy);
  await O.buy();
  await k.counted({ ...lived, fund: undefined, gold: 445, have: { ...lived.have, O: { ...lived.have.O, "Healer's Kit": 1 } }, stock: { ...AFTER_A1.stock, "Healer's Kit": 9 }, buys: 2 }, "the next buy leaves it all alone");
  await k.item("B", "Potion of Healing", null, 1);
  await O.closeStash();
  await O.openStash();
  await sleep(1500);
  await k.counted({ ...lived, fund: undefined, gold: 445, have: { ...lived.have, B: { "Potion of Healing": 9 }, O: { ...lived.have.O, "Healer's Kit": 1 } }, rows: { B: { "Potion of Healing": [9] } }, stock: { ...AFTER_A1.stock, "Healer's Kit": 9 }, T: 7050, buys: 2 }, "the last one is drunk and stays gone");
  await openAgain("split");
  await W.openStash();
  await k.counted({ ...AFTER_A1, rows: { B: { "Potion of Healing": [1, 2, 9] } }, buys: 1 }, "part 4: a split is no double");
  for (const p of [W, B, O]) k.check(!(await p.toasts()).length && (await p.ask()).open === 0, `${p.label} is asked and warned of nothing`, await p.toasts());
});

/** ms from a click to its result on the screen while a GM's page sleeps; an unanswered one takes 10,000. */
const QUICK = 1000;
add("F9", { must: true, title: "Joe's laptop sleeps", online: ["W"], minutes: 10, start: { at: { W: "f1" }, wishes: A1_BUY }, before: A1_MONEY }, async k => {
  const { W, gm0 } = k.p, tonic = "Potion of Greater Healing", worst = {}, chosen = "return game.users.activeGM?.id === A";
  /** Press, and wait until she sees it: how long that took. */
  const quick = async (what, press, seen) => {
    await press();
    await waitFor(seen, `${what} to be seen`, { timeout: 15_000, every: 20 });
    const ms = Math.round(await W.ev("return performance.timeOrigin + performance.now() - window.__zz.clicks.at(-1).at"));      // from the click itself, by her page's clock
    worst[what] = Math.max(worst[what] ?? 0, ms);
    k.check(ms < QUICK, `${what} at normal speed`, `${ms} ms`);
  };
  const shows = pred => async () => pred(await W.market());
  await k.times(5, async run => {
    await gm0.close();
    await gm0.open();
    await W.openShop("Potions");
    k.check(await waitFor(() => W.ev(chosen, gm0.userId), "ZZ GM0 to be core's active GM").catch(() => false), "core's active GM is the page that will sleep", await W.ev("return game.users.activeGM?.name"));
    await gm0.freeze();
    // the premise, and a request in its hand for when it wakes: it really does not answer
    const asked = await W.ev(`return game.users.get(A.gm).query("pentaryn-stash.wish.add", { requestId: foundry.utils.randomID(), at: game.time.serverTime, item: A.item }, { timeout: 2000 }).then(r => r, e => String(e.message ?? e))`,
      { gm: gm0.userId, item: `Actor.${SHOPS.Potions.id}.Item.${SHOPS.Potions.items.find(i => i.name === "Scroll of Web").id}` });
    k.check(/timed out/i.test(String(asked)), "the sleeping page does not answer", asked);
    await quick("a wish", () => W.wish(tonic), async () => (await W.shop()).rows.find(r => r.name === tonic)?.wish === "Wished ✓");
    await W.closeWindows();
    await W.tab("market");
    await W.sees(m => m.wishes.some(r => r.name === tonic));
    await quick("a move into This buy", () => W.row(tonic, "add"), shows(m => m.buy.some(r => r.name === tonic && !r.busy)));
    await quick("a move out again", () => W.row(tonic, "takeOff"), shows(m => m.wishes.some(r => r.name === tonic && !r.busy)));
    k.asked(A1_QUESTION, await W.askBuy());
    await quick("the buy", () => W.answer("yes"), shows(m => m.last === BOUGHT("Wren")));
    await k.counted({ ...AFTER_A1, buys: 1 }, "bought while it sleeps");
    await W.askUndo();
    await quick("the Undo", () => W.answer("yes"), shows(m => !m.last && m.buy.length === 4));
    await undone(k, "taken back while it sleeps");
    k.check(await W.ev(chosen, gm0.userId), "to the end it was connected and core's active GM");
    if (!run) await k.shot("asleep", "W");
    // it wakes, with everything it missed and the old request
    const then = await k.books();
    await gm0.freeze(false);
    k.check(await waitFor(() => gm0.ev("return game.ready"), "ZZ GM0 to wake", { timeout: 20_000 }).catch(() => false), "it wakes");
    await sleep(4000);
    await k.unmoved(then, "it wakes, and nothing is even touched");
    await undone(k, "awake again: nothing twice");
    const m = await W.market();
    k.check(!m.wishes.concat(m.buy).some(r => r.name === "Scroll of Web") && m.wishes.filter(r => r.name === tonic).length === 1, "the old request is not done after all, and her wish is there once", m.wishes.map(r => r.name));
    k.check((await W.chat()).length === 2, "one chat line for the buy and one for the Undo", await W.chat());
    // both pages awake side by side
    await W.buy();
    await k.counted({ ...AFTER_A1, fund: undefined, gold: 450, buys: 2, undos: 1 }, "bought again with both GM pages awake: once");
    k.none((await W.toasts()).filter(t => /GM|moment|changed/i.test(t)), "she reads nothing about a GM");
    if (!run) await k.look("W", "awake");
  });
  k.note("slowest, ms", worst);
});
