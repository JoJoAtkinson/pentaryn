// Party market tests: what a case gets as `k`: the people (`k.p.O`), the count (`k.counted`), the screens (`k.everywhere`), the look (`k.look`), and the hands of ZZ GM, whose page is open all the time.
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { BODIES, onBot } from "./bot.mjs";
import { L, LONG, MAPS, PEOPLE, SHOPS } from "./layout.mjs";
import { misasked, miscounted, misread, label } from "./count.mjs";
import { WRITER, sleep, waitFor } from "./people.mjs";

export const CASES = [];
/** `def`: { must, title, start (reset.js S), online: who is logged in at the beginning, before: what the Market tab shows then, needs: "cut" when a GM page has to be stopped mid-write, minutes } */
export const add = (id, def, run) => CASES.push({ id, group: id[0], must: false, online: [], start: {}, minutes: 5, ...def, run });

/* ── start states: wishes ───────────────────────────────────────────────── */
export const inBuy = (who, shop, name, q = 1, more = {}) => ({ who, shop, name, q, list: "buy", ...more });
export const wished = (who, shop, name, q = 1, more = {}) => ({ who, shop, name, q, list: "wish", ...more });
export const goldFor = (who, gold, list = "buy") => ({ who, gold, list });
export const A1_BUY = [inBuy("W", "Arms", "Shortbow +1"), inBuy("O", "Wonders", "Cloak of Protection"), inBuy("B", "Potions", "Potion of Healing", 3), goldFor("I", 100)];
/** The books after the buy of A1. */
export const AFTER_A1 = { fund: { O: 450, W: 0 }, own: { I: 1000 }, have: { W: { "Shortbow +1": 1 }, O: { "Cloak of Protection": 1, "Silver Ewer": 0 }, B: { "Potion of Healing": 12 }, I: { "Oil Painting": 0 } },
  rows: { B: { "Potion of Healing": [3, 9] } }, stock: { "Shortbow +1": 0, "Cloak of Protection": 0 }, sell: ["Garnet ×10", "Spare Longsword"], T: 6750 };
/** And after its Undo: only the sum of the party gold has to be as before. */
export const AFTER_E1 = { gold: 500, T: 6750 };
export const A1_MONEY = { power: 2050, buy: 1050, left: 1000, rows: ["Shortbow +1", "Cloak of Protection", "Potion of Healing ×3", "100 gold"], share: { W: 38, O: 38, B: 14, I: 10 } };
export const A1_QUESTION = { buy: ["Shortbow +1 → ZZ Wren", "Cloak of Protection → ZZ Odo", "Potion of Healing ×3 → ZZ Brannoc", "100 gold → ZZ Ilse"],
  sell: ["Silver Ewer, 250 gp, from ZZ Odo", "Oil Painting, 750 gp, from ZZ Ilse"], gold: 450 };
export const LOOK_AGAIN = "Something changed. Nothing was bought or sold. Look again.", LIST_MOVED = "Something changed. Look again.", GONE = "Not in the shop now. Take it off for now.";
export { LONG };

export class Kit {
  /** `people`: every Person of this run; those a case does not need are logged out by the runner. */
  constructor(c, { people, options, out, record }) {
    Object.assign(this, { c, p: people, options, out, record, before: c.before, base: null, want: null, chests: {}, S: c.start });
  }

  /* ── results ── */
  check(ok, what, got) {
    this.record.checks.push({ ok: Boolean(ok), what, ...(ok || got === undefined ? {} : { got }) });
    if (!ok) console.log(`    FAIL ${what}${got === undefined ? "" : ` · ${JSON.stringify(got).slice(0, 600)}`}`);
    return Boolean(ok);
  }
  none(list, what) { return this.check(!list.length, what, list); }
  note(what, value) { (this.record.notes ??= []).push([what, value]); }
  skip(why) { throw Object.assign(new Error(why), { skip: true }); }
  async shot(name, keys = this.here()) {
    for (const key of [keys].flat()) {
      const file = join(this.out, "shots", `${this.c.id}-${String(this.record.shots.length + 1).padStart(2, "0")}-${name}-${this.p[key].label.replace(/\W+/g, "")}.png`);
      if (await this.p[key].screenshot(file)) this.record.shots.push(file);
    }
  }

