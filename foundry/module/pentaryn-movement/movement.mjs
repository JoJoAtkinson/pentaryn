/**
 * Pentaryn Movement (pentaryn-movement) — ENTRY: esmodules[0]. Wiring only, no logic.
 *
 * The module finds ways round walls for drags, right-click orders, party moves and followers, and walks them in step
 * on every page over its own socket; and it has ghost movement and own tokens on top. The rest: README.
 *
 * Files, in load order:
 *   movement-core.mjs    PURE constants, label key maps, the policy / sort / pin rules
 *   settings.mjs         SETTINGS table, setting(), onSettingChange()
 *   combat-adapter.mjs   combats and scenes → plain core inputs (reads only)
 *   api-manifest.mjs     PURE API rows (describe() reads them)
 *   api.mjs              implementations, selftest()
 *   ghost.mjs            the feature: ghost and owned-on-top installed; what a change of settings, combats or tokens sets off
 *   ghost-effect.mjs     ghost in effect on this page: for whom, status(), the drag and arrow-key wraps
 *   ghost-rank.mjs       who lies on top on this screen, drawn and clicked; the ghost's fade
 *   ghost-tools.mjs      the toolbar buttons
 *   ghost-combat.mjs     the GM's ghost-in-combat flag (Token HUD toggle, setGhost(ref, { combat }), inspect)
 *   report.mjs           the feature: the "that move was wrong" key
 *   way/bodies, sheet, search, rest, order.mjs   PURE the 0.13 core: who fits where, the ways, who rests where, the life of a walk
 *   way/read.mjs         the ground as Foundry has it → a sheet (reads only)
 *   way/who.mjs          whom an order calls (reads only)
 *   way/plan.mjs         everybody's way and place, for an order and its preview (reads only)
 *   way/clock.mjs        the server's time
 *   way/post.mjs         the messages, and which page answers for which token
 *   way/notices.mjs      what is told, and to whom
 *   way/walk.mjs         the feature: writes one hero's walk, draws every walk by the clock (0.13)
 *   way/moves.mjs        the feature: command and plan: whom an order calls, and what comes of it (0.13)
 *   way/pages.mjs        the feature: an order sent to all pages, heard there, and what is said back
 *   way/ends.mjs         the feature: every end of a walk
 *   way/stand.mjs        the feature: who steps aside where walkers have come to rest
 *   way/apart.mjs        the feature: outside a fight whoever has come to rest in another steps out of him
 *   way/eyes.mjs         what the players' tokens see, asked on a GM's page
 *   way/doors.mjs        the feature: a door that shuts ends the walks across it
 *   way/grid.mjs         the feature: nobody is snapped outside a fight, and who joins one goes onto the grid
 *   way/link.mjs         the feature: who follows whom
 *   way/drag.mjs         the feature: one dragged token goes round walls, and let go outside a fight it walks
 *   core/asking.mjs    PURE Follow modes, menu lines (0.13)
 *   menu.mjs           the feature: the right-click menu's lines
 *   card.mjs           the feature: the cat's card (0.13)
 *   follow.mjs         the feature: sheep, cat, wolf (0.13)
 *   screen-adapter.mjs texts, the menu's way and the card's spot drawn on this screen only (0.13)
 *   lib/*.mjs          vendored kit — never edited here (scripts/foundry/blueprint/vendor.py)
 *
 * Lifecycle: every feature installs synchronously in this body · init → settings · setup → each feature wraps its own
 * core methods (README "Patches and adjustments") · ready → pages.mjs opens the socket and the clock, report.mjs
 * listens, then the API is built (a drift throw stops here with one clear line) and published as
 * game.modules.get("pentaryn-movement").api and game.pentaryn.movement.
 *
 * Hot patch RE-RUNS THE WIRING ONLY: `game.pentaryn.movement.uninstall()`, then
 * `await import("/modules/pentaryn-movement/movement.mjs?v=2")`. Any edit to another file needs a
 * reload.
 */

import { MODULE, NS } from "./movement-core.mjs";
import { makeLog } from "./lib/log.mjs";
import { hookRegistry } from "./lib/hooks.mjs";
import { publishNamespace } from "./lib/publish.mjs";
import { dropRetired, onSettingChange, registerSettings, setting } from "./settings.mjs";
import { buildApiFor } from "./api.mjs";
import * as ghost from "./ghost.mjs";
import * as ghostCombat from "./ghost-combat.mjs";
import * as walk from "./way/walk.mjs";
import * as moves from "./way/moves.mjs";
import * as pages from "./way/pages.mjs";
import * as ends from "./way/ends.mjs";
import * as stand from "./way/stand.mjs";
import * as apart from "./way/apart.mjs";
import * as doors from "./way/doors.mjs";
import * as grid from "./way/grid.mjs";
import * as link from "./way/link.mjs";
import * as drag from "./way/drag.mjs";
import * as menu from "./menu.mjs";
import * as card from "./card.mjs";
import * as follow from "./follow.mjs";
import * as report from "./report.mjs";

/**
 * Features in load order. ghost first: its hooks have always registered first. apart before drag: drag's preMoveToken
 * returns false, which ends the hook's chain.
 */
const FEATURES = [ghost, ghostCombat, walk, moves, pages, ends, stand, apart, doors, grid, link, drag, menu, card, follow, report];

const log = makeLog(MODULE);
const reg = hookRegistry(MODULE, log);

const ctx = {
  log,
  reg,
  setting,
  onSettingChange,
  /** true on a hot re-import after `ready`: the lifecycle hooks have already fired. */
  late: !!globalThis.game?.ready,
  api: null,
  exposed: {},
  /** What one feature offers the others and api.mjs, by name; each name has one provider. */
  expose(accessors) {
    Object.assign(ctx.exposed, accessors);
  },
  uninstall,
};

function install() {
  for (const feature of FEATURES) feature.install(reg, ctx);
}

/** Remove every hook and feature state (hot patch: then re-import the entry to re-wire). */
function uninstall() {
  for (const feature of [...FEATURES].reverse()) feature.uninstall();
  reg.offAll();
}

function onInit() {
  registerSettings();
}

function onReady() {
  try {
    ctx.api = buildApiFor(ctx);
  } catch (err) {
    log.error("API manifest drift — not published", err);
    return;
  }
  publishNamespace(NS, ctx.api, { moduleId: MODULE });
  dropRetired().catch(err => log.debug("settings of older versions", err));
}

// Registration order is the module's historic one: init, then the feature's hooks (installed
// synchronously, at the moment its module-scope Hooks.on calls used to run), then ready.
if (ctx.late) {
  onInit();
  install();
  onReady();
} else {
  Hooks.once("init", onInit);
  install();
  Hooks.once("ready", onReady);
}
