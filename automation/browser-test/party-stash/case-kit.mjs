// Party stash suite: what the case files share: things to put into a start state, readers of a window's state, sharing on the sheet, the list of cases.
import { LAYOUT, hero, sleep, waitFor, has } from "./lib.mjs";

export const ABCD = ["A", "B", "C", "D"];
export const gem = (n, extra = {}) => ({ k: "gem", n, ...extra });
export const potion = (n, extra = {}) => ({ k: "potion", n, ...extra });
export const scroll = (n, extra = {}) => ({ k: "scroll", n, ...extra });
export const dagger = (n, extra = {}) => ({ k: "dagger", n, ...extra });
export const names = state => state.rows.map(r => r.name).sort();
export const row = (state, name) => state.rows.find(r => r.name === name);
export const shared = (n, extra) => gem(n, { shared: "all", ...extra });
export const sight = k => `${hero(k)} is out of sight.`;

/** Share an item from the carrier's sheet: "icon" (the row's stash icon), "dots" (the row's menu button) or "right" (right-click). */
export async function shareOnSheet(t, k, name, via = "icon") {
  const p = t.p(k);
  await p.openSheet();
  if (via === "icon") await p.rowIcon(name);
  else {
    await p.itemMenu(name, { dots: via === "dots" });
    await p.menuClick("Share with party");
  }
  await waitFor(async () => has(await t.docs(), k, name)[0]?.shared, `${name} to be shared`);
  await p.closeSheet();
  await sleep(300);   // the module gathers changes for 80 ms: an open window shows this one 50 to 100 ms after the GM's page knows it
}

/** Open the stash on each of `keys` and hand back what each shows. */
export async function screens(t, keys) {
  const out = {};
  for (const k of keys) out[k] = await t.p(k).openStash();
  return out;
}

/** Wait until the documents satisfy `pred`; returns them. */
export const waitDocs = (t, pred, what, opts) => waitFor(async () => { const d = await t.docs(); return pred(d) ? d : null; }, what, opts);

export const crafted = (p, call) => p.ev(`
  const api = game.pentaryn.stash;
  try { return await (${call}); } catch (err) { return { ok: false, code: "THREW", reason: String(err.message ?? err) }; }`);

export const CASES = [];
export const add = (id, title, online, spec, run, opts = {}) => CASES.push({ id, title, online, spec, run, ...opts });
