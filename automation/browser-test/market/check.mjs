// Party market tests, `run.mjs check`: what can be known before the modules are installed. The cases against use-cases.md, every text they wait for against the modules' lang files, every
// selector against their code, and our readers on the module's REAL templates, drawn in a real Chrome. With --live also the numbers: each case's start is put on the ZZ bed, and
// the module's own rules (core/market.mjs, in node) say what the Market tab would show for it; that has to be the case's `before`.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { HERE, onBot, reset } from "./bot.mjs";
import { A1_BUY, A1_QUESTION, CASES } from "./kit.mjs";
import { misasked, misread } from "./count.mjs";
import { L, LISTS, PEOPLE, SHOPS } from "./layout.mjs";
import { faults, readAsk, readMarket } from "./people.mjs";
import { connectBrowser } from "../party-stash/lib.mjs";

const MODULES = join(HERE, "../../../foundry/module"), STASH = join(MODULES, "pentaryn-stash"), DROPBIN = join(MODULES, "pentaryn-dropbin");
const files = (dir, end) => readdirSync(dir, { withFileTypes: true }).flatMap(f => (f.isDirectory() ? (["test", "node_modules"].includes(f.name) ? [] : files(join(dir, f.name), end)) : f.name.endsWith(end) ? [join(dir, f.name)] : []));
const words = (o, path = "") => Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [[path + k, v]] : words(v, `${path}${k}.`)));

let bad = 0;
const say = (ok, what, got) => { if (!ok) bad++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || got === undefined ? "" : `: ${JSON.stringify(got).slice(0, 900)}`}`); };

export async function check({ plans, live }) {
  const ours = readdirSync(HERE).filter(f => f.endsWith(".mjs")), source = Object.fromEntries(ours.map(f => [f, readFileSync(join(HERE, f), "utf8")]));
  for (const f of ours) try { execFileSync(process.execPath, ["--check", join(HERE, f)], { stdio: "pipe" }); } catch (err) { say(false, `syntax of ${f}`, String(err.stderr)); }
  const Async = (async () => {}).constructor;
  for (const f of readdirSync(join(HERE, "bodies"))) try { new Async("P", readFileSync(join(HERE, "bodies", f), "utf8")); } catch (err) { say(false, `syntax of bodies/${f}`, err.message); }
  say(true, `syntax of ${ours.length} files and the bodies`);

  // the cases are those of the document
  const doc = join(plans, "use-cases.md");
  if (existsSync(doc)) {
    const want = [...readFileSync(doc, "utf8").matchAll(/^### ([A-I]\d)\. (.*?)( \*\*\[MUST\]\*\*)?$/gm)].map(([, id, title, must]) => [id, title.trim(), Boolean(must)]), have = CASES.map(c => [c.id, c.title, c.must]);
    say(JSON.stringify(want) === JSON.stringify(have), `${want.length} cases, as in use-cases.md, with title and mark`, want.filter((w, i) => JSON.stringify(w) !== JSON.stringify(have[i])));
  } else console.log(`--   ${doc} is not there: the list of cases is not compared (--plans <folder>)`);

  // every text a case waits for is one the modules can say
  const lang = [STASH, DROPBIN].flatMap(m => words(JSON.parse(readFileSync(join(m, "lang/en.json"), "utf8"))));
  const like = lang.map(([, t]) => new RegExp(t.replace(/\{\w+\}/g, "\u0000").replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll("\u0000", ".+")));
  const cases = ["cases-lists.mjs", "cases-trouble.mjs", "cases-party.mjs", "kit.mjs", "count.mjs", "people.mjs"].map(f => source[f]).join("\n");
  const heads = ["Party gold 500 ", "Party gold after this"], known = s => heads.includes(s) || like.some(re => new RegExp(`^${re.source}$`).test(s)), whole = s => known(s) || s.split(/(?<=\.) (?=[A-Z])/).every(known);
  const texts = new Set([
    ...[...cases.matchAll(/says\("\w+", "([^"]+)"/g), ...cases.matchAll(/reads: "([^"]+)"/g), ...cases.matchAll(/(?:hint|message ===|tip ===|wish ===|sum|power|LOOK_AGAIN|LIST_MOVED|GONE|TAKEN|NOBODY|away|own)\s*(?::|={1,3})\s*"([^"\n]{5,})"/g),
      ...cases.matchAll(/(?:includes|startsWith|question)\("([A-Z][^"\n]{8,})"\)/g), ...cases.matchAll(/menuClick\("([^"]+)"\)/g), ...cases.matchAll(/last: "([^"]+)"/g)].map(m => m[1]),
    "ZZ Odo added it, today", "ZZ Ilse wished for it, yesterday", "ZZ Odo took it off, today", "ZZ Wren moved it, today", "The GM changed how many, today", "ZZ Odo changed this today", "gets 38% of this buy", "After this buy, next: ZZ Ilse",
    "Are you sure all party members agree?", "Party gold after this: 450 gp", "You buy", "You sell", "You sell (less 10 %)", "Shortbow +1 → ZZ Wren", "Silver Ewer, 250 gp, from ZZ Odo", "Buying power", "This buy", "Left", "Short by",
  ]);
  const foreign = ["Give To Character", "Restock Market Pile", "Potion of Greater Healing", "Oil Painting", "Bronze Statuette", "Cloak of Protection", "Healer's Kit", "Ring of Secrets", "Silver Ewer"];      // Item Piles' and the world's own
  const lost = [...texts].filter(s => !foreign.includes(s) && !whole(s) && !/^(ZZ |Gauntlets|Garnet)[\w ]*$/.test(s));
  say(!lost.length, `${texts.size} texts, each one the modules can say`, lost);

  // every class, action and box the readers and fingers look for
  const code = [...files(STASH, ".mjs"), ...files(STASH, ".hbs"), ...files(DROPBIN, ".mjs")].map(f => readFileSync(f, "utf8")).join("\n");
  const all = Object.values(source).join("\n"), marks = new Set([...all.matchAll(/\.(p(?:st|d)-[\w-]+)/g)].map(m => m[1])), actions = new Set([...all.matchAll(/data-action="(\w+)"/g), ...all.matchAll(/(?:button|answer)\("(\w+)"\)/g), ...all.matchAll(/\.row\([^;]*?, "(\w+)"/g)].map(m => m[1]));
  const core = ["tab", "equip", "showDocument"];
  const none = [...marks].filter(c => !code.includes(c) && !code.includes(c.replace(/^p(st|d)-/, ""))).concat([...actions].filter(a => !core.includes(a) && !new RegExp(`data-action="${a}"|["\`.]?\\b${a}\\b["\`]?\\s*[:,(]|action: "${a}"`).test(code)));
  say(!none.length, `${marks.size} classes and ${actions.size} actions, each in the modules' code`, none);

  await drawn(live);
  console.log(bad ? `${bad} FAILED` : "all right");
  return !bad;
}