  /* ── who is there ── */
  here() { return Object.keys(this.p).filter(k => this.p[k].online && !this.p[k].gm); }
  async come(...keys) { await Promise.all(keys.map(async k => { if (!this.p[k].online) await this.p[k].open(); await this.ready(k); })); }
  async leave(...keys) { for (const k of keys) await this.p[k].close(); await sleep(500); }
  /** The page has the last reset, shows the map its hero stands on, and has nothing open. */
  async ready(k) {
    const p = this.p[k], at = this.S.at && k in this.S.at ? this.S.at[k] : "fire", map = MAPS[at === "hut" || !at ? "fire" : at].id;
    await waitFor(() => p.ev(`return game.scenes.get(A.fire)?.getFlag("world", "zzMarketReset") === A.nonce`, { fire: MAPS.fire.id, nonce: this.nonce }), `${p.label}: the start state`, { timeout: 20_000 });
    await p.closeWindows();
    await waitFor(() => p.view(map).then(id => id === map), `${p.label}: the map`, { timeout: 20_000 });
    await waitFor(() => p.ev("return canvas.ready"), `${p.label}: the map drawn`, { timeout: 30_000 });
    await p.clearMarks();
  }

  /** Everything back to a start state, and every open page there. */
  async restart(S = this.c.start) {
    this.S = S;
    const res = await this.hands(BODIES.reset, { S });
    if (!res.ok) throw new Error(`reset: ${res.error}`);
    Object.assign(this, { nonce: res.nonce, chests: res.chests, want: null });
    await Promise.all(Object.keys(this.p).filter(k => this.p[k].online).map(k => this.ready(k)));
    this.base = await this.books();
  }
  /** The case again and again from its start, `--runs` times or as often as the case says. */
  async times(n, run) {
    const runs = this.options.runs ?? n;
    for (let i = 0; i < runs; i++) { if (i) await this.restart(this.S); await run(i); if (this.record.checks.some(c => !c.ok)) { this.note("stopped at run", i + 1); return; } }
    this.note("runs", runs);
  }

  /* ── the count ── */
  books() { return this.hands(BODIES.books); }
  /** Every item and coin on the server, against the case; what is not named has to be as in `was`. Waits a little for a write under way. */
  async counted(want, what = "the count", { was = this.base, timeout = 10_000 } = {}) {
    let wrong = [];
    await waitFor(async () => { this.now = await this.books(); wrong = miscounted(want, this.now, was); return !wrong.length; }, what, { timeout, every: 300 }).catch(() => {});
    this.want = { want, was, what };
    return this.none(wrong, `${what}: every item and coin`);
  }
  /** The numbers of the last count still stand: the runner asks at the end of each case. */
  async still() { if (this.want) { const { want, was, what } = this.want; this.none(miscounted(want, await this.books(), was), `${what}: still so at the end`); } }
  /** Nothing at all has moved since `then` (books): also not the time any item was written. */
  async unmoved(then, what) { const now = await this.books(), strip = b => ({ heroes: b.heroes, shops: b.shops }); return this.check(JSON.stringify(strip(then)) === JSON.stringify(strip(now)), what); }

