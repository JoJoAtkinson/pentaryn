/**
 * The virtual clock of a table: one timeline for the server and every client. Nothing here waits: `advance` jumps from
 * one due timer to the next and lets every promise that hangs on it settle in between, so a 30 s walk is as long as
 * its work, and two runs from one seed do the same things in the same order.
 *
 * Each realm (a client, the server) gets its own `timers()`: its setTimeout, requestAnimationFrame and performance.now
 * run on this clock and stop when the realm is closed.
 *
 * Work takes time too, or code that works in slices of 8 ms would never end a slice. A page has no other way to see
 * that than reading performance.now(), so each read costs the page `realm.cpu` ms: what it spent is added to what it
 * reads, and once the task ends the page is busy until then (its timers, frames and messages wait). Repeatable, and
 * `cpu` is the knob for a slow machine.
 */
/** How often a wait inside a running table looks at its condition (ms), and how often a hidden page's timers run. */
const LOOK = 4, HIDDEN_TICK = 1000;
const macrotask = () => new Promise(resolve => setImmediate(resolve));

export class Clock {
  /** Epoch of the table (2026-12-01T00:00:00Z); performance.now() is `now`. */
  static EPOCH = 1796083200000;
  now = 0;
  /** When set to a list, the real work of each timer and message (ms of this machine, with the promises it set off), not of frames, is noted: { at, realm, ms }; hand.mjs notes its events there too. */
  blocks = null;
  #heap = [];
  #seq = 0;

  #driving = false;
  #held = 0;

  /** Call `fn` at `now + ms`; returns a handle with cancel(). Ties run in the order they were set. `kind`: "timer" or "frame", what a hidden page is slow with. */
  at(ms, fn, realm = null, kind = null) {
    return this.#push({ due: this.now + Math.max(0, Number(ms) || 0), n: ++this.#seq, fn, realm, kind, off: false, cancel() { this.off = true; } });
  }

