/**
 * Pentaryn Stash — feature: the stash window on this client, its openers on the canvas, and keeping
 * it up to date.
 *
 * Exposes `window.open` for the API's `open` row (which Alt+S calls), adds the token toolbar tool,
 * and re-reads the open window on `pentaryn-stash.changed` (watch.mjs, which hears every scene, so
 * reach follows tokens and doors while the player looks somewhere else). It writes nothing.
 */

import { HOOKS, MODULE } from "./stash-core.mjs";
import { StashApp, configureStashApp } from "./stash-app.mjs";
import { CardApp } from "./card-app.mjs";
import { askCoins, askConfirm, askGroup, askQuantity } from "./ask-dialog.mjs";
import { actText, marketLabels, marketPane, sellPane } from "./market-pane.mjs";
import { askBuy, askGold, askUndo, buyLabels } from "./buy-dialog.mjs";
import { askPrices, gmLine, priceLabels } from "./gm-market.mjs";
import { ok, toFail } from "./lib/errors.mjs";
import { resolveRef } from "./lib/resolve.mjs";

/** The one window of this client; its position and search survive closing it. */
let app = null;

/**
 * @param {{ actor?: string|object, tab?: "stash"|"history", toggle?: boolean }} [opts]
 *   actor: whose stash (default the reader's own); toggle: close it when it is open
 */
async function open({ actor, tab, toggle } = {}) {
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
  app.everyone = false;
  if (tab === "stash" || tab === "history") app.tab = tab;
  await app.render({ force: true });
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
    // the party market's tabs, questions and GM line, ready for the window to draw (slices E and F)
    market: { labels: marketLabels, actText, marketPane, sellPane, buyLabels, askBuy, askUndo, askGold, gmLine, priceLabels, askPrices },
  });
  ctx.expose({ window: { open } });
  // the window's and the card's templates, which the first opening would wait for
  foundry.applications.handlebars?.loadTemplates?.([StashApp, CardApp].flatMap(app => Object.values(app.PARTS).map(part => part.template)))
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

  // whose stash a GM is shown can depend on the scene they look at
  reg.on("canvasReady", () => {
    if (game.user?.isGM) app?.refresh();
  }, { label: "window: the GM looks at another scene" });
  reg.on(HOOKS.changed.name, () => app?.refresh(), { label: "window: refresh" });
}

export function uninstall() {
  const old = app;
  app = null;
  if (old?.rendered) void old.close();
  void CardApp.closeCard();
}
