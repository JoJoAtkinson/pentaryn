/**
 * One player's (or the GM bot's) browser tab: a realm with the page's scripts loaded in the page's order, the files the
 * real game view names (dist/server/express.mjs CORE_VIEW_SCRIPTS and CORE_VIEW_MODULES, then the system, then the
 * module under test), and Foundry's own start: its DOMContentLoaded handler makes the Game, asks the server for the
 * world, runs init, setup and ready, and draws the canvas.
 *
 * What is not Foundry's here: the DOM (dom.mjs), WebGL (gl.mjs), jQuery, fetch (reads the installed files), drawing a
 * frame (transforms only, no draw calls), rendering applications (ui.* exist, their HTML does not), sound, fonts.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { APP, DATA, SYSTEM } from "./app.mjs";
import { furnish } from "./globals.mjs";
import { Realm } from "./realm.mjs";
import { takeShortcuts } from "./shortcuts.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPTS = ["node_modules/handlebars/dist/handlebars.min.js", "node_modules/handlebars-intl/dist/handlebars-intl.min.js", "node_modules/pixi.js/dist/pixi.min.js",
  "node_modules/@pixi/particle-emitter/dist/particle-emitter.min.js", "node_modules/@pixi/graphics-smooth/dist/pixi-graphics-smooth.js", "node_modules/@pixi/basis/dist/basis.min.js", "public/scripts/clipper/clipper.js",
  "public/scripts/earcut-edges/earcut-edges.js", "node_modules/showdown/dist/showdown.min.js", "node_modules/spark-md5/spark-md5.min.js"];

/** MessageChannel as far as a page uses it to put work off to its next task: a post to one port is a task for the other. */
const channelOf = (realm, task) => class MessageChannel {
  constructor() {
    const [a, b] = [this.port1, this.port2] = [0, 1].map(() => ({ onmessage: null, shut: false, start() {}, close() { this.shut = true; } }));
    for (const [from, to] of [[a, b], [b, a]]) from.postMessage = data => { const copy = realm.import(data); task(() => { if (!from.shut && !to.shut) to.onmessage?.({ data: copy }); }); };
  }
};

export class Client {
  /** `modules`: [{ manifest, root }], loaded from `root` (the version under test). `canvas` false: core.noCanvas, as the GM bot. */
  constructor({ table, user, name, canvas = true, modules, fps = 60, seed, cpu = 0, kept = null }) {
    Object.assign(this, { table, user, name, modules, canvas, fps, kept });
    this.realm = new Realm(name);
    this.realm.cpu = cpu;
    this.toasts = [];
    furnish(this.realm, table.clock, { seed, fps });
  }

  /** What this player has explored: a rule, (point) => boolean, or "seen": the squares their tokens have seen the middle of so far. */
  explored = () => true;
  #seen = new Set();
  #told = null;
  #look() {
    const { canvas } = this.g, known = this.#seen.size, { sceneRect: r, size } = canvas.dimensions, seen = [...canvas.effects.visionSources].filter(v => v.active).map(v => v.los).filter(Boolean);
    if (this.explored !== "seen") return;
    for (let y = r.y + size / 2; y < r.bottom; y += size) for (let x = r.x + size / 2; x < r.right; x += size) if (!this.#seen.has(`${x},${y}`) && seen.some(p => p.contains(x, y))) this.#seen.add(`${x},${y}`);
    // (As Foundry does, once it has read the pixels back.)
    if (this.#seen.size > known) this.#told ??= this.g.setTimeout(() => { this.#told = null; canvas.fog.dispatchEvent(new this.g.Event("explored")); }, 500);
  }
  #explored(p) {
    if (this.explored !== "seen") return !!this.explored(p);
    const { size } = this.g.canvas.dimensions, mid = v => (Math.floor(v / size) + 0.5) * size;
    return this.#seen.has(`${mid(p.x)},${mid(p.y)}`);
  }

  get g() { return this.realm.global; }
  get game() { return this.g.game; }
  get errors() { return this.realm.errors; }

  /** Run a function of the test's inside this client: `fn(globalThis of the client)`. */
  do(fn) { return fn(this.g); }

  /** The placeable of a token on this page, and the module's public API here. */
  token(id) { return this.g.canvas.tokens.get(id); }
  get api() { return this.game.pentaryn.movement; }

  /** Data to hand to Foundry in there: it takes only its own realm's plain objects for plain ({ ds: 0 } made in a test is not). */
  data(value) { return this.realm.import(value); }

