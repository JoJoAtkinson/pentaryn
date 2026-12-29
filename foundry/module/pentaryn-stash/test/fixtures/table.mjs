/**
 * A table to move things at: one server, any number of tabs, a clock nobody has to wait for.
 *
 * Every tab has its own copy of the world and hears of a write only after `latency`. The server does
 * what Foundry 14's does (dist/database/backend/server-backend.mjs): a batch is tried whole before
 * any of it is written; a create whose id exists, an update or a delete of what is gone is refused;
 * the refusal is shown on the tab, not thrown. Of a batch refused in the trial the sending tab takes the steps that
 * passed for written, though nothing was (seen in 14.371: client-backend #handleModifyDocumentBatch); one refused
 * in the writing (`table.between`) stays half written, and nobody else hears of it. `game`, `fromUuidSync`, `foundry.documents` and
 * `ChatMessage` are those of the tab whose code is running (AsyncLocalStorage), so two tabs run the
 * module's own code against two worlds. `table.cut(n)` ends the writing tab at the n-th single write.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { pathToFileURL } from "node:url";
import { installFoundry } from "../kit/foundry-stub.mjs";
import { readJSON } from "../kit/harness.mjs";
import { MODULE, addHistory } from "../../stash-core.mjs";
import { serialStore } from "../../lib/settings.mjs";
import { makeMoves } from "../../moves.mjs";
import { IDS, LIST, rawItem } from "./party.mjs";

/** The kit stub's default; FOUNDRY_APP_ROOT wins. */
const DEFAULT_APP = "/Applications/Foundry Virtual Tabletop.app/Contents/Resources/app";
const here = new AsyncLocalStorage();
/** The tab whose code is running. */
export const tabNow = () => here.getStore();
const realImmediate = setImmediate;
const START = 1790000000000, LAUNCHED = START - 3600000;
const LANG = readJSON(new URL("../../lang/en.json", import.meta.url));

/* ── the clock ─────────────────────────────────────────────────────────── */

class Clock {
  now = START;
  #timers = [];
  #seq = 0;

