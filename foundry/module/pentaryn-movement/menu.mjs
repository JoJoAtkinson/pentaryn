/**
 * Pentaryn Movement — the right-click menu. FEATURE.
 *
 * pentaryn-pins draws the menu; moveMenu() gives it the lines and keeps "Move here" true while it is open. Nothing is
 * sent before the click.
 */
import { HOW_KEYS, TEXT_KEYS, hereState, linesFor } from "./core/asking.mjs";
import { mark, say, unmark } from "./screen-adapter.mjs";
import { dead, fightOn, heldBy, heroes } from "./way/who.mjs";
import { MODULE } from "./movement-core.mjs";
import { wrapMethod } from "./lib/patch.mjs";
import { setting } from "./settings.mjs";

/** Changes that may change the way while the menu is open. */
const CHANGES = ["createWall", "updateWall", "deleteWall", "createToken", "updateToken", "deleteToken", "pauseGame", "updateCombat", "deleteCombat"];
/** The icon and the title of each line. */
const LINES = {
  here: ["fa-person-walking", TEXT_KEYS.hereTitle], follow: ["fa-people-pulling", TEXT_KEYS.followTitle],
  ahead: ["fa-forward", TEXT_KEYS.aheadTitle], converge: ["fa-arrows-to-dot", TEXT_KEYS.convergeTitle]
};

let log = null;
let open = null;
let handle = null;

/** Send what the menu's line says. A refusal is told by the core, to the giver, like every reason. */
async function send(order) {
  try { await game.pentaryn.movement.command(order); }
  catch (err) { log?.warn("command failed", err); }
}

/** The portrait of one hero, to send him alone. */
function portrait({ doc, mode }, point) {
  const name = doc.name, wolf = mode === "never";
  const state = wolf ? say(TEXT_KEYS.loneWolf, { name }) : mode === "ask" ? say(TEXT_KEYS.asksFirst, { name }) : say(TEXT_KEYS.send, { name });
  return { portrait: true, img: doc.actor?.img ?? doc.texture?.src, label: name, hidden: ` — ${state}`, title: state,
    badge: mode === "follow" ? null : mode === "ask" ? "pm-icon pm-cat" : "pm-icon pm-wolf",
    enabled: !wolf, run: () => send({ how: "one", ...point, token: doc.id }) };
}

/**
 * The one override of Foundry's selection: a GM's right-click on a token not among two or more he has selected keeps
 * them, and our menu opens (pentaryn-pins asks this). With one or none selected, and with Shift, Foundry's own.
 */
export function keepsSelection(token) {
  const chosen = canvas?.tokens?.controlled ?? [];
  return !!game.user.isGM && setting("assist") !== false && !!canvas.grid?.isSquare && !!game.modules.get("pentaryn-pins")?.active && chosen.length > 1 && !chosen.includes(token);
}

/** The token shown under a point of the map, the one on top. */
const under = p => canvas.tokens.placeables.findLast(t => t.visible && t.bounds?.contains(p.x, p.y));

/**
 * The lines of the menu for a click at `point` (scene pixels), for pentaryn-pins: { items, close() }, or null where
 * this module has no lines to give. `changed`: called when what a line says has changed.
 */
