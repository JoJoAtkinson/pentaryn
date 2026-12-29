/**
 * Pentaryn Stash — UI: what the stash window does on To sell, Market and Party. A part of StashApp (stash-app.mjs), split
 * off by size: it uses the window's ask(), send(), readMarket() and `market`, and gets the same `deps`.
 */

import { writer } from "./settings.mjs";

/**
 * @param {Function} Base  the application class under StashApp
 * @param {{ deps: object, toast: (level: string, message: string) => void }} given  stash-app.mjs's own
 */
export const marketActions = (Base, { deps, toast }) => class extends Base {
  marketContext(context) {
    const { marketPane, sellPane, gmLine, priceLabels } = deps.market;
    const pane = (this.tab === "sell" ? sellPane : marketPane)(this.market, { now: Date.now(), gm: context.gm, noGM: !writer(), busy: this.busy });
    const raise = this.tab === "market" ? gmLine(this.market) : null;
    return { ...context, ...pane, labels: { ...context.labels, ...pane.labels }, ownBusy: this.busy.has("own"), gmLine: raise, prices: raise && priceLabels().button };
  }

  /* ── the party market ────────────────────────────────────────────────── */

  /** The wish of the row `target` is in, if any. */
  wishIdOf(target) {
    return target?.closest?.("[data-wish]")?.dataset.wish;
  }

  /** Change a wish: its list, its place (`before`), how many. */
  wish(id, change) {
    return this.send(id, api => api.wish.set({ wish: id, ...change }));
  }

  /** Take a wish off both lists. */
  remove(id) {
    return this.wish(id, this.wishRow(id)?.kind === "gold" ? { gold: 0 } : { quantity: 0 });
  }

  wishRow(id) {
    return [...this.market?.buy ?? [], ...this.market?.wishes ?? []].find(r => r.id === id) ?? null;
  }

  amount(id, by) {
    const row = this.wishRow(id);
    return row && row.quantity + by > 0 ? this.wish(id, { quantity: row.quantity + by }) : null;
  }

  async changeGold(id) {
    const now = this.wishRow(id)?.quantity;
    const gold = await this.ask(id, onOpen => deps.market.askGold({ now, onOpen }));
    return gold && gold !== now ? this.wish(id, { gold }) : null;
  }

  async wishGold() {
    const actor = this.viewer;
    const gold = await this.ask("gold", onOpen => deps.market.askGold({ onOpen }));
    return gold ? this.send("gold", api => api.wish.add({ gold, actor })) : null;
  }

  /** Put a thing in To sell, move it there (`before`), or keep it (`on: false`). */
  async sell(uuid, change = {}) {
    const out = await this.send(uuid, api => api.sell.set({ item: uuid, ...change }));
    // the other tabs do not show it
    if (out?.ok && this.tab !== "sell") toast("info", _loc(out.on === false ? "PENTARYN_STASH.Notify.Kept" : "PENTARYN_STASH.Notify.Selling", { name: globalThis.fromUuidSync(uuid)?.name ?? "" }));
    return out;
  }

  /** "Buy all of this". When a list changed meanwhile nothing was bought: the question comes back with the new numbers. */
  async buy() {
    for (;;) {
      if (this.busy.has("buy") || this.readMarket() || !this.market.pay.ok) return null;
      const { market } = this;
      if (!await this.ask("buy", onOpen => deps.market.askBuy({ market, onOpen }))) return null;
      const out = await this.send("buy", api => api.buy({ digest: market.digest, ...(market.viewer ? { actor: market.viewer } : { list: market.list }) }));
      if (out?.code !== "LIST_CHANGED" || !this.rendered) return out;
    }
  }

  async undo() {
    const last = this.market?.last;
    if (!last || this.busy.has("buy") || !await this.ask("undo", onOpen => deps.market.askUndo({ last, onOpen }))) return null;
    return this.send("buy", api => api.undo({ receipt: last.id }));
  }

  /** Tick or untick somebody on the Party tab, in the party this window shows. */
  tick(id) {
    const { people = [], list } = this.view ?? {}, person = people.find(p => p.id === id);
    return person ? this.send(id, api => api.party.set({ who: id, on: !person.on, ...(list ? { list } : {}) })) : null;
  }

  async prices() {
    const done = await this.ask("prices", onOpen => deps.market.askPrices({ onOpen }));
    if (done) toast("info", done);
  }

  /** Where a row of the market's lists stands: `{ send, ids, at }`, in its own list; null for any other element. */
  place(target) {
    const { wish, sell } = target?.closest?.("[data-wish], [data-sell]")?.dataset ?? {};
    const lists = this.market && [this.market.sell.map(r => r.uuid), this.market.buy.map(r => r.id), this.market.wishes.map(r => r.id)];
    const ids = lists?.find(list => list.includes(sell ?? wish));
    return ids ? { ids, at: ids.indexOf(sell ?? wish), send: before => (sell ? this.sell(sell, { before }) : this.wish(wish, { before })) } : null;
  }
};