  /** `tab`: whose page this happens on, when it is one: it waits while that page is held up. */
  set(fn, ms = 0, tab = null) {
    const t = { at: this.now + Math.max(0, ms), n: ++this.#seq, tab, fn: AsyncLocalStorage.bind(fn) };
    this.#timers.push(t);
    return t;
  }

  clear(t) {
    this.#timers = this.#timers.filter(x => x !== t);
  }

  /** Run until `done()`, or until nothing is left to happen. */
  async run(done = () => false) {
    for (let idle = 0; idle < 3;) {
      await new Promise(realImmediate);
      if (done()) return;
      const next = this.#timers.sort((a, b) => a.at - b.at || a.n - b.n).shift();
      if (!next) { idle++; continue; }
      idle = 0;
      if (next.tab?.heldUntil > Math.max(this.now, next.at)) {
        next.at = next.tab.heldUntil;                      // it keeps its place among what waits
        this.#timers.push(next);
        idle = 0;
        continue;
      }
      this.now = Math.max(this.now, next.at);
      next.fn();
    }
  }
}

/* ── documents over plain data ─────────────────────────────────────────── */

const collection = (list, wrap) => ({
  get: id => { const d = list.find(x => x._id === id); return d ? wrap(d) : undefined; },
  has: id => list.some(x => x._id === id),
  get contents() { return list.map(wrap); },
  get size() { return list.length; },
  [Symbol.iterator]: () => list.map(wrap)[Symbol.iterator](),
  filter: fn => list.map(wrap).filter(fn),
  find: fn => list.map(wrap).find(fn),
});

function wrap(tab, documentName, data, parent = null) {
  const doc = {
    documentName, parent, _source: data, id: data._id, name: data.name, img: data.img ?? "", type: data.type, flags: data.flags ?? {}, system: data.system ?? {}, _stats: data._stats,
    uuid: `${parent ? `${parent.uuid}.` : ""}${documentName}.${data._id}`,
    toObject: () => structuredClone(data),
    update: (changes, options = {}) => tab.modify([{ ...options, action: "update", documentName, parent, updates: [{ _id: data._id, ...changes }] }], { alone: true }),
    delete: (options = {}) => tab.modify([{ ...options, action: "delete", documentName, parent, ids: [data._id] }], { alone: true }),
  };
  if (documentName === "Actor") {
    doc.items = collection(data.items, i => wrap(tab, "Item", i, doc));
    doc.testUserPermission = user => user.isGM || (data.ownership?.[user.id] ?? 0) >= 3;
    const carried = data.items.filter(i => !i.system.container).reduce((n, i) => n + weigh(i, data.items), 0) + coinsIn(data) / 50;
    doc.system = { ...data.system, attributes: { ...data.system?.attributes, encumbrance: { value: Math.round(carried * 10) / 10, max: data.max ?? 150 } } };
    doc.token = parent?.documentName === "Token" ? parent : null;
    doc.isToken = !!doc.token;
  }
  if (documentName === "Token") {
    Object.assign(doc, { actorId: data.actorId, actorLink: data.actorLink === true, hidden: data.hidden === true, x: data.x, y: data.y, width: data.width, height: data.height, level: data.level ?? null });
    Object.defineProperty(doc, "actor", { enumerable: false, get: () => (data.own ? wrap(tab, "Actor", data.own, doc) : tab.game.actors.get(data.actorId) ?? null) });
  }
  if (documentName === "Scene") {
    doc.grid = data.grid;
    doc.walls = data.walls;
    if (data.levels) Object.assign(doc, { levels: new Set(data.levels), initialLevel: { id: data.levels[0] } });
    doc.tokens = collection(data.tokens, t => wrap(tab, "Token", t, doc));
  }
  if (documentName === "Item") doc.isOwner = parent?.testUserPermission(tab.game.user, "OWNER") === true;
  if (documentName === "User") Object.assign(doc, { query: (name, request, { timeout }) => tab.query(data._id, name, request, timeout), isGM: data.role >= 3, role: data.role, active: data.active, isSelf: data._id === tab.userId, character: null });
  return doc;
}

const coinsIn = d => Object.values(d.system?.currency ?? {}).reduce((n, v) => n + v, 0);
const weigh = (i, items) => (i.type === "container" ? (i.system.weight?.value ?? 0) + coinsIn(i) / 50 + items.filter(x => x.system.container === i._id).reduce((n, x) => n + weigh(x, items), 0)
  : (i.system.weight?.value ?? 0) * i.system.quantity);

/* ── the server ────────────────────────────────────────────────────────── */

/** The list an operation works on, in one copy of the world; null when its parent is gone. */
function listOf(world, op) {
  if (op.documentName === "Setting") return world.settings;
  if (op.documentName === "ChatMessage") return world.messages;
  if (op.documentName === "User") return world.users;
  const parts = op.parentUuid?.split(".") ?? [];
  if (!parts.length) return op.documentName === "Actor" ? world.actors : world.scenes;
  if (parts[0] === "Actor") return world.actors.find(a => a._id === parts[1])?.items ?? null;
  const scene = world.scenes.find(s => s._id === parts[1]);
  if (parts.length === 2) return scene?.tokens ?? null;
  const token = scene?.tokens.find(t => t._id === parts[3]);
  if (!token) return null;
  return parts.length === 4 ? [token.own] : token.own.items;
}

function refusal(world, op) {
  const list = listOf(world, op);
  if (!list) return `the parent of a ${op.documentName} is gone`;
  const has = id => list.some(d => d._id === id);
  if (op.action === "create") return op.data.find(d => has(d._id)) ? "The _id already exists" : null;
  const ids = op.action === "update" ? op.updates.map(u => u._id) : op.ids;
  return ids.every(has) ? null : `${op.documentName} does not exist!`;
}

function apply(world, op) {
  const list = listOf(world, op);
  // dnd5e 6.1.1: a container's quantity is always 1
  const cleaned = d => { if (op.documentName === "Item" && d.type === "container") d.system.quantity = 1; };
  if (op.action === "create") {
    const made = structuredClone(op.data);
    made.forEach(cleaned);
    list.push(...made);
  } else if (op.action === "delete") for (const id of op.ids) list.splice(list.findIndex(d => d._id === id), 1);
  else for (const { _id, ...changes } of op.updates) {
    const doc = list.find(d => d._id === _id);
    foundry.utils.mergeObject(doc, foundry.utils.expandObject(changes), { applyOperators: true, inplace: true });
    cleaned(doc);
  }
}

export class Table {
  tabs = [];
  writes = [];
  shown = [];
  made = 0;
  /** How many batches the server got; each of `writes` says which one it came in. */
  batches = 0;
  /** Called once, with the server's world, between the trial of the next batch and its writing: what somebody else does then. */
  between = null;
  #cutAt = Infinity;

