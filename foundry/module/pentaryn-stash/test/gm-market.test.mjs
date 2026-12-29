// The GM's side of the party market: the line that says what the party could raise, the trade-in cut, and one price
// level for the shops on this map.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDS } from "./fixtures/party.mjs";
import { parseHTML } from "./fixtures/dom.mjs";
import * as X from "./fixtures/market.mjs";
import { Table, play, sitDown, world } from "./fixtures/table.mjs";
import { askPrices, gmLine } from "../gm-market.mjs";
import { marketSettings } from "../settings.mjs";

const F = await sitDown();

/** Ten shops on the map (the first an unlinked copy, the last there twice), an eleventh elsewhere; `pct` by number. */
function tenShops(pct = () => 100) {
  const shops = Array.from({ length: 11 }, (_, n) => {
    const shop = structuredClone(X.SHOPS[1]);
    shop.flags["item-piles"].data.buyPriceModifier = pct(n + 1) / 100;
    return { ...shop, _id: `shop${n + 1}`.padEnd(16, "x"), name: `Stall ${n + 1}` };
  });
  const data = world({ shops });
  const token = ({ _id, name }, id = `t${_id}`.slice(0, 16)) => ({ _id: id, name, actorId: _id, actorLink: true, x: 0, y: 0, width: 1, height: 1, flags: {} });
  const [first, ...rest] = shops.slice(0, 10);
  data.scenes[0].tokens.push(...rest.map(s => token(s)), token(shops[9], "again00000000000"),
    { ...token(first), name: "Stall <1>", actorLink: false, own: structuredClone(first), flags: structuredClone(first.flags) });
  return new Table(data);
}

/** Answer the next question: `fill(boxes, number)` changes the form; null closes it. */
function answer(fill) {
  const seen = {};
  F.foundry.applications.api.DialogV2 = { prompt: async config => {
    const form = parseHTML(`<form>${config.content}</form>`).querySelector("form"), boxes = form.querySelectorAll('[type="checkbox"]'), number = form.querySelector('[name="pct"]');
    for (const box of boxes) box.checked = box.hasAttribute("checked");
    Object.assign(seen, { rows: form.querySelectorAll(".pst-shops label").map(l => l.text), ticked: boxes.filter(b => b.checked).length, pct: number.value });
    if (!fill) return null;
    fill(boxes, number);
    return config.ok.callback(null, { form });
  } };
  return seen;
}

const askOn = async (table, tab = table.open()) => (await play(table, () => tab.do(() => askPrices())))[0];
const levels = table => table.world.actors.filter(a => a.name.startsWith("Stall")).map(a => Math.round(a.flags["item-piles"].data.buyPriceModifier * 100));

test("the GM's line; a player has none", () => {
  assert.equal(gmLine(X.MARKET), null);
  const { raise, power } = X.MARKET_GM, gold = cp => (cp / 100).toLocaleString("en-US");
  assert.equal(gmLine(X.MARKET_GM), `The party could raise ${gold(raise.total)} gp: buying power ${gold(power)}, own coins ${gold(raise.coins)}, shared and not for sale ${gold(raise.shared)}.`);
});

test("the trade-in cut is read live and stays between 0 and 90", () => {
  const cut = tradeInCut => new Table(world({ settings: { "pentaryn-stash.tradeInCut": tradeInCut } })).open().do(() => marketSettings().tradeInCut);
  assert.deepEqual([0, 10, 95, -5, "x"].map(cut), [0, 10, 90, 0, 0]);
});

test("ten shops, one unticked: nine get the new prices, that one and the shop on another map keep theirs", async () => {
  canvas.scene = { id: IDS.scene };
  const table = tenShops(n => (n === 4 ? 150 : 100));
  const seen = answer((boxes, number) => { boxes[3].checked = false; number.value = 110; });
  assert.equal(await askOn(table), "New prices in 9 shops.");
  assert.deepEqual([seen.rows.length, seen.rows[1], seen.rows[3], seen.rows[9]], [10, "Stall 2, now 100 %", "Stall 4, now 150 %", "Stall 10, now 100 %"]);
  assert.deepEqual([seen.ticked, seen.pct], [10, ""], "they differ, so no number is offered");
  assert.equal(seen.rows[0], "Stall <1>, now 100 %", "a name is text, never markup");
  assert.equal(table.world.scenes[0].tokens.find(t => t.own?.name === "Stall 1").own.flags["item-piles"].data.buyPriceModifier, 1.1, "the unlinked one on the map");
  assert.deepEqual(levels(table).slice(1), [110, 110, 150, 110, 110, 110, 110, 110, 110, 100]);
});

test("closed, or nothing ticked: nothing is written; no shop on the map: it says so", async () => {
  canvas.scene = { id: IDS.scene };
  const table = tenShops(() => 120);
  const seen = answer(null);
  assert.deepEqual([await askOn(table), seen.pct], [null, "120"], "they all have 120, so that is where it starts");
  answer(boxes => { for (const box of boxes) box.checked = false; });
  assert.deepEqual([await askOn(table), table.writes.length], [null, 0]);
  assert.equal(await askOn(new Table(world())), "There is no shop on this map.");
});
