// Party market tests: a logged-in person (a player or ZZ GM) and what they see and press: the party window's tabs, a shop, a question, a sheet, the map. The mouse, the keys and the
// sheet come from the party-stash suite (../party-stash/lib.mjs); here is what the market adds, and the ZZ maps instead of its corridor.
import { Player, BASE, WRITER, sleep, waitFor } from "../party-stash/lib.mjs";
import { GRID, MAPS, PEOPLE, GMS, SHOPS } from "./layout.mjs";
import { openLogins, passwordOf } from "./bot.mjs";

export { BASE, WRITER, sleep, waitFor };
export const WINDOW = "#pentaryn-stash-window";
const GOLD = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
export const gp = n => `${GOLD.format(n)} gp`;

/* ── readers and finders: run in the page, so each stands alone ────────── */

/** Everything the party window shows on Market, To sell and Party. Also run by check.mjs on the module's real templates. */
export function readMarket() {
  const root = document.querySelector("#pentaryn-stash-window");
  if (!root) return { open: false };
  const text = e => e?.textContent.replace(/\s+/g, " ").trim() ?? "", all = (el, s) => [...el.querySelectorAll(s)];
  const row = r => ({
    id: r.dataset.wish ?? r.dataset.sell, name: text(r.querySelector(".pst-name")), qty: text(r.querySelector(".pst-qty")), price: text(r.querySelector(".pst-price")), sub: text(r.querySelector(".pst-sub")),
    who: r.querySelector("img.pst-carrier")?.alt ?? null, face: r.querySelector("img.pst-carrier")?.getAttribute("src") || null, coin: !!r.querySelector("i.pst-icon.fa-coins"), paler: r.classList.contains("pst-beyond"),
    out: r.classList.contains("pst-out") || !!r.querySelector("em.pst-reason"), busy: r.classList.contains("pst-busy"), line: r.previousElementSibling?.classList.contains("pst-reach") ?? false,
    can: all(r, "[data-action]").filter(b => !b.disabled).map(b => b.dataset.action), off: all(r, "[data-action]").filter(b => b.disabled).map(b => b.dataset.action) });
  const lists = id => all(root, `[data-drop-list="${id}"] [data-wish]`).map(row), money = all(root, ".pst-figure").map(f => [text(f.querySelector(".pst-sub")), text(f.querySelector("strong"))]);
  const lines = all(root, "p.pst-last"), last = lines.find(p => p.querySelector('[data-action="undo"]')), gm = lines.find(p => p.querySelector('[data-action="prices"]'));
  const buy = root.querySelector('[data-action="buy"]');
  return {
    open: true, tab: root.querySelector('.pst-tab[aria-pressed="true"]')?.dataset.tab ?? null, message: text(root.querySelector(".pst-message")), money: Object.fromEntries(money), short: !!root.querySelector(".pst-figure.pst-short i"),
    sum: text(root.querySelector(".pst-sum")), own: text(root.querySelector(".pst-tell span")), last: text(last?.querySelector("span")), gmLine: text(gm?.querySelector("span")),
    gear: all(root, ".pst-gear-row").map(g => ({ name: text(g.querySelector(".pst-who")), pct: parseInt(text(g.querySelector(".pst-pct")), 10), next: g.classList.contains("pst-next"), share: text(g.querySelector(":scope > .pst-sub")) })),
    after: text(root.querySelector(".pst-gear .pst-head-more")), buy: lists("buy"), wishes: lists("wish"), sell: all(root, "[data-sell]").map(row), empty: all(root, ".pst-empty").map(text),
    canBuy: buy ? !buy.disabled : null, hint: text(root.querySelector(".pst-buy .pst-reason")),
    people: all(root, "[data-person]").map(p => ({ id: p.dataset.person, name: text(p.querySelector(".pst-name")), on: p.querySelector('[data-action="tick"]').getAttribute("aria-checked") === "true", sub: text(p.querySelector(".pst-sub")) })),
    actions: [...new Set(all(root, "[data-action]").map(b => b.dataset.action))], text: root.innerText ?? root.textContent };
}

/** The question on top: its title, its words, and the two lists of a buy. */
export function readAsk() {
  const all = [...document.querySelectorAll(".pst-ask")], root = all.at(-1);
  if (!root) return { open: 0 };
  const text = e => e?.textContent.replace(/\s+/g, " ").trim() ?? "";
  const lists = [...root.querySelectorAll(".pst-deal h3")].map(h => [text(h), [...(h.nextElementSibling?.querySelectorAll("li") ?? [])].map(text)]);
  return { open: all.length, title: text(root.querySelector(".window-title")), lists, sure: text(root.querySelector(".pst-sure")), lines: [...root.querySelectorAll("p, label span")].map(text), buttons: [...root.querySelectorAll("button[data-action]")].map(b => [b.dataset.action, text(b)]),
    invalid: !!root.querySelector("input:invalid") };
}

