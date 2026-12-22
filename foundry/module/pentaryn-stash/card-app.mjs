/**
 * Pentaryn Stash — UI: the read-only description card of one stash row (plan 2.4). Never the
 * owner's item sheet. One card at a time; it closes when its item leaves the reader's stash.
 */

import { MODULE, fmtWeight } from "./stash-core.mjs";
import { readDetail } from "./card-adapter.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class CardApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "pentaryn-stash-card",
    classes: ["pentaryn-stash", "pst-card-window"],
    tag: "div",
    window: { title: "PENTARYN_STASH.Card.Title", icon: "fa-solid fa-scroll", resizable: true },
    position: { width: 380, height: "auto" },
  };

  static PARTS = { body: { template: `modules/${MODULE}/templates/card.hbs`, scrollable: [""] } };

  static #instance = null;

  /** The row shown now (a row or a bag's thing from `listModel`, with its group and carrier). */
  info = null;

  static show(info) {
    CardApp.#instance ??= new CardApp();
    CardApp.#instance.info = info;
    return CardApp.#instance.render({ force: true });
  }

  /**
   * After the stash changed. `find(uuid)` gives the row as it is now, or null when the reader may no
   * longer see it: then the card closes.
   */
  static sync(find) {
    const card = CardApp.#instance;
    if (!card?.rendered) return;
    const info = find(card.info?.uuid);
    if (!info) return void card.close();
    card.info = info;
    card.render();
  }

  static async closeCard() {
    const card = CardApp.#instance;
    CardApp.#instance = null;
    if (card?.rendered) await card.close();
  }

  async _prepareContext() {
    const info = this.info ?? {};
    const detail = info.uuid ? await readDetail(info.uuid) : null;
    return {
      name: info.name,
      img: info.img,
      code: info.code,
      group: info.group ?? null,
      carrier: info.carrier ? _loc("PENTARYN_STASH.Card.Carrier", { name: info.carrier }) : null,
      quantity: info.quantity > 1 ? _loc("PENTARYN_STASH.Window.Quantity", { quantity: info.quantity }) : null,
      weight: _loc("PENTARYN_STASH.Window.Weight", { weight: fmtWeight(info.weight) }),
      contentsTitle: _loc("PENTARYN_STASH.Card.Contents"),
      contents: (info.contents ?? []).map(c => ({ img: c.img, name: c.name,
        quantity: c.quantity > 1 ? _loc("PENTARYN_STASH.Window.Quantity", { quantity: c.quantity }) : null })),
      description: detail?.html ?? "",
      noDescription: _loc("PENTARYN_STASH.Card.NoDescription"),
    };
  }
}
