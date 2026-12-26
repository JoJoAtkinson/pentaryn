/**
 * The Foundry server, in a realm of its own: its real document classes and database backend (dist/database), its real
 * activity, user query and pause handling (dist/components/activity.mjs), and its real relay of a module's own socket
 * messages (dist/server/sockets.mjs handleCustomSocket), over an in-memory LevelDB. Not here: HTTP,
 * sessions and logins (a client is seated as its user), file storage, packages, prose-mirror, audio and video.
 */
import { createRequire } from "node:module";
import { join } from "node:path";
import { APP, appRelease, systemManifest } from "./app.mjs";
import { furnish } from "./globals.mjs";
import { memoryLevel } from "./memory-level.mjs";
import { Realm } from "./realm.mjs";

const none = {};
/** The server gives a package's language files with their path from the data root; the manifest has it from the package's folder. */
const served = (pkg, folder) => ({ ...pkg, languages: (pkg.languages ?? []).map(l => ({ ...l, path: `${folder}/${pkg.id}/${l.path}` })) });
/** npm packages the loaded files name but the table never calls. */
const UNUSED = { "nedb-promises": { default: none }, unzipper: { default: none }, "@aws-sdk/client-s3": { S3: class {} } };

export class Server {
  sockets = new Map();

  static async start({ clock, net, seed = 1, world }) {
    const server = new Server();
    await server.#boot({ clock, net, seed });
    await server.stock(world);
    return server;
  }

  /** Up, with an empty world: `stock` fills it. */
  static async empty({ clock, net, seed = 1 }) { const server = new Server(); await server.#boot({ clock, net, seed }); return server; }

  async #boot({ clock, net, seed }) {
    this.clock = clock; this.net = net;
    const d = p => join(APP, "dist", p);
    const realm = this.realm = new Realm("server", {
      standIns: {
        [d("sessions.mjs")]: { default: { getUserSessions: () => [], deactivateUserSession() {}, sessions: new Map() } },
        [d("files/files.mjs")]: { default: class { static standardizePath(p) { return p; } } },
        [d("components/prosemirror.mjs")]: { default: class { static socketListeners() {} } },
        [d("packages/_module.mjs")]: { Module: { getPackages: () => [], get: () => null }, System: none, World: none, warnings: { add() {} }, PACKAGE_TYPE_MAPPING: none },
      },
      resolveBare: (spec, from) => {
        if (spec === "classic-level") return { ClassicLevel: this.store ??= memoryLevel(realm.require("abstract-level", from)) };
        if (spec in UNUSED) return UNUSED[spec];
        // The store makes objects that the documents must take for their own; the rest only handles strings.
        const m = spec === "abstract-level" ? realm.require(spec, from) : createRequire(from)(spec);
        return { ...m, default: m.default ?? m };
      },
    });
    furnish(realm, clock, { seed });
    const release = appRelease(), system = systemManifest();
    realm.define({ global: realm.global, process: { stdout: process.stdout, exit() {}, on() {}, env: {} } });
    const say = realm.global.console;
    realm.define({ logger: { info: say.info, debug: say.debug, warn: say.warn, error: say.error }, packages: { Module: { getPackages: () => [], get: () => null }, warnings: { add() {} } } });
    await realm.module(join(APP, "common/server.mjs"));
    const g = realm.global;
    realm.define({ release: new g.foundry.config.ReleaseData(realm.import(release)), paths: { root: APP, data: "/table", logs: "/table" }, options: { debug: false }, vtt: "FoundryVTT" });
    const db = await realm.module(d("database/database.mjs"));
    const { default: Activity } = await realm.module(d("components/activity.mjs"));
    const { handleCustomSocket } = await realm.module(d("server/sockets.mjs"));
    const { default: DocumentCache } = await realm.module(d("components/document-cache.mjs"));
    const documentTypes = realm.import(system.documentTypes);
    const sys = realm.import(system);
    sys.grid = realm.import({ type: 1, distance: 5, units: "ft", diagonals: 0, ...system.grid }); sys.documentTypes = documentTypes;
    const game = {
      active: true, ready: false, paused: false, release: g.release, users: [], permissions: null, documentCache: new DocumentCache(), system: sys, modules: [],
      world: { id: "table", path: "/table/worlds/table", relationships: { requires: [] }, system: { ...sys, relationships: { requires: [] } }, modules: [] },
      model: this.model = this.#model(realm, documentTypes),
    };
    realm.define({ db, game, config: { sockets: this.sockets, options: {} }, getDocumentClass: db.getDocumentClass });
    realm.define({ express: { io: { to: () => ({ emit: (...a) => this.broadcast(null, ...a) }), emit: (...a) => this.broadcast(null, ...a) } } });
    realm.define({ fromUuid: (await realm.module(d("core/utils.mjs"))).fromUuid });
    for (const cls of db.documents) await cls.connect();
    const first = { Setting: 2, User: 1 };                    // World#migrate's order
    for (const cls of db.documents.toSorted((a, b) => (first[b.name] ?? 0) - (first[a.name] ?? 0))) await cls.migrateDocuments();
    this.db = db; this.game = game; this.Activity = Activity; this.relay = handleCustomSocket;
  }

