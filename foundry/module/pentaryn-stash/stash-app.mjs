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
 * The api, the log, the questions and the description card come in through configureStashApp(): a ui
 * file imports neither the API glue nor another ui file.
 */

import { MODULE, coinText, historyModel, listModel, listNames, loadModel, stripOrder, tellText } from "./stash-core.mjs";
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

/** When a History line happened: "Dec 20, 6:00 PM". */
const WHEN = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const t = text => (text ? _loc(text.key, text.data) : null);
const L = () => ({
  stash: _loc("PENTARYN_STASH.Window.Stash"), history: _loc("PENTARYN_STASH.Window.History"), search: _loc("PENTARYN_STASH.Window.Search"),
  sort: _loc("PENTARYN_STASH.Window.Sort"), byKind: _loc("PENTARYN_STASH.Window.ByKind"), byCarrier: _loc("PENTARYN_STASH.Window.ByCarrier"), take: _loc("PENTARYN_STASH.Window.Take"),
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
      if (!err?.code) deps.log.warn("window: view", err);
      return err?.code ? refusalText(err.code) : String(err?.message ?? err);
    }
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
    const message = error ?? view?.message ?? null;
    const context = { labels: L(), message, tab: this.tab, onHistory: this.tab === "history", query: this.query,
      byKind: this.by === "kind", byCarrier: this.by === "carrier", gm: game.user.isGM === true };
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
    this.element.addEventListener("drop", event => void this.drop(event));
    this._createContextMenu(this.menuEntries, ".pst-row[data-uuid]", { hookName: "get{}ContextOptions", fixed: true });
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
    for (const part of [".pst-top", ".pst-tools"]) this.element?.querySelector?.(part)?.classList.toggle("pst-on-history", this.tab === "history");
  }

  _onClose(options) {
    clearTimeout(this.#searchTimer);
    this.order = null;
    this.everyone = false;
    this.dragging = null;
    this.view = null;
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
    this.tab = tab === "history" ? "history" : "stash";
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

  /** Put coins into the party purse, or take them out. */
  async purse(uuid, way) {
    const row = this.index.get(uuid)?.row;
    const actor = this.viewer;
    if (!row?.purse || !actor || this.busy.has(uuid)) return null;
    const have = coinText(way === "put" ? heldCoins(actor) : row.purse.coins) || _loc("PENTARYN_STASH.Ask.NoCoins");
    const words = way === "put"
      ? { title: _loc("PENTARYN_STASH.Ask.PutTitle"), have: _loc("PENTARYN_STASH.Ask.PutHave", { coins: have }) }
      : { title: _loc("PENTARYN_STASH.Ask.TakeTitle"), have: _loc("PENTARYN_STASH.Ask.TakeHave", { coins: have }) };
    const coins = await this.#ask(uuid, onOpen => deps.ask.coins({ ...words, onOpen }));
    if (!coins) return null;
    return this.#send(uuid, api => api.purse[way]({ coins, purse: uuid, actor }));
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

  /* ── the GM's drag ───────────────────────────────────────────────────── */

  dragStart(event) {
    const row = event.target?.closest?.("[data-uuid][draggable='true']");
    if (!row || !game.user.isGM) return;
    event.dataTransfer.setData(DRAG_TYPE, row.dataset.uuid);
    event.dataTransfer.effectAllowed = "move";
    this.dragging = row;
  }

  /** Let go, wherever that was: catch up with what happened meanwhile. */
  dragEnd() {
    if (!this.dragging) return;
    this.dragging = null;
    void this.refresh();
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
    const given = this.give(uuid, onto.dataset.dropActor);
    this.dragEnd();
    return given;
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
