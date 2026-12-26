// INT2 [declared]: a reply lost with the connection does not stop the ledger. The active GM's page loads
// itself again when a ledger write was under way, and the rows it still held are written once by the next
// page. Each page here is a module graph of its own (?page=n); the server and the tab's storage outlive it.
import { registerHooks } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeUser } from "./kit/foundry-stub.mjs";
import { GM, dropbinWorld, makeActor } from "./fixtures/world.mjs";

const MOD = "pentaryn-dropbin", GM2 = "gmUser0000000002";
registerHooks({
  resolve(spec, context, next) {
    const found = next(spec, context), page = new URL(context.parentURL ?? "file:///").search;
    return page && found.url.startsWith("file:") && !found.url.includes("?") ? { ...found, url: found.url + page } : found;
  },
});

const flush = async () => {
  for (let i = 0; i < 100; i++) await Promise.resolve();
  await new Promise(r => setImmediate(r));
};
/** The browser tab: its storage survives a reload. `full`: nothing more fits in. */
function makeTab() {
  const kept = new Map();
  const tab = { kept, full: false };
  tab.storage = {
    getItem: k => kept.get(k) ?? null,
    removeItem: k => kept.delete(k),
    setItem: (k, v) => { if (tab.full) throw new Error("QuotaExceededError"); kept.set(k, String(v)); },
  };
  return tab;
}
/** The world on the server. `cutAt`: the n-th write from now gets no reply; `lands`: whether it arrived. */
const makeServer = () => ({ log: [], counter: 0, cutAt: 0, lands: true });

let pages = 0;
/** A page load up to `ready`, as `userId`; `record` is its end of the relay. */
async function load(server, tab, { userId = GM, sent = null } = {}) {
  const F = await dropbinWorld();
  F.game.users.set(GM2, makeUser({ id: GM2, name: "Co-GM", isGM: true }));
  F.become({ userId });
  const wire = new Map(), win = new Map();
  const page = { F, wire, win, reloads: 0, warnings: [] };
  game.socket.on = (name, fn) => wire.set(name, fn);
  game.socket.off = name => wire.delete(name);
  globalThis.addEventListener = (name, fn) => win.set(name, fn);
  globalThis.removeEventListener = name => win.delete(name);
  Object.defineProperty(globalThis, "sessionStorage", { value: tab.storage, configurable: true });
  F.foundry.utils = { ...F.foundry.utils, debouncedReload: () => { page.reloads++; } };
  globalThis.socketlib = { registerModule: () => ({
    register: (_name, fn) => { page.record = fn; }, executeAsGM: () => 99,
    executeAsUser: async (...a) => { sent?.push(structuredClone(a)); return 1; },
  }) };
  const { get } = game.settings;
  game.settings.get = (ns, key) => (ns === MOD ? structuredClone(server[key]) : get.call(game.settings, ns, key));
  game.settings.set = async (ns, key, value) => {
    const cut = server.cutAt > 0 && --server.cutAt === 0;
    if (!cut || server.lands) server[key] = structuredClone(value);
    if (cut) await new Promise(() => {});
  };
  page.ann = makeActor(F, { id: "actorAnn00000001", name: "Ann" });
  console.log = () => {};
  console.warn = (...a) => page.warnings.push(a);
  await import(`../dropbin.mjs?page=${++pages}`);
  for (const hook of ["init", "socketlib.ready", "ready"]) F.fire(hook);
  await flush();
  return page;
}
const row = (name, more = {}) => ({ t: Date.now(), reason: "delete", itemName: name, userId: GM, fromActorId: "actorAnn00000001", fromActorName: "Ann", quantity: 1, pileUuid: null, item: { _id: `id${name}`, name }, ...more });
const names = server => server.log.map(e => e.itemName).sort();
const onceEach = (server, expected, label) => {
  assert.deepEqual(names(server), expected, label);
  assert.equal(new Set(server.log.map(e => e.n)).size, server.log.length, `${label}: a number of its own each`);
};

