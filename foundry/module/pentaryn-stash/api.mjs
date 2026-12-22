/**
 * Pentaryn Stash — the API: every manifest row, routed.
 *
 * GLUE. May import core, adapters, settings and lib — never a feature file. What a feature supplies
 * reaches this file through `ctx.exposed`, read at call time (the shapes: api-manifest.mjs, README
 * "Extending"):
 *   partyCut() → PartyCut · pileCut(ref, rootId) → PileCut|null · moves[path](request, by) · window.open(opts)
 *   checks() → more selftest rows
 * A row whose piece is missing answers NOT_BUILT: a coded throw for a read, `fail()` for a write.
 */

import {
  HOOKS, KIT_REFUSALS, LOOT_MODES, MODULE, NS, REFUSALS, buildView, byId, chainOf, checkLoot, contentsOf, groupOf, historyFor,
  inUse, inventoryIds, isNew, isRequestId, isShared, isStashable, knownTo, markerList, no, planMarkers, reachOf, requestTime, yes,
} from "./stash-core.mjs";
import { MANIFEST } from "./api-manifest.mjs";
import { SETTINGS, setting, settingsSnapshot } from "./settings.mjs";
import { cutOf, dynamicSyncOn, itemCuts, rootIdOf } from "./party-adapter.mjs";
import { groupTitles, reachText, refusalText, say } from "./text-adapter.mjs";
import { buildApi, toPlain } from "./lib/api.mjs";
import { CODES, codedError, errorCode, toFail } from "./lib/errors.mjs";
import { readFlag } from "./lib/flags.mjs";
import { publishedOf } from "./lib/publish.mjs";
import { queryGM } from "./lib/queries.mjs";
import { refOf, resolveRef } from "./lib/resolve.mjs";

/** The writes a player may ask for; each is a relay row and a `ctx.exposed.moves` function. */
const RELAYED = MANIFEST.rows.filter(r => r.relay).map(r => r.path);

const me = () => ({ id: game.user.id, name: game.user.name, isGM: game.user.isGM === true });

/** The party now, or a coded NOT_BUILT. */
function party(ctx, what) {
  const cut = ctx.exposed.partyCut?.();
  if (!cut) throw codedError("NOT_BUILT", what);
  return cut;
}

/** Whose eyes: the named character, else the caller's own pinned one; null for a GM without one. */
function viewerIn(cut, actor) {
  if (actor !== undefined && actor !== null) return rootIdOf(resolveRef(actor, "actor"));
  const own = cut.members.find(m => m.users.includes(game.user.id));
  return own?.id ?? (game.user.isGM ? null : "");
}

const withReason = c => (c.ok || !c.code ? c : { ...c, reason: refusalText(c.code, c.data) });
const answerOf = r => (r.ok ? { ok: true, code: null } : { ok: false, code: r.code, reason: refusalText(r.code, r.data) });

function view(ctx, { actor } = {}) {
  const cut = party(ctx, "view");
  const viewer = viewerIn(cut, actor);
  const v = buildView(cut, { viewer, sender: me(), now: Date.now(), newDays: setting("newDays") });
  const titles = groupTitles();
  return {
    ...v,
    message: v.code ? refusalText(v.code) : null,
    groups: Object.entries(titles).map(([id, title]) => ({ id, title, count: v.rows.filter(r => r.group === id).length })),
    rows: v.rows.map(r => ({ ...r, reachText: reachText(r.reach, r.carrier.name), claim: withReason(r.claim) })),
    carriers: v.carriers.map(c => ({ ...c, reachText: reachText(c.reach, c.name) })),
  };
}

function reach(ctx, { actor } = {}) {
  const cut = party(ctx, "reach");
  const id = viewerIn(cut, actor);
  if (!cut.members.some(m => m.id === id)) throw codedError("NOT_PINNED", refusalText("NOT_PINNED"));
  return { ...reachOf(id, cut), names: Object.fromEntries(cut.members.map(m => [m.id, m.name])) };
}

