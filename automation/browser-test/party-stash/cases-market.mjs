// L40 to L45: the party market (pentaryn-stash 0.4.0, pentaryn-dropbin 0.7.0). Every count is read from the documents, before and after.
import { CELLAR, LAYOUT, LOFT, G, coinsAll, has, hero, qty, sleep, waitFor } from "./lib.mjs";
import { ABCD, add, crafted, waitDocs } from "./case-kit.mjs";

const WINDOW = "#pentaryn-stash-window";
const purse = (gp, extra = {}) => ({ k: "purse", n: "Party Purse", shared: "all", coins: { gp }, ...extra });
const painting = { k: "junk", n: "ZZ Painting", w: 5, price: 500 };
/** A shop beside hero A: a cloak, ten potions, bundles of arrows and an anvil nobody has priced. */
const shop = () => ({ key: "Shop", spot: "pile", type: "merchant", distance: 999, items: [
  { k: "armor", n: "ZZ Fine Cloak", w: 3, price: 400 }, { k: "potion", n: "ZZ Shop Tonic", q: 10, price: 50 }, { k: "junk", n: "ZZ Plain Anvil", price: 0 }] });

/** What the shop window shows: every word on a button or tab, and each row's Wish button. */
const readShop = p => p.ev(`
  const rows = [...document.querySelectorAll("[data-pd-item-uuid]")].filter(r => r.querySelector(".pd-shop-wish"));
  const root = rows[0]?.closest(".window-app, .application") ?? null;
  return { open: !!root, words: [...(root?.querySelectorAll("button, a, .item[data-tab]") ?? [])].filter(e => e.getBoundingClientRect().height).map(e => e.textContent.trim()).filter(Boolean),
    power: root?.querySelector(".pd-shop-power")?.textContent ?? "",
    wish: Object.fromEntries(rows.map(r => { const b = r.querySelector(".pd-shop-wish"); return [fromUuidSync(r.dataset.pdItemUuid)?.name, { text: b.textContent.trim(), off: b.disabled, tip: b.dataset.tooltip ?? "" }]; })) };`);

async function openShop(p, pile) {
  const at = await p.ev(`const t = game.scenes.get(A.s).tokens.get(A.id); return { x: t.x, y: t.y }`, { s: CELLAR, id: pile.tokenId });
  await p.canvasClick(at.x + G / 2, at.y + G / 2, { times: 2 });
  return waitFor(async () => { const s = await readShop(p); return Object.values(s.wish).some(w => w.text) ? s : null; }, `${p.label}: the shop`);
}

const wishIn = (p, name) => p.click(n => [...document.querySelectorAll("[data-pd-item-uuid]")].find(r => fromUuidSync(r.dataset.pdItemUuid)?.name === n)?.querySelector(".pd-shop-wish"), name, `Wish on ${name}`);

/** The Market or To sell tab as it stands on the screen: names in their order, the three figures, the buttons. */
const readMarket = p => p.ev(`
  const root = document.querySelector("${WINDOW}"), text = e => e?.textContent.replace(/\\s+/g, " ").trim() ?? "";
  const list = id => [...(root?.querySelectorAll('[data-drop-list="' + id + '"] [data-wish]') ?? [])].map(r => text(r.querySelector(".pst-name")));
  return { buy: list("buy"), wishes: list("wish"), sell: [...(root?.querySelectorAll("[data-sell]") ?? [])].map(r => text(r.querySelector(".pst-name"))),
    figures: [...(root?.querySelectorAll(".pst-figure") ?? [])].map(text), last: text(root?.querySelector(".pst-last")), buyOff: root?.querySelector('[data-action="buy"]')?.disabled ?? null, text: root?.innerText ?? "" };`);

