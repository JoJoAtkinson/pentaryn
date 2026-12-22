/**
 * Pentaryn Stash — UI: the stash window (plan 2.4). ApplicationV2 + Handlebars.
 *
 * It draws `api.view()` (and `api.history()`) through core/panel.mjs and sends every change through
 * the API's writes; it decides nothing itself. Three parts: `load` (load strip and the lines under
 * it), `tools` (tabs, search, switch) and `list`. A change re-renders `load` and `list` only, so the
 * search box keeps its focus, its caret and its text; one that shows nothing new redraws nothing, so a
 * press in progress keeps its button. Every line under the strip and every row has a
 * fixed height, so nothing moves when reach changes.
 *
 * The api, the log, the questions and the description card come in through configureStashApp(): a ui
 * file imports neither the API glue nor another ui file.
 */

import { MODULE, coinText, historyModel, listModel, listNames, loadModel, tellText } from "./stash-core.mjs";
import { actorName, heldCoins, noGM } from "./card-adapter.mjs";
import { groupTitles, reachText, refusalText } from "./text-adapter.mjs";
import { flagPath, readFlag } from "./lib/flags.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** The drag type of a row: our own, so the canvas and other sheets ignore a dropped stash row. */
export const DRAG_TYPE = "text/x-pentaryn-stash";

/** How long the search box waits for the next letter. */
export const SEARCH_MS = 80;

const deps = {
  api: () => null,
  log: { notify: () => {}, warn: () => {} },
  ask: {},
  card: { show: () => {}, sync: () => {}, closeCard: () => {} },
};

/** Called by the window feature at install (and by a test). */
export function configureStashApp(given) {
  Object.assign(deps, given);
}

const t = text => (text ? _loc(text.key, text.data) : null);
const L = () => ({
  stash: _loc("PENTARYN_STASH.Window.Stash"), history: _loc("PENTARYN_STASH.Window.History"), search: _loc("PENTARYN_STASH.Window.Search"),
  byKind: _loc("PENTARYN_STASH.Window.ByKind"), byCarrier: _loc("PENTARYN_STASH.Window.ByCarrier"), take: _loc("PENTARYN_STASH.Window.Take"),
  tell: _loc("PENTARYN_STASH.Window.Tell"), isNew: _loc("PENTARYN_STASH.Window.New"), putIn: _loc("PENTARYN_STASH.Window.PutIn"),
  takeOut: _loc("PENTARYN_STASH.Window.TakeOut"), inside: _loc("PENTARYN_STASH.Window.Inside"), inUse: _loc("PENTARYN_STASH.Window.InUse"),
  party: _loc("PENTARYN_STASH.Window.PartyName"),
});

/** A toast with a sentence that may hold names: always escaped. */
const toast = (level, message) => deps.log.notify(level, foundry.utils.escapeHTML(String(message)));

