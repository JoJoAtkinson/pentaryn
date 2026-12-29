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
 * Party shows `view().people`, one tick each. To sell and Market show `api.market()` through market-pane.mjs in the same three parts: the money stands where the
 * load strip is, and `list` has a template of its own. Whatever is dragged is one row of this window (`dragging`) or an
 * item from a sheet. What the market tabs do is in stash-market-ui.mjs; the row menu and dragging are in stash-rows-ui.mjs.
 *
 * The api, the log, the questions, the market's panes and the description card come in through configureStashApp(): a
 * ui file imports neither the API glue nor another ui file (its own two parts above aside: test/graph-allow.json).
 */

import { MODULE, coinText, historyModel, listModel, listNames, loadModel, stripOrder, tellText } from "./stash-core.mjs";
import { actorName, heldCoins } from "./card-adapter.mjs";
import { writer } from "./settings.mjs";
import { groupTitles, reachText, refusalText } from "./text-adapter.mjs";
import { flagPath, readFlag } from "./lib/flags.mjs";
import { marketActions } from "./stash-market-ui.mjs";
import { DRAG_TYPE, rowGestures } from "./stash-rows-ui.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** The tabs, in their order. */
export const TABS = Object.freeze(["stash", "sell", "market", "party", "history"]);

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

export { DRAG_TYPE };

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
const tabTitles = () => ({ stash: _loc("PENTARYN_STASH.Window.Stash"), sell: _loc("PENTARYN_STASH.Window.ToSell"), market: _loc("PENTARYN_STASH.Window.Market"), party: _loc("PENTARYN_STASH.Party.Tab"), history: _loc("PENTARYN_STASH.Window.History") });

/** A toast with a sentence that may hold names: always escaped. */
const toast = (level, message) => deps.log.notify(level, foundry.utils.escapeHTML(String(message)));

export class StashApp extends rowGestures(marketActions(HandlebarsApplicationMixin(ApplicationV2), { deps, toast }), { deps }) {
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
      changeGold: function (_event, target) { return this.changeGold(this.wishIdOf(target)); },
      more: function (_event, target) { return this.amount(this.wishIdOf(target), 1); },
      less: function (_event, target) { return this.amount(this.wishIdOf(target), -1); },
      add: function (_event, target) { return this.wish(this.wishIdOf(target), { list: "buy" }); },
      takeOff: function (_event, target) { return this.wish(this.wishIdOf(target), { list: "wish" }); },
      remove: function (_event, target) { return this.remove(this.wishIdOf(target)); },
      tick: function (_event, target) { return this.tick(target.closest("[data-person]").dataset.person); },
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
  /** The row a GM has in hand, or null: nothing is redrawn until it is let go. */
  dragging = null;
  /** The button last pressed, as action and row. */
  #pressed = "";
  /** The last `view()`; null when it could not be read. */
  view = null;
  /** The last `market()`; null until To sell or Market is open, or when it could not be read. */
  market = null;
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