  /** Everything the page loads, and Foundry's start. `before()` runs when the scripts are in and the start has not begun. */
  async load(socket, before = () => {}) {
    const { realm, table } = this;
    this.socket = socket;
    const jq = new Proxy(function jQuery() {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : k === "length" ? 0 : k === Symbol.iterator ? [][Symbol.iterator].bind([]) : jq), apply: () => jq });
    const silent = new Proxy(function () {}, { get: (_t, k) => (k === "then" || typeof k === "symbol" ? undefined : k === "state" ? "running" : silent), apply: () => silent, set: () => true });
    realm.define({
      $: jq, jQuery: jq, SIGNED_EULA: true, ROUTE_PREFIX: "", MESSAGES: null,
      fetch: async url => this.#fetch(String(url?.url ?? url)),
      reportError: err => realm.onError(err),
      requestAnimationFrame: null, cancelAnimationFrame: null,
      io: { connect: () => socket },
      AudioContext: class AudioContext { constructor() { return silent; } },
    });
    const t = table.clock.timers(realm, { fps: this.fps });
    realm.define({ requestAnimationFrame: t.requestAnimationFrame, cancelAnimationFrame: t.cancelAnimationFrame, requestIdleCallback: fn => t.setTimeout(() => fn({ didTimeout: false, timeRemaining: () => 10 }), 1), cancelIdleCallback: t.clearTimeout });
    realm.define({ scheduler: { yield: () => new Promise(resolve => { t.task(resolve); }) } });
    realm.define({ MessageChannel: channelOf(realm, t.task) });
    for (const n of ["AudioNode", "BiquadFilterNode", "ConvolverNode", "GainNode", "AudioBufferSourceNode", "MediaElementAudioSourceNode"]) realm.define({ [n]: realm.eval(`(class ${n} {})`) });
    const dom = await realm.module(join(HERE, "dom.mjs"));
    dom.installDom();
    await realm.module(join(HERE, "gl.mjs"));
    this.g.location.reload = () => { this.reloading = true; };       // Foundry's own, after 5 s without the server (play.mjs acts on it)
    this.kept?.forEach((list, i) => { for (const [k, v] of list) [this.g.localStorage, this.g.sessionStorage][i].setItem(k, v); });
    if (!this.canvas) this.g.localStorage.setItem("core.noCanvas", "true");
    for (const s of SCRIPTS) realm.script(join(APP, s));
    this.foundry = await realm.module(join(APP, "public/scripts/foundry.mjs"));
    this.#noPixels();
    this.#quietUI();
    takeShortcuts(this);
    await realm.module(join(SYSTEM, "dnd5e.mjs"));
    // No compendiums here, so none of the journal pages dnd5e reads its spell lists from.
    this.g.dnd5e.registry.spellLists.register = async () => {};
    for (const m of this.modules) for (const file of m.manifest.esmodules ?? []) await realm.module(join(m.root, file));
    before();
    this.g.dispatchEvent(new this.g.Event("DOMContentLoaded"));
    return this;
  }

  /** No texture is decoded and no frame is painted; the scene graph and its transforms are PIXI's own. */
  #noPixels() {
    const { PIXI, foundry } = this.g;
    const { TextureLoader } = foundry.canvas;
    TextureLoader.initializeBasisTranscoder = async () => {};
    TextureLoader.prototype.loadTexture = async function loadTexture(src) {
      const blank = new PIXI.BaseTexture(null).setRealSize(100, 100);
      blank.resource = { source: null, valid: true, bind() {}, unbind() {}, destroy() {}, dispose() {} };
      this.setCache(src, blank);
      return blank;
    };
    // Explored fog is pixels read back from the GPU: here it is a rule of the test's (client.explored), never saved.
    const client = this;
    this.g.CONFIG.Canvas.fogManager = class TableFog extends this.g.CONFIG.Canvas.fogManager {
      #sprite;
      get sprite() { if (!this.#sprite || this.#sprite.destroyed) this.#sprite = this._createExplorationObject(PIXI.Texture.EMPTY); return this.#sprite; }   // each scene drawn destroys the last one's
      get initialized() { return true; }
      async initialize() {} async load() {} async clear() {} async save() {} commit() {} destroy() {}
      isPointExplored(point) { return client.#explored(point); }
    };
    this.g.Hooks.on("sightRefresh", () => this.#look());
    foundry.canvas.placeables.tokens.TokenRing.createAssetsUVs = () => {};
    // One frame: everything PIXI's own render does around the draw calls, none of the draw calls.
    PIXI.ObjectRendererSystem.prototype.render = function render(object, { renderTexture, skipUpdateTransform } = {}) {
      if (renderTexture) return;
      this.renderer.emit("prerender");
      this.lastObjectRendered = object;
      if (!skipUpdateTransform) { const parent = object.enableTempParent(); object.updateTransform(); object.disableTempParent(parent); }
      this.renderer.emit("postrender");
    };
  }

  /** Applications exist and answer, but no HTML is made: a render only does what the application's own data needs. */
  #quietUI() {
    const { foundry } = this.g, { ApplicationV2 } = foundry.applications.api;
    const seen = new WeakMap(), doc = this.g.document;
    ApplicationV2.prototype.render = async function render(options = {}) {
      const first = !seen.has(this);
      if (first) seen.set(this, doc.createElement("div"));
      if (typeof options === "object" && this instanceof foundry.applications.ui.SceneControls) this._configureRenderOptions({ ...options, isFirstRender: first, parts: [] });
      return this;
    };
    Object.defineProperty(ApplicationV2.prototype, "element", { configurable: true, get() { return seen.get(this) ?? null; } });
    foundry.canvas.layers.ControlsLayer.prototype.drawOffscreenPing = async () => false;      // an arrow at the window's edge: asks the sidebar how wide it is drawn
    foundry.appv1.api.Application.prototype.render = function render() { return this; };
    const toasts = this.toasts, clock = this.table.clock;
    foundry.applications.ui.Notifications.prototype.notify = function notify(message, type = "info", { localize = false, format } = {}) {
      const text = format ? this.game?.i18n?.format(message, format) ?? _format(message, format) : localize ? game_().i18n.localize(message) : String(message?.message ?? message);
      toasts.push({ at: clock.now, type, text });
      return { id: toasts.length, update() {}, remove() {} };
    };
    const game_ = () => this.g.game, _format = (m, f) => this.g.game.i18n.format(m, f);
  }

  /** Files of the app, the system and the module, as the server would serve them; an image is a name with no pixels. */
  #fetch(url) {
    const path = decodeURIComponent(url.replace(/^https?:\/\/[^/]+/, "").replace(/[?#].*$/, "")).replace(/^\//, "");
    const mod = this.modules.find(m => path.startsWith(`modules/${m.manifest.id}/`));
    const file = [mod && join(mod.root, path.slice(`modules/${mod.manifest.id}/`.length)), join(APP, "public", path), join(APP, path), join(DATA, path)].find(f => f && existsSync(f));
    const image = /\.(webp|png|jpe?g|svg|avif|webm|mp4|basis|ktx2)$/i.test(path);
    const text = () => (image && !path.endsWith(".svg") ? "" : readFileSync(file, "utf8"));
    const ok = image || !!file;
    return { ok, status: ok ? 200 : 404, statusText: ok ? "OK" : `Not Found: ${path}`, url, headers: { get: () => null }, clone() { return this; },
      text: async () => text(), json: async () => this.realm.parse(text()), blob: async () => new Blob([]), arrayBuffer: async () => new ArrayBuffer(0) };
  }

  /** The tab goes behind another, or comes back: no frames, slow timers, and the page is told. */
  hide(hidden = true) {
    const doc = this.g.document;
    this.table.clock.hide(this.realm, hidden);
    Object.assign(doc, { hidden, visibilityState: hidden ? "hidden" : "visible" });
    doc.dispatchEvent(new this.g.Event("visibilitychange", { bubbles: true }));
  }

  /**
   * The tab is closed (`ms` 0), or loads the page again: `beforeunload` comes first and socket.io closes the line with it
   * (Game's `closeOnBeforeunload`), but the old page's timers go on for `ms`, until the new one starts to arrive.
   */
  async leave(ms = 0) {
    const { g } = this;
    this.gone = true;
    g.dispatchEvent(new g.BeforeUnloadEvent("beforeunload", { cancelable: true }));
    this.socket.leave();
    if (ms) await this.table.run(ms);
    g.dispatchEvent(new g.Event("pagehide"));
    this.close();
  }

  /** What the browser keeps of this tab for its next page: [localStorage, sessionStorage]. */
  get storages() { return [this.g.localStorage, this.g.sessionStorage].map(s => Array.from({ length: s.length }, (_, i) => [s.key(i), s.getItem(s.key(i))])); }

  /** This player's line goes down, and comes back (the server's messages meanwhile are lost to it). */
  offline() { this.socket.cut(); }
  online() { this.socket.mend(); }

  get ready() { return !!this.g.game?.ready; }
  close() { this.realm.close(); }
}
