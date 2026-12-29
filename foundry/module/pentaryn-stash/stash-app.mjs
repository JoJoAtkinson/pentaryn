/**
 * Pentaryn Stash — UI: the stash window (plan 2.4). ApplicationV2 + Handlebars.
 *
 * It draws `api.view()` (and `api.history()`) through core/panel.mjs and sends every change through
 * the API's writes; it decides nothing itself. Three parts: `load` (load strip and the lines under
 * it), `tools` (tabs, search, switch) and `list`. Whatever changed, in the stash or by the reader's own
 * search, tab, switch or bag, goes through refresh(): it re-renders `load` and `list` only, so the
 * search box keeps its focus, its caret and its text; one that shows nothing new redraws nothing, so a
 * press in progress keeps its button. Every line under the strip and every row has a
 * fixed height, so nothing moves when reach changes.
 *
 * To sell and Market show `api.market()` through market-pane.mjs in the same three parts: the money stands where the
 * load strip is, and `list` has a template of its own. Whatever is dragged is one row of this window (`dragging`) or an
 * item from a sheet; #landing says where it would go.
 *
 * The api, the log, the questions, the market's panes and the description card come in through configureStashApp(): a
 * ui file imports neither the API glue nor another ui file.
 */

import { MODULE, coinText, historyModel, listModel, listNames, loadModel, stripOrder, tellText } from "./stash-core.mjs";
import { actorName, heldCoins, noGM } from "./card-adapter.mjs";
import { groupTitles, reachText, refusalText } from "./text-adapter.mjs";
import { flagPath, readFlag } from "./lib/flags.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** The drag type of a row: our own, so the canvas and other sheets ignore a dropped stash row. */
export const DRAG_TYPE = "text/x-pentaryn-stash";

/** The tabs, in their order. */
export const TABS = Object.freeze(["stash", "sell", "market", "history"]);

/** What `list` is drawn with on To sell and Market. */
export const MARKET_TEMPLATE = `modules/${MODULE}/templates/market.hbs`;

/** How long the search box waits for the next letter. */
export const SEARCH_MS = 80;

const deps = {
  api: () => null,
  log: { notify: () => {}, warn: () => {} },
  ask: {},
  market: {},
  card: { show: () => {}, sync: () => {}, closeCard: () => {} },
};

/** Called by the window feature at install (and by a test). */
export function configureStashApp(given) {
  Object.assign(deps, given);
}

/** When a History line happened: "Dec 20, 6:00 PM". */
const WHEN = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const t = text => (text ? _loc(text.key, text.data) : null);
const L = () => ({
  search: _loc("PENTARYN_STASH.Window.Search"),
  sort: _loc("PENTARYN_STASH.Window.Sort"), byKind: _loc("PENTARYN_STASH.Window.ByKind"), byCarrier: _loc("PENTARYN_STASH.Window.ByCarrier"), take: _loc("PENTARYN_STASH.Window.Take"),
  tell: _loc("PENTARYN_STASH.Window.Tell"), isNew: _loc("PENTARYN_STASH.Window.New"), putIn: _loc("PENTARYN_STASH.Window.PutIn"),
  takeOut: _loc("PENTARYN_STASH.Window.TakeOut"), inside: _loc("PENTARYN_STASH.Window.Inside"), inUse: _loc("PENTARYN_STASH.Window.InUse"),
  party: _loc("PENTARYN_STASH.Window.PartyName"),
});
const tabTitles = () => ({ stash: _loc("PENTARYN_STASH.Window.Stash"), sell: _loc("PENTARYN_STASH.Window.ToSell"), market: _loc("PENTARYN_STASH.Window.Market"), history: _loc("PENTARYN_STASH.Window.History") });

/** A toast with a sentence that may hold names: always escaped. */
const toast = (level, message) => deps.log.notify(level, foundry.utils.escapeHTML(String(message)));

/** The uuid of an item dragged from a sheet, or null. */
function droppedItem(event) {
  try {
    const data = JSON.parse(event.dataTransfer.getData("text/plain"));
    return data.type === "Item" ? data.uuid : null;
  } catch {
    return null;
  }
}

