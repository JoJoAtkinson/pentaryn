/**
 * Pentaryn Stash — the API: every manifest row, routed.
 *
 * GLUE. May import core, adapters, settings and lib — never a feature file. What a feature supplies
 * reaches this file through `ctx.exposed`, read at call time:
 *   moves.mjs   partyCut() → PartyCut · pileCut(ref, rootId) → PileCut|null · marketNow(cut, viewer, { gm }) · moves[path](request, by) ·
 *               checks() → more selftest rows
 *   window.mjs  window.open(opts)
 */

import {
  HOOKS, KIT_REFUSALS, LOOT_MODES, MODULE, NS, REFUSALS, buildView, byId, checkLoot, gmList, groupOf, historyFor,
  inventoryIds, isNew, isRequestId, isShared, isStashable, knownTo, listOf, markerList, no, party, partyOf, planMarkers, reachOf, requestAge, sellOf, shareRefusal, sharedBagOf, wishFor, wishRef, yes,
} from "./stash-core.mjs";
import { MANIFEST } from "./api-manifest.mjs";
import { SETTINGS, WRITER_G, coinsPerLb, correctionsOn, setting, settingsSnapshot } from "./settings.mjs";
import { actorCut, cutOf, dynamicSyncOn, itemCuts, looterOf, pinnedIds, rootIdOf, selectedHero } from "./party-adapter.mjs";
import { isMerchant, lotOf } from "./shop-adapter.mjs";
import { groupTitles, reachText, refusalText, say, sayMarket } from "./text-adapter.mjs";
import { buildApi, toPlain } from "./lib/api.mjs";
import { CODES, codedError, errorCode, toFail } from "./lib/errors.mjs";
import { readFlag } from "./lib/flags.mjs";
import { publishedOf } from "./lib/publish.mjs";
import { queryGM } from "./lib/queries.mjs";
import { refOf, resolveRef } from "./lib/resolve.mjs";

/** The writes a player may ask for; each is a relay row and a `ctx.exposed.moves` function. */
const RELAYED = MANIFEST.rows.filter(r => r.relay).map(r => r.path);

const me = () => ({ id: game.user.id, name: game.user.name, isGM: game.user.isGM === true });

/**
 * Whose eyes: the named character, else the caller's own pinned one; null for a GM without one, who sees
 * everything. "" is a player with no pinned character: it matches no member and sees nothing.
 */
function viewerIn(cut, actor) {
  if (actor !== undefined && actor !== null) return rootIdOf(resolveRef(actor, "actor"));
  const own = cut.members.find(m => m.users.includes(game.user.id));
  return own?.id ?? (game.user.isGM ? null : "");
}

const withReason = c => (c.ok || !c.code ? c : { ...c, reason: refusalText(c.code, c.data) });
const answerOf = r => (r.ok ? { ok: true, code: null } : { ok: false, code: r.code, reason: refusalText(r.code, r.data) });

/** The list a GM without a character looked at last. */
let lastList = null;

/**
 * Whose eyes, and on which party: a hero's own; for a GM without one `list` when it is given (an open window holds on to
 * its own while a row is dragged or a question is open), else core/party.mjs gmList.
 */
function eyes(ctx, { actor, list } = {}) {
  const cut = ctx.exposed.partyCut(), viewer = viewerIn(cut, actor);
  if (viewer !== null) return { cut, viewer, list: listOf(cut, viewer) };
  const shown = list === undefined ? gmList(cut, selectedHero(cut), lastList) : list;
  lastList = shown ?? lastList;
  return { cut, viewer, list: shown };
}

function view(ctx, opts) {
  const { cut, viewer, list } = eyes(ctx, opts);
  const v = buildView(cut, { viewer, list, sender: me(), now: Date.now(), newDays: setting("newDays"), coinsPerLb: coinsPerLb() });
  const titles = groupTitles();
  return {
    ...v,
    message: v.code ? refusalText(v.code, { gm: viewer === null }) : null,
    groups: Object.entries(titles).map(([id, title]) => ({ id, title, count: v.rows.filter(r => r.group === id).length })),
    rows: v.rows.map(r => ({ ...r, reachText: reachText(r.reach, r.carrier.name), claim: withReason(r.claim),
      contents: r.contents.map(c => ({ ...c, claim: withReason(c.claim) })) })),
    carriers: v.carriers.map(c => ({ ...c, reachText: reachText(c.reach, c.name) })),
  };
}

function reach(ctx, { actor } = {}) {
  const cut = ctx.exposed.partyCut();
  const id = viewerIn(cut, actor);
  if (!cut.members.some(m => m.id === id)) throw codedError("NOT_PINNED", refusalText("NOT_PINNED"));
  return { ...reachOf(id, cut), names: Object.fromEntries(partyOf(cut.members, cut.members.find(m => m.id === id)).map(m => [m.id, m.name])) };
}

function item(doc) {
  const actor = doc.parent?.documentName === "Actor" ? doc.parent : null;
  const cut = cutOf(doc);
  const markers = actor ? markerList(readFlag(actor, MODULE, "markers")) : [];
  // a loose thing has no bag and no contents: a sheet row costs one cut, unless D&D Beyond markers make its siblings matter
  const whole = actor && (cut.type === "container" || cut.container || markers.length);
  const items = whole ? itemCuts(actor) : [cut];
  const map = byId(items);
  const own = map.get(cut.id) ?? cut;
  const shared = isShared(own, map);
  const bag = sharedBagOf(own, map);
  const share = actor ? shareRefusal(own, items, markers) ?? yes() : no("NOT_STASHABLE");
  const since = own.flag.since ?? bag?.flag.since ?? null;
  return {
    uuid: doc.uuid, name: own.name, stashable: isStashable(own), shared, inherited: bag !== null, mine: doc.isOwner === true,
    canShare: answerOf(share), canUnshare: answerOf(bag ? no("IN_SHARED_BAG", { name: bag.name }) : yes()),
    ...groupOf(own), isNew: isNew(since, Date.now(), setting("newDays")), since,
    knownBy: actor ? knownTo(own, map, rootIdOf(actor)) : [], purse: own.flag.purse, frozen: own.frozen,
    selling: sellOf(own, doc.uuid) !== null,
  };
}