export class StashApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "pentaryn-stash-window",
    classes: ["pentaryn-stash", "pst-window"],
    tag: "div",
    window: { title: "PENTARYN_STASH.Window.Title", icon: "fa-solid fa-sack-dollar", resizable: true },
    position: { width: 620, height: 680 },
    actions: {
      pane: StashApp.#onPane,
      tell: StashApp.#onTell,
      take: StashApp.#onTake,
      expand: StashApp.#onExpand,
      card: StashApp.#onCard,
      purseIn: StashApp.#onPurseIn,
      purseOut: StashApp.#onPurseOut,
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
  /** uuids with a write on its way: their buttons do not press twice. */
  busy = new Set();
  /** The last `view()`; null when it could not be read. */
  view = null;
  /** uuid → { row, inner }: everything drawn, for the clicks. */
  index = new Map();
  #searchTimer = null;
  /** What `load` and `list` both show now, as text; null when one of them was drawn without the other. */
  #drawn = null;

  constructor(options) {
    super(options);
    const saved = readFlag(game.user, MODULE, "layout")?.by;
    if (saved === "carrier" || saved === "kind") this.by = saved;
  }

  /* ── reading ─────────────────────────────────────────────────────────── */

  #read() {
    const opts = this.actor ? { actor: this.actor } : {};
    try {
      this.view = deps.api().view(opts);
      this.index = new Map(this.view.rows.flatMap(row => [[row.uuid, { row, inner: null }], ...row.contents.map(inner => [inner.uuid, { row, inner }])]));
      return null;
    } catch (err) {
      this.view = null;
      this.index = new Map();
      if (!err?.code) deps.log.warn("window: view", err);
      return err?.code ? refusalText(err.code) : String(err?.message ?? err);
    }
  }

  #history(view) {
    let events = [];
    try {
      events = deps.api().history(this.actor ? { actor: this.actor } : {});
    } catch (err) {
      deps.log.warn("window: history", err);
    }
    const carriers = new Map((view?.carriers ?? []).map(c => [c.id, c.name]));
    const someone = _loc("PENTARYN_STASH.History.Someone");
    // `from` is a root actor id, or a pile's own name; nobody did it: a GM
    const nameOf = ref => (ref ? carriers.get(ref) ?? actorName(ref) ?? (/^[A-Za-z0-9]{16}$/.test(ref) ? someone : ref) : _loc("PENTARYN_STASH.History.GM"));
    return historyModel(events, nameOf).map(line => {
      const items = line.items.join(", ") + (line.more ? ` ${_loc("PENTARYN_STASH.History.More", { n: line.more })}` : "");
      return { when: new Date(line.at).toLocaleString("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }),
        text: _loc(line.key, { ...line.data, items }) };
    });
  }

  /** Everything the three templates draw. */
  buildContext() {
    const error = this.#read();
    const view = this.view;
    const message = error ?? view?.message ?? null;
    const context = { labels: L(), message, tab: this.tab, onHistory: this.tab === "history", query: this.query,
      byKind: this.by === "kind", byCarrier: this.by === "carrier", gm: game.user.isGM === true };
    if (!view || message) return { ...context, strip: null, sections: [], history: [], empty: null };

    const load = loadModel(view);
    const list = listModel(view, { query: this.query, by: this.by, open: this.open, busy: this.busy });
    const self = view.self ? reachText(view.self, view.carriers.find(c => c.id === view.viewer)?.name ?? "") : null;
    const tell = tellText(view);
    return {
      ...context,
      strip: load && {
        members: load.members.map(m => ({ ...m, tip: [t(m.tip), m.inReach ? null : m.reachText].filter(Boolean).join(" · ") })),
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

  /** The window's own sentences for one row. */
  #words(row) {
    const takeTip = state => state.reason ?? (state.over ? _loc("PENTARYN_STASH.Window.TakeOver", { over: state.over }) : "");
    return {
      ...row,
      sub: [_loc("PENTARYN_STASH.Window.Weight", { weight: row.weight }), row.carrier.name, row.purse?.coins || null].filter(Boolean).join(" · "),
      quantityText: row.stack ? _loc("PENTARYN_STASH.Window.Quantity", { quantity: row.quantity }) : "",
      eyeText: t(row.eye),
      readTip: _loc("PENTARYN_STASH.Window.Card", { name: row.name }),
      takeTip: takeTip(row),
      takeShown: row.take !== null,
      takeOff: row.take === "off" || row.busy,
      purseOff: row.purse && (row.purse.state === "off" || row.busy),
      contents: row.contents.map(c => ({
        ...c,
        takeTip: takeTip(c),
        sub: _loc("PENTARYN_STASH.Window.Weight", { weight: c.weight }),
        quantityText: c.stack ? _loc("PENTARYN_STASH.Window.Quantity", { quantity: c.quantity }) : "",
        readTip: _loc("PENTARYN_STASH.Window.Card", { name: c.name }),
        takeShown: c.take !== null,
        takeOff: c.take === "off" || c.busy,
      })),
    };
  }

  async _prepareContext(options) {
    const context = this.buildContext();
    const parts = options?.parts ?? Object.keys(StashApp.PARTS);
    this.#drawn = ["load", "list"].every(part => parts.includes(part)) ? JSON.stringify(context) : null;
    return context;
  }

  /**
   * Something the stash shows may have changed: re-read, leaving the tools (and the search box) alone. When
   * it all reads as it is drawn, the rows stay the very same elements. (What a closed bag holds is in no
   * row, but may be on the card.)
   */
  refresh() {
    if (!this.rendered) return undefined;
    if (this.#drawn !== null && JSON.stringify(this.buildContext()) === this.#drawn) {
      deps.card.sync(uuid => this.cardInfo(uuid));
      return undefined;
    }
    return this.render({ parts: ["load", "list"] });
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
    this.element.addEventListener("dragover", event => this.dragOver(event));
    this.element.addEventListener("drop", event => void this.drop(event));
    this._createContextMenu(this.menuEntries, ".pst-row[data-uuid]", { hookName: "get{}ContextOptions", fixed: true });
  }

  async _onRender(context, options) {
    await super._onRender?.(context, options);
    this.#syncTabs();
    // the card shows the same thing the rows do
    deps.card.sync(uuid => this.cardInfo(uuid));
  }

  #syncTabs() {
    for (const button of this.element?.querySelectorAll?.(".pst-tab") ?? []) {
      button.setAttribute("aria-selected", String(button.dataset.tab === this.tab));
    }
    this.element?.querySelector?.(".pst-tools")?.classList.toggle("pst-on-history", this.tab === "history");
  }

  _onClose(options) {
    clearTimeout(this.#searchTimer);
    this.busy.clear();
    void deps.card.closeCard();
    return super._onClose?.(options);
  }

  /* ── what the reader does ────────────────────────────────────────────── */

  search(text) {
    this.query = text;
    clearTimeout(this.#searchTimer);
    this.#searchTimer = setTimeout(() => void this.render({ parts: ["list"] }), SEARCH_MS);
  }

  /** By kind or by carrier, remembered for this user. */
  async setBy(by) {
    if (by !== "kind" && by !== "carrier") return;
    this.by = by;
    await this.render({ parts: ["list"] });
    try {
      await game.user.update({ [flagPath(MODULE, "layout")]: { by } });
    } catch (err) {
      deps.log.warn("window: remember the switch", err);
    }
  }

  async setTab(tab) {
    this.tab = tab === "history" ? "history" : "stash";
    await this.render({ parts: ["list"] });
  }

  async toggleBag(uuid) {
    if (!this.open.delete(uuid)) this.open.add(uuid);
    await this.render({ parts: ["list"] });
  }

  /** Who the writes act for: the reader's character. */
  get viewer() {
    return this.view?.viewer ?? null;
  }

  /** One write at a time per thing; a refusal is a toast with the GM's own sentence. */
  async #send(uuid, write) {
    if (this.busy.has(uuid)) return null;
    this.busy.add(uuid);
    await this.refresh();
    try {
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
      quantity = await deps.ask.quantity({ title, name: thing.name, max: thing.quantity });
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
    const name = this.view.carriers.find(c => c.id === actorId)?.name;
    if (name === undefined) return null;
    return this.#claim(uuid, actorId, _loc("PENTARYN_STASH.Ask.GiveTitle", { name }));
  }

  /** "Tell them", asked once. */
  async tell() {
    const bar = this.view?.bar;
    if (!this.viewer || !bar?.who.length) return null;
    const who = listNames(bar.who.map(w => w.name));
    const sure = await deps.ask.confirm({ title: _loc("PENTARYN_STASH.Ask.TellTitle"), content: _loc("PENTARYN_STASH.Ask.TellContent", { who }) });
    if (!sure) return null;
    const out = await this.#send("tell", api => api.tell({ actor: this.viewer }));
    if (out?.ok) {
      toast("info", out.count && out.who?.length
        ? _loc("PENTARYN_STASH.Notify.Told", { who: listNames(out.who.map(w => w.name)) })
        : _loc("PENTARYN_STASH.Notify.ToldNone"));
    }
    return out;
  }

  /** Put coins into the party purse, or take them out. */
  async purse(uuid, way) {
    const row = this.index.get(uuid)?.row;
    const actor = this.viewer;
    if (!row?.purse || !actor || this.busy.has(uuid)) return null;
    const have = coinText(way === "put" ? heldCoins(actor) : row.purse.coins) || _loc("PENTARYN_STASH.Ask.NoCoins");
    const coins = await deps.ask.coins(way === "put"
      ? { title: _loc("PENTARYN_STASH.Ask.PutTitle"), have: _loc("PENTARYN_STASH.Ask.PutHave", { coins: have }) }
      : { title: _loc("PENTARYN_STASH.Ask.TakeTitle"), have: _loc("PENTARYN_STASH.Ask.TakeHave", { coins: have }) });
    if (!coins) return null;
    return this.#send(uuid, api => api.purse[way]({ coins, purse: uuid, actor }));
  }

  /** Move to…: the group a row shows in, for everyone. A GM without a character acts for the carrier. */
  async move(uuid) {
    const row = this.index.get(uuid)?.row;
    if (!row) return null;
    const titles = groupTitles();
    const picked = await deps.ask.group({
      title: _loc("PENTARYN_STASH.Ask.MoveTitle"), label: _loc("PENTARYN_STASH.Ask.Move", { name: row.name }),
      groups: Object.entries(titles).map(([id, title]) => ({ id, title })), current: row.group,
    });
    if (!picked) return null;
    return this.#send(uuid, api => api.setGroup({ item: uuid, group: picked === "guess" ? null : picked, actor: this.viewer ?? row.carrier.id }));
  }

  makePrivate(uuid) {
    return this.index.has(uuid) ? this.#send(uuid, api => api.unshare({ items: uuid })) : null;
  }

  /* ── the card and the menu ───────────────────────────────────────────── */

  /** What the description card shows for a row or a thing in a bag; null when it is not in the stash. */
  cardInfo(uuid) {
    const hit = this.index.get(uuid);
    if (!hit) return null;
    const { row, inner } = hit;
    const thing = inner ?? row;
    return {
      uuid, name: thing.name, img: thing.img, code: thing.code && !thing.name.includes(thing.code) ? thing.code : null,
      quantity: thing.quantity, weight: thing.weight, carrier: row.carrier.name, group: groupTitles()[row.group] ?? null,
      contents: inner ? row.contents.filter(c => c.parent === inner.uuid.split(".").at(-1)) : row.contents,
    };
  }

  showCard(uuid) {
    const info = this.cardInfo(uuid);
    return info ? deps.card.show(info) : null;
  }

  /** The right-click menu of a row: Move to…, and Make private for the carrier (or a GM). */
  menuEntries() {
    const uuidOf = target => target?.closest?.("[data-uuid]")?.dataset.uuid;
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
    ];
  }

  /* ── the GM's drag ───────────────────────────────────────────────────── */

  dragStart(event) {
    const row = event.target?.closest?.("[data-uuid][draggable='true']");
    if (!row || !game.user.isGM) return;
    event.dataTransfer.setData(DRAG_TYPE, row.dataset.uuid);
    event.dataTransfer.effectAllowed = "move";
  }

  dragOver(event) {
    const onto = event.target?.closest?.("[data-drop-actor]");
    if (onto && game.user.isGM && [...(event.dataTransfer?.types ?? [])].includes(DRAG_TYPE)) event.preventDefault();
  }

  drop(event) {
    const onto = event.target?.closest?.("[data-drop-actor]");
    const uuid = event.dataTransfer?.getData(DRAG_TYPE);
    if (!onto || !uuid) return null;
    event.preventDefault();
    event.stopPropagation();
    return this.give(uuid, onto.dataset.dropActor);
  }

  /* ── data-action ─────────────────────────────────────────────────────── */

  static #uuid(target) {
    return target.closest("[data-uuid]")?.dataset.uuid;
  }
  // not "tab": ApplicationV2 keeps that action for its own tab groups
  static #onPane(_event, target) {
    return this.setTab(target.dataset.tab).then(() => this.#syncTabs());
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