/** A shop's window: its words, the bar on top, and each row's Wish button. Item Piles' rows are `display: contents`: whether one is seen, its name says. */
export function readShop() {
  const root = document.querySelector(".item-pile-merchant, .item-piles-app:has(.merchant-top-bar)") ?? [...document.querySelectorAll(".window-app, .application")].find(w => w.querySelector(".merchant-top-bar")) ?? null;
  if (!root) return { open: false, rows: [], words: [] };
  const text = e => e?.textContent.replace(/\s+/g, " ").trim() ?? "", seen = e => e.getBoundingClientRect().height > 0;
  return { open: true, power: text(root.querySelector(".pd-shop-power")), list: !!root.querySelector(".pd-shop-list"), tabs: [...root.querySelectorAll(".item[data-tab]")].filter(seen).map(text),
    words: [...root.querySelectorAll("button, a, .item[data-tab], .sidebar-buttons span")].filter(seen).map(text).filter(Boolean),
    rows: [...root.querySelectorAll(".item-piles-item-row:has(.sidebar-buttons, .pd-shop-wish)")].filter(r => seen(r.querySelector(".item-piles-name"))).map(r => { const b = [...r.querySelectorAll(".pd-shop-wish")]; return { name: text(r.querySelector(".item-piles-name")), text: text(r), buttons: b.length, wish: text(b[0]), off: b[0]?.disabled ?? null, tip: b[0]?.dataset.tooltip ?? "" }; }) };
}

/** A row's button (or, without `action`, its name) in the party window: by name, and by list or wisher when there are several. */
const inRow = ({ name, action, list, who, sell }) => {
  const rows = [...document.querySelectorAll(sell ? "#pentaryn-stash-window [data-sell]" : `#pentaryn-stash-window ${list ? `[data-drop-list="${list}"] ` : ""}[data-wish]`)];
  const row = rows.find(r => r.querySelector(".pst-name").textContent.trim() === name && (!who || r.querySelector("img.pst-carrier")?.alt === who));
  return row?.querySelector(action ? `[data-action="${action}"]` : ".pst-text") ?? null;
};
const byAction = action => document.querySelector(`#pentaryn-stash-window [data-action="${action}"]`);
const inAsk = action => [...document.querySelectorAll(".pst-ask")].at(-1)?.querySelector(`button[data-action="${action}"]`) ?? null;
const shopWish = name => [...document.querySelectorAll(".item-piles-item-row")].find(r => r.querySelector(".item-piles-name")?.textContent.replace(/\s+/g, " ").trim().startsWith(name) && r.querySelector(".pd-shop-wish"))?.querySelector(".pd-shop-wish") ?? null;

/**
 * W: what is wrong with the look of the party window, the shop and the open question, as sentences; []: nothing. Clipped words, raw keys, rows on top of each other, a price or
 * button outside its row, a figure on two lines, a face without a picture.
 */