async function openTab(p, tab) {
  await p.openStash();
  await p.click(t => document.querySelector(`#pentaryn-stash-window .pst-tab[data-tab="${t}"]`), tab, `the tab ${tab}`);
  await waitFor(() => p.ev(`return document.querySelector('${WINDOW} .pst-tab[data-tab="' + A + '"]')?.getAttribute("aria-pressed") === "true"`, tab), `${p.label}: ${tab}`);
}
const waitMarket = (p, pred, what) => waitFor(async () => { const m = await readMarket(p); return pred(m) ? m : null; }, `${p.label}: ${what}`);
const wishRow = name => [n => [...document.querySelectorAll("#pentaryn-stash-window [data-wish]")].find(r => r.querySelector(".pst-name").textContent.trim() === n)?.querySelector(".pst-text"), name];
const toBuy = (p, name) => p.drag(...wishRow(name), () => document.querySelector('#pentaryn-stash-window [data-drop-list="buy"] .pst-head-title'), null, `${name} into This buy`);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Preparation through the API, as player `k`: wish for goods of the shop and put them, and a thing to sell, on the lists. */
async function agree(t, wishes, sell = []) {
  for (const [k, name, quantity] of wishes) {
    const got = await crafted(t.p(k), `(async () => { const w = await api.wish.add({ item: "${t.fx.piles.Shop.actor}.Item.${t.fx.piles.Shop.items[name]}", quantity: ${quantity} }); return w.ok ? api.wish.set({ wish: w.wish, list: "buy" }) : w; })()`);
    t.check(got.ok, `premise: ${k} wishes for ${name}`, got);
  }
  for (const [k, carrier, name] of sell) {
    const got = await crafted(t.p(k), `api.sell.set({ item: "Actor.${LAYOUT.users[carrier].hero}.Item.${t.fx.items[carrier][name]}" })`);
    t.check(got.ok, `premise: ${name} is in To sell`, got);
  }
}
async function pressBuy(p) {
  await openTab(p, "market");
  await p.click(() => document.querySelector('#pentaryn-stash-window [data-action="buy"]:not([disabled])'), null, "Buy all of this");
  await waitFor(() => p.ev(`return document.querySelector(".pst-ask .pst-sure")?.textContent === "Are you sure all party members agree?"`), "the question");
  await p.click(() => document.querySelector('.pst-ask button[data-action="yes"]'), null, "Yes, buy it");
}
/** Everything a buy can move, without ids: what each hero has, their gold, the shop. */
const holdings = d => ({ heroes: Object.fromEntries(Object.entries(d.heroes).map(([k, h]) => [k, { coins: h.coins, items: h.items.map(i => [i.name, i.q, i.coins]).sort() }])), shop: d.piles.Shop.items.map(i => [i.name, i.q]).sort() });

/** The buy of L43 to L45: B's cloak 400 and D's three tonics 150, from 300 party gold and A's painting (500): 250 are left. */
const table = () => ({ heroes: { A: { items: [{ ...painting }], coins: { gp: 7 } }, B: { items: [purse(300)] }, C: { at: ["loft", "C"] }, D: { at: ["loft", "D"], coins: { gp: 3 } } }, piles: [shop()] });
const BUY = [["B", "ZZ Fine Cloak", 1], ["D", "ZZ Shop Tonic", 3]], SELL = [["A", "A", "ZZ Painting"]];
const boughtRight = d => qty(d, "B", "ZZ Fine Cloak") === 1 && qty(d, "D", "ZZ Shop Tonic") === 3 && !has(d, "A", "ZZ Painting").length
  && has(d, "B", "Party Purse")[0]?.coins.gp === 250 && d.heroes.A.coins.gp === 7 && d.heroes.D.coins.gp === 3 && coinsAll(d).gp === 260
  && !d.piles.Shop.items.some(i => i.name === "ZZ Fine Cloak" && i.q > 0) && d.piles.Shop.items.find(i => i.name === "ZZ Shop Tonic").q === 7;
const openReceipts = t => t.gm.ev(`return game.messages.filter(m => (m.content ?? "").includes("ZZ Stash") && ["buy", "undo"].some(k => m.flags["pentaryn-stash"]?.[k]?.open)).length`);

add("L40", "A player's shop has Wish and no Buy; the wish stands on everybody's Market tab at once, and × takes it off", ["A", "B"],
  () => ({ heroes: { A: { items: [purse(100)] } }, piles: [shop()] }),
  async t => {
    const a = t.p("A"), b = t.p("B");
    await openTab(b, "market");
    const s = await openShop(a, t.fx.piles.Shop);
    await t.shot("shop", ["A"]);
    t.check(!s.words.some(w => /\b(buy|sell)\b/i.test(w)), "no Buy and no Sell on any button or tab", s.words);
    t.check(s.words.includes("Goods"), "the tab reads Goods", s.words);
    t.check(/100/.test(s.power), "the buying power stands on top", s.power);
    t.check(s.wish["ZZ Fine Cloak"]?.text === "Wish" && !s.wish["ZZ Fine Cloak"].off, "the cloak can be wished for", s.wish);
    t.check(s.wish["ZZ Plain Anvil"]?.off === true, "a thing without a price cannot", s.wish);
    await wishIn(a, "ZZ Fine Cloak");
    await waitFor(async () => (await readShop(a)).wish["ZZ Fine Cloak"].text !== "Wish", "the button to say Wished").then(() => t.check(true, "the button says it is wished for"), e => t.check(false, e.message));
    const m = await waitMarket(b, x => x.wishes.includes("ZZ Fine Cloak"), "the cloak under Wishes");
    t.check(m.text.includes("400 gp"), "with its price", m.text);
    t.check(await b.ev(`return !document.querySelector('${WINDOW} [data-wish] [data-action="remove"]')`), "B has no × on A's wish");
    await a.closeLoot();
    await openTab(a, "market");
    await a.click(() => document.querySelector('#pentaryn-stash-window [data-wish] [data-action="remove"]'), null, "×");
    await waitMarket(b, x => !x.wishes.length, "the wish to go").then(() => t.check(true, "× takes it off, on B's screen too"), e => t.check(false, e.message));
  });

