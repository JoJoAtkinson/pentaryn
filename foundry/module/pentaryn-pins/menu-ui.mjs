/**
 * Pentaryn Pins — WIDGET: the canvas menu's DOM (the GM's, and a player's Move party here row). Decisions come from core and canvas-menu.mjs;
 * this file only builds, positions and closes the `nav`.
 *
 * Items: `{ icon, label, run }`, `{ icon, label, sub: [{ label, enabled, note, run }] }` or (0.7.0)
 * `{ label, row: [{ img, label, hidden, badge, title, enabled, run }] }`, a strip of portraits named for a screen reader
 * by their label. A click on an enabled entry closes the menu BEFORE its action runs, so a double click does nothing.
 * The menu takes the focus: arrows move, Enter or Space chooses. Text goes in through textContent, never innerHTML.
 */

import { CSS, menuPlacement } from "./pins-core.mjs";

let menu = null;
/** The open menu's `{ items, onClose }`. */
let shown = null;

function el(tag, className = "", text = null) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== null) n.textContent = text;
  return n;
}

/** What of an entry may change while the menu is open: whether it can be chosen, and its note. Written into the entry as it stands. */
function dress(a, { enabled, note = "" }) {
  a.classList.toggle(`${CSS}disabled`, enabled === false);
  a[enabled === false ? "setAttribute" : "removeAttribute"]("aria-disabled", "true");
  let span = a.querySelector(`.${CSS}note`);
  if (note && !span) a.append(span = el("span", `${CSS}note`));
  if (span) span.textContent = note ?? "";
}

function row(item, i, j = null) {
  const a = el("a", `${CSS}item`);
  a.dataset.i = String(i);
  if (j !== null) a.dataset.j = String(j);
  a.setAttribute("role", "menuitem");
  a.setAttribute("tabindex", "-1");
  if (item.title) a.setAttribute("title", item.title);
  if (item.icon) {
    const icon = el("i", `fa-solid ${item.icon}`);
    icon.setAttribute("inert", "");
    a.append(icon);
  }
  a.append(el("span", `${CSS}label`, item.label));
  dress(a, item);
  if (item.sub) a.append(el("i", `fa-solid fa-caret-right ${CSS}caret`));
  return a;
}

/** Is a DOM node inside the open menu? */
export function menuContains(node) {
  return !!menu && !!node && (menu === node || menu.contains?.(node) === true);
}

export function isOpen() {
  return !!menu;
}

export function closeMenu() {
  const was = shown;
  menu?.remove();
  menu = null;
  shown = null;
  was?.onClose?.();
}

/** A portrait of a row: the picture, the name (read, not seen) and a small badge. */
function portrait(entry, i, j) {
  const a = el("a", `${CSS}item ${CSS}portrait`);
  Object.assign(a.dataset, { i: String(i), j: String(j) });
  a.setAttribute("role", "menuitem");
  a.setAttribute("tabindex", "-1");
  dress(a, entry);
  if (entry.title) a.setAttribute("title", entry.title);
  a.setAttribute("aria-label", `${entry.label}${entry.hidden ?? ""}`);
  const img = el("img");
  img.setAttribute("src", entry.img ?? "icons/svg/mystery-man.svg");
  img.setAttribute("alt", "");
  a.append(img, el("span", `${CSS}sr`, `${entry.label}${entry.hidden ?? ""}`));
  if (entry.badge) {
    const badge = el("i", `${entry.badge} ${CSS}badge`);
    badge.setAttribute("aria-hidden", "true");
    a.append(badge);
  }
  return a;
}

/** The menu's children for these items. */
function build(items) {
  return items.map((item, i) => {
    if (item.row) {
      const strip = el("div", `${CSS}row`);
      strip.setAttribute("role", "group");
      strip.setAttribute("aria-label", item.label);
      item.row.forEach((entry, j) => strip.append(portrait(entry, i, j)));
      return strip;
    }
    if (!item.sub) return row(item, i);
    const group = el("div", `${CSS}group`);
    group.append(row(item, i));
    const sub = el("div", `${CSS}sub`);
    item.sub.forEach((entry, j) => sub.append(row(entry, i, j)));
    group.append(sub);
    return group;
  });
}

/** The entry an `a` of the menu stands for. */
const entryOf = (items, { dataset: { i, j } }) => (j !== undefined ? (items[i]?.sub ?? items[i]?.row)?.[j] : items[i]);

/** An entry's note or state changed while the menu is open. No row is drawn anew: a press that is under way on one stays a click. */
export function refreshMenu() {
  for (const a of menu?.querySelectorAll("a[data-i]") ?? []) dress(a, entryOf(shown.items, a));
}

/** An arrow key in the open menu: the next or the last entry that shows. Returns whether it was one. */
export function menuKey(key) {
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[key];
  const at = document.activeElement;
  if (!menu || (!step && key !== "Enter" && key !== " ")) return false;
  if (!step) return at?.dataset?.i !== undefined && menuContains(at) ? (at.click?.(), true) : false;
  const list = [...menu.querySelectorAll("a[data-i]")].filter(a => !a.closest(`.${CSS}sub`) || a.closest(`.${CSS}group`)?.classList.contains(`${CSS}open`));
  const i = list.indexOf(at);
  list.at(i < 0 ? (step > 0 ? 0 : -1) : (i + step) % list.length)?.focus?.();
  return true;
}

/**
 * Open the menu at a client point. `onError(err)` gets an action's rejection; `onClose` runs once when it goes.
 * @returns {HTMLElement} the menu
 */
export function openMenu({ x, y, items, onClose = null }, { onError = () => undefined } = {}) {
  closeMenu();
  const nav = el("nav", `${CSS}menu pentaryn-pins`);
  nav.setAttribute("role", "menu");
  nav.setAttribute("tabindex", "-1");
  nav.append(...build(items));
  shown = { items, onClose };
  nav.style.left = `${x}px`;
  nav.style.top = `${y}px`;
  nav.addEventListener("click", ev => {
    const a = ev.target?.closest?.("a[data-i]");
    if (!a) return;
    const entry = entryOf(items, a);
    if (!entry) return;
    if (entry.sub) return void a.parentElement?.classList?.toggle?.(`${CSS}open`);   // touch: open the submenu
    if (entry.enabled === false || typeof entry.run !== "function") return;
    closeMenu();
    Promise.resolve().then(entry.run).catch(onError);
  });
  document.body.append(nav);
  menu = nav;
  place(nav, x, y, items);
  nav.focus?.({ preventScroll: true });
  return nav;
}

/**
 * Keep the menu and its submenu inside the window (Foundry's body clips overflow). The submenu is
 * display:none until hovered, so its size is estimated from the menu's own rows.
 */
function place(nav, x, y, items) {
  const r = nav.getBoundingClientRect?.();
  if (!r || !(r.width > 0) || !(r.height > 0)) return;
  const rowH = r.height / Math.max(1, items.length);
  const at = items.findIndex(item => item.sub);
  const subRows = at >= 0 ? items[at].sub.length : 0;
  const p = menuPlacement({ x, y, w: r.width, h: r.height, subW: subRows ? r.width : 0, subH: subRows * rowH,
    subTop: Math.max(0, at) * rowH, vw: globalThis.innerWidth ?? Infinity, vh: globalThis.innerHeight ?? Infinity });
  nav.style.left = `${p.left}px`;
  nav.style.top = `${p.top}px`;
  if (p.flipX) nav.classList.add(`${CSS}flip-x`);
  if (p.flipY) nav.classList.add(`${CSS}flip-y`);
}
