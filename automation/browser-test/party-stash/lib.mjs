// Party stash suite: the harness. One CDP browser context per user (no passwords: the suite's own ZZ users), real mouse and keyboard for
// everything a player does, documents read on the suite's GM page, screens read on each player's page.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const HERE = dirname(fileURLToPath(import.meta.url));
const require = createRequire(process.env.PUPPETEER_FROM ?? "/home/joe/code/pentaryn/automation/headless-gm/package.json");
export const BASE = process.env.BASE ?? "http://127.0.0.1:30000";

const source = name => readFileSync(join(HERE, name), "utf8");
export const BODIES = { setup: source("setup.js"), reset: source("reset.js"), teardown: source("teardown.js") };
const block = name => BODIES.setup.split(`/*${name}-BEGIN*/`)[1].split(`/*${name}-END*/`)[0];
export const LAYOUT = new Function(`${block("LAYOUT")}\nreturn LAYOUT;`)();
export const KEYS = Object.keys(LAYOUT.users);
export const hero = k => LAYOUT.users[k].heroName;
export const CELLAR = LAYOUT.scenes.cellar.id;
export const LOFT = LAYOUT.scenes.loft.id;
export const G = LAYOUT.grid;

/** In a page: the GM login that writes for the stash, by pentaryn-stash's rule (setting `writer`, else core's active GM), spelled out here on purpose. */
export const WRITER = `(game.users.find(u => u.isGM && u.active && u.name === game.settings.get("pentaryn-stash", "writer")) ?? game.users.activeGM)`;

export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Poll `fn` until it returns a truthy value; throws with `what` and the last value on timeout. */
export async function waitFor(fn, what, { timeout = 8000, every = 100 } = {}) {
  const until = Date.now() + timeout;
  let last, error;
  for (;;) {
    try { last = await fn(); error = null; if (last) return last; } catch (err) { error = err; }
    if (Date.now() > until) throw new Error(`timed out (${timeout} ms) waiting for ${what}${error ? `: ${error.message}` : ""}`);
    await sleep(every);
  }
}

export async function connectBrowser(url) {
  const puppeteer = require("puppeteer-core");
  const gateway = () => execSync("ip route").toString().match(/default via (\S+)/)[1];
  const browserURL = url ?? process.env.CDP_URL ?? `http://${gateway()}:9334`;
  try {
    return await puppeteer.connect({ browserURL, protocolTimeout: 180_000, defaultViewport: null });
  } catch (err) {
    throw new Error(`no Chrome at ${browserURL} (${err.message}). Start the BOSS GPU Chrome with automation/browser-test/wingpu-start.sh, or pass --browser-url.`);
  }
}

/* ── one logged-in Foundry client ─────────────────────────────────────── */

/** Installed on every page after each load: records toasts and clicks, for assertions only. */
function instrument() {
  if (window.__zz) return;
  const zz = (window.__zz = { toasts: [], clicks: [], errors: [] });
  const notify = ui.notifications.notify.bind(ui.notifications);
  ui.notifications.notify = (message, type = "info", options) => {
    zz.toasts.push({ type, message: String(message?.message ?? message), at: performance.timeOrigin + performance.now() });
    return notify(message, type, options);
  };
  document.addEventListener("click", ev => {
    const t = ev.target;
    zz.clicks.push({
      at: performance.timeOrigin + performance.now(),
      uuid: t.closest?.("[data-uuid]")?.dataset.uuid ?? null,
      action: t.closest?.("[data-action]")?.dataset.action ?? null,
      mode: t.closest?.("[data-mode]")?.dataset.mode ?? null,
    });
  }, true);
  window.addEventListener("error", ev => zz.errors.push(String(ev.message)));
  window.addEventListener("unhandledrejection", ev => zz.errors.push(String(ev.reason?.message ?? ev.reason)));
}

export class Client {
  constructor(browser, userId, label) {
    Object.assign(this, { browser, userId, label, ctx: null, page: null, logs: [] });
  }

  get online() {
    return this.page !== null;
  }