add("L41", "Two players drag at the same moment: two different wishes, then the same one; no row lost or doubled, both screens the same", ["A", "B"],
  () => ({ heroes: { A: { items: [purse(1000)] } }, piles: [shop()] }),
  async t => {
    const a = t.p("A"), b = t.p("B"), all = ["ZZ Fine Cloak", "ZZ Shop Tonic", "50 gold"].sort();
    for (const [k, call] of [["A", `{ item: "${t.fx.piles.Shop.actor}.Item.${t.fx.piles.Shop.items["ZZ Fine Cloak"]}" }`], ["B", `{ item: "${t.fx.piles.Shop.actor}.Item.${t.fx.piles.Shop.items["ZZ Shop Tonic"]}" }`], ["A", "{ gold: 50 }"]]) {
      const did = await crafted(t.p(k), `api.wish.add(${call})`);
      t.check(did.ok, "premise: a wish", did);
    }
    for (const p of [a, b]) { await openTab(p, "market"); await waitMarket(p, x => x.wishes.length === 3, "three wishes"); }
    const settled = async when => {
      await sleep(1500);
      const [x, y] = [await readMarket(a), await readMarket(b)];
      t.check(same([x.buy, x.wishes], [y.buy, y.wishes]), `${when}: both screens show the same order`, { A: x, B: y });
      t.check(same([...x.buy, ...x.wishes].sort(), all), `${when}: every wish once`, x);
      return x;
    };
    await Promise.all([toBuy(a, "ZZ Fine Cloak"), toBuy(b, "ZZ Shop Tonic")]);
    const one = await settled("two wishes");
    t.check(one.buy.length === 2, "both are in This buy", one);
    await Promise.all([toBuy(a, "50 gold"), toBuy(b, "50 gold")]);
    const two = await settled("the same wish");
    t.check(two.buy.length === 3, "it is in This buy, once", two);
    await t.shot("sorted", ["A", "B"]);
  });

add("L42", "Coins into the party gold, then a D&D Beyond sync: they do not come back; a hero the stash never paid gets D&D Beyond's", ["A", "B"],
  () => ({ heroes: { A: { coins: { gp: 100 }, ddb: true }, B: { coins: { gp: 9 }, ddb: true } } }),
  async t => {
    const a = t.p("A");
    await openTab(a, "market");
    await a.click(() => document.querySelector('#pentaryn-stash-window [data-action="putOwn"]'), null, "Put some in");
    await a.type(() => document.querySelector('.pst-ask input[name="gp"]'), null, "the gold box", 40);
    await a.click(a.okButton(), null, "OK");
    const d = await waitDocs(t, x => x.heroes.A.coins.gp === 60, "40 gp to leave A");
    t.check(coinsAll(d).gp === 109, "109 gp in all", coinsAll(d));
    // ddb-importer's one update of the actor, in its shape: D&D Beyond's coins and a new import id. The real importer cannot sync a test hero.
    for (const [k, gp] of [["A", 100], ["B", 30]]) await t.p(k).ev(`await game.actors.get(A.id).update({ system: { currency: { pp: 0, gp: A.gp, ep: 0, sp: 0, cp: 0 } }, flags: { ddbimporter: { importId: "zzSync2" } } }); return true`, { id: LAYOUT.users[k].hero, gp });
    await sleep(1500);
    const after = await t.docs(), kept = Object.values(after.heroes).flatMap(h => h.items).filter(i => i.name === "Party Purse");
    t.check(after.heroes.A.coins.gp === 60, "A still has 60", after.heroes.A.coins);
    t.check(kept.length === 1 && kept[0].coins.gp === 40, "40 in one purse", kept);
    t.check(after.heroes.B.coins.gp === 30, "B, whom the stash never paid, has D&D Beyond's 30", after.heroes.B.coins);
  });