  constructor(world) {
    this.clock = new Clock();
    this.world = structuredClone(world);
  }

  /** End the tab that sends the n-th single write (1: the first), right after that write. */
  cut(n) {
    this.#cutAt = this.writes.length + n;
  }

  receive(tab, operations) {
    const batch = ++this.batches;
    const errors = operations.map(op => refusal(this.world, op)).filter(Boolean);
    if (errors.length) return { errors, done: [], ghosts: operations.filter(op => !refusal(this.world, op)) };
    const [between, done] = [this.between, []];
    this.between = null;
    between?.(this.world);
    for (const op of operations) {
      const error = refusal(this.world, op);
      if (error) return { errors: [error], done, half: true };
      apply(this.world, op);
      done.push(op);
      this.writes.push({ tab: tab.socketId, batch, op });
      if (this.writes.length === this.#cutAt) {
        tab.dead = true;
        break;
      }
    }
    return { errors: [], done };
  }

  open({ user = IDS.gm, socketId = `tab${this.tabs.length + 1}`, latency = 20 } = {}) {
    const tab = new Tab(this, user, socketId, latency);
    this.tabs.push(tab);
    return tab;
  }

  /** Things and coins, wherever they are. */
  count() {
    const things = {};
    let coins = 0;
    const holders = [...this.world.actors, ...this.world.scenes.flatMap(s => s.tokens.map(t => t.own).filter(Boolean))];
    for (const a of holders) {
      coins += coinsIn(a);
      for (const i of a.items) {
        if (!i.flags?.[MODULE]?.purse) things[i.name] = (things[i.name] ?? 0) + i.system.quantity;
        coins += coinsIn(i);
      }
    }
    return { things, coins };
  }

  actor(id) {
    return this.world.actors.find(a => a._id === id);
  }

  item(id, name) {
    return this.actor(id).items.find(i => i.name === name);
  }

  get pile() {
    return this.world.scenes[0].tokens.find(t => t._id === PILE);
  }

  get history() {
    return this.world.settings.find(s => s._id === `${MODULE}.history`).value;
  }

  get records() {
    return this.world.users.flatMap(u => Object.values(u.flags?.[MODULE]?.intents ?? {}));
  }
}

class Tab {
  dead = false;
  notices = [];
  /** Operations another module on this tab vetoes in its pre-hooks: `(op) => true`. */
  veto = () => false;
  /** ms its page stands still (a scene drawing) once the server has its first copies: it hears nothing and does nothing. */
  holdAfterGiving = 0;
  /** `{ write, ms, replied }`: the same, once the server has its n-th own write (1: the first), before or after the reply. */
  hold = null;
  heldUntil = 0;
  sent = 0;
  /** The connection drops for a second right after its n-th own write: the server has it, the reply never comes, nor what others write. */
  blip = null;
  deafUntil = 0;
  /** Called after this tab's copy of the world has changed. */
  changed = () => {};

  constructor(table, userId, socketId, latency) {
    Object.assign(this, { table, userId, socketId, latency, world: structuredClone(table.world) });
    this.log = { warn: (...a) => this.notices.push(["warn", ...a]), error: (...a) => this.notices.push(["error", ...a]), info: (...a) => this.notices.push(["info", ...a]) };
    this.game = this.#game();
    // settings.mjs keeps one store per page; here a page is a tab
    let store = null;
    const history = events => (store ??= serialStore(MODULE, "history", { anyGM: true })).write(log => addHistory(log, events));
    this.moves = this.do(() => makeMoves(this.log, { history }));
  }

