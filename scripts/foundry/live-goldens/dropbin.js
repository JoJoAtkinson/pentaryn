// Live golden — pentaryn-dropbin (`game.pentaryn.dropbin`). Body of an async function for the
// foundry `eval-js` MCP tool (paste the file as `script`, timeoutMs 60000). GM client only, ONE GM
// tab, no player connected (a player's drop during the run would shift the ledger reads). Returns a
// JSON string of { module, env, golden: { shared, declared }, timings, cleanup }:
//   - `golden.shared`: the ledger reads (all/list/get/search) on the real ledger, the refusal of an
//     unknown entry, the corpse/loot helpers that are pure reads (isDead, recipientFor as the GM),
//     and that an item deleted off a marked ZZ character makes no entry.
//   - `golden.declared`: D-D1 (kit surface, `module.api`, frozen), `list(n, {brief})`, isDead(null)
//     ("false"; "undefined" before dropbin-M5),
//     restoreResult, inspect, selftest (items-journal-28), the GM ready line's ledger size.
// The ledger is never trimmed, so this run never writes it: the ZZ character carries
// `flags.pentaryn-dropbin.noLedger`, and on a build that does not read that flag nothing is deleted
// off it (`noLedger: "absent"`). Capture and restore are covered by the module's unit tests. The ZZ
// actor is deleted at the end.
// Wave 2 live plan: context/plans/addon-blueprint-2026-10/wave-2-live-plan.md.

const N = 5;
const median = xs => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/** Median per-call ms over n samples; each sample times `reps` back-to-back calls (performance.now is ~0.1 ms coarse). */
async function timeIt(fn, n = N, reps = 1) {
  const xs = [];
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    for (let k = 0; k < reps; k++) { const v = fn(i, k); if (v?.then) await v; }
    xs.push((performance.now() - t0) / reps);
  }
  const r = x => Math.round(x * 1e4) / 1e4;
  return { n, reps, medianMs: r(median(xs)), minMs: r(Math.min(...xs)), maxMs: r(Math.max(...xs)) };
}
const ids = new Map();
const tag = (id, label) => { if (id) ids.set(id, label); };
const DROP = new Set(["t", "at", "age", "ms", "_stats", "iso"]);
const strip = v => Array.isArray(v) ? v.map(strip)
  : (v && typeof v === "object") ? Object.fromEntries(Object.entries(v).filter(([k]) => !DROP.has(k)).map(([k, x]) => [k, strip(x)]))
  : v;
const norm = v => { let s = JSON.stringify(strip(v) ?? null); for (const [id, l] of ids) s = s.split(id).join(`<${l}>`); return JSON.parse(s); };
const caught = e => ({ threw: true, name: e?.name ?? null, ctor: e?.constructor?.name ?? null, message: String(e?.message ?? e) });
/** Cleanup: run one step; a failure becomes a `NOT ` string diff.mjs fails on, and the next step still runs (LG-R8). */
const safely = async (name, fn) => { try { await fn(); } catch (e) { out.cleanup[`${name}CleanupError`] = `NOT done: ${e?.message ?? e}`; } };
const probe = async fn => { try { return await fn(); } catch (e) { return caught(e); } };
const keysOf = o => Object.keys(o ?? {}).sort();
const fnv = s => { let h = 0x811c9dc5; s = String(s ?? ""); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, "0"); };
/** One macrotask through a shared MessageChannel: unlike setTimeout it is not throttled in a hidden tab (J20). One channel per golden; each message wakes the oldest waiting tick (perf-1). ref/unref exist only in Node (the offline tests), where an idle listening port would hold the process open. */
const tickQ = [];
const tickChan = new MessageChannel();
tickChan.port1.onmessage = () => { tickQ.shift()?.(); if (!tickQ.length) tickChan.port1.unref?.(); };
tickChan.port1.unref?.();
const tick = () => new Promise(r => { tickQ.push(r); tickChan.port1.ref?.(); tickChan.port2.postMessage(0); });
/** Live only: poll until pred() holds or ms passes (the capture hook does not await the write). */
const settle = async (pred, ms = 4000) => {
  const t0 = performance.now();
  while (performance.now() - t0 < ms) { if (pred()) return true; await tick(); }
  return !!pred();
};

const MOD = "pentaryn-dropbin";
const out = { module: "dropbin", env: {}, golden: { shared: {}, declared: {} }, timings: {}, cleanup: {} };
const B = game.pentaryn?.dropbin;
const mod = game.modules.get(MOD);
const classType = game.itempiles?.API?.ACTOR_CLASS_TYPE ?? null;
out.env = {
  world: game.world.id, foundry: game.version, system: `${game.system.id} ${game.system.version}`,
  manifestVersion: mod?.version ?? null, active: !!mod?.active, apiVersion: B?.version ?? null,
  itemPiles: !!game.modules.get("item-piles")?.active, socketlib: !!game.modules.get("socketlib")?.active,
  actorClassType: classType, playersOnline: game.users.filter(u => !u.isGM && u.active).map(u => u.name)
};
const S = out.golden.shared, D = out.golden.declared;

const toasts = [];
const notes = ui.notifications;
const spied = {};
for (const lvl of ["info", "warn", "error"]) {
  spied[lvl] = { fn: notes[lvl], own: Object.hasOwn(notes, lvl) };
  notes[lvl] = function (message, options) { toasts.push(`${lvl}: ${message}`); return spied[lvl].fn.call(this, message, options); };
}
const takeToasts = () => toasts.splice(0);

