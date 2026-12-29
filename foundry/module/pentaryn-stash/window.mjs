/**
 * Pentaryn Stash — feature: the stash window on this client, its openers on the canvas, and keeping
 * it up to date.
 *
 * Exposes `window.open` for the API's `open` row (which Alt+S calls), adds the token toolbar tool,
 * and re-reads the open window on `pentaryn-stash.changed` (watch.mjs, which hears every scene, so
 * reach follows tokens and doors while the player looks somewhere else). It writes nothing.
 */

import { HOOKS, MODULE } from "./stash-core.mjs";
import { MARKET_TEMPLATE, StashApp, TABS, configureStashApp } from "./stash-app.mjs";
import { CardApp } from "./card-app.mjs";
import { askCoins, askConfirm, askGroup, askQuantity } from "./ask-dialog.mjs";
import { openDeals } from "./market-adapter.mjs";
import { marketPane, partyPane, sellPane } from "./market-pane.mjs";
import { askBuy, askGold, askUndo } from "./buy-dialog.mjs";
import { askPrices, gmLine, priceLabels } from "./gm-market.mjs";
import { ok, toFail } from "./lib/errors.mjs";
import { resolveRef } from "./lib/resolve.mjs";

/** The one window of this client; its position and search survive closing it. */
let app = null;

/**
 * @param {{ actor?: string|object, tab?: "stash"|"sell"|"market"|"party"|"history", toggle?: boolean }} [opts]
 *   actor: whose stash (default the reader's own); toggle: close it when it is open
 */
async function open(ctx, { actor, tab, toggle } = {}) {
  let uuid = null;
  if (actor !== undefined && actor !== null) {
    try {
      uuid = resolveRef(actor, "actor").uuid;
    } catch (err) {
      return toFail(err);
    }
  }
  app ??= new StashApp();
  if (toggle && app.rendered) {
    await app.close();
    return ok({ open: false });
  }
  if (app.actor !== uuid) app.order = null;
  app.actor = uuid;
  if (TABS.includes(tab)) app.tab = tab;
  await app.render({ force: true });
  if (openDeals().length) void ctx.api.settle();
  return ok({ open: true });
}

/** "Party stash (Alt+S)", with the key this user has bound; the name alone when there is none. */
function toolTitle() {
  const name = _loc("PENTARYN_STASH.Control.Title");
  try {
    const bound = game.keybindings.get(MODULE, "open")?.[0];
    return bound ? `${name} (${foundry.applications.sidebar.apps.ControlsConfig.humanizeBinding(bound)})` : name;
  } catch {
    return name;                                       // no key bound yet, or core moved the helper
  }
}

export function install(reg, ctx) {
  configureStashApp({
    api: () => ctx.api,
    log: ctx.log,
    ask: { quantity: askQuantity, coins: askCoins, confirm: askConfirm, group: askGroup },
    card: CardApp,
    market: { marketPane, partyPane, sellPane, askBuy, askUndo, askGold, gmLine, priceLabels, askPrices },
  });
  ctx.expose({ window: { open: opts => open(ctx, opts) } });
  // the window's and the card's templates, which the first opening would wait for
  foundry.applications.handlebars?.loadTemplates?.([...[StashApp, CardApp].flatMap(app => Object.values(app.PARTS).map(part => part.template)), MARKET_TEMPLATE])
    ?.catch(err => ctx.log.warn("window: templates", err));

  reg.on("getSceneControlButtons", controls => {
    const tools = controls?.tokens?.tools;
    if (!tools) return;
    tools.pentarynStash = {
      name: "pentarynStash",
      order: 89,
      title: toolTitle(),
      icon: "pst-tug",
      button: true,
      onChange: () => void ctx.api?.open({ toggle: true }),
    };
  }, { label: "toolbar: stash button" });

  reg.on(HOOKS.changed.name, ({ kinds }) => {
    // where anybody stands changes nothing on the other tabs
    if (app?.tab === "stash" || kinds.some(kind => kind !== "reach")) app?.refresh();
  }, { label: "window: refresh" });
}

export function uninstall() {
  const old = app;
  app = null;
  if (old?.rendered) void old.close();
  void CardApp.closeCard();
}