  do(fn) {
    return here.run(this, fn);
  }

  /** One relayed write, as api.mjs hands it over. */
  ask(path, sender, request) {
    const user = this.table.world.users.find(u => u._id === sender);
    return this.do(() => this.moves[path]({ dryRun: false, ...request }, { sender: { id: sender, name: user.name, isGM: user.role >= 3 }, now: request.at ?? this.table.clock.now, asked: request.at }));
  }

  hear(done) {
    if (this.table.clock.now < this.deafUntil) return;
    this.table.clock.set(() => {
      if (this.dead) return;
      for (const op of done) apply(this.world, op);
      this.changed();
    }, this.latency, this);
  }

  /** User#query: it reaches every tab of that user, and the first answer is the answer. Text is all that crosses for an error. */
  query(userId, name, request, timeout) {
    const { clock, tabs } = this.table, sender = this.userId, sent = JSON.stringify(request);
    return new Promise((resolve, reject) => {
      clock.set(() => reject(new Error("operation has timed out")), timeout);
      for (const tab of tabs.filter(t => t.userId === userId && !t.dead)) {
        const back = (settle, value) => { if (!tab.dead) clock.set(() => settle(value), tab.latency + this.latency); };
        clock.set(() => tab.do(() => CONFIG.queries[name](JSON.parse(sent), { user: tab.game.users.get(sender) }))
          .then(out => back(resolve, JSON.parse(JSON.stringify(out))), err => back(reject, new Error(err.message))), this.latency + tab.latency, tab);
      }
    });
  }

  /** Read a list on the server; `query`: only what has these keys. */
  server(op, query = {}) {
    const { clock, world } = this.table;
    return new Promise((resolve, reject) => {
      clock.set(() => {
        const list = listOf(world, op)?.filter(d => Object.entries(query).every(([k, v]) => d[k] === v)).map(d => ({ id: d._id }));
        clock.set(() => { if (!this.dead) (list ? resolve(list) : reject(new Error("the parent is gone"))); }, this.latency, this);
      }, this.latency);
    });
  }

  /** ClientDatabaseBackend: pre-hooks and strict lookups here, the rest on the server. */
  async modify(operations, { alone = false } = {}) {
    const ops = [];
    for (const { parent, ...op } of operations) {
      const o = { ...op, parentUuid: parent?.uuid ?? null };
      if (o.action === "create" && !o.keepId) o.data = o.data.map(d => ({ ...d, _id: `made${++this.table.made}`.padEnd(16, "0") }));
      if (o.action !== "create" && refusal(this.world, o)) throw new Error(refusal(this.world, o));
      if (o.action === "update") o.updates = o.updates.map(u => ({ ...u }));
      if (!o.noHook && this.veto(o)) continue;
      ops.push(o);
    }
    if (!ops.length) return [];
    const { errors: answer, handled } = await new Promise(resolve => {
      const { clock } = this.table;
      if (this.dead) return;
      clock.set(() => {
        if (this.dead) return;
        const { errors, done, ghosts = [], half = false } = this.table.receive(this, ops), hold = this.hold?.write === ++this.sent ? this.hold : null;
        const standStill = () => { this.heldUntil = clock.now + hold.ms; };
        if (hold && !hold.replied) standStill();
        if (this.blip === this.sent) this.deafUntil = clock.now + 1000;
        for (const t of this.table.tabs) if (t !== this && !half) t.hear(done);
        if (this.holdAfterGiving && done.some(op => op.action === "create" && op.documentName === "Item")) {
          this.heldUntil = clock.now + this.holdAfterGiving;
          this.holdAfterGiving = 0;
        }
        if (this.deafUntil <= clock.now) clock.set(() => {
          if (this.dead) return;
          const took = [...done, ...ghosts.filter(op => !refusal(this.world, op))];
          for (const op of took) apply(this.world, op);
          this.changed();
          if (hold?.replied) standStill();
          resolve({ errors, handled: took.map(op => (op.data ?? op.updates ?? op.ids).map(d => ({ id: d._id ?? d }))) });
        }, this.latency, this);
      }, this.latency);
    });
    if (answer.length) {
      this.table.shown.push(...answer);
      if (alone) throw new Error(answer[0]);
    }
    return handled;
  }

