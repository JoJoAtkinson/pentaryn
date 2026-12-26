/**
 * A table made ready before anybody knows what will be played at it: the server is up with an empty world, and some
 * pages have loaded every script and gone through Foundry's own start up to the moment it builds the world's documents
 * (Game#setupGame), the same for every user and every map. `open` then fills the world and takes the seed, the line and
 * the page speed; each `sit` takes one of the pages, which is greeted and asks for the world over the wire as a new page
 * does, and goes on from there.
 *
 * It plays exactly like a table that loads its pages on the spot: what a page drew from its random source and how often
 * it read its clock before the world came is made up for (realm.reseed, clock.spend, clock.postpone). same.cases.mjs and
 * `run.mjs --same <n>` compare the two.
 *
 * A ready table is for one use. copies.mjs makes as many of it as are wanted.
 */
import { Client } from "./client.mjs";
import { Clock } from "./clock.mjs";
import { seeded } from "./globals.mjs";
import { Net } from "./net.mjs";
import { Server } from "./server.mjs";
import { CPU, HERE_MODULE, Table, netSeed, partsOf } from "./table.mjs";
import { warmPage, warmServer } from "./warm.mjs";
import { world } from "./worlds.mjs";

const settingsOf = list => JSON.stringify(list.map(s => [s.key, s.value, s.user ?? null]).sort());

export class Ready {
  #pages = [];
  #warm = true;
  /** Who sat down at a page that had to load, because none was ready. */
  onTheSpot = [];
  /** What the settings of the world are when the first page opens it, and once a GM's page has been there. */
  #settings = [];

  /** `others`: other people's modules beside ours; `settings`: the world's own, where the cases to come have some (a page is of use only to a world with the same). `canvases`: how many pages with a canvas (players, GMs), `bots`: without. More can sit down than that: they load on the spot. */
  static async make({ moduleRoot = HERE_MODULE, others = [], settings = {}, canvases = 1, bots = 1, fps = 60, warm = true } = {}) {
    const r = new Ready(), t = r.table = new Table();
    t.clock = new Clock();
    t.net = new Net(t.clock, seeded(0));
    t.net.latency = 0;
    Object.assign(t, { fps, modules: partsOf(moduleRoot, others), ready: r });
    t.server = await Server.empty({ clock: t.clock, net: t.net, seed: 0 });
    const first = await t.server.settingsOf(world({ settings }));
    r.#settings = [[...first, { ...first[0], _id: "firstRun00000000", key: "dnd5e.firstRun", value: "false" }], first];
    r.#warm = warm;
    if (warm) await warmServer(t.server);
    for (let i = 0; i < bots; i++) await r.add(false);
    for (let i = 0; i < canvases; i++) await r.add();
    return r;
  }

  /** Make one more page ready. */
  async add(canvas = true) {
    const page = await this.#load(canvas);
    if (this.#warm) await warmPage(page.client);
    if (this.table.clock.now) throw new Error(`time passed while a page was made ready: ${this.table.clock.now} ms`);
    this.#pages.push(page);
  }

  async #load(canvas) {
    const t = this.table, client = new Client({ table: t, user: null, name: "a page", canvas, modules: t.modules, fps: t.fps, seed: 0 }), settings = this.#settings[canvas ? 0 : 1];
    const line = t.net.connect("a page", client.realm, t.server.realm), page = { client, canvas, reads: [], sent: [], settings };
    line.server.on("world", async reply => reply({ ...await t.server.vend("nobody", { modules: t.vended }), settings }));
    line.server.on("template", (_path, reply) => reply({ html: "<div></div>", success: true }));
    // What it sends on the way (it asks for its templates) goes over the wire again when it is handed out: see `page`.
    line.client.emit = (event, ...args) => { event === "world" ? page.reads.push(client.realm.reads ?? 0) : page.sent.push({ after: client.realm.reads ?? 0, event, args }); return Object.getPrototypeOf(line.client).emit.call(line.client, event, ...args); };
    await client.load(line.client, () => {
      const Game = client.foundry.Game.prototype, { setupGame } = Game;
      Game.setupGame = async function() {
        Game.setupGame = setupGame;
        page.reads.push(client.realm.reads ?? 0);
        await new Promise(go => { page.go = go; });
        return setupGame.call(this);
      };
    });
    // Its start is a chain of promises, so many turns long: greet it when it listens, and let it come as far as it goes.
    const turns = async done => { for (let i = 0; i < 1000 && !done(); i++) await t.clock.settle(); };
    await turns(() => line.client.hears("session"));
    line.server.emit("session", { sessionId: "nobody", userId: "nobody" });
    await turns(() => page.go);
    if (!page.go) throw new Error(`a page did not come to the point where it is ready: ${client.errors.map(e => e?.stack ?? e).join("\n")}`);
    for (const event of ["world", "template"]) line.server.off(event);
    delete line.client.emit;
    client.line = line;
    return page;
  }

  /** Fill the world: from here on it is a table like any other. */
  async open({ world: docs, seed, latency = 20, jitter = 0, lines = {}, timeOff = {}, cpu = CPU }) {
    const t = this.table;
    if (this.used) throw new Error("this table has been played at");
    this.used = true;
    Object.assign(t, { seed, cpu, random: seeded(seed) });
    Object.assign(t.net, { latency, jitter, lines, timeOff, random: seeded(netSeed(seed)), sent: 0 });
    t.server.realm.reseed(seed);
    await t.server.stock(docs);
    return t;
  }

  /** A page for this person: the client, its `line` waiting for the server's greeting. Null when none fits. */
  async page({ user, name, call, canvas, cpu, seed, kept = [] }) {
    // Settings are read while a page starts: one that started with others, or without what its tab has `kept`, is of no use.
    const t = this.table, now = settingsOf(await t.server.db.Setting.dump()), i = kept.some(storage => storage.length) ? -1 : this.#pages.findIndex(p => p.canvas === canvas && settingsOf(p.settings) === now);
    if (i < 0) { this.onTheSpot.push(name); return null; }
    const [{ client, go, sent, reads: [greeted, all] }] = this.#pages.splice(i, 1), { realm, line } = client;
    Object.assign(client, { user, name });
    Object.assign(realm, { name, cpu, reads: 0 });
    realm.reseed(seed);
    line.client.id = call; line.server.id = `server:${call}`;
    line.client.owner = line.server.owner = name;
    t.clock.postpone(realm, t.clock.now);
    t.clock.spend(realm, greeted);
    line.client.instead = (event, session) => {
      if (event !== "session") return;                       // nobody listens yet
      line.client.instead = null;
      line.client.session = session;
      line.client.emit("world", data => {
        let done = greeted;
        const upTo = reads => { t.clock.spend(realm, reads - done); done = reads; };
        for (const { after, event, args } of sent) { upTo(after); line.client.emit(event, ...args.map(a => (typeof a === "function" ? () => {} : a))); }
        upTo(all);
        const { game } = client;
        Object.defineProperty(game, "data", { value: data, writable: false });
        Object.defineProperty(game, "userId", { value: user, writable: false });
        go();
      });
    };
    return client;
  }
}