export class StashApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "pentaryn-stash-window",
    classes: ["pentaryn-stash", "pst-window"],
    tag: "div",
    window: { title: "PENTARYN_STASH.Window.Title", icon: "pst-tug", resizable: true },
    position: { width: 620, height: 680 },
    actions: {
      pane: StashApp.#onPane,
      tell: StashApp.#onTell,
      take: StashApp.#onTake,
      expand: StashApp.#onExpand,
      card: StashApp.#onCard,
      purseIn: StashApp.#onPurseIn,
      purseOut: StashApp.#onPurseOut,
      putOwn: function () { return this.purse(null, "put"); },
      wishGold: function () { return this.wishGold(); },
      changeGold: function (_event, target) { return this.changeGold(StashApp.#wishId(target)); },
      more: function (_event, target) { return this.amount(StashApp.#wishId(target), 1); },
      less: function (_event, target) { return this.amount(StashApp.#wishId(target), -1); },
      add: function (_event, target) { return this.wish(StashApp.#wishId(target), { list: "buy" }); },
      takeOff: function (_event, target) { return this.wish(StashApp.#wishId(target), { list: "wish" }); },
      keep: function (_event, target) { return this.sell(target.closest("[data-sell]").dataset.sell, { on: false }); },
      buy: function () { return this.buy(); },
      undo: function () { return this.undo(); },
      prices: function () { return this.prices(); },
    },
  };

  static PARTS = {
    load: { template: `modules/${MODULE}/templates/load.hbs` },
    tools: { template: `modules/${MODULE}/templates/tools.hbs` },
    list: { template: `modules/${MODULE}/templates/list.hbs`, scrollable: [""] },
  };

  /** Whose eyes: an actor uuid, or null for the reader's own (a GM without one sees everything). */
  actor = null;
  tab = "stash";
  query = "";
  by = "kind";
  /** uuids of the bags that are open. */
  open = new Set();
  /** uuids with a write on its way: their buttons do not press twice, not even in a window closed and opened again. */
  busy = new Set();
  /** Questions that are open, by what they are about → what brings them to the front (null until drawn). */
  asking = new Map();
  /** Who stands where in the load strip, from the moment the window opened (core/panel.mjs stripOrder). */
  order = null;
  /** A GM asked for every pinned character, until the window closes. */
  everyone = false;
  /** The row a GM has in hand, or null: nothing is redrawn until it is let go. */
  dragging = null;
  /** The last `view()`; null when it could not be read. */
  view = null;
  /** The last `market()`; null until To sell or Market is open, or when it could not be read. */
  market = null;
  /** The element that shows where a drop would land, or null. */
  #marked = null;
  /** uuid → { row, inner }: every row and every thing in a bag of the last view, drawn or not. */
  index = new Map();
  #searchTimer = null;
  /** What `load` and `list` show now, as text: they are always drawn together. */
  #drawn = null;
  /** `{ context, text }` a refresh has just built, for its own render; void as soon as anything is read again. */
  #built = null;

  constructor(options) {
    super(options);
    const saved = readFlag(game.user, MODULE, "layout")?.by;
    if (saved === "carrier" || saved === "kind") this.by = saved;
  }

  /* ── reading ─────────────────────────────────────────────────────────── */

  /** Whose stash to ask for. While a question is open a GM's window stays with the party it has. */
  #asked() {
    if (this.actor) return { actor: this.actor };
    if (this.everyone) return { everyone: true };
    if (this.asking.size && game.user.isGM && this.view?.viewer === null) return this.#shown();
    return {};
  }

  /** The very same party the last view was about. */
  #shown() {
    if (this.actor) return { actor: this.actor };
    return this.view?.party ? { party: this.view.party } : { everyone: true };
  }

  #read() {
    const opts = this.#asked();
    try {
      this.view = deps.api().view(opts);
      this.index = new Map(this.view.rows.flatMap(row => [[row.uuid, { row, inner: null }], ...row.contents.map(inner => [inner.uuid, { row, inner }])]));
      return null;
    } catch (err) {
      this.view = null;
      this.index = new Map();
      return this.#sorry("view", err);
    }
  }

  #readMarket() {
    try {
      this.market = deps.api().market(this.actor ? { actor: this.actor } : {});
      return null;
    } catch (err) {
      this.market = null;
      return this.#sorry("market", err);
    }
  }

  #sorry(what, err) {
    if (!err?.code) deps.log.warn(`window: ${what}`, err);
    return err?.code ? refusalText(err.code) : String(err?.message ?? err);
  }

  get #onMarket() {
    return this.tab === "sell" || this.tab === "market";
  }

  #history(view) {
    let events = [];
    try {
      events = deps.api().history(this.#shown());
    } catch (err) {
      deps.log.warn("window: history", err);
    }
    const carriers = new Map((view?.carriers ?? []).map(c => [c.id, c.name]));
    const someone = _loc("PENTARYN_STASH.History.Someone");
    // `from` is a root actor id, or a pile's own name; nobody did it: a GM
    const nameOf = ref => (ref ? carriers.get(ref) ?? actorName(ref) ?? (/^[A-Za-z0-9]{16}$/.test(ref) ? someone : ref) : _loc("PENTARYN_STASH.History.GM"));
    return historyModel(events, nameOf).map(line => {
      const items = line.items.join(", ") + (line.more ? ` ${_loc("PENTARYN_STASH.History.More", { n: line.more })}` : "");
      return { when: WHEN.format(line.at), text: _loc(line.key, { ...line.data, items }) };
    });
  }

  /** Everything the three templates draw. */
  buildContext() {
    this.#built = null;
    const error = this.#read();
    const view = this.view;
    // the market has its own say: it asks neither who is here nor who has a character
    const message = this.#onMarket ? this.#readMarket() : error ?? view?.message ?? null;
    const gm = game.user.isGM === true, titles = tabTitles();
    const context = { labels: L(), message, tab: this.tab, onHistory: this.tab === "history", query: this.query,
      byKind: this.by === "kind", byCarrier: this.by === "carrier", gm, tabsOnly: this.tab !== "stash",
      tabs: TABS.map(id => ({ id, title: titles[id], pressed: id === this.tab, dropSell: id === "sell" })) };
    if (this.#onMarket) return message ? context : this.#marketContext(context);
    if (!view || message) return { ...context, strip: null, sections: [], history: [], empty: null };

    this.order = stripOrder(view, this.order);
    const load = loadModel(view, this.order);
    const list = listModel(view, { query: this.query, by: this.by, open: this.open, busy: this.busy });
    const self = view.self ? reachText(view.self, view.carriers.find(c => c.id === view.viewer)?.name ?? "") : null;
    const tell = tellText(view);
    const member = m => ({ ...m, tip: [t(m.tip), m.inReach ? null : m.reachText].filter(Boolean).join(" · ") });
    return {
      ...context,
      strip: load && {
        near: load.near.map(member),
        far: load.far.map(member),
        party: { ...load.party, tip: t(load.party.tip) },
        overs: load.overs.map(t).join(" · "),
      },
      tell: t(tell),
      status: [noGM() ? refusalText("NO_GM") : null, self, view.inCombat ? refusalText("IN_COMBAT") : null].filter(Boolean).join(" "),
      sections: list.sections.map(s => ({
        ...s,
        load: t(s.load),
        rows: s.rows.map(row => this.#words(row)),
      })),
      empty: list.total === 0 ? _loc("PENTARYN_STASH.Window.Empty") : list.shown === 0 ? _loc("PENTARYN_STASH.Window.NoMatch") : null,
      history: this.tab === "history" ? this.#history(view) : [],
      noHistory: _loc("PENTARYN_STASH.History.Empty"),
    };
  }

  #marketContext(context) {
    const { marketPane, sellPane, gmLine, priceLabels } = deps.market;
    const pane = (this.tab === "sell" ? sellPane : marketPane)(this.market, { now: Date.now(), gm: context.gm, noGM: noGM(), busy: this.busy });
    const raise = this.tab === "market" ? gmLine(this.market) : null;
    return { ...context, ...pane, labels: { ...context.labels, ...pane.labels }, ownBusy: this.busy.has("own"), gmLine: raise, prices: raise && priceLabels().button };
  }

  /** The window's own sentences for one row, and for what is in it. */
  #words(row) {
    const thing = x => ({
      ...x,
      quantityText: x.stack ? _loc("PENTARYN_STASH.Window.Quantity", { quantity: x.quantity }) : "",
      takeTip: x.why ?? (x.over ? _loc("PENTARYN_STASH.Window.TakeOver", { over: x.over }) : ""),
      takeShown: x.take !== null,
      takeOff: x.take === "off" || x.busy,
    });
    return {
      ...thing(row),
      // a reason that names the carrier says it: the name twice would push the reason itself off the row
      sub: [_loc("PENTARYN_STASH.Window.Weight", { weight: row.weight }), row.reason?.includes(row.carrier.name) ? null : row.carrier.name, row.purse?.coins || null]
        .filter(Boolean).join(" · "),
      eyeText: t(row.eye),
      purseOff: row.purse && (row.purse.state === "off" || row.busy),
      contents: row.contents.map(c => ({ ...thing(c), sub: _loc("PENTARYN_STASH.Window.Weight", { weight: c.weight }) })),
    };
  }

  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    if (this.#onMarket) parts.list.template = MARKET_TEMPLATE;
    return parts;
  }

  async _prepareContext(options) {
    const built = options?.stashBuilt && options.stashBuilt === this.#built ? this.#built : null;
    this.#built = null;
    const context = built?.context ?? this.buildContext();
    this.#drawn = built?.text ?? JSON.stringify(context);
    return context;
  }

  /**
   * Something the stash shows may have changed: re-read, leaving the tools (and the search box) alone. When
   * it all reads as it is drawn, the rows stay the very same elements. (What a closed bag holds is in no
   * row, but may be on the card.)
   */
  refresh() {
    if (!this.rendered || this.dragging) return undefined;
    const context = this.buildContext(), text = JSON.stringify(context);
    if (text === this.#drawn) {
      deps.card.sync(uuid => this.cardInfo(uuid));
      return undefined;
    }
    this.#built = { context, text };
    return this.render({ parts: ["load", "list"], stashBuilt: this.#built });
  }

  /* ── listeners ───────────────────────────────────────────────────────── */

  _attachPartListeners(partId, element, options) {
    super._attachPartListeners?.(partId, element, options);
    if (partId !== "tools") return;
    element.querySelector('input[name="q"]')?.addEventListener("input", event => this.search(event.target.value));
    for (const radio of element.querySelectorAll('input[name="by"]')) {
      radio.addEventListener("change", event => void this.setBy(event.target.value));
    }
  }

  async _onFirstRender(context, options) {
    await super._onFirstRender?.(context, options);
    this.element.addEventListener("dragstart", event => this.dragStart(event));
    this.element.addEventListener("dragend", () => this.dragEnd());
    this.element.addEventListener("dragover", event => this.dragOver(event));
    this.element.addEventListener("dragleave", event => { if (!this.element.contains(event.relatedTarget)) this.#mark(null); });
    this.element.addEventListener("drop", event => void this.drop(event));
    this._createContextMenu(this.menuEntries, ".pst-row", { hookName: "get{}ContextOptions", fixed: true });
  }

  async _onRender(context, options) {
    await super._onRender?.(context, options);
    this.#syncTabs();
    // the card shows the same thing the rows do
    deps.card.sync(uuid => this.cardInfo(uuid));
    // drawn just as the drag began: the row in hand is gone, and its dragend never gets here
    if (this.dragging && !this.element.contains(this.dragging)) this.dragEnd();
  }

  #syncTabs() {
    for (const button of this.element?.querySelectorAll?.(".pst-tab") ?? []) {
      button.setAttribute("aria-pressed", String(button.dataset.tab === this.tab));
    }
    this.element?.querySelector?.(".pst-top")?.classList.toggle("pst-on-history", this.tab === "history");
    this.element?.querySelector?.(".pst-tools")?.classList.toggle("pst-tabs-only", this.tab !== "stash");
  }

  _onClose(options) {
    clearTimeout(this.#searchTimer);
    this.order = null;
    this.everyone = false;
    this.dragging = null;
    this.view = null;
    this.market = null;
    this.#marked = null;
    void deps.card.closeCard();
    return super._onClose?.(options);
  }

  /* ── what the reader does ────────────────────────────────────────────── */

  search(text) {
    this.query = text;
    clearTimeout(this.#searchTimer);
    this.#searchTimer = setTimeout(() => void this.refresh(), SEARCH_MS);
  }

  /** By kind or by carrier, remembered for this user. */
  async setBy(by) {
    if (by !== "kind" && by !== "carrier") return;
    this.by = by;
    await this.refresh();
    try {
      await game.user.update({ [flagPath(MODULE, "layout")]: { by } });
    } catch (err) {
      deps.log.warn("window: remember the switch", err);
    }
  }

  async setTab(tab) {
    const list = this.element?.querySelector?.(".pst-list");
    if (list && tab !== this.tab) list.scrollTop = 0;          // it is kept from redraw to redraw, but another tab starts at its top
    this.tab = TABS.includes(tab) ? tab : "stash";
    await this.refresh();
  }

  async toggleBag(uuid) {
    if (!this.open.delete(uuid)) this.open.add(uuid);
    await this.refresh();
  }

  /** The character the window looks as; null for a GM looking at all of it. */
  get viewer() {
    return this.view?.viewer ?? null;
  }

  /**
   * One question at a time per thing: a second press brings the open one to the front instead of asking
   * again, or both answers would be carried out. Resolves the answer, null for none.
   */
  async #ask(about, question) {
    if (this.asking.has(about)) {
      this.asking.get(about)?.();
      return null;
    }
    this.asking.set(about, null);
    try {
      return await question(show => this.asking.set(about, show));
    } finally {
      this.asking.delete(about);
      // the party it held on to may be another by now
      if (game.user.isGM) void this.refresh();
    }
  }

  /** One write at a time per thing; a refusal is a toast with the GM's own sentence. */
  async #send(uuid, write) {
    if (this.busy.has(uuid)) return null;
    this.busy.add(uuid);
    try {
      await this.refresh();
      const out = await write(deps.api());
      if (!out?.ok) toast("warn", out?.reason ?? out?.refused?.[0]?.reason ?? out?.code);
      return out;
    } finally {
      this.busy.delete(uuid);
      await this.refresh();
    }
  }

  /** A claim for `actor`: how many for a stack; the warning when it puts them over. */
  async #claim(uuid, actor, title) {
    const hit = this.index.get(uuid);
    if (!hit || this.busy.has(uuid)) return null;
    const thing = hit.inner ?? hit.row;
    let quantity = thing.quantity;
    if (thing.quantity > 1) {
      quantity = await this.#ask(uuid, onOpen => deps.ask.quantity({ title, name: thing.name, max: thing.quantity, onOpen }));
      if (quantity === null) return null;
    }
    const out = await this.#send(uuid, api => api.claim({ item: uuid, actor, quantity }));
    if (out?.ok && out.over > 0) toast("warn", _loc("PENTARYN_STASH.Notify.Over", { name: out.to?.name ?? "", over: out.over }));
    return out;
  }

  /** "I'll carry it". */
  take(uuid) {
    if (!this.viewer) return null;
    return this.#claim(uuid, this.viewer, _loc("PENTARYN_STASH.Ask.QuantityTitle"));
  }

  /** The GM drops a row on a carrier. */
  give(uuid, actorId) {
    const hit = this.index.get(uuid);
    if (!game.user.isGM || !hit || hit.row.carrier.id === actorId) return null;
    const name = this.view?.carriers.find(c => c.id === actorId)?.name;
    if (name === undefined) return null;
    return this.#claim(uuid, actorId, _loc("PENTARYN_STASH.Ask.GiveTitle", { name }));
  }

  /** "Tell them", asked once. */
  async tell() {
    const bar = this.view?.bar, actor = this.viewer;      // the window may be somebody else's by the time of the answer
    if (!actor || !bar?.who.length || this.busy.has("tell")) return null;
    const who = listNames(bar.who.map(w => w.name));
    const sure = await this.#ask("tell", onOpen => deps.ask.confirm({ title: _loc("PENTARYN_STASH.Ask.TellTitle"), content: _loc("PENTARYN_STASH.Ask.TellContent", { who }), onOpen }));
    if (!sure) return null;
    const out = await this.#send("tell", api => api.tell({ actor }));
    if (out?.ok) {
      const told = { who: listNames((out.who ?? []).map(w => w.name)), count: out.count };
      toast("info", out.count && out.who?.length
        ? out.count === 1 ? _loc("PENTARYN_STASH.Notify.ToldOne", told) : _loc("PENTARYN_STASH.Notify.Told", told)
        : _loc("PENTARYN_STASH.Notify.ToldNone"));
    }
    return out;
  }

  /** Put coins into a party purse, or take them out. `uuid` null: put into the reader's own, made when there is none. */
  async purse(uuid, way) {
    const held = uuid && this.index.get(uuid)?.row.purse, about = uuid ?? "own";
    const actor = this.viewer;
    if ((uuid && !held) || !actor || this.busy.has(about)) return null;
    const have = coinText(way === "put" ? heldCoins(actor) : held.coins) || _loc("PENTARYN_STASH.Ask.NoCoins");
    const words = way === "put"
      ? { title: _loc("PENTARYN_STASH.Ask.PutTitle"), have: _loc("PENTARYN_STASH.Ask.PutHave", { coins: have }) }
      : { title: _loc("PENTARYN_STASH.Ask.TakeTitle"), have: _loc("PENTARYN_STASH.Ask.TakeHave", { coins: have }) };
    const coins = await this.#ask(about, onOpen => deps.ask.coins({ ...words, onOpen }));
    if (!coins) return null;
    return this.#send(about, api => api.purse[way]({ coins, actor, ...(uuid ? { purse: uuid } : {}) }));
  }

  /** Move to…: the group a row shows in, for everyone. A GM without a character acts for the carrier. */
  async move(uuid) {
    const row = this.index.get(uuid)?.row;
    if (!row) return null;
    const actor = this.viewer ?? row.carrier.id;
    const titles = groupTitles();
    const picked = await this.#ask(uuid, onOpen => deps.ask.group({
      onOpen,
      title: _loc("PENTARYN_STASH.Ask.MoveTitle"), label: _loc("PENTARYN_STASH.Ask.Move", { name: row.name }),
      groups: Object.entries(titles).map(([id, title]) => ({ id, title })), current: row.group,
    }));
    if (!picked) return null;
    return this.#send(uuid, api => api.setGroup({ item: uuid, group: picked === "guess" ? null : picked, actor }));
  }

  makePrivate(uuid) {
    return this.index.has(uuid) ? this.#send(uuid, api => api.unshare({ items: uuid })) : null;
  }

  /* ── the party market ────────────────────────────────────────────────── */

  /** Change a wish: its list, its place (`before`), how many. */
  wish(id, change) {
    return this.#send(id, api => api.wish.set({ wish: id, ...change }));
  }

  #wishRow(id) {
    return [...this.market?.buy ?? [], ...this.market?.wishes ?? []].find(r => r.id === id) ?? null;
  }

  amount(id, by) {
    const row = this.#wishRow(id);
    return row && row.quantity + by > 0 ? this.wish(id, { quantity: row.quantity + by }) : null;
  }

  async changeGold(id) {
    const now = this.#wishRow(id)?.quantity;
    const gold = await this.#ask(id, onOpen => deps.market.askGold({ now, onOpen }));
    return gold && gold !== now ? this.wish(id, { gold }) : null;
  }

  async wishGold() {
    const actor = this.viewer;
    const gold = await this.#ask("gold", onOpen => deps.market.askGold({ onOpen }));
    return gold ? this.#send("gold", api => api.wish.add({ gold, actor })) : null;
  }

  /** Put a thing in To sell, move it there (`before`), or keep it (`on: false`). */
  async sell(uuid, change = {}) {
    const out = await this.#send(uuid, api => api.sell.set({ item: uuid, ...change }));
    // the other tabs do not show it
    if (out?.ok && out.on !== false && this.tab !== "sell") toast("info", _loc("PENTARYN_STASH.Notify.ToSell"));
    return out;
  }

  /** "Buy all of this". When a list changed meanwhile nothing was bought: the question comes back with the new numbers. */
  async buy() {
    for (;;) {
      if (this.busy.has("buy") || this.#readMarket() || !this.market.pay.ok) return null;
      const { market } = this;
      if (!await this.#ask("buy", onOpen => deps.market.askBuy({ market, onOpen }))) return null;
      const out = await this.#send("buy", api => api.buy({ digest: market.digest, ...(market.viewer ? { actor: market.viewer } : {}) }));
      if (out?.code !== "LIST_CHANGED" || !this.rendered) return out;
    }
  }

  async undo() {
    const last = this.market?.last;
    if (!last || this.busy.has("buy") || !await this.#ask("undo", onOpen => deps.market.askUndo({ last, onOpen }))) return null;
    return this.#send("buy", api => api.undo({ receipt: last.id }));
  }

  async prices() {
    const done = await this.#ask("prices", onOpen => deps.market.askPrices({ onOpen }));
    if (done) toast("info", done);
  }

  /** Where a row of the market's lists stands: `{ send, ids, at }`, in its own list; null for any other element. */
  #place(target) {
    const { wish, sell } = target?.closest?.("[data-wish], [data-sell]")?.dataset ?? {};
    const lists = this.market && [this.market.sell.map(r => r.uuid), this.market.buy.map(r => r.id), this.market.wishes.map(r => r.id)];
    const ids = lists?.find(list => list.includes(sell ?? wish));
    return ids ? { ids, at: ids.indexOf(sell ?? wish), send: before => (sell ? this.sell(sell, { before }) : this.wish(wish, { before })) } : null;
  }

  /* ── the card and the menu ───────────────────────────────────────────── */

  /** What the description card shows for a row or a thing in a bag, and no more (a change redraws it); null when it is not in the stash. */
  cardInfo(uuid) {
    const hit = this.index.get(uuid);
    if (!hit) return null;
    const { row, inner } = hit;
    const thing = inner ?? row;
    return {
      uuid, name: thing.name, img: thing.img, code: thing.code && !thing.name.includes(thing.code) ? thing.code : null,
      quantity: thing.quantity, weight: thing.weight, carrier: row.carrier.name, group: groupTitles()[thing.group] ?? null,
      contents: (inner ? row.contents.filter(c => c.parent === inner.id) : row.contents)
        .map(({ img, name, quantity }) => ({ img, name, quantity })),
    };
  }

  showCard(uuid) {
    const info = this.cardInfo(uuid);
    return info ? deps.card.show(info) : null;
  }

  /** The right-click menu of a row: Move to…, Make private for the carrier (or a GM), and what the market's buttons and drags do. */
  menuEntries() {
    const uuidOf = target => target?.closest?.("[data-uuid]")?.dataset.uuid;
    const sellOf = target => target?.closest?.("[data-sell]")?.dataset.sell;
    /** Of a row of the stash: is it in To sell? Null for any other row, and for a Party Purse, which is money already. */
    const selling = target => {
      const row = this.index.get(uuidOf(target))?.row;
      return !row || row.purse ? null : deps.api().item(uuidOf(target)).selling;
    };
    return [
      { label: "PENTARYN_STASH.Menu.move", icon: "fa-solid fa-folder-tree",
        visible: target => this.index.has(uuidOf(target)) && this.index.get(uuidOf(target)).row.group !== "unidentified",
        onClick: (_event, target) => void this.move(uuidOf(target)) },
      { label: "PENTARYN_STASH.Menu.private", icon: "fa-solid fa-user-lock",
        visible: target => {
          const row = this.index.get(uuidOf(target))?.row;
          return !!row && (row.mine || game.user.isGM === true);
        },
        onClick: (_event, target) => void this.makePrivate(uuidOf(target)) },
      { label: "PENTARYN_STASH.Market.Sell", icon: "fa-solid fa-coins",
        visible: target => selling(target) === false,
        onClick: (_event, target) => void this.sell(uuidOf(target)) },
      { label: "PENTARYN_STASH.Market.Keep", icon: "fa-solid fa-hand",
        visible: target => Boolean(sellOf(target) || selling(target)),
        onClick: (_event, target) => void this.sell(sellOf(target) ?? uuidOf(target), { on: false }) },
      { label: "PENTARYN_STASH.Menu.up", icon: "fa-solid fa-arrow-up",
        visible: target => this.#place(target)?.at > 0,
        onClick: (_event, target) => { const { ids, at, send } = this.#place(target); void send(ids[at - 1]); } },
      { label: "PENTARYN_STASH.Menu.down", icon: "fa-solid fa-arrow-down",
        visible: target => { const place = this.#place(target); return !!place && place.at < place.ids.length - 1; },
        onClick: (_event, target) => { const { ids, at, send } = this.#place(target); void send(ids[at + 2] ?? null); } },
      { label: "PENTARYN_STASH.Market.Remove", icon: "fa-solid fa-trash",
        visible: target => { const row = this.#wishRow(StashApp.#wishId(target)); return !!row && (game.user.isGM === true || row.wisher === this.market.viewer); },
        onClick: (_event, target) => { const id = StashApp.#wishId(target); void this.wish(id, this.#wishRow(id).kind === "gold" ? { gold: 0 } : { quantity: 0 }); } },
    ];
  }

  /** The three dots: a GM's way out of the party that is playing, and back. */
  _getHeaderControls() {
    return [...super._getHeaderControls(), {
      icon: this.everyone ? "fa-solid fa-user-group" : "fa-solid fa-users", visible: game.user.isGM === true && !this.actor,
      label: this.everyone ? "PENTARYN_STASH.Menu.party" : "PENTARYN_STASH.Menu.everyone",
      onClick: () => void this.showEveryone(!this.everyone),
    }];
  }

  showEveryone(on) {
    this.everyone = on === true;
    this.order = null;
    return this.refresh();
  }

  /* ── dragging ────────────────────────────────────────────────────────── */

  dragStart(event) {
    const row = event.target?.closest?.("[draggable='true']");
    if (!row) return;
    event.dataTransfer.setData(DRAG_TYPE, row.dataset.uuid ?? row.dataset.sell ?? row.dataset.wish);
    event.dataTransfer.effectAllowed = "move";
    this.dragging = row;
  }

  /** Let go, wherever that was: catch up with what happened meanwhile. */
  dragEnd() {
    this.#mark(null);
    if (!this.dragging) return;
    this.dragging = null;
    void this.refresh();
  }

  /**
   * Where what is in hand would land here: `mark` the element that shows it and `as` what, `drop` what letting go does.
   * Null where it has no business. A wish goes into This buy and Wishes; a thing onto the To sell tab or into its list.
   */
  #landing(event) {
    const box = event.target?.closest?.("[data-drop-list], [data-drop-sell]");
    const { wish, sell, uuid } = this.dragging?.dataset ?? {}, list = box?.dataset.dropList;
    if (!box || Boolean(list) !== Boolean(wish)) return null;
    if (!wish && !sell && !uuid && ![...(event.dataTransfer?.types ?? [])].includes("text/plain")) return null;
    const own = wish ?? sell, idOf = el => el.dataset.wish ?? el.dataset.sell;
    const rows = box.querySelectorAll("[data-wish], [data-sell]"), ids = [...rows].map(idOf);
    const over = event.target.closest("[data-wish], [data-sell]") ?? event.target.closest(".pst-reach")?.nextElementSibling ?? null, rect = over?.getBoundingClientRect();
    const below = over !== null && event.clientY > rect.top + rect.height / 2;
    const from = over ? ids.indexOf(idOf(over)) + (below ? 1 : 0) : ids.length;
    const before = ids.slice(from).find(id => id !== own) ?? null;
    const stays = ids.includes(own) && before === (ids[ids.indexOf(own) + 1] ?? null);
    return { mark: over ?? box, as: over ? (below ? "pst-drop-after" : "pst-drop-before") : "pst-drop-into", drop: () => {
      if (stays || (sell && !ids.length)) return null;          // it is there already; or its own tab's button
      if (wish) return this.wish(wish, { list, before });
      const item = sell ?? uuid ?? droppedItem(event);
      return item && this.sell(item, { before });
    } };
  }

  #mark(landing) {
    this.#marked?.classList.remove("pst-drop-before", "pst-drop-after", "pst-drop-into");
    this.#marked = landing?.mark ?? null;
    this.#marked?.classList.add(landing.as);
  }

  dragOver(event) {
    const landing = this.#landing(event);
    this.#mark(landing);
    const onto = event.target?.closest?.("[data-drop-actor]");
    if (landing || (onto && game.user.isGM && [...(event.dataTransfer?.types ?? [])].includes(DRAG_TYPE))) event.preventDefault();
  }

  drop(event) {
    const landing = this.#landing(event);
    const onto = event.target?.closest?.("[data-drop-actor]");
    const uuid = event.dataTransfer?.getData(DRAG_TYPE);
    if (!landing && (!onto || !uuid)) return null;
    event.preventDefault();
    event.stopPropagation();
    const done = landing ? landing.drop() : this.give(uuid, onto.dataset.dropActor);
    this.dragEnd();
    return done;
  }

  /* ── data-action ─────────────────────────────────────────────────────── */

  static #uuid(target) {
    return target.closest("[data-uuid]")?.dataset.uuid;
  }
  static #wishId(target) {
    return target?.closest?.("[data-wish]")?.dataset.wish;
  }
  // not "tab": ApplicationV2 keeps that action for its own tab groups
  static #onPane(_event, target) {
    return this.setTab(target.dataset.tab);
  }
  static #onTell() {
    return this.tell();
  }
  static #onTake(_event, target) {
    return this.take(StashApp.#uuid(target));
  }
  static #onExpand(_event, target) {
    return this.toggleBag(StashApp.#uuid(target));
  }
  static #onCard(_event, target) {
    return this.showCard(StashApp.#uuid(target));
  }
  static #onPurseIn(_event, target) {
    return this.purse(StashApp.#uuid(target), "put");
  }
  static #onPurseOut(_event, target) {
    return this.purse(StashApp.#uuid(target), "take");
  }
}