  #game() {
    const tab = this;
    const users = () => tab.world.users.map(u => wrap(tab, "User", u));
    const setting = key => tab.world.settings.find(s => s._id === key);
    return {
      get user() { return users().find(u => u.id === tab.userId); },
      get users() {
        return { get: id => users().find(u => u.id === id), [Symbol.iterator]: () => users()[Symbol.iterator](), get activeGM() { return users().filter(u => u.isGM && u.active).sort((a, b) => b.role - a.role || (a.id < b.id ? -1 : 1))[0] ?? null; } };
      },
      socket: { id: tab.socketId },
      // ms since the world was launched, an hour before the clock starts: no date
      time: { get serverTime() { return tab.table.clock.now - LAUNCHED; } },
      get actors() { return collection(tab.world.actors, a => wrap(tab, "Actor", a)); },
      get scenes() { return collection(tab.world.scenes, s => wrap(tab, "Scene", s)); },
      get messages() { return collection(tab.world.messages, m => wrap(tab, "ChatMessage", m)); },
      get combats() { return tab.world.combats.map(c => ({ started: c.started, combatants: c.actors.map(who => ({ actorId: who.actorId ?? who, token: who.token ? tab.game.scenes.get(who.scene ?? IDS.scene).tokens.get(who.token) : null })) })); },
      settings: {
        get(scope, key) {
          const s = setting(`${scope}.${key}`);
          if (!s) throw new Error(`"${scope}.${key}" is not a registered game setting`);
          return s.value;
        },
        set: (scope, key, value) => tab.modify([{ action: "update", documentName: "Setting", updates: [{ _id: `${scope}.${key}`, value }] }], { alone: true }),
      },
      modules: new Map([[MODULE, { id: MODULE, active: true }], ["pentaryn-pins", { id: "pentaryn-pins", active: true, api: pinsOf(tab) }]]),
      itempiles: { API: pilesOf(tab) },
    };
  }
}

/** An unlinked copy of a character is not one of its tokens (pentaryn-pins' characterTokens). */
function pinsOf(tab) {
  return {
    settings: () => ({ pinning: tab.world.pinning }),
    pins: () => tab.world.users.filter(u => u.pin).map(u => ({ user: { id: u._id, name: u.name, active: u.active }, actor: { id: u.pin },
      tokens: tab.world.scenes.flatMap(s => s.tokens.filter(t => (t.actorId === u.pin && t.actorLink !== false) || t.flags?.dnd5e?.originalActor === u.pin).map(t => ({ id: t._id, scene: s._id, level: t.level ?? null, form: null }))) })),
  };
}

/** Item Piles' reads: an unlinked pile's flags are its token's. */
function pilesOf(tab) {
  const data = actor => ({ type: "pile", distance: 1, deleteWhenEmpty: "default", shareItemsEnabled: false, shareCurrenciesEnabled: true, ...((actor.token ?? actor).flags?.["item-piles"]?.data ?? {}) });
  const container = (actor, key) => data(actor).type === "container" && data(actor)[key] === true;
  return {
    ITEM_SIMILARITIES: ["name", "type", "system.container"],
    isValidItemPile: actor => data(actor).enabled === true,
    isItemPileLocked: actor => container(actor, "locked"),
    isItemPileClosed: actor => container(actor, "closed"),
    getActorFlagData: data,
    getActorItems: actor => actor.items.filter(i => !["feat", "spell"].includes(i.type) && i._source.system.type?.value !== "natural"),   // a chest: only dropbin's corpses filter "Never loot this" here
    getActorCurrencies: actor => ["pp", "gp", "ep", "sp", "cp"].map(d => ({ type: "attribute", path: `system.currency.${d}`, quantity: actor._source.system.currency?.[d] ?? 0 })).filter(c => c.quantity > 0),
    // the shops (3.3.4): the coin price of one lot without a buyer, in gp, in the shapes the API answers
    QUANTITY_FOR_PRICE_ATTRIBUTE: "flags.item-piles.system.quantityForPrice",
    isItemPileMerchant: actor => data(actor).enabled === true && data(actor).type === "merchant",
    getPricesForItem: item => pricesFor(item, data(item.parent)),
    updateItemPile: (actor, changes) => actor.update(Object.fromEntries(Object.entries(changes).map(([k, v]) => [`flags.item-piles.data.${k}`, v]))),
    tab,
  };
}