function canLoot(ctx, { pile, actor, items = null } = {}) {
  const cut = ctx.exposed.partyCut();
  const id = viewerIn(cut, actor);
  const seen = ctx.exposed.pileCut(pile, id);
  const near = reachOf(id, cut);
  const doc = looterOf(actor, id);
  const looter = doc ? actorCut(doc) : null;
  const button = mode => answerOf(checkLoot(cut, { actor: id, mode, items }, { sender: me(), pile: seen, looter, reach: near }));
  return { ...Object.fromEntries(LOOT_MODES.map(mode => [mode, button(mode)])), inReach: near.inReach };
}

function history(ctx, opts) {
  const { cut, viewer, list } = eyes(ctx, opts);
  return historyFor(setting("history"), viewer, opts?.limit, viewer === null ? party(cut, list).map(m => m.id) : null);
}

/** Why there is no market to see for these eyes, or null. */
const noMarket = ({ cut, viewer, list }) => (!cut.enabled ? no("PINNING_OFF") : viewer !== null && !cut.members.some(m => m.id === viewer) ? no("NOT_PINNED")
  : list === null ? no("NOT_TICKED", { gm: viewer === null }) : null);

function market(ctx, opts) {
  const { cut, viewer, list } = eyes(ctx, opts), none = noMarket({ cut, viewer, list });
  if (none) throw codedError(none.code, refusalText(none.code, none.data));
  return sayMarket(ctx.exposed.marketNow(cut, viewer, { list, gm: game.user.isGM === true }).market);
}

function canWish(ctx, { item: ref, actor } = {}) {
  const doc = resolveRef(ref, "item"), shop = doc.parent;
  if (!isMerchant(shop)) return { ...answerOf(no("NOT_IN_SHOP")), wish: null };
  const { cut, viewer, list } = eyes(ctx, { actor }), hero = cut.members.find(m => m.id === viewer);
  const none = noMarket({ cut, viewer: viewer ?? "", list });
  if (none) return { ...answerOf(none), wish: null };
  const id = wishFor(hero.wishes, { shop: shop.uuid, name: doc.name, type: doc.type });
  return { ...answerOf(lotOf(shop.uuid, doc.name, doc.type).state === "ask" ? no("ASK_GM") : yes()), wish: id && wishRef(hero.id, id) };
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

/** On the writer's page: a well-formed request goes to its move, with who asked and when. */
async function answer(ctx, path, opts, user) {
  if (!isRequestId(opts.requestId)) return no("BAD_ARGS", { what: "requestId" });
  const asked = Date.now() - requestAge(opts.at, game.time?.serverTime);
  return ctx.exposed.moves[path]({ ...opts, dryRun: opts.dryRun === true },
    { sender: { id: user.id, name: user.name, isGM: user.isGM === true }, now: asked, asked });
}

/**
 * One relayed write. On the asking client: stamp the request and send it to the GM login that writes (its
 * own client answers itself). As the query on the GM (`qctx` given): hand it to the move, with the
 * sender core vouches for. Never throws.
 */
function relayed(ctx, path) {
  return async (opts = {}, qctx = undefined) => {
    try {
      if (qctx === undefined) {
        const request = Object.fromEntries(Object.entries(opts ?? {}).map(([k, v]) => [k, wired(v)]));
        request.requestId ??= foundry.utils.randomID();
        request.at ??= game.time?.serverTime;                 // no clock of this computer: it may be wrong
        return await queryGM(`${MODULE}.${path}`, request, { g: WRITER_G });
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

async function resume(ctx, opts = {}) {
  if (!game.user?.isGM) return say(no("NOT_GM"));
  return say(await ctx.exposed.moves.resume({ dryRun: opts.dryRun === true }));
}

function selftest(ctx) {
  const live = dynamicSyncOn(), cut = ctx.exposed.partyCut();
  const checks = [
    { label: "published as module.api", ok: game.modules.get(MODULE)?.api === ctx.api },
    { label: `game.pentaryn.${NS} is this API`, ok: game.pentaryn?.[NS] === ctx.api },
    { label: "settings readable", ok: Number.isFinite(ctx.setting("newDays")) },
    { label: "hooks registered", ok: ctx.reg.ids().length > 0, detail: ctx.reg.ids().length },
    { label: "pentaryn-pins is there", ok: pinnedIds() !== null, detail: cut.enabled ? null : "pinning is switched off: there is no party" },
    ...ctx.exposed.checks(),
    { label: "pentaryn-importer removes what a sync puts back", ok: !cut.members.some(m => m.ddb) || correctionsOn() },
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
    market: opts => market(ctx, opts),
    canWish: opts => canWish(ctx, opts),
    inspect: (actor, opts) => inspect(actor, opts),
    "markers.plan": (actor, opts) => markersPlan(actor, opts),
    selftest: () => selftest(ctx),
    open: opts => ctx.exposed.window.open(opts),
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
