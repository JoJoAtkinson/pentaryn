// The API (guide S6): manifest rows ↔ implementations, the kit members, describe(); what is
// published and when (D-P1); the -32 additions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { normaliseDescribe, pinJSON } from "./kit/harness.mjs";
import { boot } from "./fixtures/world.mjs";
import { MODULE, VERSION, CONTRACT, SNAP_DIR, NEW_TELEPORT_BEHAVIOR } from "../portals-core.mjs";
import { MANIFEST, BADGE_ROWS, PARTY_ROWS } from "../api-manifest.mjs";
import { buildApi, maxDepth, surfaceOf } from "../lib/api.mjs";
import { makeLog } from "../lib/log.mjs";
import { hookRegistry } from "../lib/hooks.mjs";

const { W } = await boot();
await W.tick();
// after the stub: card-app.mjs extends ApplicationV2 at evaluation
const { buildApiFor } = await import("../api.mjs");
const badges = await import("../badges.mjs");
const party = await import("../party.mjs");

const offline = () => {
  const log = makeLog(MODULE);
  return { log, reg: hookRegistry(MODULE, log), contributions: [party.contribution(), badges.contribution()], uninstall() {} };
};

test("buildApiFor: the own rows plus the features' rows; the seven old ones legacy; every described path a function", () => {
  const api = buildApiFor(offline());
  const methods = api.describe().methods;
  const paths = methods.map(m => m.path);
  assert.deepEqual(paths, ["snapshot", "cardFor", "teleportParty", "lookAt", "inspect", "destinations", "link", "unlink", "teleportToken", "spreadArrival", "open", "redraw", "badges"]);
  for (const p of paths) assert.equal(typeof api[p], "function", p);
  assert.deepEqual(methods.filter(m => m.legacy).map(m => m.path), ["snapshot", "cardFor", "teleportParty", "lookAt", "spreadArrival", "open", "redraw"]);
  assert.equal(api.version, VERSION);
  assert.equal(api.contract, CONTRACT);
  assert.ok(Object.isFrozen(api));
  assert.deepEqual(api.settings(), { teleportDefault: true, spreadArrivals: true, confirmPartyTeleport: true });
});

test("the published functions are the module's own (names unchanged for the legacy surface)", () => {
  const api = buildApiFor(offline());
  assert.deepEqual(Object.fromEntries(["snapshot", "cardFor", "teleportParty", "lookAt", "open", "redraw", "spreadArrival"].map(k => [k, api[k].name])),
    { snapshot: "snapshot", cardFor: "cardFor", teleportParty: "teleportParty", lookAt: "lookAt", open: "open", redraw: "drawBadges", spreadArrival: "spreadArrival" });
});

test("drift fails at build: a row without an implementation, or a contribution row twice", () => {
  assert.throws(() => buildApi(MANIFEST, {}), /has no implementation/);
  const ctx = offline();
  ctx.contributions.push({ rows: PARTY_ROWS, impl: {} });
  assert.throws(() => buildApiFor(ctx), /defined twice/);
  assert.equal(BADGE_ROWS.length + PARTY_ROWS.length + MANIFEST.rows.length, 13);
});

test("describe(): flags written and read, the three settings, one event (prePull, CR7), no patches", () => {
  const d = buildApiFor(offline()).describe();
  assert.deepEqual(d.flags.writes, ["flags.pentaryn-portals.title", "flags.pentaryn-portals.img", "flags.pentaryn-portals.description"]);
  assert.ok(d.flags.reads.includes("flags.pentaryn-aoe.handleActor"));
  assert.deepEqual(d.settings.map(s => s.key), ["teleportDefault", "spreadArrivals", "confirmPartyTeleport"]);
  assert.deepEqual([d.patches, d.flagScope], [[], MODULE]);
  assert.deepEqual(d.events.map(e => [e.key, e.name, e.pre]), [["prePull", "pentaryn-portals.prePull", true]]);
});

/* ── the published API (D-P1) ─────────────────────────────────────────── */

const published = () => game.modules.get(MODULE).api;

test("describe() of the published API equals golden/describe.json (version, kit, published excluded)", () => {
  pinJSON("describe", normaliseDescribe(published().describe()), import.meta.url);
});

test("surface equals golden/surface.json", () => {
  pinJSON("surface", surfaceOf(published()), import.meta.url);
});

test("describe() lists the hook registrations by label, and is plain JSON", () => {
  const d = published().describe();
  assert.deepEqual([...new Set(d.hooks.map(h => h.label))], ["summons follow", "who follows comes along inside one map", "badges redraw", "badges draw", "badges sight", "badges teardown",
    "teleport dialog cards", "region config card"]);
  assert.equal(d.hooks.length, 13);
  assert.deepEqual(JSON.parse(JSON.stringify(d)), d);
  assert.ok(maxDepth(d) <= 6);
});

test("trace() is the kit ring (empty with debug off)", () => {
  assert.deepEqual(published().trace(), []);
});

test("EXT-11: the snapshot and link rows quote SNAP_DIR and the new behavior's fade from portals-core, never a hand copy", async () => {
  const row = path => MANIFEST.rows.find(r => r.path === path);
  assert.ok(row("snapshot").sideEffects.some(s => s.includes(`${SNAP_DIR}/`)), "snapshot sideEffects names SNAP_DIR");
  assert.ok(row("link").doc.includes(`fade ${NEW_TELEPORT_BEHAVIOR.system.transition.duration} ms`), "link doc names the fade duration");
  // a constant change must move the docs too: the manifest derives both, it does not repeat the values
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../api-manifest.mjs", import.meta.url), "utf8");
  assert.ok(!src.includes(SNAP_DIR), "api-manifest.mjs hand-copies SNAP_DIR");
  assert.ok(!src.includes(String(NEW_TELEPORT_BEHAVIOR.system.transition.duration)), "api-manifest.mjs hand-copies the fade duration");
});