function pricesFor(item, { buyPriceModifier = 1 }) {
  const { disableNormalCost, prices = [] } = item.flags["item-piles"]?.item ?? {}, { value = 0, denomination = "gp" } = item._source.system.price ?? {};
  const cost = Math.round(value * { pp: 10, gp: 1, ep: 0.5, sp: 0.1, cp: 0.01 }[denomination] * buyPriceModifier * 100) / 100;
  const other = prices.filter(g => g.length).map(g => ({ basePrices: [], prices: g.map(p => ({ ...p, secondary: true, cost: p.quantity })), priceString: "", totalCost: 0, baseCost: 0, primary: false, maxQuantity: 0, quantity: 1 }));
  if (!disableNormalCost && !cost && !other.length) return [{ free: true, basePrices: [], basePriceString: "", prices: [], priceString: "", totalCost: 0, baseCost: 0, primary: true, maxQuantity: Infinity, quantity: 1 }];
  return [...(disableNormalCost ? [] : [{ basePrices: [], prices: [{ type: "attribute", cost, abbreviation: "{#}GP" }], priceString: `${cost}GP`, totalCost: cost, baseCost: cost, primary: true, maxQuantity: 0, quantity: 1 }]), ...other];
}

/* ── the world ─────────────────────────────────────────────────────────── */

export const PILE = "chest00000000000";
export const PILE_UUID = `Scene.${IDS.scene}.Token.${PILE}`;
export const REQ = "request000000001";
const NAMES = ["bram", "dell", "mira", "sol"];
const uidOf = key => IDS[`u${key[0].toUpperCase()}${key.slice(1)}`];

/** Four heroes in one room round a chest; `items`, `coins`, `actors` (over) by hero; `pile` and `flags` of the chest; `shops`: raw merchant actors. */
export function world({ items = {}, coins = {}, actors = {}, pile = [], pileCoins = {}, pileFlags = {}, hidden = false, pileY = 0, walls = [], combats = [], pinning = true, settings = {}, shops = [] } = {}) {
  const raw = list => list.map(i => ({ ...structuredClone(i), flags: { ...structuredClone(i.flags) } }));
  const hero = key => ({ _id: IDS[key], name: key[0].toUpperCase() + key.slice(1), type: "character", ownership: { default: 0, [uidOf(key)]: 3 }, flags: {},
    system: { currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0, ...coins[key] } }, items: raw(items[key] ?? []), ...structuredClone(actors[key] ?? {}) });
  const ticked = actor => { (actor.flags[MODULE] ??= {}).party ??= { list: LIST, by: null, at: START }; return actor; };
  const token = (key, n) => ({ _id: `t${IDS[key]}`.slice(0, 16), name: key, actorId: IDS[key], actorLink: true, x: n * 100, y: 100, width: 1, height: 1, level: null, flags: {} });
  return {
    pinning, combats, messages: [],
    actors: [...NAMES.map(hero).map(ticked), { _id: "chestbase0000000", name: "Chest", type: "npc", ownership: { default: 2 }, flags: {}, system: { currency: {} }, items: [] },
      ...shops.map(shop => ({ ...structuredClone(shop), items: raw(shop.items) }))],
    users: [{ _id: IDS.gm, name: "Gamemaster", role: 4, active: true, flags: {} }, { _id: "bot0000000000000", name: "Second GM", role: 3, active: true, flags: {} },
      ...NAMES.map(key => ({ _id: uidOf(key), name: `Player ${key}`, role: 1, active: true, pin: IDS[key], flags: {} }))],
    scenes: [{ _id: IDS.scene, name: "Cave", grid: { size: 100, distance: 5 }, walls, tokens: [...NAMES.map(token),
      { _id: PILE, name: "Old Chest", actorId: "chestbase0000000", actorLink: false, hidden, x: 100, y: pileY, width: 2, height: 1, level: null, flags: { "item-piles": { data: { enabled: true, type: "container", distance: 3, ...pileFlags } } },
        own: { _id: "chestbase0000000", name: "Chest", type: "npc", flags: {}, system: { currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0, ...pileCoins } }, items: raw(pile) } }] }],
    settings: Object.entries({ [`${MODULE}.history`]: [], [`${MODULE}.lightWeight`]: 2, [`${MODULE}.newDays`]: 9, [`${MODULE}.tradeInCut`]: 0, [`${MODULE}.helpers`]: "Tobbin", "dnd5e.currencyWeight": true, "item-piles.deleteEmptyPiles": true, ...settings }).map(([_id, value]) => ({ _id, value })),
  };
}

