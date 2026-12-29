/**
 * Pentaryn Stash — feature: the character sheet (plan 2.2, 2.4).
 *
 *  - a button in the sheet's window header that opens the stash as that character;
 *  - "Share with party" / "Make private" and "Put in To sell" / "Keep" in an item's right-click menu;
 *  - a small icon on each inventory row, and on each bag (dnd5e draws a bag as a picture above the
 *    rows): faint while private, lit while shared, pressed to change.
 *
 * Everything it knows about an item comes from `api.item()` (its own flags and its bag's); a press
 * goes to the GM through `share`/`unshare`, which checks it all again. Owners only. The header button is on
 * every character's sheet; the menu entry and the icons only while the character is in the party: on an
 * unpinned one, or a wild-shaped form, a press could only be refused.
 */

import { CSS, HOOKS, listNames } from "./stash-core.mjs";
import { isPhysical } from "./card-adapter.mjs";
import { isMember } from "./party-adapter.mjs";
import { htmlRoot } from "./lib/api.mjs";

const OPEN = `${CSS}sheet-open`;
const ROW = `${CSS}share`;

const toast = (ctx, level, message) => ctx.log.notify(level, foundry.utils.escapeHTML(String(message)));

/** uuid with a request on its way → the icons that show it: one press, one change. */
const busy = new Map();

function pending(button, on) {
  button.classList.toggle(`${CSS}pending`, on);
  button.setAttribute("aria-busy", String(on));
}

/** The item's stash state, or null when the stash has nothing to do with it. */
function stateOf(ctx, item) {
  const actor = item?.parent;
  if (!ctx.api || actor?.documentName !== "Actor" || actor.type !== "character" || !item.isOwner || !isPhysical(item)) return null;
  const info = ctx.api.item(item);
  return info.stashable ? info : null;
}

/** Share a private item, or make a shared one private; the GM's refusal is the toast. `button`: the icon that was pressed. */
export async function toggleShare(ctx, item, button = null) {
  const info = stateOf(ctx, item);
  if (!info || busy.has(item.uuid)) return null;
  const icons = new Set(button ? [button] : []);
  busy.set(item.uuid, icons);
  for (const icon of icons) pending(icon, true);
  try {
    return await change(ctx, item, info);
  } finally {
    busy.delete(item.uuid);
    for (const icon of icons) pending(icon, false);
  }
}

async function change(ctx, item, info) {
  if (info.shared && !info.canUnshare.ok) return toast(ctx, "warn", info.canUnshare.reason), null;
  if (!info.shared && !info.canShare.ok) return toast(ctx, "warn", info.canShare.reason), null;
  const out = info.shared ? await ctx.api.unshare({ items: item }) : await ctx.api.share({ items: item });
  if (!out.ok) return toast(ctx, "warn", out.reason ?? out.refused?.[0]?.reason ?? out.code), out;
  for (const no of out.refused ?? []) toast(ctx, "warn", no.reason);
  // already shared when it got there (`unchanged`): nobody heard anything new
  if (out.shared?.length) {
    const who = (out.knownBy ?? []).filter(k => k.id !== item.parent.id).map(k => k.name);
    toast(ctx, "info", who.length
      ? _loc("PENTARYN_STASH.Notify.Shared", { who: listNames(who) })
      : _loc("PENTARYN_STASH.Notify.SharedAlone"));
  }
  return out;
}

/** The icon's look and words for one item's state. */
export function rowIcon(info) {
  if (info.shared) {
    return { on: true, off: !info.canUnshare.ok, tip: info.canUnshare.ok ? _loc("PENTARYN_STASH.Sheet.Shared") : info.canUnshare.reason };
  }
  return { on: false, off: !info.canShare.ok, tip: info.canShare.ok ? _loc("PENTARYN_STASH.Sheet.Share") : info.canShare.reason };
}

function headerButton(ctx, actor, root) {
  for (const old of root.querySelectorAll(`.${OPEN}`)) old.remove();
  if (actor?.type !== "character" || !actor.isOwner) return;
  const header = root.querySelector(".window-header");
  if (!header) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = `header-control icon ${CSS}tug ${OPEN}`;
  button.dataset.tooltipText = _loc("PENTARYN_STASH.Sheet.Open");
  button.setAttribute("aria-label", _loc("PENTARYN_STASH.Sheet.Open"));
  button.addEventListener("click", event => {
    event.stopPropagation();
    void ctx.api?.open({ actor });
  });
  // a double click on the header minimises the window: not from our button
  button.addEventListener("dblclick", event => event.stopPropagation());
  const controls = header.querySelector('[data-action="toggleControls"]');
  if (controls) controls.before(button);
  else header.append(button);
}

