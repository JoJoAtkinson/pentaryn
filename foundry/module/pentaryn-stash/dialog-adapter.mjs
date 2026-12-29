/**
 * Pentaryn Stash — a small question (DialogV2) drawn the stash's way, for ask-dialog.mjs, buy-dialog.mjs and gm-market.mjs. ADAPTER.
 *
 * A number that cannot be is answered in the dialog, by the browser's own words at the box: DialogV2 takes a
 * press on OK itself and never asks the form, so it would close as if nothing had been asked for.
 */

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

const look = ({ title, content, onOpen }) => ({ window: { title }, classes: ["pentaryn-stash", "pst-ask"], content, rejectClose: false, render: opened(onOpen) });

/** One form with OK: what `value(form)` makes of it, null when dismissed. `content`: HTML, escaped by the caller. */
export const ask = ({ value, ...config }) => dialog().prompt({
  ...look(config), ok: { label: _loc("PENTARYN_STASH.Ask.Ok"), callback: (_event, button) => value(button.form) },
});

/** Yes or no; false when dismissed. `yes`, `no`: words of their own on the buttons. */
export const sure = async ({ yes, no, ...config }) => (await dialog().confirm({
  ...look(config), ...(yes ? { yes: { label: yes }, no: { label: no } } : {}),
})) === true;