  /* ── the screens ── */
  /** The tab Market of these people against the case (count.mjs misread), all at once; answers what they show. */
  async everywhere(keys, want, what = "the Market tab") {
    const seen = await Promise.all(keys.map(async k => { await this.p[k].tab("market"); return this.p[k].sees(m => !misread(want, m).length); }));
    seen.forEach((m, n) => this.none(misread(want, m), `${what}, ${this.p[keys[n]].label}`));
    return seen;
  }
  /** The tab To sell: rows as "Garnet ×10 500 gp", from the top. */
  async selling(keys, rows, what = "the tab To sell") {
    await Promise.all(keys.map(async k => {
      await this.p[k].tab("sell");
      const read = m => m.sell.map(r => `${label(r)}${r.price ? ` ${r.price}` : ""}`), m = await this.p[k].sees(x => JSON.stringify(read(x)) === JSON.stringify(rows));
      this.check(JSON.stringify(read(m)) === JSON.stringify(rows), `${what}, ${this.p[k].label}`, read(m));
    }));
  }
  asked(want, q, what = "the question") { return this.none(misasked(want, q), what); }
  async says(k, text, what = `${this.p[k].label} reads "${text}"`) {
    const got = await waitFor(async () => (await this.p[k].toasts()).find(t => t.includes(text)), what, { timeout: 12_000 }).catch(() => null);
    return this.check(got, what, got ? undefined : await this.p[k].toasts());
  }
  async chats(k, text) { return this.check(await waitFor(async () => (await this.p[k].chat()).some(l => l.includes(text)), "chat", { timeout: 8000 }).catch(() => false), `in ${this.p[k].label}'s chat: ${text}`, await this.p[k].chat()); }

  /** W: the window in both themes, at 620 × 680 and at its smallest; `faults` of people.mjs, and a picture of each. */
  async look(k, name, { themes = ["dark", "light"], sizes = [[620, 680], [480, 400]] } = {}) {
    const p = this.p[k];
    await p.ev("for (const n of document.querySelectorAll('#notifications .notification')) n.remove(); return true");       // Foundry's "Loading zz_campfire" would lie over the figures
    for (const theme of themes) {
      await p.theme(theme);
      for (const [width, height] of sizes) {
        await p.ev(`foundry.applications.instances.get("pentaryn-stash-window")?.setPosition({ left: 900, top: 40, width: A[0], height: A[1] }); return true`, [width, height]);
        await sleep(200);
        this.none(await p.faults(), `the look of ${name}, ${theme}, ${width} × ${height}`);
        await this.shot(`${name}-${theme}-${width}`, k);
      }
    }
    await p.theme("dark");
    await p.ev(`foundry.applications.instances.get("pentaryn-stash-window")?.setPosition({ left: 960, top: 40, width: 620, height: 760 }); return true`);
  }

  /* ── what no player's mouse does ── */
  /** A body of bodies/ on ZZ GM's page. Not on the headless GM's: the bridge logs every script it is sent, and a run asks hundreds of times. */
  hands(body, params = {}) { return this.p.gm.ev(`const P = A;\n${body}`, { ...params, L }); }
  /** Something the story says happened, done on ZZ GM's page (ZZ things only). */
  forced(body, params = {}) { return this.hands(`const L = P.L; ${body}`, params); }
  /** A hero is on another map now; his way there is the portals' work, not the market's. */
  async move(k, map) {
    const [c, r] = L.SPOTS[map][k];
    await this.forced(`const actor = game.actors.get(P.hero), to = game.scenes.get(P.map);
      for (const s of game.scenes) if (s.tokens.has(P.token)) await s.deleteEmbeddedDocuments("Token", [P.token]);
      const d = (await actor.getTokenDocument({ x: P.x, y: P.y }, { parent: to })).toObject();
      await to.createEmbeddedDocuments("Token", [{ ...d, _id: P.token, x: P.x, y: P.y }], { keepId: true });`, { hero: PEOPLE[k].hero, token: PEOPLE[k].token, map: MAPS[map].id, x: c * L.GRID, y: r * L.GRID });
    if (this.p[k].online) await this.p[k].view(MAPS[map].id);
  }
  /** Change an item by its name, or `null`: delete it. */
  item(k, name, change, q) {
    return this.forced(`const a = game.actors.get(P.hero), i = a.items.find(i => i._source.name === P.name && (P.q === undefined || i.system.quantity === P.q)); if (!i) throw new Error("no " + P.name);
      if (P.change === null) await i.delete(); else await i.update(P.change); return true;`, { hero: PEOPLE[k].hero, name, change, q });
  }
  give(k, data) { return this.forced(`return (await game.actors.get(P.hero).createEmbeddedDocuments("Item", [].concat(P.data))).map(i => i.id)`, { hero: PEOPLE[k].hero, data }); }
  stock(name, change) {
    const s = Object.values(SHOPS).find(x => x.items.some(i => i.name === name));
    return this.forced(`await game.actors.get(P.shop).items.find(i => i.name === P.name).update(P.change); return true`, { shop: s.id, name, change });
  }
  setting(key, value) { return this.forced(`await game.settings.set("pentaryn-stash", P.key, P.value); return true`, { key, value }); }
  /** The last receipt's time, and its wishes' set back by days. */
  aged(days) {
    return this.forced(`const m = game.messages.filter(m => m.flags["pentaryn-stash"]?.buy && /zzMkt/.test(JSON.stringify(m.flags["pentaryn-stash"]))).at(-1); await m.update({ "flags.pentaryn-stash.buy.at": Date.now() - P.days * 86400000 }); return true`, { days });
  }