function rowIcons(ctx, actor, root) {
  if (actor?.type !== "character" || !actor.isOwner || !isMember(actor)) return;
  const places = [
    ...[...root.querySelectorAll(".inventory-element li.item[data-item-id]")].map(row => ({ row, slot: row.querySelector(".item-row .item-name") })),
    ...[...root.querySelectorAll(".containers .container[data-item-id]")].map(row => ({ row, slot: row, bag: true })),
  ];
  for (const { row, slot, bag } of places) {
    if (!slot || slot.querySelector(`.${ROW}`)) continue;
    const item = actor.items.get(row.dataset.itemId);
    const info = item && stateOf(ctx, item);
    if (!info) continue;
    const { on, off, tip } = rowIcon(info);
    const button = document.createElement("button");
    button.type = "button";
    button.className = `pentaryn-stash ${ROW}${on ? ` ${CSS}on` : ""}${off ? ` ${CSS}locked` : ""}${bag ? ` ${CSS}on-bag` : ""}`;
    button.dataset.tooltipText = tip;
    button.setAttribute("aria-label", tip);
    button.setAttribute("aria-pressed", String(on));
    const icon = document.createElement("i");
    icon.className = "fa-solid fa-users";
    icon.setAttribute("inert", "");
    button.append(icon);
    // the name it sits in is dnd5e's "use this item" control, a bag's picture opens the bag
    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      // the second half of a double click would take back what the first one did
      if (!(event.detail > 1)) void toggleShare(ctx, item, button);
    });
    // the sheet was drawn again while the answer is on its way
    if (busy.has(item.uuid)) {
      busy.get(item.uuid).add(button);
      pending(button, true);
    }
    slot.append(button);
  }
}

/** Put a thing in To sell, or keep it. The sheet does not show which: the toast says it. */
async function setSelling(ctx, item, on) {
  const out = await ctx.api.sell.set({ item, on });
  if (!out.ok) return toast(ctx, "warn", out.reason ?? out.code);
  toast(ctx, "info", _loc(on ? "PENTARYN_STASH.Notify.Selling" : "PENTARYN_STASH.Notify.Kept", { name: item.name }));
}

function addMenu(ctx, item, entries) {
  const info = stateOf(ctx, item);
  if (!info || !isMember(item.parent)) return;
  entries.push(info.shared
    ? { label: "PENTARYN_STASH.Menu.private", icon: "fa-solid fa-user-lock", group: "state", onClick: () => void toggleShare(ctx, item) }
    : { label: "PENTARYN_STASH.Menu.share", icon: "fa-solid fa-users", group: "state", onClick: () => void toggleShare(ctx, item) });
  if (info.purse) return;                              // it is the party gold itself
  entries.push(info.selling
    ? { label: "PENTARYN_STASH.Market.Keep", icon: "fa-solid fa-hand-holding", group: "state", onClick: () => void setSelling(ctx, item, false) }
    : { label: "PENTARYN_STASH.Market.Sell", icon: "fa-solid fa-coins", group: "state", onClick: () => void setSelling(ctx, item, true) });
}

export function install(reg, ctx) {
  // one hook for both character sheets (and every other actor sheet, which this leaves alone)
  reg.on("renderBaseActorSheet", (app, element) => {
    const root = htmlRoot(element);
    const actor = app?.actor ?? app?.document;
    if (!root?.querySelectorAll || !actor?.items) return;
    headerButton(ctx, actor, root);
    rowIcons(ctx, actor, root);
  }, { label: "sheet: stash button and row icons" });

  // pinned or unpinned while the sheet is open: its icons come or go
  reg.on(HOOKS.changed.name, ({ kinds }) => {
    if (!kinds.includes("party")) return;
    for (const app of foundry.applications.instances?.values() ?? []) {
      if (!app.element?.querySelector?.(`.${OPEN}`)) continue;
      for (const old of app.element.querySelectorAll(`.${ROW}`)) old.remove();
      rowIcons(ctx, app.actor ?? app.document, app.element);
    }
  }, { label: "sheet: pinned or not" });

  reg.on("dnd5e.getItemContextOptions", (item, entries) => addMenu(ctx, item, entries), { label: "sheet: share menu" });
}

export function uninstall() {
  for (const node of globalThis.document?.querySelectorAll?.(`.${OPEN}, .${ROW}`) ?? []) node.remove();
}
