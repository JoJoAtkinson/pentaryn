// Party market tests: comparing. Pure: what a case expects against the books read from the server, and against what a window shows. All amounts in a case are gold.
import { PEOPLE, SHOPS } from "./layout.mjs";

const nameOf = k => PEOPLE[k]?.name ?? k;
export const label = r => (r.qty ? `${r.name} ${r.qty}` : r.name);
const sum = list => list.reduce((n, x) => n + x, 0);
const cp = gold => Math.round(gold * 100);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Pieces by name, without the Party Purses. */
const things = hero => hero.items.filter(i => !i.purse).reduce((o, i) => ({ ...o, [i.name]: (o[i.name] ?? 0) + i.q }), {});
const purses = hero => hero.items.filter(i => i.purse);
const fund = hero => sum(purses(hero).map(i => i.coins));
const stockOf = books => Object.fromEntries(Object.values(books.shops).flat().map(i => [i.name, 0]).concat(Object.values(books.shops).flat().map(i => [i.name, i.q])));

/** Party gold + own gold + everything carried at its listed price, of these heroes. */
export const total = (books, heroes) => sum(heroes.filter(k => books.heroes[k]).map(k => books.heroes[k].own + sum(books.heroes[k].items.map(i => i.cp + i.coins)))) / 100;

/** To sell of these heroes as "Garnet ×10", in its order. */
export const selling = (books, heroes) => heroes.flatMap(k => books.heroes[k].items.filter(i => i.rank !== null && !i.purse)).sort((a, b) => a.rank - b.rank).map(i => (i.q > 1 ? `${i.name} ×${i.q}` : i.name));

/**
 * Every item and coin of the books against the case. What the case leaves out has to be as in `was`.
 * @param {object} want  `party` (the heroes that `gold`, `sell` and `T` are about; default the four of Party One and Tobbin) · `gold` party gold together · `fund` { O: 450 } by carrier ·
 *   `own` { I: 1000 } · `have` { W: { "Shortbow +1": 1 } } pieces by name · `rows` { B: { "Potion of Healing": [3, 9] } } single stacks · `purses` { I: 1 } · `stock` { "Shortbow +1": 0 } ·
 *   `sell` ["Garnet ×10"] · `T` · `chests` { "Chest 1": { gold, have } } · `buys`, `undos`, `open` receipts (open: 0)
 * @returns {string[]}  what is wrong, as sentences
 */
export function miscounted(want, books, was) {
  const out = [], party = want.party ?? ["B", "I", "O", "W", "T"], say = (what, got, wish) => { if (!same(got, wish)) out.push(`${what}: ${JSON.stringify(got)}, should be ${JSON.stringify(wish)}`); };
  for (const [k, hero] of Object.entries(books.heroes)) {
    const old = was.heroes[k];
    say(`${nameOf(k)}'s own gold`, hero.own / 100, want.own?.[k] ?? old.own / 100);
    if (want.fund?.[k] !== undefined || want.gold === undefined || !party.includes(k)) say(`party gold with ${nameOf(k)}`, fund(hero) / 100, want.fund?.[k] ?? fund(old) / 100);
    say(`Party Purses of ${nameOf(k)}`, purses(hero).length, want.purses?.[k] ?? purses(old).length);
    const have = things(hero), should = { ...things(old), ...want.have?.[k] };
    for (const name of new Set([...Object.keys(have), ...Object.keys(should)])) say(`${name} with ${nameOf(k)}`, have[name] ?? 0, should[name] ?? 0);
    for (const [name, rows] of Object.entries(want.rows?.[k] ?? {})) say(`the stacks of ${name} with ${nameOf(k)}`, hero.items.filter(i => i.name === name).map(i => i.q).sort((a, b) => a - b), rows);
  }
  if (want.gold !== undefined) say("party gold", sum(party.map(k => fund(books.heroes[k]))) / 100, want.gold);
  say("To sell", selling(books, party), want.sell ?? selling(was, party));
  say("T", total(books, party), want.T ?? total(was, party));
  const stock = stockOf(books), stood = { ...stockOf(was), ...want.stock };
  for (const name of new Set([...Object.keys(stock), ...Object.keys(stood)])) say(`${name} in the shop`, stock[name] ?? 0, stood[name] ?? 0);
  for (const [name, c] of Object.entries(want.chests ?? {})) say(name, books.chests[name] && { gold: books.chests[name].coins / 100, have: things(books.chests[name]) }, c);
  say("open receipts", books.receipts.filter(r => r.open).length, want.open ?? 0);
  if (want.buys !== undefined) say("receipts of a buy", books.receipts.filter(r => r.kind === "buy").length, want.buys);
  if (want.undos !== undefined) say("receipts of an Undo", books.receipts.filter(r => r.kind === "undo").length, want.undos);
  return out;
}