function item(doc) {
  const actor = doc.parent?.documentName === "Actor" ? doc.parent : null;
  const cut = cutOf(doc);
  const items = actor ? itemCuts(actor) : [cut];
  const map = byId(items);
  const own = map.get(cut.id) ?? cut;
  const shared = isShared(own, map);
  const bag = chainOf(own, map).slice(1).find(i => i.flag.shared) ?? null;
  const share = !actor || !isStashable(own) ? no("NOT_STASHABLE")
    : [own, ...contentsOf(own, items)].some(inUse) ? no("TAKE_IT_OFF") : yes();
  const since = own.flag.since ?? bag?.flag.since ?? null;
  return {
    uuid: doc.uuid, name: own.name, stashable: isStashable(own), shared, inherited: bag !== null, mine: doc.isOwner === true,
    canShare: answerOf(share), canUnshare: answerOf(bag ? no("IN_SHARED_BAG", { name: bag.name }) : yes()),
    ...groupOf(own), isNew: isNew(since, Date.now(), setting("newDays")), since,
    knownBy: actor ? knownTo(own, map, rootIdOf(actor)) : [], purse: own.flag.purse, frozen: own.frozen,
  };
}

function canLoot(ctx, { pile, actor } = {}) {
  const cut = party(ctx, "canLoot");
  const id = viewerIn(cut, actor);
  const seen = ctx.exposed.pileCut?.(pile, id);
  if (seen === undefined) throw codedError("NOT_BUILT", "canLoot");
  const near = reachOf(id, cut);
  const doc = id ? game.actors.get(id) : null;
  const looter = doc ? { id, name: doc.name, owners: doc.testUserPermission(game.user, "OWNER") ? [game.user.id] : [] } : null;
  const button = mode => answerOf(checkLoot(cut, { actor: id, mode }, { sender: me(), pile: seen, looter, reach: near }));
  return { ...Object.fromEntries(LOOT_MODES.map(mode => [mode, button(mode)])), inReach: near.inReach };
}

function history(ctx, { actor, limit } = {}) {
  return historyFor(setting("history"), viewerIn(party(ctx, "history"), actor), limit);
}

function inspect(actor, { as } = {}) {
  const viewer = as === undefined || as === null ? game.user : resolveRef(as, "user");
  const owns = a => viewer.isGM === true || a?.testUserPermission?.(viewer, "OWNER") === true;
  const root = rootIdOf(actor);
  const items = itemCuts(actor);
  const knows = i => owns(actor) || i.flag.knownBy.some(id => owns(game.actors.get(id)));
  return toPlain({
    actor: refOf(actor),
    root,
    shared: items.filter(i => i.flag.shared && isStashable(i) && knows(i))
      .map(i => ({ id: i.id, name: i.name, group: groupOf(i).group, since: i.flag.since, purse: i.flag.purse, knownBy: i.flag.knownBy })),
    markers: owns(actor) ? markerList(readFlag(actor, MODULE, "markers")).map(({ id, name, type }) => ({ id, name, type })) : null,
    frozen: items.filter(i => i.frozen).length,
  });
}

function markersPlan(actor, { ddbCharacter, inventory } = {}) {
  const ids = Array.isArray(inventory) ? inventory.map(String) : inventoryIds(ddbCharacter);
  return planMarkers(readFlag(actor, MODULE, "markers"), itemCuts(actor), ids);
}

/** Documents cannot cross a query: every reference in a request travels as a uuid. */
function wired(value) {
  if (Array.isArray(value)) return value.map(wired);
  return value?.documentName || value?.document ? (value.document ?? value).uuid : value;
}

/** On the active GM: a well-formed request goes to its move, with who asked and when. */
async function answer(ctx, path, opts, user) {
  if (!isRequestId(opts.requestId)) return no("BAD_ARGS", { what: "requestId" });
  const move = ctx.exposed.moves?.[path];
  if (!move) return no("NOT_BUILT", { what: path });
  return move({ ...opts, dryRun: opts.dryRun === true },
    { sender: { id: user.id, name: user.name, isGM: user.isGM === true }, now: requestTime(opts.at, Date.now()) });
}