test("a cut at every write, arrived or not: the page reloads, and every row is there once", async () => {
  for (const cutAt of [1, 2, 3, 4]) for (const lands of [true, false]) {
    const label = `write ${cutAt}, ${lands ? "arrived" : "lost"}`;
    const server = Object.assign(makeServer(), { cutAt, lands }), tab = makeTab();
    const page = await load(server, tab);
    for (const name of ["A", "B", "C"]) void page.record(row(name));   // A alone, then B and C in one write
    await flush();
    page.wire.get("disconnect")();
    assert.equal(page.reloads, 0, `${label}: not while there is nothing to load it from`);
    page.wire.get("connect")();
    assert.equal(page.reloads, 1, label);
    void page.record(row("D"));                                         // in the moment before it goes
    page.win.get("pagehide")();
    const next = await load(server, tab);
    onceEach(server, ["A", "B", "C", "D"], label);
    assert.equal(tab.kept.size, 0, `${label}: nothing is kept any longer`);
    next.win.get("pagehide")();
    await load(server, tab);
    onceEach(server, ["A", "B", "C", "D"], `${label}, loaded once more`);
  }
});

test("an idle page is not loaded again, and keeps nothing", async () => {
  const server = makeServer(), tab = makeTab();
  const page = await load(server, tab);
  await page.record(row("A"));
  await flush();
  page.wire.get("disconnect")();
  page.wire.get("connect")();
  page.win.get("pagehide")();
  assert.deepEqual([page.reloads, tab.kept.size, names(server)], [0, 0, ["A"]]);
  game.pentaryn.dropbin.uninstall();
  assert.deepEqual([page.wire.size, page.win.size], [0, 0]);
});

test("another GM wrote the row, and more, while the page was away: not a second time", async () => {
  const server = Object.assign(makeServer(), { cutAt: 1, lands: false }), tab = makeTab();
  const page = await load(server, tab);
  const a = row("A");
  void page.record(a);
  await flush();
  page.win.get("pagehide")();
  server.log = [{ n: 1, ...a }, { n: 2, ...row("X") }];
  server.counter = 2;
  await load(server, tab);
  onceEach(server, ["A", "X"], "written by the other");
});

test("a drop and the delete it finishes stay one row, cut at either write", async () => {
  for (const cutAt of [1, 2, 3, 4]) for (const lands of [true, false]) {
    const server = Object.assign(makeServer(), { cutAt, lands }), tab = makeTab();
    const page = await load(server, tab);
    const sword = { _id: "onAnn", name: "Sword", type: "weapon", system: { quantity: 1 } };
    page.F.fire("item-piles-preTransferItems", page.ann, { itemDeltas: [{ item: sword, quantity: -1 }] });
    void page.record(row("A"));                                         // alone; the sword's two in one write
    void page.record(row("Sword", { item: sword }));
    page.F.fire("item-piles-dropItem", { actor: page.ann }, "Scene.x.Token.y", [{ item: { ...sword, _id: "onPile" }, quantity: -1 }], {});
    await flush();
    page.win.get("pagehide")();
    await load(server, tab);
    assert.deepEqual(server.log.map(e => [e.reason, e.item._id]), [["delete", "idA"], ["drop", "onPile"]], `write ${cutAt}, ${lands ? "arrived" : "lost"}`);
  }
});

test("another GM is the active one by then: he is handed the row, with what tells him it may be there", async () => {
  const server = Object.assign(makeServer(), { cutAt: 1, lands: false }), tab = makeTab(), sent = [];
  const page = await load(server, tab);
  void page.record(row("A"));
  await flush();
  page.win.get("pagehide")();
  await load(server, tab, { userId: GM2, sent });
  assert.deepEqual(sent.map(([name, to, e, opts]) => [name, to, e.itemName, opts]), [["record", GM, "A", { kept: true }]]);
  assert.deepEqual(server.log, []);
});

test("the tab's storage is full: one warning names the rows", async () => {
  const server = Object.assign(makeServer(), { cutAt: 1 }), tab = Object.assign(makeTab(), { full: true });
  const page = await load(server, tab);
  for (const name of ["A", "B"]) void page.record(row(name));
  await flush();
  page.warnings.length = 0;
  page.win.get("pagehide")();
  assert.equal(page.warnings.length, 1);
  assert.match(page.warnings[0][0], /not recorded.*: A from Ann, B from Ann$/);
});
