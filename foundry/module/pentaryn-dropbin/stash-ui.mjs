/**
 * Pentaryn Drop Bin — the party stash's buttons in Item Piles' loot window (0.5.0). WIDGET.
 *
 * With pentaryn-stash active, *Share the load*, *I'll carry it* and *Keep it* stand where Loot all and
 * Item Piles' Split, Take All and per-row Take did: in the footer for the whole pile with its coins, and
 * in each item's menu (right-click, or the row's *Take…*). Each is grey with the stash's own reason, and
 * a press sends one request to the stash, which checks everything again on the GM and does the move.
 *
 * Item Piles' controls are hidden by a class on the window (styles/dropbin.css), never removed: Svelte
 * owns them, and when ours have to go, taking the class off gives them back.
 *
 * loot.mjs puts the footer buttons in and repaints them; noloot.mjs opens the item menu.
 */

import { LOOT_MODES, MODULE, stashLootGate } from "./loot-core.mjs";
import { footerOf, getActorFlagData, isEditingWindow, itemOfRow } from "./piles.mjs";
import { isStashable, lootReasons, lootThrough } from "./stash-adapter.mjs";
import { htmlRoot } from "./lib/api.mjs";

const BOX = "pd-loot-stash";
/** On the window while the three buttons stand: hides Split and Take All. */
const WINDOW = "pd-stash-window";
/** Also on it unless Item Piles shows its editing window: hides each row's Take and the footer's Config Update, shows Take…. */
const ROWS = "pd-stash-rows";
/** Also on it for a pile that is no chest: nobody puts coins into a corpse, so *Add currency* goes too. */
const HEAP = "pd-stash-heap";
const GONE = "pd-loot-gone";
const OFF = "pd-loot-off";
/** The row button that opens the item's menu. */
export const MORE = "pd-loot-more";

const LABELS = Object.freeze({ share: "PENTARYN_DROPBIN.stashLoot.share", carry: "PENTARYN_DROPBIN.stashLoot.carry", keep: "PENTARYN_DROPBIN.stashLoot.keep" });
const TIPS = Object.freeze({ share: "PENTARYN_DROPBIN.stashLoot.shareTip", carry: "PENTARYN_DROPBIN.stashLoot.carryTip", keep: "PENTARYN_DROPBIN.stashLoot.keepTip" });
const ICONS = Object.freeze({ share: "fas fa-people-carry-box", carry: "fas fa-hand-holding", keep: "fas fa-user-lock" });

/** Open windows with our buttons: `{ app, box, whoFor }`; `whoFor()` is the character looting now. */
const live = new Set();
/** Windows with a request on its way: one press, one move. */
const busy = new WeakSet();

const NOTHING = Object.freeze({ show: false, reasons: {} });

/** What the three buttons show for this window, or for one item of it. */
function offerFor(app, who, item = null) {
  const gate = stashLootGate({ pileData: getActorFlagData(app.actor), hasRecipient: !!who, isGM: game.user.isGM });
  if (!gate.show) return NOTHING;
  if (gate.reason) return { show: true, reasons: Object.fromEntries(LOOT_MODES.map(m => [m, _loc("PENTARYN_DROPBIN.lootAll.noCharacter")])) };
  const reasons = lootReasons(app.actor, who);
  if (!reasons) return NOTHING;
  const never = item && !isStashable(item) ? _loc("PENTARYN_DROPBIN.stashLoot.notLootable") : "";
  return { show: true, reasons: Object.fromEntries(LOOT_MODES.map(m => [m, reasons[m] || never])) };
}

/* -------------------------------------------- */
/*  The footer                                  */
/* -------------------------------------------- */

function paint({ app, box, whoFor }) {
  const who = whoFor();
  const { show, reasons } = offerFor(app, who);
  const root = htmlRoot(app.element);
  root.classList.toggle(WINDOW, show);
  root.classList.toggle(ROWS, show && !isEditingWindow(app));
  root.classList.toggle(HEAP, show && getActorFlagData(app.actor)?.type !== "container");
  box.hidden = !show;
  for (const btn of box.querySelectorAll("button")) {
    const { mode } = btn.dataset;
    btn.disabled = !!reasons[mode] || busy.has(app);
    btn.dataset.tooltip = reasons[mode] || _loc(TIPS[mode]);
  }
  // Item Piles keeps the row of a thing that was taken while the window is open
  for (const more of root.querySelectorAll(`.${MORE}`)) more.parentElement?.classList.toggle(GONE, !itemOfRow(more.parentElement));
}

