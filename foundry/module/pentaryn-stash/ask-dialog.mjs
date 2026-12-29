/**
 * Pentaryn Stash — UI: the four small questions the window asks (DialogV2). Each resolves to the
 * answer, or null when the dialog is dismissed (askConfirm: false). Sentences come in localised from the
 * caller, but for OK, "How many of …?" and the guess option; anything that came from a document is escaped here. `onOpen(show)`: called once it is drawn; `show()` brings
 * it back in front.
 */

import { DENOMS, MOVE_GROUPS } from "./stash-core.mjs";
import { ask, esc, sure } from "./dialog-adapter.mjs";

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
  return sure({ title, content: `<p>${esc(content)}</p>`, onOpen });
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
