/**
 * Pentaryn Stash — UI: moving a row of the stash window, by its right-click menu or by dragging. A part of StashApp
 * (stash-app.mjs), split off by size.
 */

/** The drag type of a row: our own, so the canvas and other sheets ignore a dropped stash row. */
export const DRAG_TYPE = "text/x-pentaryn-stash";

/** The uuid of an item dragged from a sheet, or null. */
function droppedItem(event) {
  try {
    const data = JSON.parse(event.dataTransfer.getData("text/plain"));
    return data.type === "Item" ? data.uuid : null;
  } catch {
    return null;
  }
}

/**
 * @param {Function} Base  the application class under StashApp
 * @param {{ deps: object }} given  stash-app.mjs's own
 */
export const rowGestures = (Base, { deps }) => class extends Base {
  /** The element that shows where a drop would land, or null. */
  marked = null;

  /* ── the menu ────────────────────────────────────────────────────────── */

  /** The right-click menu of a row or a thing in a bag: Move to…, Make private for the carrier (or a GM), and what the market's buttons and drags do. */
  menuEntries() {
    const uuidOf = target => target?.closest?.("[data-uuid]")?.dataset.uuid;
    const sellOf = target => target?.closest?.("[data-sell]")?.dataset.sell;
    /** The row of the stash `target` is, or null for a thing in a bag: Move to… and Make private are about rows. */
    const rowOf = target => {
      const hit = this.index.get(uuidOf(target));
      return hit && !hit.inner ? hit.row : null;
    };
    /** Of a row or a thing in a bag: is it in To sell? Null for anything else, and for a Party Purse, which is money already. */
    const selling = target => {
      const hit = this.index.get(uuidOf(target)), thing = hit?.inner ?? hit?.row;
      return !thing || thing.purse ? null : deps.api().item(uuidOf(target)).selling;
    };
    return [
      { label: "PENTARYN_STASH.Menu.move", icon: "fa-solid fa-folder-tree",
        visible: target => { const row = rowOf(target); return !!row && row.group !== "unidentified"; },
        onClick: (_event, target) => void this.move(uuidOf(target)) },
      { label: "PENTARYN_STASH.Menu.private", icon: "fa-solid fa-user-lock",
        visible: target => {
          const row = rowOf(target);
          return !!row && (row.mine || game.user.isGM === true);
        },
        onClick: (_event, target) => void this.makePrivate(uuidOf(target)) },
      { label: "PENTARYN_STASH.Market.Sell", icon: "fa-solid fa-coins",
        visible: target => selling(target) === false,
        onClick: (_event, target) => void this.sell(uuidOf(target)) },
      { label: "PENTARYN_STASH.Market.Keep", icon: "fa-solid fa-hand",
        visible: target => Boolean(sellOf(target) || selling(target)),
        onClick: (_event, target) => void this.sell(sellOf(target) ?? uuidOf(target), { on: false }) },
      { label: "PENTARYN_STASH.Menu.up", icon: "fa-solid fa-arrow-up",
        visible: target => this.place(target)?.at > 0,
        onClick: (_event, target) => { const { ids, at, send } = this.place(target); void send(ids[at - 1]); } },
      { label: "PENTARYN_STASH.Menu.down", icon: "fa-solid fa-arrow-down",
        visible: target => { const place = this.place(target); return !!place && place.at < place.ids.length - 1; },
        onClick: (_event, target) => { const { ids, at, send } = this.place(target); void send(ids[at + 2] ?? null); } },
      { label: "PENTARYN_STASH.Market.Remove", icon: "fa-solid fa-trash",
        visible: target => { const row = this.wishRow(this.wishIdOf(target)); return !!row && (game.user.isGM === true || row.wisher === this.market.viewer); },
        onClick: (_event, target) => void this.remove(this.wishIdOf(target)) },
    ];
  }

  /* ── dragging ────────────────────────────────────────────────────────── */

  dragStart(event) {
    const row = event.target?.closest?.("[draggable='true']");
    if (!row) return;
    event.dataTransfer.setData(DRAG_TYPE, row.dataset.uuid ?? row.dataset.sell ?? row.dataset.wish);
    event.dataTransfer.effectAllowed = "move";
    this.dragging = row;
  }

  /** Let go, wherever that was: catch up with what happened meanwhile. */
  dragEnd() {
    this.markLanding(null);
    if (!this.dragging) return;
    this.dragging = null;
    void this.refresh();
  }

  /**
   * Where what is in hand would land here: `mark` the element that shows it and `as` what, `drop` what letting go does.
   * Null where it has no business. A wish goes into This buy and Wishes; a thing onto the To sell tab or into its list.
   */
  #landing(event) {
    const box = event.target?.closest?.("[data-drop-list], [data-drop-sell]");
    const { wish, sell, uuid } = this.dragging?.dataset ?? {}, list = box?.dataset.dropList;
    if (!box || Boolean(list) !== Boolean(wish)) return null;
    if (!wish && !sell && !uuid && ![...(event.dataTransfer?.types ?? [])].includes("text/plain")) return null;
    const own = wish ?? sell, idOf = el => el.dataset.wish ?? el.dataset.sell;
    const rows = box.querySelectorAll("[data-wish], [data-sell]"), ids = [...rows].map(idOf);
    const over = event.target.closest("[data-wish], [data-sell]") ?? event.target.closest(".pst-reach")?.nextElementSibling ?? null, rect = over?.getBoundingClientRect();
    const below = over !== null && event.clientY > rect.top + rect.height / 2;
    const from = over ? ids.indexOf(idOf(over)) + (below ? 1 : 0) : ids.length;
    const before = ids.slice(from).find(id => id !== own) ?? null;
    const stays = ids.includes(own) && before === (ids[ids.indexOf(own) + 1] ?? null);
    return { mark: over ?? box, as: over ? (below ? "pst-drop-after" : "pst-drop-before") : "pst-drop-into", drop: () => {
      if (stays || (sell && !ids.length)) return null;          // it is there already; or its own tab's button
      if (wish) return this.wish(wish, { list, before });
      const item = sell ?? uuid ?? droppedItem(event);
      // onto the tab button there are no rows, so no place was meant
      return item && this.sell(item, ids.length ? { before } : {});
    } };
  }

  markLanding(landing) {
    this.marked?.classList.remove("pst-drop-before", "pst-drop-after", "pst-drop-into");
    this.marked = landing?.mark ?? null;
    this.marked?.classList.add(landing.as);
  }

  dragOver(event) {
    const landing = this.#landing(event);
    this.markLanding(landing);
    const onto = event.target?.closest?.("[data-drop-actor]");
    if (landing || (onto && game.user.isGM && [...(event.dataTransfer?.types ?? [])].includes(DRAG_TYPE))) event.preventDefault();
  }

  drop(event) {
    const landing = this.#landing(event);
    const onto = event.target?.closest?.("[data-drop-actor]");
    const uuid = event.dataTransfer?.getData(DRAG_TYPE);
    if (!landing && (!onto || !uuid)) return null;
    event.preventDefault();
    event.stopPropagation();
    const done = landing ? landing.drop() : this.give(uuid, onto.dataset.dropActor);
    this.dragEnd();
    return done;
  }
};