  async open() {
    this.ctx = await this.browser.createBrowserContext();
    this.page = await this.ctx.newPage();
    await this.page.setViewport({ width: 1600, height: 1000 });
    this.page.on("console", m => { if (m.type() === "error") this.logs.push(`console: ${m.text()}`.slice(0, 400)); });
    this.page.on("pageerror", e => this.logs.push(`pageerror: ${e.message}`.slice(0, 400)));
    await this.page.goto(`${BASE}/join`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    const joined = await this.page.evaluate(async userId => {
      const res = await fetch("/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "join", userId, password: "" }) });
      try { localStorage.setItem("core.noCanvas", "false"); } catch {}
      return { ok: res.ok, status: res.status, body: (await res.text()).slice(0, 200) };
    }, this.userId);
    if (!joined.ok) throw new Error(`${this.label}: join failed ${joined.status} ${joined.body}`);
    await this.page.goto(`${BASE}/game`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await this.ready();
    return this;
  }

  /** After a load or a reload: wait for the world, instrument, close whatever popped up. */
  async ready() {
    await this.page.waitForFunction("globalThis.game?.ready === true", { timeout: 120_000, polling: 500 });
    await this.page.evaluate(instrument);
    await sleep(500);
  }

  async close() {
    const ctx = this.ctx;
    this.ctx = this.page = null;
    if (ctx) await ctx.close().catch(() => {});
  }

  /** `code` is the body of an async function on the page; `args` arrives as `A`. */
  ev(code, args = null) {
    return this.page.evaluate((body, a) => new (Object.getPrototypeOf(async function () {}).constructor)("A", body)(a), code, args);
  }

  async screenshot(file) {
    if (!this.page) return null;
    await this.page.screenshot({ path: file }).catch(() => {});
    return file;
  }

  /**
   * A real click on the element `finder(arg)` returns (a function run in the page). Waits for it, scrolls it into view, checks that
   * nothing covers it (toasts are cleared and it is tried again), then moves the mouse there and presses.
   */
  async hover(finder, arg, what, { timeout = 8000 } = {}) {
    return waitFor(async () => {
      const handle = await this.page.evaluateHandle(finder, arg);
      const el = handle.asElement();
      if (!el) { await handle.dispose(); return null; }
      const spot = await el.evaluate(async node => {
        if (node.disabled) return { covered: "disabled" };
        node.scrollIntoView({ block: "nearest", inline: "nearest" });
        // a menu or window still sliding open: a spot measured now is somebody else's by the time of the press
        let r = node.getBoundingClientRect();
        await new Promise(done => setTimeout(done, 60));
        const was = r;
        r = node.getBoundingClientRect();
        const opening = document.getAnimations().some(a => a.playState === "running" && Number.isFinite(a.effect?.getComputedTiming().endTime) && a.effect.target?.contains?.(node));
        if (opening) return { covered: "still moving" };
        if (Math.abs(r.x - was.x) + Math.abs(r.y - was.y) + Math.abs(r.width - was.width) + Math.abs(r.height - was.height) > 1) return { covered: "still moving" };
        if (!r.width || !r.height) return { covered: "not visible" };
        const x = r.x + r.width / 2, y = r.y + r.height / 2;
        const top = document.elementFromPoint(x, y);
        if (top && (top === node || node.contains(top))) return { x, y };
        if (top?.closest("#notifications")) ui.notifications.clear();
        return { covered: `${top?.tagName} ${top?.className}` };
      });
      await el.dispose();
      if (spot.covered) throw new Error(`${what} is ${spot.covered}`);
      await this.page.mouse.move(spot.x, spot.y);
      return spot;
    }, `${this.label}: ${what}`, { timeout });
  }

  async click(finder, arg, what, { button = "left", timeout } = {}) {
    let spot = await this.hover(finder, arg, what, { timeout });
    // look again right before the press: a busy page may lay a menu out late, and the neighbour's entry would get the click
    for (let i = 0; i < 5; i++) {
      await sleep(40);
      const again = await this.hover(finder, arg, what, { timeout });
      const still = Math.abs(again.x - spot.x) + Math.abs(again.y - spot.y) < 2;
      spot = again;
      if (still) break;
    }
    await this.page.mouse.down({ button });
    await this.page.mouse.up({ button });
    return spot;
  }

  /** A real drag from one element to another (Chrome turns the mouse into dragstart, dragover and drop by itself). */
  async drag(from, fromArg, to, toArg, what) {
    const end = await this.hover(to, toArg, `${what}: where it goes`);
    const start = await this.hover(from, fromArg, `${what}: what is dragged`);
    await this.page.mouse.down();
    await this.page.mouse.move(start.x + 8, start.y - 8, { steps: 3 });
    await this.page.mouse.move(end.x, end.y, { steps: 12 });
    // the first move onto the target is its dragenter; Chrome drops only where a dragover was answered, so move there like a hand does
    for (const d of [2, -2, 1, 0]) {
      await sleep(60);
      await this.page.mouse.move(end.x + d, end.y);
    }
    await sleep(60);
    await this.page.mouse.up();
  }

  /** A double click as a hand makes it: two presses on the same spot, `gap` ms apart, whatever the first one brought up meanwhile. */
  async doubleClick(finder, arg, what, { gap = 120 } = {}) {
    await this.hover(finder, arg, what);
    for (const clickCount of [1, 2]) {
      await this.page.mouse.down({ clickCount });
      await this.page.mouse.up({ clickCount });
      if (clickCount === 1) await sleep(gap);
    }
  }

  /** The press half of a click already hovered: for two pages pressing at the same instant. */
  async press() {
    await this.page.mouse.down();
    await this.page.mouse.up();
  }

  async type(finder, arg, what, text) {
    await this.click(finder, arg, what);
    await this.page.keyboard.down("Control");
    await this.page.keyboard.press("KeyA");
    await this.page.keyboard.up("Control");
    await this.page.keyboard.type(String(text));
  }

  async key(code, modifier = null, { hold = 0 } = {}) {
    if (modifier) await this.page.keyboard.down(modifier);
    await this.page.keyboard.press(code, { delay: hold });
    if (modifier) await this.page.keyboard.up(modifier);
  }

  toasts() {
    return this.ev("return window.__zz.toasts.map(t => t.message)");
  }

  waitToast(re, what = String(re), opts) {
    return waitFor(async () => (await this.toasts()).find(t => re.test(t)), `${this.label} toast ${what}`, opts);
  }

  clearMarks() {
    return this.ev("window.__zz.toasts = []; window.__zz.clicks = []; ui.notifications.clear(); return true");
  }

  /** This client's own interface theme ("dark" or "light"); a client setting, gone with the browser context. */
  theme(name) {
    return this.ev(`await game.settings.set("core", "uiConfig", { ...game.settings.get("core", "uiConfig"), colorScheme: { applications: A, interface: A } }); return true`, name);
  }

  /**
   * How readable text is: the WCAG contrast of its colour against the first solid background colour behind it. Null when there is none before
   * a background picture (then a picture has to be looked at).
   */
  contrast(selector) {
    return this.ev(`
      const el = document.querySelector(A);
      if (!el) return null;
      const g = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const rgba = c => { g.clearRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data]; };
      const light = ([r, g, b]) => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      for (let n = el; n; n = n.parentElement) {
        const s = getComputedStyle(n), back = rgba(s.backgroundColor);
        if (back[3] > 200) { const [a, b] = [light(rgba(getComputedStyle(el).color)), light(back)].sort((x, y) => y - x); return Math.round(100 * (a + 0.05) / (b + 0.05)) / 100; }
        if (s.backgroundImage !== "none") return null;
      }
      return null;`, selector);
  }

  /** Close every window this client has open (housekeeping between cases, not a player action). */
  closeWindows() {
    return this.ev(`
      const apps = [...foundry.applications.instances.values()].filter(a => a.id === "pentaryn-stash-window" || a.id === "pentaryn-stash-card" || a.document || a.classList?.contains("dialog") || a.id?.startsWith("dialog") || a.id === "menu");
      for (const a of apps) await a.close({ animate: false }).catch(() => {});
      for (const w of Object.values(ui.windows ?? {})) await w.close().catch(() => {});
      document.querySelector("#context-menu")?.remove();
      return true;`);
  }

  /** This page believes that no GM is connected (or sees them again). The server is not touched. */
  noGM(on = true) {
    return this.ev(`
      // core sets \`active\` again with every sign of life of that user, so here it is one that cannot be set
      if (A) { window.zzGMs = game.users.filter(u => u.isGM && u.active); for (const u of window.zzGMs) Object.defineProperty(u, "active", { configurable: true, enumerable: true, get: () => false, set() {} }); }
      else for (const u of window.zzGMs ?? []) Object.defineProperty(u, "active", { configurable: true, enumerable: true, writable: true, value: true });
      Hooks.callAll("pentaryn-stash.changed", { kinds: ["party"] });
      return true;`, on);
  }

  view(sceneId) {
    return this.ev(`const s = game.scenes.get(A); if (canvas.scene?.id !== A) await s.view(); return canvas.scene?.id`, sceneId);
  }

  /* the stash window, a player's or the GM's */

  stash() {
    return this.page.evaluate(readWindow);
  }

  async openStash() {
    if (!(await this.stash()).open) await this.key("KeyS", "Alt");
    await waitFor(async () => (await this.stash()).open, `${this.label}: the stash window`);
    // a corner, so that the canvas stays clickable beside it (window placement, not a player's action)
    await this.ev(`foundry.applications.instances.get("pentaryn-stash-window")?.setPosition({ left: 960, top: 40, height: 760 }); return true`);
    return this.stash();
  }

  async closeStash() {
    if ((await this.stash()).open) await this.key("KeyS", "Alt");
    await waitFor(async () => !(await this.stash()).open, `${this.label}: the stash window to close`);
  }

  /** Wait until the window satisfies `pred(state)`; returns the state. */
  waitStash(pred, what, opts) {
    return waitFor(async () => { const s = await this.stash(); return pred(s) ? s : null; }, `${this.label}: ${what}`, opts);
  }
}

/* ── a player ─────────────────────────────────────────────────────────── */

/** Everything the stash window shows. */
function readWindow() {
  const root = document.querySelector("#pentaryn-stash-window");
  if (!root) return { open: false, rows: [], inner: [], members: [], history: [] };
  const text = el => el?.textContent.replace(/\s+/g, " ").trim() ?? "";
  const readRow = r => {
    const name = r.querySelector(".pst-name");
    const button = r.querySelector("button.pst-take");
    return {
      uuid: r.dataset.uuid,
      name: name.childNodes[0].textContent.trim(),
      code: text(r.querySelector(".pst-code")),
      qty: Number(/\d+/.exec(text(r.querySelector(".pst-qty")))?.[0] ?? 1),
      reason: text(r.querySelector(".pst-reason")),
      out: r.classList.contains("pst-out"),
      blocked: r.classList.contains("pst-blocked"),
      mine: r.classList.contains("pst-mine"),
      isNew: !!r.querySelector(".pst-new"),
      eye: r.querySelector(".pst-eye")?.getAttribute("aria-label") ?? null,
      take: button ? (button.disabled ? "off" : "ok") : null,
      tip: button?.dataset.tooltipText ?? "",
      sub: text(r.querySelector(".pst-sub")),
      carrier: r.querySelector("img.pst-carrier")?.alt ?? null,
      section: r.closest(".pst-section")?.dataset.section ?? null,
      top: Math.round(r.getBoundingClientRect().top),
    };
  };
  return {
    open: true,
    message: text(root.querySelector(".pst-message")),
    status: text(root.querySelector(".pst-status")),
    tell: text(root.querySelector(".pst-tell-text")),
    overs: text(root.querySelector(".pst-overs")),
    rows: [...root.querySelectorAll(".pst-list .pst-item > .pst-row")].map(readRow),
    inner: [...root.querySelectorAll(".pst-list .pst-inner")].map(readRow),
    members: [...root.querySelectorAll(".pst-strip .pst-member:not(.pst-party)")].map(m => ({ name: text(m.querySelector(".pst-who")), out: m.classList.contains("pst-out") })),
    history: [...root.querySelectorAll(".pst-history li > span")].map(text),
    onHistory: !!root.querySelector(".pst-history"),
    text: root.innerText + " " + [...root.querySelectorAll("[data-tooltip-text],[aria-label],[alt],[title]")]
      .map(e => [e.dataset.tooltipText, e.getAttribute("aria-label"), e.getAttribute("alt"), e.getAttribute("title")].filter(Boolean).join(" ")).join(" "),
  };
}

export class Player extends Client {
  constructor(browser, key) {
    super(browser, LAYOUT.users[key].id, LAYOUT.users[key].name);
    this.k = key;
    this.def = LAYOUT.users[key];
  }

  /* the window */

  async openStashFromToolbar() {
    await this.click(() => document.querySelector('#scene-controls button[data-control="tokens"]'), null, "the token controls").catch(() => {});
    await this.click(() => document.querySelector('#scene-controls [data-tool="pentarynStash"]'), null, "the stash button on the toolbar");
    await waitFor(async () => (await this.stash()).open, `${this.label}: the stash window`);
  }

  takeFinder() {
    return ({ name, carrier }) => {
      const rows = [...document.querySelectorAll("#pentaryn-stash-window .pst-row, #pentaryn-stash-window .pst-inner")];
      const row = rows.find(r => r.querySelector(".pst-name")?.childNodes[0].textContent.trim() === name && (!carrier || (r.querySelector("img.pst-carrier")?.alt ?? carrier) === carrier));
      return row?.querySelector("button.pst-take") ?? null;
    };
  }

  /** "I'll carry it" on a row; `quantity` answers the how-many question of a stack. */
  async take(name, { carrier, quantity } = {}) {
    await this.click(this.takeFinder(), { name, carrier }, `"I'll carry it" on ${name}`);
    if (quantity !== undefined) await this.answerQuantity(quantity);
  }

  async quantityDialog(quantity) {
    await this.type(() => document.querySelector('.pst-ask input[name="n"]'), null, "the quantity box", quantity);
  }

  okButton() {
    return () => document.querySelector('.pst-ask button[data-action="ok"]');
  }

  async answerQuantity(quantity) {
    await this.quantityDialog(quantity);
    await this.click(this.okButton(), null, "OK");
  }

  async tellThem() {
    await this.click(() => document.querySelector('#pentaryn-stash-window button[data-action="tell"]'), null, "Tell them");
    await this.click(() => document.querySelector('.pst-ask button[data-action="yes"]'), null, "Yes");
  }

  /** Open the History tab, read its lines, go back to the Stash tab. */
  async historyTab() {
    await this.openStash();
    await this.click(() => document.querySelector('#pentaryn-stash-window .pst-tab[data-tab="history"]'), null, "the History tab");
    await this.waitStash(x => x.onHistory, "the History tab to show");
    await sleep(200);
    const lines = (await this.stash()).history;
    await this.click(() => document.querySelector('#pentaryn-stash-window .pst-tab[data-tab="stash"]'), null, "the Stash tab");
    await this.waitStash(x => !x.onHistory, "the Stash tab to show");
    return lines;
  }

  async expand(name) {
    await this.click(n => [...document.querySelectorAll("#pentaryn-stash-window .pst-row")].find(r => r.querySelector(".pst-name").childNodes[0].textContent.trim() === n)?.querySelector('[data-action="expand"]'), name, `open ${name}`);
  }

  async openCard(name) {
    await this.click(n => [...document.querySelectorAll("#pentaryn-stash-window .pst-row, #pentaryn-stash-window .pst-inner")].find(r => r.querySelector(".pst-name").childNodes[0].textContent.trim() === n)?.querySelector("button.pst-text"), name, `read about ${name}`);
    await waitFor(() => this.ev(`return !!document.querySelector("#pentaryn-stash-card .pst-card-name")`), `${this.label}: the description card`);
    return this.ev(`return document.querySelector("#pentaryn-stash-card").innerText`);
  }

  /** The visible chat lines of the stash, as this client shows them (the DOM when the log holds them, else its own visible documents). */
  chat() {
    return this.ev(`
      const mine = game.messages.filter(m => m.visible && (m.content ?? "").includes("ZZ Stash"));
      return mine.map(m => { const el = document.querySelector('[data-message-id="' + m.id + '"] .message-content'); const d = document.createElement("div"); d.innerHTML = m.content; return (el?.innerText ?? d.textContent).replace(/\\s+/g, " ").trim(); });`);
  }

  /** Everything readable on this screen: page text plus tooltips. For "a name is printed nowhere". */
  screenText() {
    return this.ev(`
      const attrs = [...document.querySelectorAll("[data-tooltip-text],[data-tooltip],[aria-label],[alt],[title]")]
        .map(e => [e.dataset.tooltipText, e.dataset.tooltip, e.getAttribute("aria-label"), e.getAttribute("alt"), e.getAttribute("title")].filter(Boolean).join(" "));
      const chat = game.messages.filter(m => m.visible).map(m => m.content);
      return [document.body.innerText, ...attrs, ...chat].join(" ");`);
  }

  /* the character sheet */

  async openSheet() {
    const id = this.def.hero;
    const open = () => this.ev(`return game.actors.get(A).sheet.rendered`, id);
    if (!(await open())) await this.key("KeyC");
    await waitFor(open, `${this.label}: the character sheet`);
    await sleep(300);
    await this.click(a => game.actors.get(a).sheet.element.querySelector('[data-action="tab"][data-tab="inventory"]'), id, "the Inventory tab");
    await sleep(200);
    await this.ev(`game.actors.get(A).sheet.setPosition({ left: 100, top: 20, height: 900 }); return true`, id);
  }

  async closeSheet() {
    await this.ev(`await game.actors.get(A).sheet.close({ animate: false }); return true`, this.def.hero);
  }

  itemId(name) {
    return this.ev(`return game.actors.get(A.actor).items.find(i => i._source.name === A.name)?.id ?? null`, { actor: this.def.hero, name });
  }

  /** The stash icon on an inventory row of the open sheet. */
  async rowIcon(name) {
    const id = await this.itemId(name);
    // a bag is a picture above the rows, not a row
    await this.click(a => game.actors.get(a.actor).sheet.element.querySelector(`[data-tab="inventory"] :is(li.item, .containers .container)[data-item-id="${a.id}"] .pst-share`), { actor: this.def.hero, id }, `the stash icon of ${name}`);
  }

  iconState(name) {
    return this.ev(`
      const a = game.actors.get(A.actor), item = a.items.find(i => i._source.name === A.name);
      const b = a.sheet.element.querySelector('li.item[data-item-id="' + item.id + '"] .pst-share');
      return b ? { on: b.classList.contains("pst-on"), locked: b.classList.contains("pst-locked"), tip: b.dataset.tooltipText } : null;`, { actor: this.def.hero, name });
  }

  /** Right-click (or the three dots) on a row of an open sheet (`bag`: the container sheet's), returning the menu's entries. */
  async itemMenu(name, { dots = false, bag = null } = {}) {
    const id = await this.itemId(name);
    const arg = { actor: this.def.hero, id, bag: bag ? await this.itemId(bag) : null, dots };
    await this.click(a => {
      const actor = game.actors.get(a.actor);
      const sheet = a.bag ? actor.items.get(a.bag).sheet : actor.sheet;
      const row = sheet.element.querySelector(`li.item[data-item-id="${a.id}"]`);
      return a.dots ? row?.querySelector("[data-context-menu]") : row?.querySelector(".item-row .item-detail:not(.item-controls), .item-row");
    }, arg, `the row of ${name}`, { button: dots ? "left" : "right" });
    await waitFor(() => this.ev(`return document.querySelectorAll(".context-item").length > 0`), `${this.label}: the menu of ${name}`);
    return this.ev(`return [...document.querySelectorAll(".context-item")].map(e => e.textContent.trim())`);
  }

  async menuClick(label) {
    await this.click(l => [...document.querySelectorAll(".context-item")].find(e => e.textContent.trim() === l), label, `menu entry "${label}"`);
  }

  /** Open a container's own sheet from the inventory tab. */
  async openBag(name) {
    const id = await this.itemId(name);
    await this.click(a => game.actors.get(a.actor).sheet.element.querySelector(`li.container[data-item-id="${a.id}"] [data-action="showDocument"]`), { actor: this.def.hero, id }, `the bag ${name}`);
    await waitFor(() => this.ev(`return game.actors.get(A.actor).items.get(A.id).sheet.rendered`, { actor: this.def.hero, id }), `${this.label}: the bag's sheet`);
    await sleep(300);
    await this.ev(`game.actors.get(A.actor).items.get(A.id).sheet.setPosition({ left: 760, top: 40 }); return true`, { actor: this.def.hero, id });
  }

  async equip(name) {
    const id = await this.itemId(name);
    await this.click(a => game.actors.get(a.actor).sheet.element.querySelector(`li.item[data-item-id="${a.id}"] button[data-action="equip"]`), { actor: this.def.hero, id }, `equip ${name}`);
  }

  /* the canvas */

  /** Pan so that the world point sits left of centre, then check that nothing but the canvas is there. */
  async canvasPoint(x, y) {
    const p = await this.ev(`
      const scale = 0.8;
      await canvas.animatePan({ x: A.x + (window.innerWidth / 2 - 420) / scale, y: A.y + (window.innerHeight / 2 - 520) / scale, scale, duration: 0 });
      await new Promise(r => setTimeout(r, 250));
      const c = canvas.clientCoordinatesFromCanvas({ x: A.x, y: A.y });
      const top = document.elementFromPoint(c.x, c.y);
      if (top?.closest("#notifications")) ui.notifications.clear();
      return { x: c.x, y: c.y, top: top?.id };`, { x, y });
    if (p.top !== "board") await this.ev("ui.notifications.clear(); return true");
    return p;
  }

  async canvasClick(x, y, { times = 1 } = {}) {
    const p = await this.canvasPoint(x, y);
    await this.page.mouse.move(p.x - 30, p.y - 30);
    await this.page.mouse.move(p.x, p.y, { steps: 3 });
    await sleep(120);
    for (let i = 0; i < times; i++) {
      await this.page.mouse.down();
      await this.page.mouse.up();
      if (i < times - 1) await sleep(90);
    }
  }

  tokenDoc(key = this.k, sceneId = CELLAR) {
    return this.ev(`const t = game.scenes.get(A.scene).tokens.find(t => t.actorId === A.actor); return t ? { id: t.id, x: t._source.x, y: t._source.y } : null`, { scene: sceneId, actor: LAYOUT.users[key].hero });
  }

  async selectOwnToken() {
    const t = await this.tokenDoc();
    await this.canvasClick(t.x + G / 2, t.y + G / 2);
    await waitFor(() => this.ev(`return canvas.tokens.controlled.some(t => t.document.actorId === A)`, this.def.hero), `${this.label}: the token selected`);
  }

  /** Walk the own token with core 14's move keys, WASD (the arrows pan the map); `steps` like ["right", "right"]. Each step is awaited on the document. */
  async walk(steps) {
    await this.selectOwnToken();
    const ways = { right: ["KeyD", G, 0], left: ["KeyA", -G, 0], up: ["KeyW", 0, -G], down: ["KeyS", 0, G] };
    for (const step of steps) {
      const [code, dx, dy] = ways[step];
      const from = await this.tokenDoc();
      // core reads the keys that are down 50 ms after the press (ClientKeybindings #handleMovement): a finger holds them longer (and a busy page reads them late)
      await this.key(code, null, { hold: 300 });
      await waitFor(async () => { const t = await this.tokenDoc(); return t.x === from.x + dx && t.y === from.y + dy; }, `${this.label}: the token to step ${step}`);
      await sleep(350);
    }
  }

  /** Click a door's control on the canvas (opens or shuts it). */
  async clickDoor(name, wantOpen) {
    const state = () => this.ev(`const w = game.scenes.get(A.scene).walls.find(w => w.flags.world?.zzDoor === A.name); return { ds: w.ds, x: (w.c[0] + w.c[2]) / 2, y: (w.c[1] + w.c[3]) / 2 }`, { scene: CELLAR, name });
    const d = await state();
    if ((d.ds === 1) === wantOpen) return false;
    await this.canvasClick(d.x, d.y);
    await waitFor(async () => ((await state()).ds === 1) === wantOpen, `${this.label}: door ${name} to ${wantOpen ? "open" : "shut"}`);
    return true;
  }

  /** Double-click a pile's token: Item Piles opens the loot window. */
  async openPile(pile) {
    const t = await this.ev(`const t = game.scenes.get(A.scene).tokens.get(A.id); return t ? { x: t.x, y: t.y } : null`, { scene: CELLAR, id: pile.tokenId });
    if (!t) throw new Error(`${this.label}: the pile's token is gone`);
    await this.canvasClick(t.x + G / 2, t.y + G / 2, { times: 2 });
    await waitFor(() => this.ev(`return !!document.querySelector(".pd-loot-stash:not([hidden]) button[data-mode]")`), `${this.label}: the loot window with the stash's buttons`);
    await sleep(500);
  }

  lootFinder() {
    return mode => document.querySelector(`.pd-loot-stash button[data-mode="${mode}"]`);
  }

  async loot(mode) {
    await this.click(this.lootFinder(), mode, `the loot button ${mode}`);
  }

  lootButtons() {
    return this.ev(`return Object.fromEntries([...document.querySelectorAll(".pd-loot-stash button[data-mode]")].map(b => [b.dataset.mode, { off: b.disabled, tip: b.dataset.tooltip ?? "", label: b.textContent.trim() }]))`);
  }

  lootRows() {
    return this.ev(`return [...document.querySelectorAll(".item-piles-item-row[data-pd-item-uuid]")].filter(r => r.getBoundingClientRect().height > 0).map(r => r.innerText.replace(/\\s+/g, " ").trim())`);
  }

  async closeLoot() {
    await this.ev(`for (const w of Object.values(ui.windows ?? {})) await w.close().catch(() => {}); return true`);
  }

  /** Scene navigation: a click on another map's tab. */
  async clickScene(sceneId) {
    const finder = id => document.querySelector(`#scene-navigation li.scene[data-scene-id="${id}"], #scene-navigation [data-action="viewScene"][data-scene-id="${id}"]`);
    const shown = () => this.ev(`
      const r = document.querySelector('#scene-navigation li.scene[data-scene-id="' + A + '"]')?.getBoundingClientRect();
      return !!r?.height && !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('[data-scene-id="' + A + '"]')`, sceneId);
    if (!(await shown())) await this.click(() => document.querySelector("#scene-navigation-expand"), null, "expand the scene list");
    await this.click(finder, sceneId, "the other map's tab");
    await waitFor(() => this.ev(`return canvas.ready && canvas.scene?.id === A`, sceneId), `${this.label}: the other map`, { timeout: 20_000 });
  }

  /** Esc → Log Out, as a player leaves; then the context is closed. */
  async logOut() {
    await this.closeWindows();
    await this.ev("canvas.tokens?.releaseAll(); return true");
    for (let i = 0; i < 3 && !(await this.ev(`return !!document.querySelector('[data-menu-item="logout"]')`)); i++) {
      await this.key("Escape");
      await sleep(400);
    }
    await this.click(() => document.querySelector('[data-menu-item="logout"]'), null, "Log Out");
    await sleep(1500);
    await this.close();
  }
}

/* ── the suite's GM page: preparation and the documents ─────────────────── */

export class Gm extends Client {
  constructor(browser, def = LAYOUT.gm) {
    super(browser, def.id, def.name);
  }

  run(body, params = null) {
    return this.page.evaluate((src, p) => {
      globalThis.ZZSTASH = p ?? {};
      return new (Object.getPrototypeOf(async function () {}).constructor)(src)();
    }, BODIES[body], params);
  }

  history() {
    return this.ev(`return (game.settings.get("pentaryn-stash", "history") ?? []).filter(e => JSON.stringify(e).includes("zzStash"))`);
  }

  intents() {
    return this.ev(`return game.users.filter(u => u.isGM).flatMap(u => Object.values(u.getFlag("pentaryn-stash", "intents") ?? {}).filter(r => JSON.stringify(r).includes("zzStash")).map(r => ({ id: r.id, kind: r.kind, state: r.state })))`);
  }
}

/**
 * Every hero's things and coins, and every suite pile, as documents. Read on the GM page, or on a player's page while the GM page
 * is closed (every client holds the actor data).
 */
export function docsOn(client) {
  return client.ev(`
    const L = game.scenes.get(A).flags.world.zzStash;
    const keyOf = Object.fromEntries(Object.entries(L.users).map(([k, u]) => [u.hero, k]));
    const money = c => Object.fromEntries(Object.entries(c ?? {}).filter(([, n]) => n > 0));
    const items = actor => [...actor.items].filter(i => ["weapon", "equipment", "consumable", "tool", "loot", "container"].includes(i.type)).map(i => {
      const f = i.flags["pentaryn-stash"] ?? {}, src = i._source;
      return { id: i.id, name: src.name, shown: src.system.identified === false ? src.system.unidentified?.name : src.name,
        q: src.system.quantity, container: src.system.container ? actor.items.get(src.system.container)?._source.name ?? "?" : null,
        shared: f.shared === true, knownBy: Object.keys(f.knownBy ?? {}).map(id => keyOf[id] ?? id).sort(), since: f.since ?? null,
        equipped: src.system.equipped === true, attuned: src.system.attuned === true, coins: money(src.system.currency) };
    });
    const heroes = Object.fromEntries(Object.entries(L.users).map(([k, u]) => {
      const a = game.actors.get(u.hero);
      return [k, { items: items(a), coins: money(a._source.system.currency), carried: a.system.attributes.encumbrance?.value ?? null, limit: a.system.attributes.encumbrance?.max ?? null }];
    }));
    const piles = {};
    // by the pile's own actor name: Item Piles may rename or repaint the token
    for (const t of game.scenes.get(A).tokens) {
      const base = game.actors.get(t.actorId)?.name ?? "";
      if (base.startsWith("ZZ Stash Pile ") && t.actor) piles[base.slice(14)] = { items: items(t.actor), coins: money(t.actor.system.currency) };
    }
    return { heroes, piles };`, CELLAR);
}

/** How many units of each shown name lie anywhere: on heroes and in piles. */
export function census(docs) {
  const out = {};
  for (const holder of [...Object.values(docs.heroes), ...Object.values(docs.piles)]) {
    for (const i of holder.items) out[i.name] = (out[i.name] ?? 0) + i.q;
  }
  return out;
}

export const coinsAll = docs => [...Object.values(docs.heroes), ...Object.values(docs.piles)]
  .reduce((sum, h) => { for (const [d, n] of Object.entries(h.coins)) sum[d] = (sum[d] ?? 0) + n; for (const i of h.items) for (const [d, n] of Object.entries(i.coins)) sum[d] = (sum[d] ?? 0) + n; return sum; }, {});

export const has = (docs, k, name) => docs.heroes[k].items.filter(i => i.name === name);
export const qty = (docs, k, name) => has(docs, k, name).reduce((n, i) => n + i.q, 0);