/**
 * One relayed write. On the asking client: stamp the request and send it to the active GM (the GM's
 * own client answers itself). As the query on the GM (`qctx` given): hand it to the move, with the
 * sender core vouches for. Never throws.
 */
function relayed(ctx, path) {
  return async (opts = {}, qctx = undefined) => {
    try {
      if (qctx === undefined) {
        const request = Object.fromEntries(Object.entries(opts ?? {}).map(([k, v]) => [k, wired(v)]));
        request.requestId ??= foundry.utils.randomID();
        request.at ??= game.time?.serverTime ?? Date.now();
        return await queryGM(`${MODULE}.${path}`, request);
      }
      const user = qctx.user ?? game.user;
      const out = say(await answer(ctx, path, opts, user));
      ctx.log.info(path, { ids: [opts.requestId ?? null], by: user.id, ok: out?.ok === true, code: out?.code ?? null });
      return out;
    } catch (err) {
      const code = errorCode(err);
      if (code in REFUSALS) return say(no(code, { what: path }));
      ctx.log.error(path, err);
      return toFail(err);
    }
  };
}

async function open(ctx, opts = {}) {
  return ctx.exposed.window?.open ? ctx.exposed.window.open(opts) : say(no("NOT_BUILT", { what: "open" }));
}

async function resume(ctx, opts = {}) {
  if (!game.user?.isGM) return say(no("NOT_GM"));
  return ctx.exposed.moves?.resume ? say(await ctx.exposed.moves.resume({ dryRun: opts.dryRun === true })) : say(no("NOT_BUILT", { what: "resume" }));
}

function selftest(ctx) {
  const missing = [...RELAYED, "resume"].filter(p => !ctx.exposed.moves?.[p]);
  const live = dynamicSyncOn();
  const checks = [
    { label: "published as module.api", ok: game.modules.get(MODULE)?.api === ctx.api },
    { label: `game.pentaryn.${NS} is this API`, ok: game.pentaryn?.[NS] === ctx.api },
    { label: "settings readable", ok: Number.isFinite(ctx.setting("newDays")) },
    { label: "hooks registered", ok: ctx.reg.ids().length > 0, detail: ctx.reg.ids().length },
    { label: "pentaryn-pins is there", ok: typeof game.modules.get("pentaryn-pins")?.api?.pinnedTokens === "function" },
    { label: "reads and writes built", ok: !missing.length && !!ctx.exposed.partyCut && !!ctx.exposed.pileCut, detail: missing.join(", ") || null },
    { label: "the window is built", ok: typeof ctx.exposed.window?.open === "function" },
    ...(ctx.exposed.checks?.() ?? []),
    { label: "D&D Beyond live sync is off", ok: !live.length, detail: live.join(", ") || null },
  ];
  return { ok: checks.every(c => c.ok), checks: checks.map(c => ({ detail: null, ...c })) };
}

/** Build the frozen API. Throws (at ready, in node too) when manifest and implementations drift. */
export function buildApiFor(ctx) {
  return buildApi(MANIFEST, {
    view: opts => view(ctx, opts),
    reach: opts => reach(ctx, opts),
    item: doc => item(doc),
    canLoot: opts => canLoot(ctx, opts),
    history: opts => history(ctx, opts),
    inspect: (actor, opts) => inspect(actor, opts),
    "markers.plan": (actor, opts) => markersPlan(actor, opts),
    selftest: () => selftest(ctx),
    open: opts => open(ctx, opts),
    ...Object.fromEntries(RELAYED.map(path => [path, relayed(ctx, path)])),
    resume: opts => resume(ctx, opts),
  }, {
    contributions: ctx.contributions,
    members: {
      settings: () => settingsSnapshot(),
      trace: () => ctx.log.traces(),
      uninstall: () => ctx.uninstall(),
    },
    extras: () => ({
      settings: SETTINGS,
      events: HOOKS,
      hooks: ctx.reg.ids(),
      patches: [],
      published: publishedOf(NS),
      errors: [...new Set([...CODES, ...KIT_REFUSALS, ...Object.keys(REFUSALS)])],
    }),
  });
}