  /** The settings a world of these documents has once it is open, as a page gets them; the server is left as it was. */
  async settingsOf(world) {
    const { db, game, realm } = this;
    return realm.uncounted(async () => {
      const [{ map }] = this.store.opened, was = [new Map(map), game.activity, game.permissions, game.users, game.ready], timers = new Set(this.clock.pending(realm));
      await this.stock(world);
      const list = JSON.parse(JSON.stringify(await db.Setting.dump()));
      map.clear();
      for (const [k, v] of was[0]) map.set(k, v);
      [, game.activity, game.permissions, game.users, game.ready] = was;
      for (const t of this.clock.pending(realm)) if (!timers.has(t)) t.cancel();
      return list;
    });
  }

  /** Fill the world, and open it. */
  async stock(world) {
    const { db, game, Activity } = this;
    for (const [name, list] of Object.entries(world)) for (const data of list) await this.create(name, data);
    game.activity = new Activity(game.world);
    game.permissions = await db.Setting.getPermissions();
    game.users = await db.User.getUsers();
    game.ready = true;
  }

  /** Every document's sub-types, as World#prepareDataModel makes it. */
  #model(realm, types) {
    const out = {};
    for (const [name, cls] of Object.entries(realm.global.foundry.documents)) {
      const n = cls.documentName ?? name;
      if (!cls.metadata) continue;
      out[n] = {};
      for (const t of cls.metadata.coreTypes ?? []) out[n][t] = {};
      if (cls.hasTypeData) for (const t of Object.keys(types[n] ?? {})) out[n][t] = {};
    }
    return realm.import(out);
  }

  /** Put a document into the database before anybody sits down. */
  async create(name, data) {
    const cls = this.db[name];
    const doc = cls.fromSource(this.realm.import(data), { strict: true });
    await doc.save();
    return doc;
  }

  /** What Game.getData gets on "world" (World#b in dist/packages/world.mjs). */
  async vend(userId, { modules, language = "en" }) {
    const { db, game } = this, system = systemManifest();
    const dump = async (name, opts) => JSON.parse(JSON.stringify(await db[name].dump(opts)));
    return {
      userId, release: appRelease(), model: game.model, paused: game.paused, activeUsers: Object.keys(game.activity?.users ?? {}), modules: modules.map(m => served(m, "modules")),
      world: { id: "table", title: "Table", system: "dnd5e", coreVersion: appRelease().version, systemVersion: system.version, compatibility: { minimum: "14", verified: "14" }, active: true, availability: 1, packs: [] },
      system: { ...served(system, "systems"), availability: 1, packs: [], packFolders: [], strictDataCleaning: false },
      demoMode: false, safeMode: false, addresses: { local: "", remote: "" }, files: { storages: ["public", "data"], s3: null }, options: { language, port: 30000, routePrefix: null, updateChannel: "stable", debug: false },
      packageWarnings: {}, packs: [], coreUpdate: { hasUpdate: false }, systemUpdate: { hasUpdate: false },
      users: await dump("User"), actors: await dump("Actor", { sort: "name" }), cards: await dump("Cards"), messages: await dump("ChatMessage", { sort: "timestamp" }), combats: await dump("Combat"),
      folders: await dump("Folder"), items: await dump("Item"), journal: await dump("JournalEntry"), macros: await dump("Macro"), playlists: await dump("Playlist"), tables: await dump("RollTable"),
      scenes: await dump("Scene", { sort: "name" }), settings: await dump("Setting"),
    };
  }

  /** Seat a client (`loading`: active at once, and greeted so many ms later: his page loads for so long): `socket` is the server's end of its line. The listeners dist/server/sockets.mjs `activate` adds. */
  seat(socket, userId, { loading = 0, ...vendOptions }) {
    const { game, db, Activity } = this;
    socket.userId = userId;
    Object.defineProperty(socket, "user", { configurable: true, get: () => game.users.find(u => u.id === userId) });
    socket.server = { to: () => ({ emit: (...a) => this.broadcast(null, ...a) }) };
    socket.to = () => ({ emit: (...a) => this.broadcast(socket, ...a) });
    this.sockets.set(socket.id, socket);
    socket.on("world", async reply => reply(await this.vend(userId, vendOptions)));
    socket.on("template", (_path, reply) => reply({ html: "<div></div>", success: true }));   // no HTML is ever shown
    socket.on("getWorldStatus", reply => reply(true));
    socket.on("io:reconnect", () => { this.sockets.set(socket.id, socket); Activity._onActivate(socket, true); });
    Activity.socketListeners(socket);
    db.DatabaseBackend.socketListeners(socket);
    db.Scene.socketListeners(socket);
    db.Actor.socketListeners(socket);
    db.Region.socketListeners(socket);
    // Package#registerCustomSocket: a module whose manifest says so gets a channel of its own. The handler answers for who may
    // hear, adds the sender's id and leaves the sender out unless he names himself.
    for (const m of vendOptions.modules) if (m.socket) socket.on(`module.${m.id}`, this.relay.bind(socket, `module.${m.id}`));
    socket.on("disconnect", () => { this.sockets.delete(socket.id); Activity._onActivate(socket, false); });
    this.net.clock.at(loading, () => socket.emit("session", { sessionId: socket.id, userId }));
  }

  broadcast(except, event, ...args) {
    for (const s of this.sockets.values()) if (s !== except) s.emit(event, ...args);
  }

  /** The server's own copy of a document's data: the truth. */
  async source(name, id) { return JSON.parse(JSON.stringify((await this.db[name].get(id)).toObject())); }

  close() { this.realm.close(); }
}