/** An entry without its bulky item source (the source is compared by hash). */
const entryOut = e => (e && typeof e === "object" && !e.threw) ? {
  ...e, item: e.item ? { name: e.item.name, type: e.item.type, keys: keysOf(e.item), fnv: fnv(JSON.stringify({ ...e.item, _stats: undefined, _id: undefined })) } : e.item
} : e ?? null;
const readLog = () => { const v = game.settings.get(MOD, "log"); return Array.isArray(v) ? v : []; };

let actor = null;
try {
  if (!B) throw new Error("game.pentaryn.dropbin is missing");
  const lastN = readLog().at(-1)?.n ?? null;

  // ── surface ──────────────────────────────────────────────────────────────────
  const LEGACY = ["all", "list", "get", "search", "restore", "export", "clear", "corpses", "loot"];
  S.legacySurface = Object.fromEntries(LEGACY.map(k => [k, typeof B[k]]));
  S.corpsesSurface = keysOf(B.corpses).map(k => [k, typeof B.corpses[k]]);
  S.lootSurface = keysOf(B.loot).map(k => [k, typeof B.loot[k]]);
  D.surface = { keys: keysOf(B), moduleApi: typeof mod?.api, frozen: Object.isFrozen(B), contract: B.contract ?? null };

  // ── reads on the real ledger (no write) ──────────────────────────────────────
  S.ledger = {
    size: readLog().length, counter: game.settings.get(MOD, "counter"), allSize: (await probe(() => B.all()))?.length ?? null,
    list3: (await probe(() => B.list(3)))?.map?.(entryOut) ?? null,
    listDefaultSize: (await probe(() => B.list()))?.length ?? null,
    getLast: lastN != null ? entryOut(await probe(() => B.get(lastN))) : "empty ledger",
    getLastAsString: lastN != null ? (await probe(() => B.get(String(lastN))))?.n ?? null : "empty ledger",
    getMissing: await probe(() => B.get(-1)),
    searchNone: await probe(() => B.search("zz-no-such-item-xq")),
    searchA: (await probe(() => B.search("a")))?.length ?? null
  };
  D.listBrief = await probe(() => (B.list(3, { brief: true }) ?? []).map(e => keysOf(e)));

  // ── pure corpse / loot reads ─────────────────────────────────────────────────
  const hp = (value, max) => ({ system: { attributes: { hp: { value, max } } }, statuses: new Set() });
  const isDeadOf = a => { try { return String(B.corpses.isDead(a)); } catch (e) { return caught(e); } };
  S.isDead = [hp(0, 10), hp(5, 10), hp(0, 0), hp(-3, 10), { system: {}, statuses: new Set(["dead"]) }].map(isDeadOf);
  D.isDeadNull = isDeadOf(null);   // dropbin-M5 (declared): "false"; it was "undefined" before the fix
  S.recipientForGM = await probe(() => B.loot.recipientFor(null)?.id ?? null);

  // ── a marked ZZ character's loss is no entry ─────────────────────────────────
  actor = await Actor.create({ name: "ZZ Golden Dropbin Hero", type: "character", flags: { [MOD]: { noLedger: true } } });
  tag(actor.id, "actor"); tag(actor.uuid, "actorUuid");
  if (B.describe?.()?.flags?.reads?.some(r => r.startsWith(`flags.${MOD}.noLedger`))) {
    const [item] = await actor.createEmbeddedDocuments("Item", [{ name: "ZZ Golden Dropbin Lantern", type: "loot", system: { quantity: 2 } }]);
    const mine = () => readLog().filter(e => e.fromActorId === actor.id).length;
    await item.delete();
    await settle(mine); // the capture hook does not await its write: give a wrong entry time to land
    S.noLedger = { grew: mine() };
  } else S.noLedger = "absent"; // an older build would record the loss

  takeToasts();
  S.restoreMissing = await probe(async () => {
    const r = await B.restore(999999999);
    return { returned: r?.documentName ?? typeof r, toasts: takeToasts() };
  });

  // ── declared ─────────────────────────────────────────────────────────────────
  D.restoreResult = typeof B.restoreResult === "function"
    ? { missing: await probe(() => B.restoreResult(999999999)) }
    : "absent";
  D.inspect = typeof B.inspect === "function" ? await probe(() => { const r = B.inspect(actor); return r && typeof r === "object" ? keysOf(r) : r; }) : "absent";
  D.selftest = typeof B.selftest === "function" ? await probe(async () => { const r = await B.selftest(); return { ok: r?.ok, failed: (r?.checks ?? []).filter(c => !c.ok).map(c => c.label) }; }) : "absent";

  // ── timings (reads only) ─────────────────────────────────────────────────────
  out.timings.all = await timeIt(() => B.all(), 9, 200);
  out.timings.list20 = await timeIt(() => B.list(20), 9, 200);
  out.timings.get = lastN != null ? await timeIt(() => B.get(lastN), 9, 200) : null;
  out.timings.search = await timeIt(() => B.search("a"), 9, 50);
  out.timings.isDead = await timeIt(() => B.corpses.isDead(actor), 9, 1000);
} catch (e) {
  S.error = caught(e);
} finally {
  for (const [lvl, s] of Object.entries(spied)) { if (s.own) notes[lvl] = s.fn; else delete notes[lvl]; }
  if (actor && game.actors.get(actor.id)) await safely("actor", () => actor.delete());
  Object.assign(out.cleanup, {
    toastsRestored: ["info", "warn", "error"].every(l => ui.notifications[l] === spied[l].fn),
    zzActorsLeft: game.actors.filter(a => a.name.startsWith("ZZ ")).length
  });
}
out.golden = norm(out.golden);
// a string, not the object: the eval bridge truncates nested results at a fixed depth
return JSON.stringify(out);