add("L43", "A buy confirmed while the others are offline and on another map: their things are there; they log in and see the lists, the receipt and the new item", ABCD, table,
  async t => {
    await agree(t, BUY, SELL);
    for (const k of ["B", "C", "D"]) await t.p(k).logOut();
    await sleep(1000);
    await pressBuy(t.p("A"));
    const d = await waitDocs(t, x => qty(x, "D", "ZZ Shop Tonic") === 3, "the tonics on offline D", { timeout: 15_000 });
    t.check(boughtRight(d), "every thing and every coin", holdings(d));
    await sleep(1500);
    t.check(await openReceipts(t) === 0, "the receipt is closed");
    await t.shot("bought", ["A"]);
    const dd = t.p("D");
    await dd.open();
    await dd.view(LOFT);
    await openTab(dd, "market");
    const m = await waitMarket(dd, x => x.last.includes(hero("A")), "the last buy");
    t.check(m.buy.length === 0 && m.figures.some(f => f.includes("250")), "This buy is empty, 250 gp are left", m);
    t.check((await dd.chat()).some(l => l.includes("ZZ Fine Cloak") && l.includes("ZZ Shop Tonic")), "the receipt is in D's chat", await dd.chat());
    await dd.openSheet();
    t.check(await dd.itemId("ZZ Shop Tonic") !== null && (await dd.screenText()).includes("ZZ Shop Tonic"), "the tonics are on D's sheet");
    await t.shot("logged-in", ["D"]);
  });

add("L44", "Undo: every thing, coin and shop row is as before the buy, the wishes stand in This buy again, and it works once only", ["A", "B", "D"], table,
  async t => {
    await agree(t, BUY, SELL);
    const before = holdings(await t.docs());
    await pressBuy(t.p("A"));
    await waitDocs(t, boughtRight, "the buy", { timeout: 15_000 });
    const b = t.p("B");
    await openTab(b, "market");
    await waitMarket(b, x => x.last, "the Undo line");
    await b.click(() => document.querySelector('#pentaryn-stash-window [data-action="undo"]'), null, "Undo");
    await b.click(() => document.querySelector('.pst-ask button[data-action="yes"]'), null, "Yes, take it back");
    await waitDocs(t, x => has(x, "A", "ZZ Painting").length === 1, "the painting to come back", { timeout: 15_000 }).catch(e => t.check(false, e.message));
    await sleep(1500);
    const after = holdings(await t.docs());
    t.check(same(before, after), "everything is as before", { before, after });
    const m = await waitMarket(b, x => x.buy.length === 2, "the wishes").catch(() => readMarket(b));
    t.check(same([...m.buy].sort(), ["ZZ Fine Cloak", "ZZ Shop Tonic"]), "both wishes are in This buy again", m);
    t.check(!m.last, "no Undo line any more", m.last);
    t.check(await openReceipts(t) === 0, "nothing is left open");
  });

for (const [part, steps] of [["a", 1], ["b", 4]]) add(`L45${part}`, `The GM's page is closed in the middle of a buy, after ${steps} of its steps: the next window that opens finishes it, once`, ["A", "B", "D"], table,
  async t => {
    await agree(t, BUY, SELL);
    const gm0 = t.client("gm0");
    await gm0.open();
    await sleep(1500);
    await t.writer(LAYOUT.gm0.name);
    const active = await t.p("A").ev("return game.users.activeGM?.name ?? null");
    if (active !== LAYOUT.gm0.name) { t.skip(`the active GM is ${active}, not ${LAYOUT.gm0.name}`); return; }
    // only the first steps of the buy leave this page, and it never goes on
    await gm0.ev(`
      const back = CONFIG.DatabaseBackend, real = back.modifyDocumentBatch;
      window.zzSteps = 0;
      back.modifyDocumentBatch = async function (ops) {
        if (!window.zzSteps && !ops.some(o => o.documentName === "ChatMessage" && o.data?.[0]?.flags?.["pentaryn-stash"]?.buy)) return real.call(this, ops);
        if (window.zzSteps) return new Promise(() => {});
        await real.call(this, ops.slice(0, A));
        window.zzSteps = ops.length;
        return new Promise(() => {});
      };
      return true;`, steps);
    await pressBuy(t.p("A"));
    const of = await waitFor(() => gm0.ev("return window.zzSteps"), "the first steps to be written", { timeout: 15_000 });
    t.check(of > steps, "premise: the buy has more steps than were sent", { of, steps });
    await gm0.close();
    t.check(await openReceipts(t) === 1, "the receipt is there and open");
    t.check(!boughtRight(await t.docs()), "premise: the buy is not finished");
    await t.p("D").openStash();
    const d = await waitDocs(t, boughtRight, "the rest of the buy", { timeout: 30_000 }).catch(() => t.docs());
    t.check(boughtRight(d), "every thing and every coin, once", holdings(d));
    await sleep(3000);
    for (const k of ["A", "B"]) { await t.p(k).closeStash(); await t.p(k).openStash(); }
    await sleep(2000);
    t.check(boughtRight(await t.docs()), "and nothing more comes of opening it again", holdings(await t.docs()));
    t.check(await openReceipts(t) === 0, "the receipt is closed");
    t.note("buyerToasts", await t.p("A").toasts());
  }, { timeoutMs: 180_000 });
