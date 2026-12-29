/**
 * The window and sheet glue tests' world: the stub with the synthetic party's documents, a fake
 * ApplicationV2 that renders the real templates, stubbed dialogs, and the entry loaded as Foundry
 * would. `viewApi(cut)` is the real read side over a party cut; `fakeApi` records the writes.
 */
import { installFoundry } from "../kit/foundry-stub.mjs";
import { IDS, world } from "./world.mjs";
import { party } from "./party.mjs";
import { FakeApp } from "./app.mjs";
import { parseHTML } from "./dom.mjs";
import { MODULE } from "../../stash-core.mjs";

export { IDS, party };

/** The fake ApplicationV2 and dialogs on a stub; before anything imports a ui file. */
export function stubApps(F) {
  F.foundry.applications.api.ApplicationV2 = FakeApp;
  F.dialogs = [];
  F.answers = [];          // what the next dialogs resolve to
  // as core: drawn, then `render` with the dialog; an answer may be a promise, for a question that stays open
  const reply = (kind, config) => {
    const element = parseHTML(`<form>${config.content}<footer class="form-footer"><button type="submit" data-action="ok"><span>OK</span></button></footer></form>`);
    const dialog = { element, fronts: 0, bringToFront() { this.fronts += 1; } };
    F.dialogs.push({ kind, title: config.window.title, content: config.content, config, dialog });
    config.render?.({}, dialog);
    return F.answers.shift();
  };
  F.foundry.applications.api.DialogV2 = {
    prompt: async config => {
      const answer = await reply("prompt", config);
      if (answer === undefined) return null;
      const elements = Object.fromEntries(Object.entries(answer).map(([k, value]) => [k, { value }]));
      for (const d of ["pp", "gp", "ep", "sp", "cp"]) elements[d] ??= { value: "" };
      return config.ok.callback(null, { form: { elements } });
    },
    confirm: async config => (await reply("confirm", config)) ?? false,
  };
  F.preloaded = [];
  F.foundry.applications.handlebars = { loadTemplates: async paths => F.preloaded.push(...paths) };
  F.foundry.applications.ux = { TextEditor: { implementation: { enrichHTML: async (html, opts) => { F.enriched = opts; return html; } } } };
}

export async function boot() {
  const F = await installFoundry(world(MODULE));
  stubApps(F);
  await import("../../stash.mjs");
  F.fire("init");
  F.fire("setup");
  F.fire("ready");
  const published = game.modules.get(MODULE).api;
  const { buildApiFor } = await import("../../api.mjs");

  /** The real reads over a made-up party. */
  const viewApi = (cut = party()) => buildApiFor({ log: { info() {}, error() {}, traces: () => [] }, reg: { ids: () => [] }, setting: () => 9,
    contributions: [], exposed: { partyCut: () => (typeof cut === "function" ? cut() : cut), pileCut: () => null }, uninstall() {} });

  /** Reads from a party cut, writes recorded; `reply[path]` is what a write answers. */
  const fakeApi = (cut = party(), reply = {}) => {
    const read = viewApi(cut);
    const calls = [];
    const write = path => async request => {
      calls.push([path, request]);
      return reply[path] ?? { ok: true };
    };
    return { calls, view: o => read.view(o), history: o => (reply.history ? reply.history : read.history(o)), item: i => read.item(i),
      claim: write("claim"), share: write("share"), unshare: write("unshare"), tell: write("tell"), setGroup: write("setGroup"),
      purse: { put: write("purse.put"), take: write("purse.take") }, party: { set: write("party.set") }, open: o => published.open(o) };
  };
  return { F, published, viewApi, fakeApi };
}

export const toasts = F => F.calls.filter(c => c.op === "notify").map(c => [c.level, c.message]);
export const settle = ms => new Promise(resolve => setTimeout(resolve, ms));