/** The readers on the module's real templates and styles, in Chrome. */
async function drawn(live) {
  const app = process.env.FOUNDRY_APP_ROOT ??= "/home/joe/foundry/app/current/resources/app";
  const at = p => import(pathToFileURL(join(STASH, p)).href), { boot, party } = await at("test/fixtures/window.mjs"), X = await at("test/fixtures/market.mjs");
  const { F, fakeApi } = await boot(), { StashApp, configureStashApp } = await at("stash-app.mjs"), { askBuy, askGold, askUndo } = await at("buy-dialog.mjs"), { marketPane, sellPane, partyPane } = await at("market-pane.mjs");
  const { gmLine, priceLabels } = await at("gm-market.mjs"), { sayMarket } = await at("text-adapter.mjs"), { askCoins } = await at("ask-dialog.mjs"), { buildMarket, coinsOf, itemOf, pieceCp, wishRef } = await at("stash-core.mjs");
  const Handlebars = createRequire(`${app}/package.json`)("handlebars"), browser = await connectBrowser(process.env.BROWSER_URL), ctx = await browser.createBrowserContext(), page = await ctx.newPage();
  await page.setViewport({ width: 1600, height: 1000 });
  const css = [join(app, "public/css/foundry2.css"), join(STASH, "styles/stash.css"), join(STASH, "styles/market.css")].filter(existsSync).map(f => readFileSync(f, "utf8").replace(/url\([^)]*\)/g, "none")).join("\n");

  /** The window on `tab` over this market, in Chrome; answers what our readers make of it. */
  const show = async (market, tab, { ask = false, as } = {}) => {
    const api = Object.assign(fakeApi(party()), { market: () => sayMarket(market) });
    configureStashApp({ api: () => api, log: { notify() {}, warn: (...a) => say(false, "the window warns", a.map(String)) }, ask: { coins: askCoins }, market: { marketPane, sellPane, partyPane, askBuy, askGold, askUndo, gmLine, priceLabels, askPrices: async () => null }, card: { show() {}, sync() {}, closeCard() {} } });
    if (as) F.become({ userId: as });
    const win = new StashApp();
    win.tab = tab;
    const parts = win._configureRenderParts({}), context = win.buildContext();
    const html = Object.values(parts).map(p => Handlebars.compile(readFileSync(join(STASH, "templates", p.template.split("/").at(-1)), "utf8"))(context, { allowProtoPropertiesByDefault: true })).join("");
    F.dialogs.length = 0;
    if (ask) await askBuy({ market: sayMarket(market) });
    const [d] = F.dialogs;
    await page.setContent(`<style>${css}</style><body class="vtt game system-dnd5e theme-dark"><div id="pentaryn-stash-window" class="application pentaryn-stash pst-window themed theme-dark" style="position:absolute;left:60px;top:40px;width:620px;height:680px;display:flex;flex-direction:column">
      <header class="window-header"><h1 class="window-title">Party stash</h1></header><section class="window-content" style="flex:1;overflow:hidden">${html}</section></div>
      ${d ? `<dialog open class="application dialog pentaryn-stash pst-ask themed theme-dark" style="position:absolute;left:750px;top:40px;width:420px"><header class="window-header"><h1 class="window-title">${d.title}</h1></header><section class="window-content">${d.content}</section></dialog>` : ""}</body>`);
    return { m: await page.evaluate(readMarket), q: await page.evaluate(readAsk), wrong: (await page.evaluate(faults)).filter(f => !f.startsWith("no picture")) };
  };
  try {
    const one = await show(X.MARKET, "market", { ask: true }), m = one.m;
    say(m.money["Buying power"] === "2,010 gp" && m.money.Left === "960 gp" && m.gear.length === 4 && m.gear[0].next && m.gear[0].pct === 22 && m.buy.length === 4 && m.wishes[1].line && m.wishes[1].paler && m.canBuy, "the readers on the module's worked example, tab Market", m);
    say(one.q.lists.length === 2 && one.q.sure === "Are you sure all party members agree?", "the question, read", one.q);
    const over = (await show(X.MARKET_OVER, "market")).m, sell = (await show(X.MARKET, "sell")).m, people = (await show(X.MARKET, "party")).m;
    say(over.short && over.money["Short by"] === "3,040 gp" && over.canBuy === false && over.hint.startsWith("Add gold"), "over budget, read", over);
    say(sell.sell.length === 7 && sell.sell.filter(r => r.out).length === 3 && sell.sell[0].can.includes("keep"), "To sell with its grey rows, read", sell.sell);
    say(people.people.length > 1 && people.people.some(p => p.on), "the tab Party, read", people);
    say(!one.wrong.length, "the look check finds nothing on it (without Foundry's fonts and pictures)", one.wrong);
    if (live) await numbers();
  } finally {
    await ctx.close();
    await browser.disconnect();
  }

  /** Each case's start on the ZZ bed, and what the module's own rules make of it. */
  async function numbers() {
    let tried = 0;
    for (const c of CASES.filter(x => x.before)) {
      const r = await reset(c.start);
      if (!r.ok) { say(false, `${c.id}: the start state`, r.error); continue; }
      const raw = await onBot(`return P.ids.map(id => game.actors.get(id).toObject()).map(a => ({ _id: a._id, name: a.name, system: { currency: a.system.currency }, items: a.items, flags: a.flags }))`, { ids: [...Object.values(PEOPLE).map(p => p.hero), ...Object.values(SHOPS).map(s => s.id)] }, { purpose: "party market tests, read-only: the ZZ start state for the check of the numbers" });
      const by = new Map(raw.map(a => [a._id, a])), members = Object.values(PEOPLE).map(p => {
        const a = by.get(p.hero), f = a.flags["pentaryn-stash"] ?? {};
        return { id: a._id, uuid: `Actor.${a._id}`, name: a.name, img: "", users: [], owners: [], online: false, inCombat: false, ddb: Boolean(p.ddb), tokens: [], load: { carried: 0, limit: null }, coins: coinsOf(a.system.currency), items: a.items.filter(i => i.type !== "feat").map(i => itemOf(i, { sig: true, unnamed: "" })),
          markers: [], met: [], list: f.party?.list ?? null, tick: null, wishes: f.wishes ?? {} };
      }).sort((a, b) => a.name.localeCompare(b.name));
      const lots = Object.fromEntries(members.flatMap(x => Object.entries(x.wishes).filter(([, w]) => w.kind === "item").map(([id, w]) => {
        const i = by.get(w.shop.split(".")[1]).items.find(g => g.name === w.name), ip = i.flags["item-piles"], lot = ip.system?.quantityForPrice ?? 1, endless = ip.item.infiniteQuantity === "yes";
        return [wishRef(x.id, id), { state: "ok", item: `${w.shop}.Item.${i._id}`, img: "", cp: i.system.price.value * 100, lot, stock: endless ? null : Math.floor(i.system.quantity / lot), have: endless ? null : i.system.quantity, pieceCp: pieceCp(itemOf(i)) }];
      })));
      const cut = { enabled: true, members, scenes: {} }, built = buildMarket({ cut, viewer: PEOPLE[c.online[0] ?? "O"]?.hero, list: LISTS[1], lots, tradeInCut: 0, helpers: ["tobbin", "zz tobbin"], gm: false });
      const { m: seen, q } = await show(built, "market", { ask: built.pay.ok && built.pay.cost > 0 }), wrong = misread(c.before, seen);
      if (JSON.stringify(c.start.wishes) === JSON.stringify(A1_BUY) && !c.start.sell) wrong.push(...misasked(A1_QUESTION, q));
      tried++;
      if (wrong.length) say(false, `${c.id}: what the module would show at its start`, wrong);
    }
    say(true, `the numbers of ${tried} starts were worked out with the module's own rules`);
    await reset();
  }
}