/** `Actor.<hero>.Item.<item>` */
export const itemUuid = (key, name) => `Actor.${IDS[key]}.Item.${rawItem(name)._id}`;

let ready = null;

/** Install the globals once per test file; each tab's code then sees its own `game`. */
export async function sitDown() {
  return ready ??= (async () => {
    const F = await installFoundry({ lang: LANG });
    const real = { game: F.game, setTimeout, clearTimeout, dateNow: Date.now };
    const define = (key, get) => Object.defineProperty(globalThis, key, { get, configurable: true });
    define("game", () => tabNow()?.game ?? real.game);
    define("fromUuidSync", () => uuid => lookUp(tabNow(), uuid));
    // Foundry's own operators: mergeObject above applies them as the server does
    const { ForcedDeletion, ForcedReplacement } = await import(pathToFileURL(`${process.env.FOUNDRY_APP_ROOT ?? DEFAULT_APP}/common/data/operators.mjs`).href);
    define("_del", () => new ForcedDeletion());
    define("_replace", () => ForcedReplacement.create);
    define("Item", () => ({ implementation: { documentName: "Item" } }));
    define("ChatMessage", () => ({ implementation: { documentName: "ChatMessage", create: (data, options) => tabNow().modify([{ ...options, action: "create", documentName: "ChatMessage", data: [data] }], { alone: true }) } }));
    // what the server has, whatever this tab heard of
    CONFIG.DatabaseBackend = { get: ({ documentName }, { parent, query }) => tabNow().server({ documentName, parentUuid: parent?.uuid }, query) };
    foundry.documents.modifyBatch = operations => tabNow().modify(operations);
    const define2 = (key, fn) => define(key, () => (tabNow() ? fn : real[key]));
    define2("setTimeout", (fn, ms) => tabNow().table.clock.set(fn, ms, tabNow()));
    define2("clearTimeout", t => tabNow().table.clock.clear(t));
    Date.now = () => tabNow()?.table.clock.now ?? real.dateNow();
    return F;
  })();
}

function lookUp(tab, uuid) {
  const parts = String(uuid ?? "").split(".");
  const top = { Actor: tab.game.actors, Scene: tab.game.scenes }[parts[0]];
  let doc = top?.get(parts[1]) ?? null;
  for (let i = 2; doc && i < parts.length; i += 2) doc = (parts[i] === "Actor" ? (doc.actor?.id === parts[i + 1] ? doc.actor : null) : doc[parts[i] === "Item" ? "items" : "tokens"]?.get(parts[i + 1])) ?? null;
  return doc;
}

/** Let everything happen that these calls start; the answers of the tabs that lived, in order (null: none). */
export async function play(table, ...calls) {
  const out = calls.map(() => null);
  const started = calls.map((call, n) => Promise.resolve(typeof call === "function" ? call() : call).then(v => { out[n] = v; }, err => { out[n] = { threw: err }; }));
  void started;
  await table.clock.run();
  return out;
}