export function faults() {
  const out = [], box = e => e.getBoundingClientRect(), text = e => e.textContent.replace(/\s+/g, " ").trim(), seen = e => box(e).width > 0 && box(e).height > 0;
  const roots = [["party window", document.querySelector("#pentaryn-stash-window")], ["question", [...document.querySelectorAll(".pst-ask")].at(-1)], ["shop", document.querySelector(".merchant-top-bar")?.closest(".window-app, .application")]];
  for (const [what, root] of roots) {
    if (!root) continue;
    const words = root.innerText + [...root.querySelectorAll("[data-tooltip-text],[aria-label]")].map(e => ` ${e.dataset.tooltipText ?? ""} ${e.getAttribute("aria-label") ?? ""}`).join("");
    const bad = /PENTARYN_\w+[.\w]*|\bundefined\b|\bNaN\b|\[object |\{\w+\}/.exec(words);
    if (bad) out.push(`${what}: "${bad[0]}"`);
    for (const b of root.querySelectorAll("button")) if (seen(b) && !text(b) && !b.getAttribute("aria-label") && !b.dataset.tooltip && !b.dataset.tooltipText && !b.querySelector("i, img, svg")) out.push(`${what}: an empty button (${b.className})`);
    if (what === "shop") {
      for (const b of root.querySelectorAll(".pd-shop-wish")) {
        const row = b.closest(".item-piles-item-row");
        const name = box(row.querySelector(".item-piles-name")), mid = r => (r.top + r.bottom) / 2;      // the row itself has no box (display: contents)
        if (seen(b) && (box(b).right > box(root).right + 1 || Math.abs(mid(box(b)) - mid(name)) > 14)) out.push(`shop: Wish outside its row (${text(row).slice(0, 30)})`);
      }
      const bar = root.querySelector(".pd-shop-bar"), top = root.querySelector(".merchant-top-bar");
      if (bar && top && box(bar).top < box(top).bottom - 1) out.push("shop: our bar over the shop's name");
      continue;
    }
    if (what === "question") {
      const view = root.querySelector(".window-content") ?? root;
      if (box(root).bottom > innerHeight + 1) out.push("question: taller than the screen");
      for (const line of root.querySelectorAll("p, li, h3, button")) if (seen(line) && box(line).right > box(view).right + 1) out.push(`question: cut off: ${text(line).slice(0, 40)}`);
      const sure = root.querySelector(".pst-sure");
      if (sure && box(sure).bottom > box(view).bottom + 1 && view.scrollHeight <= view.clientHeight + 1) out.push("question: its last line is hidden");
      continue;
    }
    for (const f of root.querySelectorAll(".pst-figure strong")) { const r = document.createRange(); r.selectNodeContents(f); if (new Set([...r.getClientRects()].map(c => Math.round(c.top))).size > 1) out.push(`a figure on two lines: ${text(f)}`); }
    const dots = e => { for (let n = e; n && n !== root; n = n.parentElement) if (getComputedStyle(n).textOverflow === "ellipsis") return true; return false; };
    for (const e of root.querySelectorAll(".pst-name, .pst-sub, .pst-price, .pst-qty, .pst-last span, .pst-sum, .pst-head-title, .pst-head-more, .pst-reach, .pst-empty, button.pst-tab")) {
      if (seen(e) && getComputedStyle(e).display !== "inline" && e.scrollWidth > e.clientWidth + 1 && !dots(e)) out.push(`cut off without dots: ${text(e).slice(0, 40)}`);
    }
    for (const e of root.querySelectorAll(".pst-line, .pst-how, .pst-message")) if (seen(e) && e.scrollHeight > e.clientHeight + 3) out.push(`its end is hidden: ${text(e).slice(0, 40)}`);
    for (const list of root.querySelectorAll(".pst-rows")) {
      const rows = [...list.querySelectorAll(":scope > [data-wish], :scope > [data-sell], :scope > [data-person]")].filter(seen);
      rows.forEach((row, n) => {
        const r = box(row), name = text(row.querySelector(".pst-name")).slice(0, 30);
        if (n && r.top < box(rows[n - 1]).bottom - 1) out.push(`rows overlap at ${name}`);
        if (Math.abs(r.height - box(rows[0]).height) > 2) out.push(`a row of another height: ${name} (${Math.round(r.height)} beside ${Math.round(box(rows[0]).height)})`);
        const parts = [".pst-text", ".pst-amount", ".pst-price", ".pst-actions"].map(s => row.querySelector(s)).filter(e => e && seen(e));
        for (const part of parts) if (box(part).right > r.right + 1) out.push(`${part.className} of ${name} sticks out of its row`);
        parts.slice(1).forEach((part, i) => { if (box(part).left < box(parts[i]).right - 1) out.push(`${part.className} lies over ${parts[i].className} in ${name}`); });
        for (const img of row.querySelectorAll("img")) if (img.complete && !img.naturalWidth) out.push(`no picture in ${name}`);
        if (row.querySelector("img.pst-carrier") && !row.querySelector("img.pst-carrier").alt) out.push(`a face without a name in ${name}`);
      });
    }
  }
  return [...new Set(out)];
}

/* ── a person ──────────────────────────────────────────────────────────── */

export class Person extends Player {
  /** `key`: a hero of layout.mjs, or "gm" / "gm0". */
  constructor(browser, key) {
    super(browser, "A");                                // the other suite's players all work the same way; who this is follows
    const who = PEOPLE[key], gm = GMS[key];
    Object.assign(this, { k: key, userId: (who ?? gm).user, label: (who ?? gm).login, gm: Boolean(gm), def: { id: (who ?? gm).user, name: (who ?? gm).login, hero: who?.hero ?? null, heroName: who?.name ?? null } });
  }

  /** The page stands still like a sleeping laptop's: no script runs, and the server goes on taking it for connected (for ten minutes). `false`: it wakes. */
  async freeze(on = true) {
    if (!on) { await this.cdp.send("Debugger.resume"); return this.cdp.detach(); }
    this.cdp = await this.page.createCDPSession();
    const still = new Promise(r => this.cdp.once("Debugger.paused", r));
    await this.cdp.send("Debugger.enable");
    await this.cdp.send("Debugger.pause");
    await still;
  }

  /** As party-stash's, with this run's password. */
  async open() {
    await openLogins([this.userId]);
    this.ctx = await this.browser.createBrowserContext();
    this.page = await this.ctx.newPage();
    await this.page.setViewport({ width: 1600, height: 1000 });
    this.page.on("console", m => { if (m.type() === "error") this.logs.push(`console: ${m.text()} ${m.location()?.url ?? ""}`.slice(0, 600)); });
    this.page.on("pageerror", e => this.logs.push(`pageerror: ${e.stack ?? e.message}`.slice(0, 600)));
    await this.page.goto(`${BASE}/join`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    const joined = await this.page.evaluate(async (userId, password) => {
      const res = await fetch("/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "join", userId, password }) });
      try { localStorage.setItem("core.noCanvas", "false"); } catch {}
      return { ok: res.ok, status: res.status };
    }, this.userId, passwordOf(this.userId));
    if (!joined.ok) throw new Error(`${this.label}: join failed (${joined.status})`);
    await this.page.goto(`${BASE}/game`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await this.ready();
    return this;
  }

  /* the party window */

  market() { return this.page.evaluate(readMarket); }
  ask() { return this.page.evaluate(readAsk); }
  faults() { return this.page.evaluate(faults); }

  /** Until the window satisfies `pred`; when it never does, the state it is in. */
  async sees(pred, { timeout = 8000 } = {}) {
    return waitFor(async () => { const m = await this.market(); return m.open && pred(m) ? m : null; }, "the window", { timeout }).catch(() => this.market());
  }

  async tab(tab) {
    await this.openStash();
    if ((await this.market()).tab !== tab) await this.click(t => document.querySelector(`#pentaryn-stash-window .pst-tab[data-tab="${t}"]`), tab, `the tab ${tab}`);
    return waitFor(async () => { const m = await this.market(); return m.tab === tab ? m : null; }, `${this.label}: the tab ${tab}`);
  }

  /** Press a row's button: `press("Shortbow +1", "add")`; `{ who, list }` when there are several, `{ sell: true }` on To sell. */
  at(name, action, more = {}) { return [inRow, { name, action, ...more }, `${action} on ${name}`]; }
  row(name, action, more) { return this.click(...this.at(name, action, more)); }
  button(action) { return this.click(byAction, action, action); }
  /** A right click on a row of a list, and an entry of its menu; without `entry` what the menu offers. */
  async menu(name, entry = null, more = {}) {
    await this.click(...this.at(name, null, more), { button: "right" });
    const offers = await waitFor(async () => { const l = await this.ev(`return [...document.querySelectorAll(".context-item")].map(e => e.textContent.trim())`); return l.length ? l : null; }, `${this.label}: the menu of ${name}`);
    if (entry) await this.menuClick(entry);
    else await this.click(() => document.querySelector("#pentaryn-stash-window .window-title"), null, "the title, to close the menu");
    return offers;
  }
  /** Drag a row: `to` is { list } (its empty place or title), { name, below } (another row) or { sell: true, ... }. */
  async dragRow(name, to, { hold = null, ...more } = {}) {
    const [from, arg] = this.at(name, null, more);
    const onto = to.name ? this.at(to.name, null, to) : [({ list }) => document.querySelector(`#pentaryn-stash-window [data-drop-list="${list}"] .pst-head-title`), to];
    return this.dragTo(from, arg, onto[0], onto[1], to.name ? (to.below ? 0.85 : 0.15) : 0.5, `${name} onto ${to.name ?? to.list}`, { hold });
  }
  /** lib.mjs `drag`, onto a chosen height of the target: the upper half of a row is "before", the lower "after". */
  async dragTo(from, fromArg, to, toArg, part, what, { hold = null } = {}) {
    if (to) await this.hover(to, toArg, `${what}: where it goes`);
    const start = await this.hover(from, fromArg, `${what}: what is dragged`);
    let end;
    if (to) {
      const handle = await this.page.evaluateHandle(to, toArg);
      end = await handle.evaluate((e, y) => { const r = (e.closest("[data-wish], [data-sell]") ?? e).getBoundingClientRect(), own = e.getBoundingClientRect(); return { x: own.x + Math.min(own.width / 2, 60), y: r.y + r.height * y }; }, part);
      await handle.dispose();
    } else {
      // `to` null: the map, wherever no window lies on it (its middle is often under one)
      end = await this.ev(`for (const y of [0.7, 0.5, 0.85, 0.3]) for (const x of [0.5, 0.3, 0.7, 0.15, 0.85]) { const p = { x: innerWidth * x, y: innerHeight * y }; if (document.elementFromPoint(p.x, p.y)?.id === "board") return p; } return null`);
      if (!end) throw new Error(`${this.label}: ${what}: no free spot on the map`);
    }
    await this.page.mouse.down();
    await this.page.mouse.move(start.x + 6, start.y - 6, { steps: 3 });
    await this.page.mouse.move(end.x, end.y, { steps: 12 });
    for (const d of [2, -2, 1, 0]) { await sleep(60); await this.page.mouse.move(end.x + d, end.y); }
    if (hold) await hold();
    await sleep(60);
    await this.page.mouse.up();
  }
  /** An item of the open sheet onto the tab To sell. */
  async sheetToSell(name) {
    const id = await this.itemId(name);
    await this.dragTo(a => game.actors.get(a.actor).sheet.element.querySelector(`li.item[data-item-id="${a.id}"] .item-name`), { actor: this.def.hero, id }, () => document.querySelector('#pentaryn-stash-window .pst-tab[data-tab="sell"]'), null, 0.5, `${name} onto To sell`);
  }

  /** The one question that is open now (an answered one takes a moment to fold away); waits for it. `is(q)`: which one. */
  question(title = null, is = () => true) {
    let last = null;
    return waitFor(async () => { const q = last = await this.ask(); return q.open === 1 && (!title || q.title === title) && is(q) ? q : null; }, `${this.label}: the question ${title ?? ""}`)
      .catch(e => { throw new Error(`${e.message}; seen: ${JSON.stringify(last)?.slice(0, 200)}`); });
  }
  async answer(action) {
    await this.click(inAsk, action, `the answer ${action}`);
  }
  hoverAnswer(action) { return this.hover(inAsk, action, `the answer ${action}`); }
  /** Buy all of this → the question, read. */
  async askBuy() {
    await this.tab("market");
    await this.click(() => document.querySelector('#pentaryn-stash-window [data-action="buy"]:not([disabled])'), null, "Buy all of this");
    return this.question();
  }
  async buy() { const q = await this.askBuy(); await this.answer("yes"); return q; }
  async askUndo() { await this.tab("market"); await this.button("undo"); return this.question(); }
  async undo() { const q = await this.askUndo(); await this.answer("yes"); return q; }
  /** Type into the box `name` of the open question. */
  box(name, value) { return this.type(n => [...document.querySelectorAll(".pst-ask")].at(-1)?.querySelector(`input[name="${n}"]`), name, `the box ${name}`, value); }
  async wishGold(amount) { await this.tab("market"); await this.button("wishGold"); await this.box("n", amount); await this.answer("ok"); }
  async putIn(gold) { await this.tab("market"); await this.button("putOwn"); await this.question(); await this.box("gp", gold); await this.answer("ok"); }
  tick(k) { return this.click(id => document.querySelector(`#pentaryn-stash-window [data-person="${id}"] [data-action="tick"]`), PEOPLE[k].hero, `the tick of ${PEOPLE[k].name}`); }

  /* shops, and the map */

  shop() { return this.page.evaluate(readShop); }
  wish(name) { return this.click(shopWish, name, `Wish on ${name}`); }
  wishButton(name) { return [shopWish, name, `Wish on ${name}`]; }
  /** A click on the map, once it stands still: after a change of map the view still loads, and pans to the own hero. */
  async canvasClick(x, y, opts) {
    let last = null, same = 0;
    await waitFor(async () => {
      const now = await this.ev(`return canvas.ready && !canvas.loading ? [canvas.scene.id, canvas.stage.pivot.x, canvas.stage.pivot.y, canvas.stage.scale.x].join() : null`);
      same = now && now === last ? same + 1 : 0;
      last = now;
      return same >= 4;
    }, `${this.label}: the map to stand still`, { timeout: 20_000 });
    return super.canvasClick(x, y, opts);
  }
  async openShop(key) {
    const s = SHOPS[key], at = await this.ev(`const t = game.scenes.get(A.map).tokens.get(A.id); return t ? { x: t.x + (t.width * canvas.grid.size) / 2, y: t.y + (t.height * canvas.grid.size) / 2 } : null`, { map: MAPS[s.map].id, id: s.token });
    if (!at) throw new Error(`${this.label}: no token of ${s.name}`);
    await this.canvasClick(at.x, at.y, { times: 2 });
    return waitFor(async () => { const w = await this.shop(); return w.open && w.rows.length && w.rows.every(r => r.wish || !r.buttons) ? w : null; }, `${this.label}: the shop ${s.name}`);
  }
  async openChest(id) {
    const t = await this.ev(`const t = game.scenes.get(A.map).tokens.get(A.id); return { x: t.x + A.g / 2, y: t.y + A.g / 2 }`, { map: MAPS.fire.id, id, g: GRID });
    await this.canvasClick(t.x, t.y, { times: 2 });
    await waitFor(() => this.ev(`return !!document.querySelector(".pd-loot-stash:not([hidden]) button[data-mode]")`), `${this.label}: the chest's window`);
    await sleep(500);
  }
  tokenOf(k, map) { return this.ev(`const t = game.scenes.get(A.map).tokens.get(A.id); return t ? { x: t.x + A.g / 2, y: t.y + A.g / 2 } : null`, { map: MAPS[map].id, id: PEOPLE[k].token, g: GRID }); }
  /** A GM selects a hero's token; `null`: nobody. */
  async select(k, map = "fire") {
    if (!k) return this.ev("canvas.tokens.releaseAll(); return true");
    await this.view(MAPS[map].id);
    const t = await this.tokenOf(k, map);
    await this.canvasClick(t.x, t.y);
    return waitFor(() => this.ev(`return canvas.tokens.controlled.length === 1 && canvas.tokens.controlled[0].id === A`, PEOPLE[k].token), `${this.label}: ${k}'s token selected`);
  }

  /** Item Piles' "Give To Character" on the own sheet: pick who gets it, Send. */
  async giveTo(name, k) {
    await this.openSheet();
    await this.itemMenu(name);
    await this.menuClick("Give To Character");
    const send = () => [...document.querySelectorAll(".item-piles-app form button")].find(b => b.textContent.trim() === "Send" && !b.disabled);
    await waitFor(() => this.ev(`return !!document.querySelector(".item-piles-app .svelte-select input")`), `${this.label}: the gift window`);
    if (await this.ev(`return !!document.querySelector(".item-piles-app .svelte-select .clear-select")`)) await this.click(() => document.querySelector(".item-piles-app .svelte-select .clear-select"), null, "the last one given to");
    await this.click(() => document.querySelector(".item-piles-app .svelte-select"), null, "who gets it");
    await this.page.keyboard.type(PEOPLE[k].name, { delay: 30 });
    await sleep(200);
    await this.page.keyboard.press("Enter");
    await this.click(send, null, "Send");
  }
  acceptGift() { return this.click(() => [...document.querySelector(".item-piles-dialog-root")?.closest(".window-app")?.querySelectorAll("button") ?? []].find(b => b.textContent.trim() === "Yes"), null, "Accept the gift", { timeout: 15_000 }); }

  /** Also the settings, which a stopped case may leave open over the map. */
  async closeWindows() { await this.ev(`await foundry.applications.instances.get("settings-config")?.close({ animate: false }); return true`); return super.closeWindows(); }

  /** Not Foundry's own "Loading zz_market". */
  async toasts() { return (await super.toasts()).filter(t => !t.startsWith("SCENE.")); }

  /** The visible chat lines of the market and the stash about our heroes. */
  chat() {
    return this.ev(`return game.messages.filter(m => m.visible && (m.flags["pentaryn-stash"]?.buy || m.flags["pentaryn-stash"]?.undo || (m.content ?? "").includes("ZZ "))).map(m => { const d = document.createElement("div"); d.innerHTML = m.content; return d.textContent.replace(/\\s+/g, " ").trim(); })`);
  }
}

/** Presses at the same instant: the mice are put in place first, then all press together. `presses`: [[person, finder, arg, what], …] */
export async function together(presses) {
  await Promise.all(presses.map(([p, ...at]) => p.hover(...at)));
  await Promise.all(presses.map(([p]) => p.press()));
}
export const onRow = (name, action, more = {}) => [inRow, { name, action, ...more }, `${action} on ${name}`];
export const onAnswer = action => [inAsk, action, `the answer ${action}`];
