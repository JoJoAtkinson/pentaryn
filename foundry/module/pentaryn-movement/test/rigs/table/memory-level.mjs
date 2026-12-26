/**
 * classic-level (LevelDB on disk) in memory, for the server's own database code (dist/database/backend/level-database).
 * An abstract-level store over a Map; iterators read the keys in order, as LevelDB does.
 */
export function memoryLevel({ AbstractLevel, AbstractIterator }) {
  const sorted = db => [...db.map.keys()].sort();
  const inRange = (k, r) => !((r.gt !== undefined && k <= r.gt) || (r.gte !== undefined && k < r.gte) || (r.lt !== undefined && k >= r.lt) || (r.lte !== undefined && k > r.lte));

  class MemoryIterator extends AbstractIterator {
    constructor(db, opts) {
      super(db, opts);
      let keys = sorted(db).filter(k => inRange(k, opts));
      if (opts.reverse) keys.reverse();
      if (opts.limit >= 0) keys = keys.slice(0, opts.limit);
      this.rows = keys.map(k => [k, db.map.get(k)]);
    }
    async _next() { return this.rows.shift(); }
    async _nextv(n) { return this.rows.splice(0, n); }
    async _all() { return this.rows.splice(0); }
  }

  return class MemoryLevel extends AbstractLevel {
    map = new Map();
    /** The stores that were opened, for whoever wants to put one back as it was (server.mjs settingsOf). */
    static opened = [];
    constructor(location, opts) { super({ encodings: { utf8: true }, seek: false, createIfMissing: true, errorIfExists: true }, opts); this.location = location; MemoryLevel.opened.push(this); }
    static async repair() {}
    async _open() {}
    async _close() {}
    async _get(k) { return this.map.get(k); }
    async _getMany(ks) { return ks.map(k => this.map.get(k)); }
    async _has(k) { return this.map.has(k); }
    async _put(k, v) { this.map.set(k, v); }
    async _del(k) { this.map.delete(k); }
    async _batch(ops) { for (const o of ops) o.type === "del" ? this.map.delete(o.key) : this.map.set(o.key, o.value); }
    async _clear(r) { for (const k of sorted(this)) if (inRange(k, r)) this.map.delete(k); }
    _iterator(opts) { return new MemoryIterator(this, opts); }
    async compactRange() {}
    async approximateSize() { return 0; }
  };
}