  /* ── the GM's page dies ── */
  /**
   * ZZ GM0 writes (the setting `writer`; the next reset puts it back), and only the first `steps` steps of the next write of this kind ("buy", "undo", "tick") leave the page; then it never goes on.
   * @returns {Promise<() => Promise<number>>}  waits until they are written, closes the page, answers how many steps there were
   */
  async cut(kind, steps) {
    const gm0 = this.p.gm0;
    await gm0.close();
    await gm0.open();
    const active = await waitFor(() => gm0.ev("return game.users.activeGM?.id === game.user.id"), "ZZ GM0 to be the active GM", { timeout: 5000 }).catch(() => false);
    if (!active) this.skip(`a cut needs ZZ GM0 as the active GM; it is ${await gm0.ev("return game.users.activeGM?.name")}. Close that GM's page and run this case again`);
    await this.setting("writer", gm0.label);
    for (const p of [gm0, ...this.here().map(k => this.p[k])]) await waitFor(() => p.ev(`return ${WRITER}?.name === A`, gm0.label), `${p.label} to take ZZ GM0 for the one that writes`);
    await gm0.ev(`
      const back = CONFIG.DatabaseBackend, real = back.modifyDocumentBatch;
      const about = { buy: o => o.documentName === "ChatMessage" && /"buy":/.test(JSON.stringify(o.data ?? "")), undo: o => o.documentName === "ChatMessage" && /"undo":/.test(JSON.stringify(o.data ?? "")),
        tick: o => o.documentName === "Actor" && /pentaryn-stash["'.:{\\s]*party/.test(JSON.stringify(o.updates ?? "")) }[A.kind];
      window.zzOf = 0;
      back.modifyDocumentBatch = async function (ops, ...rest) {
        if (window.zzOf) return new Promise(() => {});
        if (!about(ops[0])) return real.call(this, ops, ...rest);
        if (A.steps) await real.call(this, ops.slice(0, A.steps), ...rest);
        window.zzOf = ops.length;
        return new Promise(() => {});
      };
      return true;`, { kind, steps });
    return async () => {
      const of = await waitFor(() => gm0.ev("return window.zzOf"), `the first ${steps} steps of the ${kind}`, { timeout: 15_000 });
      await sleep(200);
      this.half = await this.books();                    // now: once this page is closed, the next GM's finishes it at once
      await gm0.close();
      await sleep(400);
      return of;
    };
  }
  /** Kill and start the whole server, if the operator gave a command for it (--restart-cmd). False: not this time. */
  async serverRestart(delay) {
    if (!this.options.restartCmd) return false;
    await sleep(delay);
    for (const p of Object.values(this.p)) await p.close();
    execFileSync("bash", ["-c", this.options.restartCmd], { stdio: "inherit", timeout: 300_000 });
    await waitFor(() => onBot("return game.ready").catch(() => false), "the headless GM after the restart", { timeout: 300_000, every: 3000 });
    return true;
  }
}
export { sleep, waitFor, label };
