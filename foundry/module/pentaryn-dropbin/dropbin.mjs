/**
 * Pentaryn Drop Bin (pentaryn-dropbin) — ENTRY: esmodules[0]. Wiring only, no logic.
 *
 * An append-only ledger of every item that leaves a character, lootable corpses, a Loot all button,
 * and the Item Piles patches the world needs (README "What the player sees").
 *
 * Files, in load order:
 *   loot-core.mjs, ledger-core.mjs   PURE rules (MODULE is defined once, in loot-core)
 *   pile-core.mjs, dead-core.mjs, filter-core.mjs, corpse-core.mjs   PURE rules: pile flags and the backfill planners;
 *                        who is dead; the item filters; a corpse's flags, fade and eye
 *   dropbin-core.mjs     PURE barrel: constants, every core by name
 *   settings.mjs         SETTINGS (the ledger's log and counter store rows), readLog, appendLedger, clearLog
 *   piles.mjs            ADAPTER: every game.itempiles touch (API, drop hook, Svelte store)
 *   socketlib-adapter.mjs ADAPTER: the player → GM ledger relay
 *   stash-adapter.mjs    ADAPTER: pentaryn-stash's API, when it is active
 *   stash-ui.mjs         WIDGET: the party stash's three buttons, in place of Loot all, Split and Take
 *   corpse-actor-adapter.mjs ADAPTER: a corpse's actor: its tokens, dead or not, a linked NPC's ownership, the sheet veto
 *   dead-overlay.mjs     UI: Dead as a corpse's full-body overlay; the clean-up of old corpses
 *   corpse-eye-overlay.mjs UI: the drawn loot eye
 *   corpses.mjs          FEATURE: dead NPCs become lootable piles and back, the GM HUD; registers the hooks of the three above
 *   deadmark.mjs         FEATURE: dnd5e's Dead on a 0-HP NPC combatant dnd5e missed (any combat, 0.4.1)
 *   fade.mjs             FEATURE: a body's Dead overlay and eye fade while a living token stands on it
 *   loot.mjs             FEATURE: the Loot all button
 *   noloot.mjs           FEATURE: the GM's "Never loot this" on an item (pile menu, sheet header, API); a loot row's menu
 *   shop.mjs             FEATURE: a shop window without Buy and Sell, with Wish (the party market of pentaryn-stash)
 *   i18n-shim.mjs        FEATURE: the DND5E.ItemRarity* keys itempilesdnd5e still reads
 *   ledger.mjs           FEATURE: capture, record, restore, the JSON mirror
 *   itempiles.mjs        FEATURE: attunement repair, container locks, directory filters, in-view rule
 *   lib/*.mjs            vendored kit — never edited here (scripts/foundry/blueprint/vendor.py)
 *
 * Lifecycle: module body → corpses, deadmark, fade, loot, noloot, shop and the shim install; the `init` listener (settings) is
 * registered; then the ledger and the Item Piles patches install — all synchronously, in this
 * order, so every listener keeps its place against other modules (golden/hooks.json). ready, in
 * registration order: the corpse eye migration, base release and filter check; the deadmark sweep; the ledger (capture hooks, then the API is built
 * and published on module.api and game.pentaryn.dropbin, D2); then the Item Piles patches
 * (attunement repair, then locks and the GM backfills). item-piles-ready, 100 ms later: corpses.mjs
 * settles the corpses a reload interrupted.
 *
 * Hot patch RE-RUNS THE WIRING ONLY: `game.pentaryn.dropbin.uninstall()`, then
 * `await import("/modules/pentaryn-dropbin/dropbin.mjs?v=2")`. Any edit to another file needs a reload.
 */

import { MODULE, NS, ledgerKB } from "./dropbin-core.mjs";
import { registerSettings, readLog } from "./settings.mjs";
import { buildApiFor } from "./api.mjs";
import { hookRegistry } from "./lib/hooks.mjs";
import { makeLog } from "./lib/log.mjs";
import { publishNamespace } from "./lib/publish.mjs";
import * as corpses from "./corpses.mjs";
import * as deadmark from "./deadmark.mjs";
import * as fade from "./fade.mjs";
import * as loot from "./loot.mjs";
import * as noloot from "./noloot.mjs";
import * as shop from "./shop.mjs";
import * as shim from "./i18n-shim.mjs";
import * as ledger from "./ledger.mjs";
import * as itempiles from "./itempiles.mjs";

/** Features in load order; `init` registers between the shim and the ledger. */
const BEFORE_INIT = [corpses, deadmark, fade, loot, noloot, shop, shim];
const AFTER_INIT = [ledger, itempiles];

const log = makeLog(MODULE);
const reg = hookRegistry(MODULE, log);
const isReady = () => globalThis.game?.ready === true;

const ctx = {
  log,
  reg,
  api: null,
  exposed: {},
  expose(accessors) {
    Object.assign(ctx.exposed, accessors);
  },
  /** Run `fn` at `ready`, or now when the world is already ready (a hot re-import); guarded either way. */
  onReady(fn, label) {
    if (isReady()) return void reg.guard(label, fn)();
    reg.once("ready", fn, { label });
  },
  publish,
  uninstall,
};

/**
 * Called from the ledger's ready, after its capture hooks: build the API (a manifest drift stops
 * here with one error line), publish it on module.api and game.pentaryn.dropbin, then the GM's
 * ready line.
 */
function publish() {
  try {
    ctx.api = buildApiFor(ctx);
  } catch (err) {
    log.error("API manifest drift — not published", err);
    return;
  }
  publishNamespace(NS, ctx.api, { moduleId: MODULE });
  if (game.user.isGM) {
    const log = readLog();
    console.log(`${MODULE} | ready — ${log.length} entries on the ledger (~${ledgerKB(log)} KB)`);
  }
}

function onInit() {
  registerSettings();
}

/** Remove every hook and feature state (hot patch: then re-import the entry to re-wire). */
function uninstall() {
  for (const feature of [...BEFORE_INIT, ...AFTER_INIT].reverse()) feature.uninstall();
  reg.offAll();
}

for (const feature of BEFORE_INIT) feature.install(reg, ctx);
if (isReady()) onInit();
else reg.once("init", onInit, { label: "init" });
for (const feature of AFTER_INIT) feature.install(reg, ctx);
