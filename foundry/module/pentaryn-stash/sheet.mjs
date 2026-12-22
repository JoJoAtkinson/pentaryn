/**
 * Pentaryn Stash — feature: the character sheet (plan 2.2, 2.4).
 *
 *  - a button in the sheet's window header that opens the stash as that character;
 *  - "Share with party" / "Make private" in an item's right-click menu;
 *  - a small icon on each inventory row, and on each bag (dnd5e draws a bag as a picture above the
 *    rows): faint while private, lit while shared, pressed to change.
 *
 * Everything it knows about an item comes from `api.item()` (its own flags and its bag's); a press
 * goes to the GM through `share`/`unshare`, which checks it all again. Owners only.
 */

import { CSS, listNames } from "./stash-core.mjs";
import { isPhysical } from "./card-adapter.mjs";
import { htmlRoot } from "./lib/api.mjs";

const OPEN = `${CSS}sheet-open`;
const ROW = `${CSS}share`;

const toast = (ctx, level, message) => ctx.log.notify(level, foundry.utils.escapeHTML(String(message)));

/** The item's stash state, or null when the stash has nothing to do with it. */
function stateOf(ctx, item) {
  const actor = item?.parent;
  if (!ctx.api || actor?.documentName !== "Actor" || actor.type !== "character" || !item.isOwner || !isPhysical(item)) return null;
  const info = ctx.api.item(item);
  return info.stashable ? info : null;
}

/** Share a private item, or make a shared one private; the GM's refusal is the toast. */
export async function toggleShare(ctx, item) {
  const info = stateOf(ctx, item);
  if (!info) return null;
  if (info.shared && !info.canUnshare.ok) return toast(ctx, "warn", info.canUnshare.reason), null;
  if (!info.shared && !info.canShare.ok) return toast(ctx, "warn", info.canShare.reason), null;
  const out = info.shared ? await ctx.api.unshare({ items: item }) : await ctx.api.share({ items: item });
  if (!out.ok) return toast(ctx, "warn", out.reason ?? out.refused?.[0]?.reason ?? out.code), out;
  for (const no of out.refused ?? []) toast(ctx, "warn", no.reason);
  if (!info.shared) {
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
  button.className = `header-control icon fa-solid fa-sack-dollar ${OPEN}`;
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
      void toggleShare(ctx, item);
    });
    slot.append(button);
  }
}

function addMenu(ctx, item, entries) {
  const info = stateOf(ctx, item);
  if (!info) return;
  entries.push(info.shared
    ? { label: "PENTARYN_STASH.Menu.private", icon: "fa-solid fa-user-lock", group: "state", onClick: () => void toggleShare(ctx, item) }
    : { label: "PENTARYN_STASH.Menu.share", icon: "fa-solid fa-users", group: "state", onClick: () => void toggleShare(ctx, item) });
}

export function install(reg, ctx) {
  // one hook for both character sheets (and every other actor sheet, which this leaves alone)
  reg.on("renderBaseActorSheet", (app, element) => {
    const root = htmlRoot(element);
    const actor = app?.actor ?? app?.document;
    if (!root?.querySelectorAll || !actor?.items) return;
    headerButton(ctx, actor, root);
    if (actor.type === "character" && actor.isOwner) rowIcons(ctx, actor, root);
  }, { label: "sheet: stash button and row icons" });

  reg.on("dnd5e.getItemContextOptions", (item, entries) => addMenu(ctx, item, entries), { label: "sheet: share menu" });
}

export function uninstall() {
  for (const node of globalThis.document?.querySelectorAll?.(`.${OPEN}, .${ROW}`) ?? []) node.remove();
}
