/**
 * Pentaryn Stash (pentaryn-stash) — ENTRY: esmodules[0]. Wiring only, no logic.
 *
 * Files, in load order:
 *   stash-core.mjs     PURE constants and HOOKS; the rules are core/*.mjs behind it
 *   settings.mjs       SETTINGS and KEYBINDINGS tables, setting(), and writer(): which GM login writes
 *   api-manifest.mjs   PURE API rows and flag shapes: the contract
 *   api.mjs            routes every row to a read, or to the GM login that writes
 *   party-adapter.mjs  documents → plain data · text-adapter.mjs  codes → sentences
 *   pile-adapter.mjs   Item Piles · write-adapter.mjs  a move's two halves · desk-adapter.mjs  one at a time, once
 *   watch.mjs          a feature: `pentaryn-stash.changed` on this client
 *   shop-adapter.mjs, shop-prices-adapter.mjs  Item Piles' shops · market-adapter.mjs  receipts, wishes, marks
 *   moves.mjs          a feature: every write, on the writer's page (plan-flags, plan-hands, plan-parts, pile-cut;
 *                      the party market: market-cut, plan-market, plan-deal)
 *   notices.mjs        a feature: somebody unpinned with shared things, a shared thing used up
 *   met.mjs            a feature: who has met whom, recorded by the writer
 *   window.mjs         a feature: the window (stash-app, card-app, ask-dialog; market-pane, buy-dialog, gm-market), its toolbar button
 *   sheet.mjs          a feature: the sheet button, Share with party in the item menu and on the row
 *   lib/*.mjs          vendored kit — never edited here (scripts/foundry/blueprint/vendor.py)
 *
 * Lifecycle: init → settings and CONFIG.queries · setup → features install · ready → build the
 * API first (a drift throw stops here with a clear line), publish, then GM-only startup.
 *
 * Hot patch RE-RUNS THE WIRING ONLY: `game.pentaryn.stash.uninstall()`, then
 * `await import(".../stash.mjs?v=2")`. Only this entry's URL changes; its static imports
 * (features, api, settings, core, lib/) resolve to the module instances already loaded, so the
 * re-run registers the SAME handlers again and republishes the same code as a new API object.
 * Use it to recover after an uninstall or a failed publish. Any edit to a feature, core, api or
 * settings file needs a reload — and settings/keybinding rows already registered are skipped,
 * so new rows need a reload too.
 */

import { HOOKS, MODULE, NS, VERSION } from "./stash-core.mjs";
import { makeLog } from "./lib/log.mjs";
import { emitter, hookRegistry } from "./lib/hooks.mjs";
import { publishNamespace } from "./lib/publish.mjs";
import { registerQueries } from "./lib/queries.mjs";
import { WRITER_G, isWriter, registerSettings, setting } from "./settings.mjs";
import { MANIFEST } from "./api-manifest.mjs";
import { buildApiFor } from "./api.mjs";
import * as watch from "./watch.mjs";
import * as moves from "./moves.mjs";
import * as notices from "./notices.mjs";
import * as met from "./met.mjs";
import * as windowFeature from "./window.mjs";
import * as sheet from "./sheet.mjs";

/** Features in load order. */
const FEATURES = [watch, moves, notices, met, windowFeature, sheet];

const log = makeLog(MODULE);
const reg = hookRegistry(MODULE, log);

const ctx = {
  log,
  reg,
  setting,
  emit: emitter(MODULE, HOOKS, { log, version: VERSION }),
  api: null,
  contributions: [],
  exposed: {},
  expose(accessors) {
    Object.assign(ctx.exposed, accessors);
  },
  uninstall,
};

function install() {
  for (const feature of FEATURES) {
    const contribution = feature.install(reg, ctx);
    if (contribution) ctx.contributions.push(contribution);
  }
}

/** Remove every hook and feature state (hot patch: then re-import the entry to re-wire). */
function uninstall() {
  for (const feature of [...FEATURES].reverse()) feature.uninstall();
  reg.offAll();
}

function onInit() {
  registerSettings({ log });
  registerQueries(MANIFEST, () => ctx.api, { g: WRITER_G, log });
}

function onSetup() {
  install();
}

function onReady() {
  try {
    ctx.api = buildApiFor(ctx);
  } catch (err) {
    log.error("API manifest drift — not published", err);
    return;
  }
  // contributed rows register their queries now; the manifest's were registered at init
  registerQueries({ module: MODULE, rows: ctx.contributions.flatMap(c => c.rows ?? []) }, () => ctx.api, { g: WRITER_G, log });
  publishNamespace(NS, ctx.api, { moduleId: MODULE });
  // finish what a reload left half done, on the writer's page only, before any request is served
  if (isWriter()) void ctx.api.resume();
}

if (globalThis.game?.ready) {
  // a hot re-import after the world is ready: the lifecycle hooks have already fired, so run the
  // phases now, in order. Settings and keybindings already registered are skipped by the kit.
  onInit();
  onSetup();
  onReady();
} else {
  Hooks.once("init", onInit);
  Hooks.once("setup", onSetup);
  Hooks.once("ready", onReady);
}
