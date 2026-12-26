/**
 * The table: one server, the canvas-less GM bot and any number of players, each a whole Foundry client running the
 * module's own code from `moduleRoot`, on one virtual clock and an in-memory network. Tests write scenarios against it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { installed } from "./app.mjs";
import { Client } from "./client.mjs";
import { Clock } from "./clock.mjs";
import { seeded } from "./globals.mjs";
import { Net } from "./net.mjs";
import { Server } from "./server.mjs";

/** This module, as it is in the working tree, and pentaryn-pins beside it (its right-click menu holds "Move party here"). */
export const HERE_MODULE = fileURLToPath(new URL("../../..", import.meta.url));
export const PINS_MODULE = fileURLToPath(new URL("../../../../pentaryn-pins", import.meta.url));
const moduleIn = root => ({ manifest: JSON.parse(readFileSync(join(root, "module.json"), "utf8")), root });
/** What a page loads, in this order: other people's modules (`others`: ids, app.mjs installed), the module under test, pins. */
export const partsOf = (moduleRoot, others) => [...installed(others), ...[moduleRoot, PINS_MODULE].map(moduleIn)];
export const netSeed = seed => seed ^ 0x5bd1e995;

/**
 * What reading the clock once costs a page (ms; clock.mjs), set by the one live figure on record: on the GPU Chrome of
 * 2026-12-22 the GM's 24 tokens (V04, before f3ab145c) set off 0.8 s after the click and the last 4.2 to 4.7 s after it;
 * at 0.12 the same version does it here in 0.8 and 4.6 s. Four times as much is the live matrix's 4x CPU throttle.
 */
export const CPU = 0.12;

/** How far the pages' wall clocks are off the server's (ms), in the order people first sit down; a reload keeps its computer's. */
const SKEWS = [400, -900, 1300, 700, -1600];

/** From pressing F5 until the old page is gone (ms): its timers still run meanwhile. */
export const UNLOADING = 250;

export class Table {
  clients = [];

  /**
   * `world`: { User: [...], Actor: [...], Scene: [...] }. `moduleRoot`: the version of the module to run. `others`: ids of
   * installed modules to load beside it. `lines`, `timeOff`: one person's line, and how far off his server time is (net.mjs).
   */
  static async open({ world, moduleRoot = HERE_MODULE, others = [], seed = 1, latency = 20, jitter = 0, lines = {}, timeOff = {}, fps = 60, cpu = CPU, ready = null } = {}) {
    if (ready) return ready.open({ world, seed, latency, jitter, lines, timeOff, cpu });
    const t = new Table();
    t.clock = new Clock();
    t.random = seeded(seed);
    Object.assign(t, { seed, fps, cpu });
    t.net = new Net(t.clock, seeded(netSeed(seed)));
    Object.assign(t.net, { latency, jitter, lines, timeOff });
    t.modules = partsOf(moduleRoot, others);
    t.server = await Server.start({ clock: t.clock, net: t.net, seed, world });
    return t;
  }

  /** The modules as the server tells a page of them. */
  get vended() { return this.modules.map(({ manifest }) => ({ ...manifest, active: true, availability: 1, packs: [], packFolders: [] })); }

  /** Someone opens the game: resolves when their page is ready. `loading`: for so long (ms) everybody has him as active, and his page does nothing yet. */
  async sit(userId, { name = userId, canvas = true, cpu = this.cpu, loading = 0 } = {}) {
    const again = this.clients.filter(c => c.name === name).length, call = again ? `${name}#${again + 1}` : name, seed = this.seed * 7919 + this.clients.length, kept = this.clients.findLast(c => c.name === name)?.storages;
    const skew = SKEWS[[...new Set([...this.clients.map(c => c.name), name])].indexOf(name) % SKEWS.length];
    // A page made ready before the case was known (ready.mjs), or one that loads now.
    let client = await this.ready?.page({ user: userId, name, call, canvas, cpu, seed, kept });
    let line = client?.line;
    if (client) client.realm.skew = skew;
    else {
      client = new Client({ table: this, user: userId, name, canvas, cpu, modules: this.modules, fps: this.fps, seed, kept });
      client.realm.skew = skew;
      line = this.net.connect(call, client.realm, this.server.realm);
      await this.clock.hold(client.load(line.client));
    }
    this.server.seat(line.server, userId, { modules: this.vended, loading });
    this.clients.push(client);
    const up = await this.until(() => client.ready, 60000);
    if (!up || (canvas && !client.g.canvas.ready)) {
      const why = [...client.errors.map(e => e?.stack ?? e), ...client.realm.said.filter(s => s.level === "error").map(s => s.text)].join("\n");
      throw new Error(`${name}: ${up ? "no canvas" : "not ready after a minute"}\n${why}`);
    }
    await this.run(250);                                       // the first frames: tokens stand where they are
    return client;
  }

  /** F5: the page goes, and after `ms` of loading the same person sits down again. Resolves to the new client. */
  async reload(client, { ms = 2500 } = {}) {
    await client.leave(UNLOADING);
    await this.run(ms - UNLOADING);
    return this.sit(client.user, { name: client.name, canvas: client.canvas, cpu: client.realm.cpu });
  }

  /** Let `ms` of table time pass. */
  run(ms) { return this.clock.advance(ms); }
  /** Let time pass until `done()` holds; false when it does not within `ms`. */
  until(done, ms = 30000) { return this.clock.advance(ms, done); }

  /** The server's tokens: { id: { name, x, y } }, what every client ends up with. */
  async tokens(sceneId) {
    // Asked four times a second by whoever waits for the end, and to read a scene is to build all its documents: what
    // changed there has been told to the pages.
    const { sent } = this.net;
    if (this.#seen?.sent !== sent || this.#seen.sceneId !== sceneId) this.#seen = { sent, sceneId, tokens: await this.#tokens(sceneId) };
    return structuredClone(this.#seen.tokens);
  }
  #seen = null;
  async #tokens(sceneId) {
    const { tokens } = await this.server.db.Scene.get(sceneId);              // not `source`: that copies every wall too
    return Object.fromEntries([...tokens].map(({ _source: t }) => [t._id, { name: t.name, x: t.x, y: t.y }]));
  }

  /** Everything any page threw or logged as an error, "name: text". */
  get errors() {
    return this.clients.flatMap(c => [...c.errors.map(e => e?.stack ?? String(e)), ...c.realm.said.filter(s => s.level === "error").map(s => s.text)].map(t => `${c.name}: ${t}`));
  }

  /** Who sits there now. */
  get present() { return this.clients.filter(c => !c.gone); }

  close() { for (const c of this.clients) c.close(); this.server.close(); }
}