const gp = n => `${new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(n)} gp`;

/**
 * What a window shows on its tab Market against the case; only what the case names is looked at.
 * @param {object} want  `power` `buy` `left` `short` (gold) · `sum` text · `own` gold, null: no such line · `rows` This buy, `wishes`: ["Potion of Healing ×3"] · `prices` { name: gold|"" } ·
 *   `share` { W: 38 }, nobody else has one · `bars` { I: 25 }, `next` "I" · `after` "I" · `line` the row the line stands above, null: no line · `can` Buy all of this · `hint` · `last` · `gm` · `subs` { name: text }
 */
export function misread(want, m) {
  const out = [], say = (what, got, wish) => { if (!same(got, wish)) out.push(`${what}: ${JSON.stringify(got)}, should be ${JSON.stringify(wish)}`); };
  const all = [...m.buy, ...m.wishes];
  if (want.power !== undefined) say("Buying power", m.money["Buying power"], gp(want.power));
  if (want.buy !== undefined) say("This buy", m.money["This buy"], gp(want.buy));
  if (want.left !== undefined) say("Left", m.money.Left, gp(want.left));
  if (want.short !== undefined) { say("Short by", m.money["Short by"], gp(want.short)); say("a warning sign beside it", m.short, true); }
  if (want.sum !== undefined) say("the second line", m.sum, want.sum);
  if (want.own !== undefined) say("own gold", m.own, want.own === null ? "" : `You hold ${gp(want.own)} of your own.`);
  if (want.rows) say("the rows of This buy", m.buy.map(label), want.rows);
  if (want.wishes) say("the rows of Wishes", m.wishes.map(label), want.wishes);
  if (want.whose) say("whose wishes", all.map(r => r.who), want.whose.map(nameOf));
  for (const [name, price] of Object.entries(want.prices ?? {})) say(`the price of ${name}`, all.find(r => r.name === name)?.price, price === "" ? "" : gp(price));
  for (const [name, text] of Object.entries(want.subs ?? {})) say(`under ${name}`, all.find(r => r.name === name)?.sub, text);
  if (want.share) say("shares", Object.fromEntries(m.gear.filter(g => g.share).map(g => [g.name, g.share]).sort()), Object.fromEntries(Object.entries(want.share).map(([k, n]) => [nameOf(k), `gets ${n}% of this buy`]).sort()));
  if (want.bars) say("bars", m.gear.filter(g => !Number.isNaN(g.pct)).map(g => [g.name, g.pct]).sort(), Object.entries(want.bars).map(([k, n]) => [nameOf(k), n]).sort());
  if (want.next) say("Next big item", m.gear.filter(g => g.next).map(g => g.name), [nameOf(want.next)]);
  if (want.after !== undefined) say("after this buy", m.after, want.after && `After this buy, next: ${nameOf(want.after)}`);
  if (want.line !== undefined) say("the money reaches", all.filter(r => r.line).map(r => r.name), want.line === null ? [] : [want.line]);
  if (want.can !== undefined) say("Buy all of this can be pressed", m.canBuy === true, want.can);
  if (want.hint !== undefined) say("beside Buy all of this", m.hint, want.hint);
  if (want.last !== undefined) say("the Undo line", m.last, want.last);
  if (want.gm !== undefined) say("the GM's line", m.gmLine, want.gm);
  return out;
}

/** The question before a buy, against the case: `{ buy: [...], sell: [...]|null, gold }`. */
export function misasked(want, q) {
  const out = [], say = (what, got, wish) => { if (!same(got, wish)) out.push(`${what}: ${JSON.stringify(got)}, should be ${JSON.stringify(wish)}`); };
  const [bought, sold] = [q.lists?.find(([t]) => t === "You buy"), q.lists?.find(([t]) => t.startsWith("You sell"))];
  say("You buy", bought?.[1], want.buy);
  say("You sell", sold?.[1] ?? null, want.sell);
  say("the gold afterwards", q.lines?.find(l => l.startsWith("Party gold after this")), `Party gold after this: ${gp(want.gold)}`);
  say("the last question", q.sure, "Are you sure all party members agree?");
  say("questions open", q.open, 1);
  return out;
}
export const goodsOf = name => Object.values(SHOPS).flatMap(s => s.items.map(i => ({ ...i, shop: s }))).find(i => i.name === name);
