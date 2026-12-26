/**
 * Pentaryn Movement — apart. FEATURE. Outside a fight nobody living comes to rest in another's circle, however he came
 * there: dragged, by the keys, by an order, a teleport, a macro, or as a new token. The page that moved him looks once, when he
 * stands: he steps to the nearest clear place, all others stay (stand.mjs stepAside), and where there is none he stays too.
 * A step is no move that is looked at again, nor is Ctrl+Z. Let go with Shift he is stacked on purpose; and who was on another before and is moved
 * with him (a rider and his horse) stays on him: out of anybody else they step as one. A monster a GM moves steps out of nobody the players do not see (eyes.mjs).
 */
import { MODULE } from "../movement-core.mjs";
import { onTop } from "./link.mjs";
import { slowest } from "./post.mjs";
import { onWay, walkOf } from "./walk.mjs";
import { living, loose } from "./who.mjs";

/** He stands so long (ms) before he is looked at; by the keys longer, for he may be walking past somebody. */
const PAUSE = 250, KEYS = 900;
/** A step is waited for no longer than this (ms). */
const PATIENCE = 2000;
/** Moved together by this much (px) more or less they are as they were. */
const SAME = 2;

let ctx = null, last = Promise.resolve();
/** Whom this page has moved and not looked at yet: token → { timer, due, from: where he set out ({ x, y }; null: a new one), along: the ids of all who were moved in that go, leave: a teleport put him there }. */
const came = new Map();
/** Tokens (ids) let go with Shift held: used up by the moveToken of the drop, or of the write of the walk made of it, which so stays on the page that dragged (`own`). */
const stacked = new Set();
/** Was Shift held as the button last went up? (Foundry tells of the drop a moment later.) */
let shifted = false;
const onUp = event => { shifted = event.shiftKey; };

/** (Who was stopped steps aside with the others of his order first: he is looked at when that walk is forgotten.) */
function stands(doc) {
  const w = walkOf(doc);
  return !(w && (w.ended || !w.landed || onWay(doc))) && !["pending", "paused"].includes(doc.movement?.state) && (document.hidden || !doc.object?.movementAnimationPromise);
}

function after(doc, ms, { from = null, along = [], leave = false } = {}) {
  const was = came.get(doc);
  clearTimeout(was?.timer);
  came.set(doc, { leave, along, from: was ? was.from : from, due: performance.now() + ms, timer: setTimeout(() => { last = last.then(() => look(doc)).catch(err => ctx?.log.error("apart", err)); }, ms) });
}
/** (The pages take turns: of two who come to one place at one moment the second sees the first one's step. So for moves without a walk: two walks to one spot sent within one trip may still end on each other, and a click mends that.) */
const turn = () => [...game.users].filter(u => u.active).map(u => u.id).sort().indexOf(game.user.id) * (slowest() + 50);

/** A rider and his horse: were these two on each other before, and moved together (in one go, though something may have stopped one of them sooner, or each by itself, as by a portal, and they are as they were)? They stay so. */
function together(a, b) {
  const { from: p, along } = came.get(a), { from: q } = came.get(b), [r, s] = [a._source, b._source];
  return !!p && !!q && (along.includes(b.id) || Math.abs(r.x - p.x - s.x + q.x) <= SAME && Math.abs(r.y - p.y - s.y + q.y) <= SAME) && onTop(a, b, p, q);
}
/** Everybody who came on or under this one, or on or under one of those, with him. */
function groupOf(doc) {
  const out = [doc];
  for (const d of out) for (const o of came.keys()) if (!out.includes(o) && o.parent === d.parent && together(d, o)) out.push(o);
  return out;
}

/** This one, and who came to rest with him, step out of whom they are in: all at once, in one order; who came on each other as one. */
async function look(doc) {
  if (!ctx || !came.has(doc)) return;
  const { parent: scene, _source: { level } } = doc, now = performance.now(), list = [], here = [doc, ...[...came].filter(([d, { due }]) => d !== doc && d.parent === scene && d._source.level === level && due <= now + PAUSE / 5).map(([d]) => d)], groups = new Set();
  for (const d of [...came.keys()]) if (d.parent && !d.parent.tokens.has(d.id)) { clearTimeout(came.get(d).timer); came.delete(d); }
  for (const d of here) if (came.has(d) && ![...groups].some(g => g.includes(d))) groups.add(groupOf(d));
  for (const group of groups) {
    const kept = new Map(group.map(d => [d, came.get(d)])), all = group.every(stands);
    for (const [d, { timer }] of kept) { clearTimeout(timer); came.delete(d); }
    // (As one of them still moves, or fights, or is held to the grid, the others wait for him, or stay with him.)
    if (!all) for (const [d, was] of kept) after(d, PAUSE, was);
    else if (group.some(living) && loose(scene, group)) for (const d of group) list.push({ doc: d, x: d._source.x, y: d._source.y, leave: kept.get(d).leave, group: group[0].id });
  }
  const steps = ctx.exposed.stepAside(list.sort((a, b) => (a.doc.id < b.doc.id ? -1 : 1)), { moved: true });
  if (steps.size) await Promise.race([Promise.all(steps.values()), new Promise(ok => { setTimeout(ok, PATIENCE); })]);
}

export function install(reg, context) {
  ctx = context;
  globalThis.document?.addEventListener("pointerup", onUp, { capture: true });
  // (Before drag.mjs makes a walk of it.)
  reg.on("preMoveToken", (doc, { method }) => { if (method === "dragging") stacked[shifted ? "add" : "delete"](doc.id); }, { label: "preMoveToken: let go with Shift he is stacked on purpose" });
  reg.on("moveToken", (doc, { method, passed, origin }, options, user) => {
    const { step, end } = options[MODULE] ?? {};
    if (!user.isSelf) return;
    // (Ctrl+Z puts him where he was, stacked or not. And one step is all: the others of his order may still be on theirs.)
    if (step || options.isUndo && !end) { clearTimeout(came.get(doc)?.timer); came.delete(doc); }
    else if (!stacked.delete(doc.id)) after(doc, method === "keyboard" ? KEYS : PAUSE + turn(), { from: { x: origin.x, y: origin.y }, along: Object.keys(options._movement ?? {}), leave: !options[MODULE] && passed.waypoints.at(-1)?.action === "displace" });
  }, { label: "moveToken: when he stands he steps out of whom he is in" });
  reg.on("createToken", (doc, { isUndo }, userId) => { if (userId === game.user.id && !isUndo && !game.keyboard.isModifierActive("SHIFT")) after(doc, PAUSE + turn(), { leave: true }); }, { label: "createToken: so does a new token" });
}
export function uninstall() {
  globalThis.document?.removeEventListener("pointerup", onUp, { capture: true });
  for (const { timer } of came.values()) clearTimeout(timer); came.clear(); stacked.clear(); ctx = null;
}
