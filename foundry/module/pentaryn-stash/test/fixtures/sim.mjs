/**
 * A tiny world that applies an Intent the way the glue does: one operation per round trip, `keepId`
 * creates (an id that exists is left alone), absolute numbers with their stamp. Tests interrupt it,
 * run two tabs over it, and count what is left.
 */
import { decideIntent, itemOf } from "../../stash-core.mjs";

export class World {
  /** @param {Record<string, { items: object[], coins?: object }>} actors  uuid → ItemCuts and coins */
  constructor(actors) {
    this.actors = new Map(Object.entries(structuredClone(actors)).map(([uuid, a]) => [uuid, { coins: {}, stamp: null, markers: {}, ...a }]));
  }

  item(uuid, id) {
    return this.actors.get(uuid)?.items.find(i => i.id === id) ?? null;
  }

  doc(uuid) {
    const [actor, item] = uuid.split(".Item.");
    return item ? this.item(actor, item) : this.actors.get(uuid) ?? null;
  }

  get seen() {
    return {
      actor: uuid => this.actors.has(uuid),
      item: (uuid, id) => { const i = this.item(uuid, id); return i && { quantity: i.quantity, stamp: i.flag.stamp }; },
      purse: uuid => { const d = this.doc(uuid); return d && { coins: d.coins, stamp: d.flag?.stamp ?? d.stamp ?? null }; },
    };
  }

  /** The round trips one tab makes for what the intent still needs, in the contract's order. */
  steps(intent, opts) {
    const d = decideIntent(intent, this.seen, opts);
    const copies = d.create.map(c => [c, c.source === null ? itemOf({ _id: c.id, type: "container", name: "Purse", system: { currency: c.coins } }) : structuredClone(this.item(intent.from, c.source))]);
    const byActor = Object.groupBy(copies, ([c]) => c.to);
    const steps = [];
    for (const [uuid, rows] of Object.entries(byActor)) {
      steps.push(() => {
        for (const [c, copy] of rows) {
          if (this.item(uuid, c.id) || !this.actors.has(uuid)) continue;
          this.actors.get(uuid).items.push({ ...copy, id: c.id, quantity: c.quantity, container: c.parent, equipped: false, attuned: false, frozen: true,
            flag: { shared: false, since: null, group: null, purse: false, stamp: null, ...c.flag, knownBy: Object.keys(c.flag.knownBy ?? {}) } });
        }
      });
    }
    const set = (doc, coins) => { if (!doc) return; Object.assign(doc.coins, coins); if (doc.flag) doc.flag.stamp = intent.id; else doc.stamp = intent.id; };
    for (const r of d.raise) steps.push(() => { const i = this.item(r.to, r.id); if (i) { i.quantity = r.quantity; i.flag.stamp = intent.id; } });
    for (const c of d.coins.filter(x => x.side === "in")) steps.push(() => set(this.doc(c.doc), c.set));
    for (const m of d.mark) steps.push(() => { this.actors.get(m.actor).markers[m.marker.id] = m.marker; });
    for (const m of d.unmark) steps.push(() => { delete this.actors.get(m.actor)?.markers[m.id]; });
    const from = this.actors.get(intent.from);
    const less = d.reduce.filter(r => r.quantity > 0), gone = d.reduce.filter(r => r.quantity <= 0).map(r => r.id);
    if (less.length) steps.push(() => { for (const r of less) { const i = this.item(intent.from, r.id); if (i) { i.quantity = r.quantity; i.flag.stamp = intent.id; } } });
    if (gone.length) steps.push(() => { from.items = from.items.filter(i => !gone.includes(i.id)); });
    for (const c of d.coins.filter(x => x.side === "out")) steps.push(() => set(this.doc(c.doc), c.set));
    return { action: d.action, steps, lost: d.lost };
  }

  run(intent, opts) {
    const { action, steps } = this.steps(intent, opts);
    if (action === "finish") for (const s of steps) s();
    return action;
  }

  /** name → pieces, over everybody. */
  count() {
    const out = {};
    for (const a of this.actors.values()) for (const i of a.items) if (!i.flag.purse) out[i.name] = (out[i.name] ?? 0) + i.quantity;
    return out;
  }

  coins(denom = "gp") {
    let n = 0;
    for (const a of this.actors.values()) n += (a.coins[denom] ?? 0) + a.items.reduce((s, i) => s + (i.coins?.[denom] ?? 0), 0);
    return n;
  }
}