  /** The very same party the last view was about. */
  #shown() {
    if (this.actor) return { actor: this.actor };
    return this.view?.viewer === null ? { list: this.view.list } : {};
  }

  #read() {
    try {
      // while a question is open a GM's window stays with the party it has
      const opts = this.actor || this.asking.size ? this.#shown() : {};
      this.view = deps.api().view(opts);
      this.index = new Map(this.view.rows.flatMap(row => [[row.uuid, { row, inner: null }], ...row.contents.map(inner => [inner.uuid, { row, inner }])]));
      return null;
    } catch (err) {
      this.view = null;
      this.index = new Map();
      return this.#sorry("view", err);
    }
  }

  readMarket() {
    try {
      this.market = deps.api().market(this.#shown());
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
    const message = error ?? view?.message ?? (this.#onMarket ? this.readMarket() : null);
    const gm = game.user.isGM === true, titles = tabTitles();
    const context = { labels: L(), message, tab: this.tab, onHistory: this.tab === "history" || this.tab === "party", query: this.query,
      byKind: this.by === "kind", byCarrier: this.by === "carrier", gm, tabsOnly: this.tab !== "stash",
      tabs: TABS.map(id => ({ id, title: titles[id], pressed: id === this.tab, dropSell: id === "sell" })) };
    if (this.#onMarket) return message ? context : this.marketContext(context);
    if (this.tab === "party" && view?.people.length) return { ...context, message: null, people: deps.market.partyPane(view, { now: Date.now(), noGM: !writer(), busy: this.busy }) };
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
      status: [!writer() ? refusalText("NO_GM") : null, self, view.inCombat ? refusalText("IN_COMBAT") : null].filter(Boolean).join(" "),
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
    // ahead of the actions, which hear the same click on its way back up
    this.element.addEventListener("click", event => this.#secondPress(event), { capture: true });
    this.element.addEventListener("dragstart", event => this.dragStart(event));
    this.element.addEventListener("dragend", () => this.dragEnd());
    this.element.addEventListener("dragover", event => this.dragOver(event));
    this.element.addEventListener("dragleave", event => { if (!this.element.contains(event.relatedTarget)) this.markLanding(null); });
    this.element.addEventListener("drop", event => void this.drop(event));
    this._createContextMenu(this.menuEntries, ".pst-row, .pst-inner", { hookName: "get{}ContextOptions", fixed: true });
  }

  /** A press redraws the rows: the second half of a double click may land on another button, and does not count. */
  #secondPress(event) {
    const button = event.target.closest?.("[data-action]");
    if (!button) return;
    const row = button.closest("[data-wish], [data-sell], [data-uuid], [data-person]")?.dataset;
    const key = [button.dataset.action, row?.wish ?? row?.sell ?? row?.uuid ?? row?.person ?? ""].join();
    if (event.detail > 1 && key !== this.#pressed) event.stopPropagation();
    else this.#pressed = key;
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
    this.element?.querySelector?.(".pst-top")?.classList.toggle("pst-on-history", this.tab === "history" || this.tab === "party");
    this.element?.querySelector?.(".pst-tools")?.classList.toggle("pst-tabs-only", this.tab !== "stash");
  }

  _onClose(options) {
    clearTimeout(this.#searchTimer);
    this.order = null;
    this.dragging = null;
    this.view = null;
    this.market = null;
    this.marked = null;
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
  async ask(about, question) {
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
  async send(uuid, write) {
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
      quantity = await this.ask(uuid, onOpen => deps.ask.quantity({ title, name: thing.name, max: thing.quantity, onOpen }));
      if (quantity === null) return null;
    }
    const out = await this.send(uuid, api => api.claim({ item: uuid, actor, quantity }));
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
    const sure = await this.ask("tell", onOpen => deps.ask.confirm({ title: _loc("PENTARYN_STASH.Ask.TellTitle"), content: _loc("PENTARYN_STASH.Ask.TellContent", { who }), onOpen }));
    if (!sure) return null;
    const out = await this.send("tell", api => api.tell({ actor }));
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
    const coins = await this.ask(about, onOpen => deps.ask.coins({ ...words, onOpen }));
    if (!coins) return null;
    return this.send(about, api => api.purse[way]({ coins, actor, ...(uuid ? { purse: uuid } : {}) }));
  }

  /** Move to…: the group a row shows in, for everyone. A GM without a character acts for the carrier. */
  async move(uuid) {
    const row = this.index.get(uuid)?.row;
    if (!row) return null;
    const actor = this.viewer ?? row.carrier.id;
    const titles = groupTitles();
    const picked = await this.ask(uuid, onOpen => deps.ask.group({
      onOpen,
      title: _loc("PENTARYN_STASH.Ask.MoveTitle"), label: _loc("PENTARYN_STASH.Ask.Move", { name: row.name }),
      groups: Object.entries(titles).map(([id, title]) => ({ id, title })), current: row.group,
    }));
    if (!picked) return null;
    return this.send(uuid, api => api.setGroup({ item: uuid, group: picked === "guess" ? null : picked, actor }));
  }

  makePrivate(uuid) {
    return this.index.has(uuid) ? this.send(uuid, api => api.unshare({ items: uuid })) : null;
  }

  /* ── the card ───────────────────────────────────────────── */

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

  /* ── data-action ─────────────────────────────────────────────────────── */

  static #uuid(target) {
    return target.closest("[data-uuid]")?.dataset.uuid;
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
