/**
 * One browser page (or the server) as a V8 context of its own: its own globals, its own copy of every module, as two
 * players' tabs have. Foundry keeps its state in globals and private class fields (game, canvas, CONFIG, Hooks), so
 * this is what lets several clients run unmodified code in one process.
 *
 * ES modules are linked by hand (vm.SourceTextModule, needs --experimental-vm-modules) from absolute paths. The compiled
 * code of the big files is kept per process (V8 code cache), so the second client costs its evaluation only.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";

const texts = new Map();
const read = path => { if (!texts.has(path)) texts.set(path, readFileSync(path, "utf8")); return texts.get(path); };
const compiled = new Map();

/**
 * A promise nobody caught is the page's own business ("Uncaught (in promise)" in its console): the realm its error was
 * made in keeps it. The test runner listens for these too and would fail the running test, so its listener only gets
 * the errors that are nobody's here.
 */
const pages = new Set(), others = new Set();
function onUncaught(err, promise) {
  for (const r of pages) if (err instanceof r.global.Error) return r.onError(err);
  if (!others.size) throw err;
  for (const fn of others) fn.call(process, err, promise);
}
function watchUncaught() {
  for (const fn of process.listeners("unhandledRejection")) if (fn !== onUncaught) { others.add(fn); process.off("unhandledRejection", fn); }
  if (!process.listeners("unhandledRejection").length) process.on("unhandledRejection", onUncaught);
}

export class Realm {
  closed = false;
  heldUntil = 0;
  errors = [];
  #modules = new Map();

  /**
   * `resolveBare(specifier)`: the absolute path of a bare import, or an object of exports to stand in for it.
   * `standIns`: absolute path -> exports, for files of the app that must not run here.
   */
  constructor(name, { globals = {}, resolveBare = () => null, standIns = {} } = {}) {
    this.name = name;
    this.resolveBare = resolveBare;
    this.standIns = standIns;
    this.context = vm.createContext(vm.constants.DONT_CONTEXTIFY, { name });
    this.global = vm.runInContext("globalThis", this.context);
    pages.add(this);
    watchUncaught();
    this.define({ globalThis: this.global, window: this.global, self: this.global, ...globals });
  }

  onError(err) { if (!this.closed) this.errors.push(err); }

  define(props) {
    for (const [k, value] of Object.entries(props)) Object.defineProperty(this.global, k, { value, writable: true, configurable: true, enumerable: false });
  }

  /** Run source text in the realm and return its value (an object of the realm's own prototypes). */
  eval(code, filename = `${this.name}-eval.js`) { return vm.runInContext(code, this.context, { filename }); }

  /** A plain copy of `value` made of the realm's own Object and Array (what arrives over a socket). */
  import(value) { return value === undefined ? undefined : this.parse(JSON.stringify(value)); }
  get parse() { return this.#parse ??= this.eval("JSON.parse"); }
  #parse;

  /** A classic <script src>. */
  script(path) {
    const key = `script:${path}`;
    const s = new vm.Script(read(path), { filename: path, cachedData: compiled.get(key), importModuleDynamically: spec => this.import_(spec, path) });
    if (!compiled.has(key)) compiled.set(key, s.createCachedData());
    return s.runInContext(this.context);
  }

  /** require() of an npm package's CommonJS files inside the realm; node's own modules are the host's. */
  require(spec, from) {
    const req = createRequire(from);
    const path = req.resolve(spec);
    if (!path.startsWith("/")) return req(spec);
    if (this.#cjs.has(path)) return this.#cjs.get(path).exports;
    const m = { exports: {} };
    this.#cjs.set(path, m);
    if (path.endsWith(".json")) return m.exports = this.parse(read(path));
    const fn = vm.compileFunction(read(path), ["module", "exports", "require", "__filename", "__dirname"], { filename: path, parsingContext: this.context });
    fn.call(m.exports, m, m.exports, s => this.require(s, path), path, dirname(path));
    return m.exports;
  }
  #cjs = new Map();

  /** import() of an absolute path: the module's namespace. */
  async module(path) {
    const m = await this.#load(resolve(path));
    if (m.status === "unlinked") await m.link((spec, from) => this.#resolve(spec, from.identifier));
    if (m.status !== "evaluated") await m.evaluate();
    return m.namespace;
  }

  async import_(spec, from) {
    const m = await this.#resolve(spec, from);
    if (m.status === "unlinked") await m.link((s, f) => this.#resolve(s, f.identifier));
    if (m.status !== "evaluated") await m.evaluate();
    return m;
  }

  async #resolve(spec, from) {
    if (/^(\.|\/|file:)/.test(spec)) {
      const clean = spec.replace(/^file:\/\//, "").replace(/[?#].*$/, "");
      return this.#load(clean.startsWith("/") && existsSync(clean) ? clean : resolve(dirname(from), clean));
    }
    const to = this.resolveBare(spec, from);
    if (typeof to === "string") return this.#load(to);
    if (to) return this.#synthetic(spec, to);
    throw new Error(`${this.name}: nothing to import for "${spec}" (from ${from})`);
  }

  #synthetic(spec, exports) {
    if (this.#modules.has(spec)) return this.#modules.get(spec);
    const names = Object.keys(exports);
    const m = new vm.SyntheticModule(names, function() { for (const n of names) this.setExport(n, exports[n]); }, { context: this.context, identifier: spec });
    this.#modules.set(spec, m);
    return m;
  }

  #load(path) {
    if (this.standIns[path]) return this.#synthetic(path, this.standIns[path]);
    if (existsSync(path) && statSync(path).isDirectory()) path = join(path, "_module.mjs");
    if (this.#modules.has(path)) return this.#modules.get(path);
    if (path.endsWith(".json")) return this.#synthetic(path, { default: this.parse(read(path)) });
    const m = new vm.SourceTextModule(read(path), {
      context: this.context, identifier: path, cachedData: compiled.get(path),
      initializeImportMeta: meta => { meta.url = pathToFileURL(path).href; },
      importModuleDynamically: spec => this.import_(spec, path),
    });
    if (!compiled.has(path)) compiled.set(path, m.createCachedData());
    this.#modules.set(path, m);
    return m;
  }

  /** The page is gone: its timers stop, and what its last promises say is nobody's error. */
  close() { this.closed = true; this.#modules.clear(); }
}
