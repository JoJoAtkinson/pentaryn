/**
 * Pentaryn Stash — UI: the four small questions the window asks (DialogV2). Each resolves to the
 * answer, or null when the dialog is dismissed (askConfirm: false). Sentences come in localised from the
 * caller, but for OK, "How many of …?" and the guess option; anything that came from a document is escaped here. `onOpen(show)`: called once it is drawn; `show()` brings
 * it back in front.
 *
 * A number that cannot be is answered in the dialog, by the browser's own words at the box: DialogV2 takes a
 * press on OK itself and never asks the form, so it would close as if nothing had been asked for.
 */

import { DENOMS, MOVE_GROUPS } from "./stash-core.mjs";

export const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

const dialog = () => foundry.applications.api.DialogV2;

/** Is every box of this form filled in as asked? If not, the browser says so at the box. */
const fits = form => typeof form?.reportValidity !== "function" || form.reportValidity();

/** The keyboard goes to the dialog, not to the hotbar; the number that is there is marked, so typing replaces it. */
function focus(dialog) {
  const first = dialog.element?.querySelector?.("[autofocus]");
  first?.focus();
  if (first?.type === "number") first.select();
}

/** Once a dialog is drawn: keep OK from closing over a wrong number. */
function ready(dialog) {
  const form = dialog.element?.querySelector?.("form");
  if (!form) return;
  form.addEventListener("click", event => {
    if (!event.target.closest?.('[data-action="ok"]') || fits(form)) return;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true });
  focus(dialog);
}

const opened = onOpen => (_event, dialog) => {
  ready(dialog);
  onOpen?.(() => {
    dialog.bringToFront();
    focus(dialog);
  });
};

/** One question with OK; `value(form)` is the answer. gm-market.mjs asks its own with it. */
export const ask = ({ title, content, value, onOpen }) => dialog().prompt({
  window: { title },
  classes: ["pentaryn-stash", "pst-ask"],
  content,
  rejectClose: false,
  render: opened(onOpen),
  ok: { label: _loc("PENTARYN_STASH.Ask.Ok"), callback: (_event, button) => value(button.form) },
});

/** How many of a stack: an integer 1..max, the whole stack by default. */
export async function askQuantity({ title, name, max, onOpen }) {
  const out = await ask({
    title, onOpen,
    content: `<label class="pst-field"><span>${esc(_loc("PENTARYN_STASH.Ask.Quantity", { name, max }))}</span>
      <input type="number" name="n" min="1" max="${max}" step="1" value="${max}" required autofocus></label>`,
    value: form => Number(form.elements.n.value),
  });
  return Number.isInteger(out) && out >= 1 && out <= max ? out : null;
}

/** Coins to put in or take out: `{ gp: 5 }`, or null when nothing was asked for. */
export async function askCoins({ title, have, onOpen }) {
  const out = await ask({
    title, onOpen,
    content: `<p>${esc(have)}</p><div class="pst-coins">${DENOMS.map(d =>
      `<label><span>${d}</span><input type="number" name="${d}" min="0" step="1" value=""${d === "gp" ? " autofocus" : ""}></label>`).join("")}</div>`,
    value: form => Object.fromEntries(DENOMS.map(d => [d, Math.floor(Number(form.elements[d].value) || 0)]).filter(([, n]) => n > 0)),
  });
  return out && Object.keys(out).length ? out : null;
}

/** Yes or no, asked once. */
export async function askConfirm({ title, content, onOpen }) {
  return (await dialog().confirm({ window: { title }, classes: ["pentaryn-stash", "pst-ask"], content: `<p>${esc(content)}</p>`, rejectClose: false, render: opened(onOpen) })) === true;
}

/**
 * Move to…: a group id, "guess" (back to the stash's own guess), or null.
 * @param {{ title: string, label: string, groups: {id: string, title: string}[], current: string }} p
 */
export async function askGroup({ title, label, groups, current, onOpen }) {
  const options = groups.filter(g => MOVE_GROUPS.includes(g.id))
    .map(g => `<option value="${g.id}"${g.id === current ? " selected" : ""}>${esc(g.title)}</option>`).join("");
  const out = await ask({
    title, onOpen,
    content: `<label class="pst-field"><span>${esc(label)}</span><select name="group" autofocus>${options}
      <option value="guess">${esc(_loc("PENTARYN_STASH.Ask.Guess"))}</option></select></label>`,
    value: form => form.elements.group.value,
  });
  return out ?? null;
}