/** Put the three buttons in this window's footer, on a line of their own, or repaint them. */
export function addStashButtons(app, whoFor) {
  const footer = footerOf(app);
  if (!footer) return false;
  let entry = [...live].find(e => e.app === app && e.box.isConnected);
  if (!entry) {
    const box = document.createElement("div");
    box.className = BOX;
    entry = { app, box, whoFor };
    for (const mode of LOOT_MODES) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.mode = mode;
      btn.innerHTML = `<i class="${ICONS[mode]}"></i> ${_loc(LABELS[mode])}`;
      btn.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation(); void press(app, whoFor, mode); });
      box.append(btn);
    }
    footer.insertBefore(box, footer.children[0] ?? null);
    live.add(entry);
  }
  paint(entry);
  return true;
}

export const hasStashButtons = () => live.size > 0;

export function refreshStashButtons() {
  for (const entry of live) {
    if (!entry.box.isConnected) { live.delete(entry); continue; }
    try { paint(entry); } catch (err) { console.warn(`${MODULE} | stash loot refresh`, err); }
  }
}

export function forgetStashButtons() {
  live.clear();
}

/* -------------------------------------------- */
/*  A press                                     */
/* -------------------------------------------- */

const amount = ({ name, quantity }) => (quantity === 1 ? name : _loc("PENTARYN_DROPBIN.stashLoot.amount", { quantity, name }));

/**
 * One button, for everything or for one item. The stash whispers who got what; only what it cannot say
 * there is a toast: a refusal, what stayed behind (nothing at all may have fitted anybody), and that
 * *Keep it* was too much to carry, since that whisper goes to the GM alone.
 */
async function press(app, whoFor, mode, item = null) {
  if (busy.has(app)) return;
  const who = whoFor();
  const { show, reasons } = offerFor(app, who, item);
  if (!show) return;
  if (reasons[mode]) return void ui.notifications.warn(reasons[mode]);
  busy.add(app);
  refreshStashButtons();
  try {
    const answer = await lootThrough(app.actor, who, mode, item);
    if (!answer.ok) ui.notifications.warn(answer.reason);
    else if (answer.left?.length) ui.notifications.info(_loc("PENTARYN_DROPBIN.stashLoot.left", { items: answer.left.map(amount).join(", ") }));
    const mine = answer.ok && mode === "keep" ? answer.got?.[0] : null;
    if (mine?.over > 0) ui.notifications.warn(_loc("PENTARYN_DROPBIN.stashLoot.over", { name: mine.name, over: mine.over }));
  } catch (err) {
    console.warn(`${MODULE} | stash loot`, err);
    ui.notifications.error(_loc("PENTARYN_DROPBIN.stashLoot.failed"));
  } finally {
    busy.delete(app);
    refreshStashButtons();
  }
}

/* -------------------------------------------- */
/*  One item                                    */
/* -------------------------------------------- */

/** The row's Take… button (no tooltip: core shows it again over the menu the press opens); Item Piles renders a row's hook again on every change of its item. */
export function addMore(row) {
  if (row.querySelector(`.${MORE}`)) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = MORE;
  btn.innerHTML = _loc("PENTARYN_DROPBIN.stashLoot.take");
  row.append(btn);
}

/**
 * The three choices for core's ContextMenu on an item row. Core reads each entry's label and classes when
 * it opens, right after `onOpen`: that is where the reasons are asked for, fresh.
 */
export function itemMenu(app, whoFor) {
  let offer = NOTHING;
  const entries = LOOT_MODES.map(mode => ({
    label: _loc(LABELS[mode]), icon: ICONS[mode], classes: "",
    visible: target => offer.show && !!itemOfRow(target),
    onClick: (_event, target) => { const item = itemOfRow(target); if (item) void press(app, whoFor, mode, item); },
  }));
  const onOpen = target => {
    const item = itemOfRow(target);
    offer = item ? offerFor(app, whoFor(), item) : NOTHING;
    for (const [i, mode] of LOOT_MODES.entries()) {
      const label = _loc(LABELS[mode]), reason = offer.reasons[mode];
      entries[i].label = reason ? _loc("PENTARYN_DROPBIN.stashLoot.refused", { label, reason }) : label;
      entries[i].classes = reason ? OFF : "";
    }
  };
  return { entries, onOpen };
}