  #push(t) {
    const h = this.#heap;
    let i = h.push(t) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!later(h[p], t)) break;
      h[i] = h[p]; i = p;
    }
    h[i] = t;
    return t;
  }

  #pop() {
    const h = this.#heap, top = h[0], last = h.pop();
    if (h.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= h.length) break;
        if (c + 1 < h.length && later(h[c], h[c + 1])) c++;
        if (!later(last, h[c])) break;
        h[i] = h[c]; i = c;
      }
      h[i] = last;
    }
    return top;
  }

  /** Let every promise settle, then charge the pages for the work. */
  async #turn() { do await macrotask(); while (this.#held); if (this.#spending.size) this.#charge(); }

  /** Let everything already due and every promise settle, without moving time. */
  async settle() {
    await this.#turn();
    while (this.#heap.length && this.#heap[0].due <= this.now) { this.#run(this.#pop()); await this.#turn(); }
  }

  /** Time stands still until this real work (a page being loaded) is done, however many promises deep it is. */
  async hold(work) { this.#held++; try { return await work; } finally { this.#held--; } }

  /**
   * Move time on by `ms`, or until `done()` holds (checked after every timer). Returns whether it held. Called while
   * another call is already moving time (two people acting at once), it waits its `ms` inside that one.
   */
  async advance(ms, done = null) {
    if (this.#driving) return this.#wait(ms, done);
    this.#driving = true;
    try { return await this.#drive(ms, done); } finally { this.#driving = false; }
  }

  async #wait(ms, done) {
    const end = this.now + ms, sleep = t => new Promise(resolve => { this.at(t, resolve); });
    if (!done) { await sleep(ms); return true; }
    while (!done()) { if (this.now >= end) return false; await sleep(Math.min(LOOK, end - this.now)); }
    return true;
  }

  async #drive(ms, done) {
    const end = this.now + ms;
    await this.settle();
    if (done?.()) return true;
    while (this.#heap.length && this.#heap[0].due <= end) {
      const t = this.#pop();
      if (t.off) continue;
      this.now = Math.max(this.now, t.due);
      const began = this.blocks && performance.now();
      this.#run(t);
      await this.#turn();
      if (t.kind !== "frame") this.blocks?.push({ at: this.now, realm: t.realm?.name, ms: performance.now() - began });
      if (done?.()) return true;
    }
    this.now = Math.max(this.now, end);
    return !done;
  }

  /** What time it is for a realm: the table's, or later while it is busy or has spent some in this task. */
  of(realm) { return realm ? Math.max(this.now, realm.heldUntil ?? 0) + (realm.spent ?? 0) : this.now; }

  /** Charge a realm for this many clock reads, as if it had made them in this task (ready.mjs: what it did before it was handed out). */
  spend(realm, reads) {
    realm.reads = (realm.reads ?? 0) + reads;
    if (realm.cpu && reads) { for (let i = 0; i < reads; i++) realm.spent = (realm.spent ?? 0) + realm.cpu; this.#spending.add(realm); }
  }

  /** The timers a realm has set and not seen yet, in the order they come due. */
  pending(realm) { return this.#heap.filter(t => t.realm === realm && !t.off).toSorted((a, b) => (later(a, b) ? 1 : -1)); }
  /** Set those anew, `by` ms later. */
  postpone(realm, by) {
    const mine = this.pending(realm), rest = this.#heap.filter(t => t.realm !== realm);
    this.#heap = [];
    for (const t of rest) this.#push(t);
    for (const t of mine) this.#push(Object.assign(t, { due: t.due + by, n: ++this.#seq }));
  }

  #spending = new Set();
  #charge() {
    for (const r of this.#spending) { r.busyMs = (r.busyMs ?? 0) + r.spent; r.longestMs = Math.max(r.longestMs ?? 0, r.spent); r.heldUntil = this.of(r); r.spent = 0; }
    this.#spending.clear();
  }

  #run(t) {
    if (t.off || t.realm?.closed) return;
    const until = t.realm?.heldUntil ?? 0;
    if (until > this.now) { t.due = until; this.#push(t); return; }
    if (t.realm?.hidden && t.kind === "frame") { (t.realm.parked ??= []).push(t); return; }
    if (t.realm?.hidden && t.kind === "timer" && this.now % HIDDEN_TICK > 1e-6) { t.due = (Math.floor(this.now / HIDDEN_TICK) + 1) * HIDDEN_TICK; this.#push(t); return; }
    t.fn();
  }

  /** A tab goes behind another (no frames, timers once a second, as Chrome does) or comes back. */
  hide(realm, hidden) {
    realm.hidden = hidden;
    if (hidden) return;
    for (const t of realm.parked ?? []) { t.due = this.now; this.#push(t); }
    realm.parked = [];
  }

  /** The timer globals of one realm. `realm.onError(err)` hears what a timer throws. */
  timers(realm, { fps = 60 } = {}) {
    const live = new Map();
    let id = 0;
    const guard = (fn, args) => { try { const r = fn(...args); if (typeof r?.catch === "function") r.catch(err => realm.onError(err)); } catch (err) { realm.onError(err); } };
    const lag = () => this.of(realm) - this.now;
    const start = (fn, ms, args, every) => {
      const key = ++id;
      const arm = () => live.set(key, this.at(lag() + (Number(ms) || 0), () => { if (every) arm(); else live.delete(key); guard(fn, args); }, realm, "timer"));
      arm();
      return key;
    };
    const stop = key => { live.get(key)?.cancel(); live.delete(key); };
    const frame = 1000 / fps;
    let queue = null;
    return {
      /** A task of the page's own, not a timer: a hidden page runs it at once (scheduler.yield, a message). */
      task: fn => { this.at(lag(), () => guard(fn, []), realm); },
      setTimeout: (fn, ms, ...args) => start(fn, ms, args, false),
      setInterval: (fn, ms, ...args) => start(fn, Math.max(1, Number(ms) || 0), args, true),
      clearTimeout: stop,
      clearInterval: stop,
      requestAnimationFrame: fn => {
        const key = ++id;
        if (!queue) {
          const mine = queue = new Map();
          const due = (Math.floor(this.of(realm) / frame + 1e-9) + 1) * frame;
          this.at(due - this.now, () => { queue = null; for (const [k, f] of mine) if (mine.has(k)) guard(f, [this.now - (realm?.slept ?? 0)]); }, realm, "frame");
        }
        queue.set(key, fn);
        return key;
      },
      cancelAnimationFrame: key => queue?.delete(key),
      now: () => {
        realm.reads = (realm.reads ?? 0) + 1;
        if (realm.cpu) { realm.spent = (realm.spent ?? 0) + realm.cpu; this.#spending.add(realm); }
        return this.of(realm);
      },
      // No two computers' wall clocks agree: `realm.skew` ms off the server's (table.mjs).
      epoch: () => Clock.EPOCH + this.of(realm) + (realm.skew ?? 0),
    };
  }
}

const later = (a, b) => a.due > b.due || (a.due === b.due && a.n > b.n);