export function moveMenu(point, { changed = () => {} } = {}) {
  close();
  const scene = canvas?.scene;
  if (!scene?.grid?.isSquare || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return null;
  const user = game.user, isGM = user.isGM, party = heroes(scene).filter(h => !h.doc.hidden && heldBy(h.doc) !== "dead");
  const mine = party.find(h => h.user?.id === user.id), others = party.filter(h => h !== mine);
  const mode = setting("partyMoves");
  const at = { x: point.x, y: point.y }, clicked = isGM ? under(at) : null, chosen = isGM ? canvas.tokens.controlled : [];
  // A click on a creature that is not among the selected: they gather round it.
  const creature = clicked && !chosen.includes(clicked) && clicked.actor && !dead(clicked.document) ? clicked.document : null, n = chosen.filter(t => t.document !== creature).length;
  const order = { here: { how: "here", ...at }, converge: { how: "converge", ...at, ...(creature ? { token: creature.id } : {}) } };
  const lines = setting("assist") === false ? [] : linesFor({ isGM, mine: !!mine, selected: n, others,
    fight: !!fightOn(scene), party: mode === "everyone" || (mode === "gm" && isGM) });

  const items = lines.map(({ how, missing, others: list }) => {
    if (how === "one") return { row: list.map(h => portrait(h, at)), label: say(TEXT_KEYS.others) };
    const [icon, title] = LINES[how];
    if (how === "here") return { how, icon, label: say(HOW_KEYS.here), title: say(title), run: () => send(order.here) };
    if (how === "converge") return { how, icon, label: creature ? say(HOW_KEYS.convergeOn, { name: creature.name, n }) : say(HOW_KEYS.converge, { n }), title: say(title), run: () => send(order.converge) };
    return { how, icon, label: say(HOW_KEYS[how]), title: say(title),
      enabled: !missing, note: missing ? say(TEXT_KEYS.noHero) : null, run: () => send({ how, ...at }) };
  });
  // What Foundry would have done with that right-click.
  if (clicked && keepsSelection(clicked)) items.push({ icon: "fa-gear", label: say(TEXT_KEYS.tokenHud, { name: clicked.document.name }),
    run: () => { clicked.control({ releaseOthers: true }); canvas.tokens.hud.bind(clicked); } });
  if (!items.length) return null;

  const here = items.find(i => i.how === "here" || i.how === "converge");
  let running = false, stale = false, drawing = null;
  const show = plan => {
    const state = hereState({ plan, paused: game.paused, units: scene.grid.units });
    here.enabled = state.enabled;
    here.note = [Array.isArray(state.note) ? say(...state.note) : state.note, state.more].filter(Boolean).join(" · ") || null;
    unmark(drawing);
    drawing = state.enabled && plan?.ok ? mark({ ways: plan.walkers.map(w => w.way) }) : null;
    changed();
  };
  /** Plan again, one plan at a time: what changes while it runs is planned once more when it ends. */
  const replan = async () => {
    if (!here) return;
    if (running) { stale = true; return; }
    running = true;
    do {
      stale = false;
      let plan = null;
      if (!game.paused) {
        try { plan = await game.pentaryn.movement.plan({ ...order[here.how], over: () => open !== menu }); }
        catch (err) { log?.warn("plan failed", err); }
      }
      if (open === menu) show(plan);
    } while (stale && open === menu);
    running = false;
  };
  const menu = { scene, items, replan, queued: false, close: () => { unmark(drawing); drawing = null; if (open === menu) open = null; } };
  open = menu;
  if (here) { show(null); void replan(); }
  return { items, close: menu.close };
}

function close() { open?.close(); }

/** A wall, door or token of the menu's map changed: plan again, once for many writes of one moment. */
function onChange(doc) {
  const menu = open;
  if (!menu || menu.queued || (doc?.parent && doc.parent !== menu.scene)) return;
  menu.queued = true;
  queueMicrotask(() => { menu.queued = false; void menu.replan(); });
}

function patch() {
  const target = CONFIG.Token?.objectClass?.prototype;
  if (typeof target?._onClickRight !== "function") { log?.warn("no Token#_onClickRight; a right-click on a token selects it, as ever"); return; }
  handle = wrapMethod(MODULE, { target, label: "Token#_onClickRight", name: "_onClickRight", marker: "__pentarynMovementKeeps", adjustments: "movement-right-click-keeps-selection" },
    function (wrapped, event, ...rest) {
      if (event?.shiftKey || !keepsSelection(this)) return wrapped(event, ...rest);
      event?.stopPropagation?.();
    });
}

export function install(reg, ctx) {
  log = ctx.log;
  ctx.expose({ moveMenu, keepsSelection });
  if (ctx.late) patch(); else reg.once("setup", patch, { guard: false, label: "setup: a GM's right-click keeps two or more selected" });
  for (const hook of CHANGES) reg.on(hook, onChange, { label: `${hook}: the open menu plans again` });
}

export function uninstall() {
  close();
  handle?.unwrap();
  handle = null;
  log = null;
}

