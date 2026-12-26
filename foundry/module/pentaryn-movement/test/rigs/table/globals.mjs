/** The globals every realm gets (client or server): host classes with no state of their own, and the table's clock. */
import { webcrypto } from "node:crypto";

/** mulberry32: a repeatable random in [0, 1). */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const quiet = { log() {}, debug() {}, info() {}, warn() {}, error() {}, group() {}, groupCollapsed() {}, groupEnd() {}, table() {}, trace() {}, dir() {}, time() {}, timeEnd() {}, assert() {} };

/** A console that keeps what the page said: realm.said = [{ level, at, text }]; TABLE_LOG=1 prints it too. */
export function consoleFor(realm, clock) {
  realm.said = [];
  const say = level => (...args) => {
    const text = args.map(a => (a?.stack ? String(a.stack) + (a.cause?.stack ? `\n  cause: ${a.cause.stack}` : "") : typeof a === "object" ? safe(a) : String(a))).join(" ");
    realm.said.push({ level, at: clock.now, text });
    if (process.env.TABLE_LOG && (process.env.TABLE_LOG !== "warn" || level === "warn" || level === "error")) process.stderr.write(`[${clock.now.toFixed(0)}] ${realm.name} ${level}: ${text.slice(0, 1500)}\n`);
  };
  return { ...quiet, log: say("log"), debug: say("debug"), info: say("info"), warn: say("warn"), error: say("error") };
}
const safe = a => { try { return JSON.stringify(a)?.slice(0, 500); } catch { return String(a); } };

/** Define the shared globals of `realm` and put Date, Math.random and crypto on the table's clock and seed. */
export function furnish(realm, clock, { seed = 1, fps = 60 } = {}) {
  const t = clock.timers(realm, { fps });
  // Reseeding goes on after as many numbers as were drawn (each moves mulberry32 by one fixed step): a page made ready
  // before its seed was known (ready.mjs) then draws what it would have drawn with that seed from the start.
  let next = seeded(seed), drawn = 0;
  const random = () => { drawn++; return next(); };
  /** Do `work` in the realm without it counting: the random numbers it draws and the clock reads it makes are put back. */
  realm.uncounted = async work => {
    const was = [next, drawn, realm.reads, realm.spent];
    next = seeded(1);
    try { return await work(); } finally { [next, drawn, realm.reads, realm.spent] = was; }
  };
  realm.reseed = to => { next = seeded((to + Math.imul(drawn, 0x6D2B79F5)) >>> 0); };
  realm.define({
    console: consoleFor(realm, clock),
    URL: class URL extends globalThis.URL {}, URLSearchParams, TextEncoder, TextDecoder, AbortController, AbortSignal, Blob, queueMicrotask, btoa, atob, Buffer, setImmediate,
    setTimeout: t.setTimeout, clearTimeout: t.clearTimeout, setInterval: t.setInterval, clearInterval: t.clearInterval,
    __now: t.epoch, __random: random,
  });
  realm.eval(`{
    const Real = Date, now = __now, random = __random;
    globalThis.Date = class Date extends Real { constructor(...a) { a.length ? super(...a) : super(now()); } static now() { return now(); } };
    Math.random = random;
    globalThis.structuredClone = v => {
      const seen = new Map();
      const copy = x => {
        if (typeof x === "function" || typeof x === "symbol") throw new DOMException("could not be cloned", "DataCloneError");
        if (x === null || typeof x !== "object") return x;
        if (seen.has(x)) return seen.get(x);
        if (x instanceof Real) return new Date(x.getTime());
        if (ArrayBuffer.isView(x)) return x.slice?.() ?? x;
        let out;
        if (Array.isArray(x)) { seen.set(x, out = []); for (const e of x) out.push(copy(e)); }
        else if (x instanceof Map) { seen.set(x, out = new Map()); for (const [k, e] of x) out.set(copy(k), copy(e)); }
        else if (x instanceof Set) { seen.set(x, out = new Set()); for (const e of x) out.add(copy(e)); }
        else { seen.set(x, out = {}); for (const k of Object.keys(x)) out[k] = copy(x[k]); }
        return out;
      };
      return copy(v);
    };
  }`);
  realm.define({
    DOMException,
    crypto: { subtle: webcrypto.subtle, getRandomValues: a => { for (let i = 0; i < a.length; i++) a[i] = Math.floor(random() * 4294967296); return a; },
      randomUUID: () => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(random() * 16).toString(16)) },
    // (`slept`: so long the machine slept, and this count stood still.)
    performance: { now: () => t.now() - (realm.slept ?? 0), timeOrigin: clock.constructor.EPOCH, mark() {}, measure() {}, clearMarks() {}, clearMeasures() {}, getEntriesByName: () => [], getEntriesByType: () => [] },
  });
  return t;
}
