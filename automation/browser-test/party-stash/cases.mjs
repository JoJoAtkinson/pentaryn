// The live table of context/plans/party-stash-2026-12.md §6, one case per row. Each case names who is logged in and its start state (reset.js),
// then acts with real clicks and keys and asserts on the documents and on the players' screens.
import { CELLAR, LOFT, G, LAYOUT, hero, sleep, waitFor, census, coinsAll, has, qty } from "./lib.mjs";

const ABCD = ["A", "B", "C", "D"];
const gem = (n, extra = {}) => ({ k: "gem", n, ...extra });
const potion = (n, extra = {}) => ({ k: "potion", n, ...extra });
const scroll = (n, extra = {}) => ({ k: "scroll", n, ...extra });
const dagger = (n, extra = {}) => ({ k: "dagger", n, ...extra });
const names = state => state.rows.map(r => r.name).sort();
const row = (state, name) => state.rows.find(r => r.name === name);
const shared = (n, extra) => gem(n, { shared: "all", ...extra });
const sight = k => `${hero(k)} is out of sight.`;

/** Share an item from the carrier's sheet: "icon" (the row's stash icon), "dots" (the row's menu button) or "right" (right-click). */
async function shareOnSheet(t, k, name, via = "icon") {
  const p = t.p(k);
  await p.openSheet();
  if (via === "icon") await p.rowIcon(name);
  else {
    await p.itemMenu(name, { dots: via === "dots" });
    await p.menuClick("Share with party");
  }
  await waitFor(async () => has(await t.docs(), k, name)[0]?.shared, `${name} to be shared`);
  await p.closeSheet();
}

/** Open the stash on each of `keys` and hand back what each shows. */
async function screens(t, keys) {
  const out = {};
  for (const k of keys) out[k] = await t.p(k).openStash();
  return out;
}

/** Wait until the documents satisfy `pred`; returns them. */
const waitDocs = (t, pred, what, opts) => waitFor(async () => { const d = await t.docs(); return pred(d) ? d : null; }, what, opts);

const crafted = (p, call) => p.ev(`
  const api = game.pentaryn.stash;
  try { return await (${call}); } catch (err) { return { ok: false, code: "THREW", reason: String(err.message ?? err) }; }`);

export const CASES = [];
const add = (id, title, online, spec, run, opts = {}) => CASES.push({ id, title, online, spec, run, ...opts });

/* ── reach ─────────────────────────────────────────────────────────────── */

add("L1", "Four in a winding corridor, only neighbours see each other: one stash, all claimable", ABCD,
  () => ({ heroes: { A: { items: [gem("ZZ Ruby")] }, B: { items: [potion("ZZ Tonic")] }, C: { items: [scroll("ZZ Echo Scroll")] }, D: { items: [dagger("ZZ Silver Dirk")] } } }),
  async t => {
    const direct = await t.gm.ev(`
      const { connected } = await import("/modules/pentaryn-stash/core/reach.mjs");
      const { wallSegmentsOf } = await import("/modules/pentaryn-stash/core/sight.mjs");
      const s = game.scenes.get(A.scene), walls = wallSegmentsOf(s);
      const rect = id => { const tok = s.tokens.get(id); return { x: tok.x, y: tok.y, w: 100, h: 100 }; };
      const c = (a, b) => connected(rect(A.tok[a]), rect(A.tok[b]), walls, 100);
      return { AB: c("A", "B"), BC: c("B", "C"), CD: c("C", "D"), AC: c("A", "C"), AD: c("A", "D"), BD: c("B", "D") };`,
      { scene: CELLAR, tok: Object.fromEntries(ABCD.map(k => [k, LAYOUT.users[k].token])) });
    t.check(direct.AB && direct.BC && direct.CD && !direct.AC && !direct.AD && !direct.BD, "premise: only neighbours see each other", direct);
    await shareOnSheet(t, "A", "ZZ Ruby", "icon");
    await shareOnSheet(t, "B", "ZZ Tonic", "dots");
    await shareOnSheet(t, "C", "ZZ Echo Scroll", "icon");
    await shareOnSheet(t, "D", "ZZ Silver Dirk", "right");
    const d = await t.docs();
    for (const [k, name] of [["A", "ZZ Ruby"], ["B", "ZZ Tonic"], ["C", "ZZ Echo Scroll"], ["D", "ZZ Silver Dirk"]]) {
      t.check(JSON.stringify(has(d, k, name)[0].knownBy.filter(x => x !== k)) === JSON.stringify(ABCD.filter(x => x !== k)), `${name} is known by the three others`, has(d, k, name)[0].knownBy);
    }
    await t.p("A").openStashFromToolbar();
    await t.p("B").openSheet();
    await t.p("B").click(a => game.actors.get(a).sheet.element.querySelector(".pst-sheet-open"), t.p("B").def.hero, "the stash button on the sheet");
    await waitFor(async () => (await t.p("B").stash()).open, "B's window from the sheet");
    await t.p("B").closeSheet();
    for (const [k, s] of Object.entries(await screens(t, ABCD))) {
      t.check(names(s).join() === "ZZ Echo Scroll,ZZ Ruby,ZZ Silver Dirk,ZZ Tonic", `${k} lists all four`, names(s));
      t.check(s.rows.every(r => !r.out && !r.eye), `${k}: nothing grey, no crossed-out eye`, s.rows);
      t.check(s.rows.every(r => r.mine ? r.take === null : r.take === "ok"), `${k}: the three others are claimable`, s.rows.map(r => [r.name, r.take]));
      t.check(!s.tell, `${k}: no "don't know" bar`, s.tell);
    }
    await t.shot("all-four", ABCD);
    await t.p("A").take("ZZ Silver Dirk", { carrier: hero("D") });
    const after = await waitDocs(t, x => has(x, "A", "ZZ Silver Dirk").length === 1, "A to carry the dirk");
    t.check(!has(after, "D", "ZZ Silver Dirk").length && has(after, "A", "ZZ Silver Dirk")[0].shared, "the dirk moved from D to A and stays shared", after.heroes.A.items);
    for (const k of ABCD) await t.p(k).waitStash(s => row(s, "ZZ Silver Dirk")?.carrier === hero("A"), "the dirk under Hero A").then(() => t.check(true, `${k} sees Hero A carry it`), e => t.check(false, `${k} sees Hero A carry it`, e.message));
    for (const k of ["B", "C", "D"]) t.check((await t.p(k).chat()).some(l => /ZZ Stash Hero A took ZZ Silver Dirk from ZZ Stash Hero D/.test(l)), `${k} has the chat line`);
  });

add("L2", "The middle player steps away: the far side greys within a second, rows do not move", ABCD,
  () => ({ heroes: { A: { items: [shared("ZZ A Gem")] }, B: { items: [shared("ZZ B Gem")] }, C: { items: [shared("ZZ C Gem")] }, D: { items: [shared("ZZ D Gem")] } } }),
  async t => {
    const before = (await screens(t, ["A", "C", "D"])).A;
    t.check(before.rows.length === 4 && before.rows.every(r => !r.out), "all four in colour to start", before.rows);
    await t.p("A").ev(`
      window.__lag = { moves: [], grey: null };
      Hooks.on("updateToken", (doc, ch) => { if (doc.id === A && "x" in ch) window.__lag.moves.push(performance.now()); });
      new MutationObserver(() => {
        const rows = [...document.querySelectorAll("#pentaryn-stash-window .pst-row")];
        if (window.__lag.grey === null && rows.some(r => r.classList.contains("pst-out"))) window.__lag.grey = performance.now();
      }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
      return true;`, LAYOUT.users.B.token);
    await t.p("B").walk(["right", "right"]);
    const s = await t.p("A").waitStash(x => row(x, "ZZ C Gem")?.out && row(x, "ZZ D Gem")?.out, "C and D grey on A's screen");
    const lag = await t.p("A").ev("return window.__lag");
    // the first of the two steps may already break the line: counted from the step before the grey
    const step = lag.moves.filter(at => at <= lag.grey).at(-1) ?? null;
    t.note("greyAfterStepMs", Math.round(lag.grey - step));
    t.check(step !== null && lag.grey - step <= 1000, "greyed within a second of the step", lag);
    t.check(!row(s, "ZZ B Gem").out && !row(s, "ZZ A Gem").out, "B (in the niche) and A stay in colour", s.rows);
    t.check(row(s, "ZZ C Gem").reason === sight("C") && row(s, "ZZ D Gem").reason === sight("D"), "the reason names who is out of sight", s.rows.map(r => r.reason));
    t.check(row(s, "ZZ C Gem").take === "off" && row(s, "ZZ D Gem").take === "off", "not claimable", s.rows.map(r => r.take));
    const order = x => x.rows.map(r => `${r.name}@${r.top}`).join();
    t.check(order(s) === order(before), "no row moved", { before: order(before), after: order(s) });
    t.check(s.members.filter(m => m.name.startsWith("ZZ") && m.out).map(m => m.name).join() === [hero("C"), hero("D"), hero("E")].join(), "the load strip greys C, D (and E)", s.members);
    const c = await t.p("C").stash();
    t.check(row(c, "ZZ A Gem").out && row(c, "ZZ B Gem").out && !row(c, "ZZ D Gem").out, "C's screen: A and B grey, D not", c.rows.map(r => [r.name, r.out]));
    await t.shot("stepped-away", ["A", "C"]);
    await t.p("B").walk(["left", "left"]);
    const back = await t.p("A").waitStash(x => x.rows.every(r => !r.out), "all in colour again");
    t.check(order(back) === order(before), "rows where they were", order(back));
  });

add("L3", "A door shuts with the window open, then a claim: grey; refused if the click got in first", ABCD,
  () => ({ heroes: { A: {}, B: {}, C: { items: [shared("ZZ Bone Die"), { k: "arrows", n: "ZZ Caltrops", q: 4, shared: "all" }] }, D: {} } }),
  async t => {
    await t.p("A").openStash();
    await t.p("D").clickDoor("d1", false);
    const s = await t.p("A").waitStash(x => x.rows.every(r => r.out), "the rows to grey after the door shut", { timeout: 2000 });
    t.check(s.rows.every(r => r.reason === sight("C") && r.take === "off"), "grey with the reason, not claimable", s.rows);
    await t.shot("door-shut", ["A"]);
    const no = await crafted(t.p("A"), `api.claim({ item: "Actor.${LAYOUT.users.C.hero}.Item.${t.fx.items.C["ZZ Bone Die"]}" })`);
    t.check(no.ok === false && no.code === "OUT_OF_REACH", "the GM refuses it too", no);
    await t.p("D").clickDoor("d1", true);
    await t.p("A").waitStash(x => x.rows.every(r => !r.out), "colour again after the door opened");
    // the click that got in first: the question of the stack is open while the door shuts, then OK
    await t.p("A").take("ZZ Caltrops", { carrier: hero("C") });
    await t.p("A").quantityDialog(2);
    await t.p("D").clickDoor("d1", false);
    await t.p("A").clearMarks();
    await t.p("A").click(t.p("A").okButton(), null, "OK");
    await t.p("A").waitToast(new RegExp(sight("C")), "out of sight");
    await sleep(800);
    const d = await t.docs();
    t.check(qty(d, "C", "ZZ Caltrops") === 4 && !has(d, "A", "ZZ Caltrops").length, "nothing moved", d.heroes);
    await t.shot("refused", ["A"]);
  });

/* ── races ─────────────────────────────────────────────────────────────── */

add("L4", "Two players claim one item in the same instant, many runs: one gets it, the other is told who", ["A", "B", "C"],
  () => ({ heroes: { B: { items: [shared("ZZ Race Gem")] } } }),
  async t => {
    const runs = t.options.runs, who = ["A", "C"], tally = { A: 0, C: 0 };
    let done = 0, late = 0;
    const flags = { shared: true, since: Date.now() - 60000, knownBy: Object.fromEntries(ABCD.map(k => [LAYOUT.users[k].hero, true])) };
    for (const k of who) await t.p(k).openStash();
    const put = () => t.gm.ev(`
      for (const id of A.heroes) { const a = game.actors.get(id); const ids = a.items.filter(i => i.name === "ZZ Race Gem").map(i => i.id); if (ids.length) await a.deleteEmbeddedDocuments("Item", ids, { pentarynStash: true }); }
      const [item] = await game.actors.get(A.on).createEmbeddedDocuments("Item", [{ name: "ZZ Race Gem", type: "loot", system: { quantity: 1, type: { value: "gem" }, weight: { value: 0.1 } }, flags: { "pentaryn-stash": A.flags } }], { pentarynStash: true });
      return item.uuid;`, { heroes: Object.values(LAYOUT.users).map(u => u.hero), on: LAYOUT.users.B.hero, flags });
    let uuid = `Actor.${LAYOUT.users.B.hero}.Item.${t.fx.items.B["ZZ Race Gem"]}`;
    while (done < runs && late <= 10) {
      if (done + late > 0) uuid = await put();
      for (const k of who) await t.p(k).waitStash(s => s.rows.length === 1 && s.rows[0].uuid === uuid && s.rows[0].take === "ok", "the gem on Hero B, claimable");
      for (const k of who) await t.p(k).clearMarks();
      await Promise.all(who.map(k => t.p(k).hover(t.p(k).takeFinder(), { name: "ZZ Race Gem" }, "the claim button")));
      await Promise.all(who.map(k => t.p(k).press()));
      const d = await waitDocs(t, x => !has(x, "B", "ZZ Race Gem").length && who.some(k => has(x, k, "ZZ Race Gem").length), "somebody to get the gem", { timeout: 12_000 });
      const clicked = await Promise.all(who.map(k => t.p(k).ev(`return window.__zz.clicks.find(c => c.action === "take")?.uuid ?? null`)));
      if (!clicked.every(c => c === uuid)) {       // one of the two saw the result before its click: not a race, run it again
        late++;
        await sleep(1500);
        continue;
      }
      const winner = who.find(k => has(d, k, "ZZ Race Gem").length), loser = who.find(k => k !== winner);
      let told = true;
      await t.p(loser).waitToast(new RegExp(`${hero(winner)} already took it`), "already took it", { timeout: 12_000 }).catch(() => { told = false; });
      await sleep(300);
      const total = census(await t.docs())["ZZ Race Gem"] ?? 0;
      if (!told || total !== 1) t.check(false, `run ${done + 1}: one gets it, the other is told who`, { winner, total, loser: await t.p(loser).toasts(), winnerToasts: await t.p(winner).toasts() });
      tally[winner]++;
      done++;
    }
    t.note("runs", done); t.note("winners", tally); t.note("lateClicksRetried", late);
    t.check(done === runs, `${runs} true same-instant runs`, { done, late });
    t.check(!t.failed, "every run: exactly one copy, the other told who", tally);
    await t.shot("last-run", who);
  }, { timeoutMs: 900_000 });

add("L5", "Two players each take 3 of a stack of 5: 3 and 2, or 3 and a clear refusal", ["A", "B", "C"],
  () => ({ heroes: { C: { items: [{ k: "arrows", n: "ZZ Arrows", q: 5, shared: "all" }] } } }),
  async t => {
    const who = ["A", "B"];
    for (let run = 1; run <= 3; run++) {
      if (run > 1) t.fx = await t.reset();
      for (const k of who) await t.p(k).openStash();
      for (const k of who) { await t.p(k).waitStash(s => row(s, "ZZ Arrows")?.qty === 5 && row(s, "ZZ Arrows").take === "ok", "the stack of 5"); await t.p(k).clearMarks(); }
      for (const k of who) { await t.p(k).take("ZZ Arrows", { carrier: hero("C") }); await t.p(k).quantityDialog(3); }
      await Promise.all(who.map(k => t.p(k).hover(t.p(k).okButton(), null, "OK")));
      await Promise.all(who.map(k => t.p(k).press()));
      await waitDocs(t, x => qty(x, "C", "ZZ Arrows") < 5, "a claim to land", { timeout: 12_000 });
      await sleep(2500);
      const d = await t.docs();
      const got = who.map(k => qty(d, k, "ZZ Arrows")), left = qty(d, "C", "ZZ Arrows"), toasts = await Promise.all(who.map(k => t.p(k).toasts()));
      const winner = got.indexOf(3);
      t.check(got[0] + got[1] + left === 5, `run ${run}: five arrows still`, { got, left });
      t.check(winner >= 0 && left === 2 && got[1 - winner] === 0 && toasts[1 - winner].some(x => /only 2 left/.test(x)), `run ${run}: 3 and a clear refusal ("There are only 2 left")`, { got, left, toasts });
      await t.shot(`run-${run}`, who);
    }
  });

/* ── who is where ──────────────────────────────────────────────────────── */

add("L6", "Logged out, on another map, no token, two tokens: grey with the right reason", ["A", "B", "C", "D", "E"],
  () => ({ heroes: { B: { items: [shared("ZZ B Gem")] }, C: { items: [shared("ZZ C Gem")] }, D: { items: [shared("ZZ D Gem")] }, E: { items: [shared("ZZ E Gem")], at: ["cellar", [10, 2]] } }, doors: { dE: "open" } }),
  async t => {
    const before = await t.p("A").openStash();
    t.check(before.rows.length === 4 && before.rows.every(r => !r.out), "all in reach to start", before.rows);
    await t.p("B").logOut();
    await t.gm.ev(`
      const L = game.scenes.get(A.cellar).flags.world.zzStash, loft = game.scenes.get(A.loft), cellar = game.scenes.get(A.cellar);
      const c = game.actors.get(L.users.C.hero);
      await cellar.deleteEmbeddedDocuments("Token", [L.users.C.token, L.users.D.token]);
      const td = (await c.getTokenDocument({ x: 500, y: 200 }, { parent: loft })).toObject();
      await loft.createEmbeddedDocuments("Token", [{ ...td, _id: L.users.C.token, actorLink: true }], { keepId: true });
      const e = game.actors.get(L.users.E.hero);
      const te = (await e.getTokenDocument({ x: 1100, y: 200 }, { parent: cellar })).toObject();
      await cellar.createEmbeddedDocuments("Token", [{ ...te, actorLink: true }]);
      return true;`, { cellar: CELLAR, loft: LOFT });
    const want = { "ZZ B Gem": `${hero("B")} is not here today.`, "ZZ C Gem": `${hero("C")} is on another map.`,
      "ZZ D Gem": `${hero("D")} has no token on any map.`, "ZZ E Gem": `${hero("E")} has more than one token. Ask the GM to remove the extra one.` };
    const s = await t.p("A").waitStash(x => Object.keys(want).every(n => row(x, n)?.out && row(x, n).reason === want[n]), "every row grey with its reason", { timeout: 10_000 }).catch(() => t.p("A").stash());
    for (const [n, reason] of Object.entries(want)) t.check(row(s, n)?.out && row(s, n).reason === reason && row(s, n).take === "off", `${n}: ${reason}`, row(s, n));
    t.check(s.rows.map(r => r.name).join() === before.rows.map(r => r.name).join(), "same rows, same order", s.rows.map(r => r.name));
    await t.shot("greyed", ["A"]);
    for (const k of ["B", "C", "D", "E"]) {
      const no = await crafted(t.p("A"), `api.claim({ item: "Actor.${LAYOUT.users[k].hero}.Item.${t.fx.items[k][`ZZ ${k} Gem`]}" })`);
      t.check(no.ok === false && no.code === "OUT_OF_REACH", `a claim from ${k} is refused`, no);
    }
    const d = await t.docs();
    t.check(["B", "C", "D", "E"].every(k => has(d, k, `ZZ ${k} Gem`).length === 1), "nothing moved", d.heroes);
  });

add("L7", "Tokens together, players viewing another map: all claimable", ["A", "B", "C"],
  () => ({ heroes: { A: { items: [shared("ZZ A Gem")] }, B: { items: [shared("ZZ B Gem")] }, C: { items: [shared("ZZ C Gem")] } } }),
  async t => {
    for (const k of ["A", "B"]) await t.p(k).clickScene(LOFT);
    t.check((await t.p("A").ev("return canvas.scene.id")) === LOFT, "A looks at the other map");
    for (const [k, s] of Object.entries(await screens(t, ["A", "B", "C"]))) {
      t.check(s.rows.length === 3 && s.rows.every(r => !r.out && (r.mine ? r.take === null : r.take === "ok")), `${k}: everything claimable`, s.rows);
    }
    await t.p("A").take("ZZ B Gem", { carrier: hero("B") });
    const d = await waitDocs(t, x => has(x, "A", "ZZ B Gem").length === 1, "A to get it from the other map");
    t.check(!has(d, "B", "ZZ B Gem").length, "it left B", d.heroes.B.items);
    t.check((await t.p("A").ev("return canvas.scene.id")) === LOFT, "and A still looks at the other map");
    await t.shot("other-map", ["A", "C"]);
    for (const k of ["A", "B"]) await t.p(k).view(CELLAR);
  });

add("L7a", "A fifth pinned hero walks in: sees nothing old; sees the new item; after Tell them sees all", ["A", "B", "C", "D", "E"],
  () => ({ heroes: { A: { items: [shared("ZZ Old Amber")] }, B: { items: [shared("ZZ Old Beryl"), gem("ZZ New Bauble")] }, C: { items: [shared("ZZ Old Coral")] }, D: { items: [shared("ZZ Old Diamond")] } } }),
  async t => {
    const old = ["ZZ Old Amber", "ZZ Old Beryl", "ZZ Old Coral", "ZZ Old Diamond"];
    const nothing = async when => {
      const s = await t.p("E").openStash();
      const text = await t.p("E").screenText();
      t.check(s.rows.length === 0 && !s.tell, `E ${when}: an empty stash, no bar`, s);
      t.check(!old.some(n => text.includes(n)), `E ${when}: no name of an old item anywhere on the screen`);
      t.check((await t.p("E").historyTab()).length === 0, `E ${when}: empty History`);
    };
    await nothing("behind the door");
    t.check(!(await t.p("A").openStash()).tell, "A has no bar while E is out of sight");
    await t.p("E").closeStash();
    await t.p("E").clickDoor("dE", true);
    await t.p("E").walk(["right"]);
    await nothing("after walking in");
    const a = await t.p("A").waitStash(x => x.tell.includes(hero("E")), "the bar naming E");
    t.check(a.tell.startsWith(`${hero("E")} doesn't know about 4 of these`), "the bar counts 4", a.tell);
    t.check(a.rows.every(r => r.eye === `${hero("E")} doesn't know about this`), "crossed-out eyes name E", a.rows.map(r => r.eye));
    await t.shot("bar", ["A", "E"]);
    await shareOnSheet(t, "B", "ZZ New Bauble");
    const e = await t.p("E").waitStash(x => x.rows.length === 1, "the new item on E's screen");
    t.check(e.rows[0].name === "ZZ New Bauble" && e.rows[0].take === "ok", "only the new one", e.rows);
    await t.p("A").openStash();
    await t.p("A").tellThem();
    const all = await t.p("E").waitStash(x => x.rows.length === 5, "all five on E's screen");
    t.check(names(all).join() === ["ZZ New Bauble", ...old].sort().join(), "then all", names(all));
    await t.p("A").waitStash(x => !x.tell && x.rows.every(r => !r.eye), "the bar and the eyes gone on A's screen");
    t.check(true, "bar and eyes gone for A");
    t.check((await t.p("E").historyTab()).some(l => l.includes("told")), "E's History has the telling");
    await t.shot("told", ["A", "E"]);
  });

add("L7b", "Two pinned groups on two maps, then brought together: never listed before; after, only what is newly shared or told", ABCD,
  () => ({ heroes: { A: { items: [gem("ZZ North Map"), gem("ZZ Late Find")] }, B: { items: [gem("ZZ Later Find")] }, C: { items: [gem("ZZ South Map")], at: ["loft", "C"] }, D: { at: ["loft", "D"] } } }),
  async t => {
    await shareOnSheet(t, "A", "ZZ North Map");
    await shareOnSheet(t, "C", "ZZ South Map");
    let s = await screens(t, ABCD);
    for (const k of ["A", "B"]) t.check(names(s[k]).join() === "ZZ North Map" && !s[k].tell, `${k} (cellar) sees only the north`, names(s[k]));
    for (const k of ["C", "D"]) t.check(names(s[k]).join() === "ZZ South Map" && !s[k].tell, `${k} (loft) sees only the south`, names(s[k]));
    for (const [k, other] of [["A", "ZZ South Map"], ["C", "ZZ North Map"]]) t.check(!(await t.p(k).screenText()).includes(other), `${k}: no hint of the other group's find`);
    await t.gm.ev(`
      const L = game.scenes.get(A.cellar).flags.world.zzStash, loft = game.scenes.get(A.loft), cellar = game.scenes.get(A.cellar);
      await loft.deleteEmbeddedDocuments("Token", [L.users.C.token, L.users.D.token]);
      for (const k of ["C", "D"]) {
        const actor = game.actors.get(L.users[k].hero), [c, r] = L.spots.cellar[k];
        const td = (await actor.getTokenDocument({ x: c * 100, y: r * 100 }, { parent: cellar })).toObject();
        await cellar.createEmbeddedDocuments("Token", [{ ...td, _id: L.users[k].token, actorLink: true }], { keepId: true });
      }
      return true;`, { cellar: CELLAR, loft: LOFT });
    for (const k of ABCD) await t.p(k).view(CELLAR);
    await t.p("A").waitStash(x => x.tell.includes(hero("C")), "the groups to be in reach");
    s = await screens(t, ABCD);
    t.check(names(s.A).join() === "ZZ North Map" && names(s.C).join() === "ZZ South Map", "together, still only their own", { A: names(s.A), C: names(s.C) });
    await t.shot("together", ["A", "C"]);
    await shareOnSheet(t, "B", "ZZ Later Find");
    for (const k of ABCD) await t.p(k).waitStash(x => row(x, "ZZ Later Find"), "the newly shared item").then(() => t.check(true, `${k} sees the new share`), e => t.check(false, `${k} sees the new share`, e.message));
    s = await screens(t, ABCD);
    t.check(!row(s.A, "ZZ South Map") && !row(s.C, "ZZ North Map"), "a new share does not bring the old ones", { A: names(s.A), C: names(s.C) });
    await t.p("C").tellThem();
    for (const k of ["A", "B"]) await t.p(k).waitStash(x => row(x, "ZZ South Map"), "the south after being told");
    s = await screens(t, ABCD);
    t.check(row(s.A, "ZZ South Map") && row(s.B, "ZZ South Map"), "C's telling reaches A and B");
    t.check(!row(s.C, "ZZ North Map") && !row(s.D, "ZZ North Map"), "and not the other way yet", { C: names(s.C), D: names(s.D) });
    await t.p("A").tellThem();
    for (const k of ["C", "D"]) await t.p(k).waitStash(x => row(x, "ZZ North Map"), "the north after being told").then(() => t.check(true, `${k} learns the north`), e => t.check(false, `${k} learns the north`, e.message));
    t.check(!(await t.p("C").screenText()).includes("ZZ Late Find"), "what was never shared is nowhere");
    await t.shot("told-both-ways", ["A", "C"]);
  });

add("L7c", "A hero is unpinned, then pinned again: rows go, then return", ["A", "B", "C"],
  () => ({ heroes: { A: { items: [shared("ZZ A Gem")] }, C: { items: [shared("ZZ C Gem"), potion("ZZ C Tonic", { shared: "all" })] } } }),
  async t => {
    for (const [k, s] of Object.entries(await screens(t, ["A", "B"]))) t.check(s.rows.length === 3, `${k} sees three`, names(s));
    await t.gm.ev(`return (await game.pentaryn.pins.unpin(game.users.get(A))).ok`, LAYOUT.users.C.id);
    for (const k of ["A", "B"]) {
      const s = await t.p(k).waitStash(x => x.rows.length === 1, "C's rows gone");
      t.check(names(s).join() === "ZZ A Gem", `${k}: C's rows left`, names(s));
      t.check(!(await t.p(k).chat()).some(l => l.includes("no longer pinned")), `${k} gets no unpin notice`);
    }
    const whisper = await waitFor(() => t.gm.ev(`return game.messages.find(m => (m.content ?? "").includes("no longer pinned") && m.content.includes("ZZ Stash Hero C"))?.content ?? null`), "the GM's unpin notice");
    t.check(whisper.includes("2 shared things") && whisper.includes("ZZ C Gem") && whisper.includes("ZZ C Tonic"), "the GM is told what leaves", whisper);
    await t.shot("unpinned", ["A"]);
    await t.gm.ev(`return (await game.pentaryn.pins.pin(game.users.get(A.user), { actor: game.actors.get(A.actor) })).ok`, { user: LAYOUT.users.C.id, actor: LAYOUT.users.C.hero });
    for (const k of ["A", "B"]) {
      const s = await t.p(k).waitStash(x => x.rows.length === 3, "C's rows back");
      t.check(names(s).join() === "ZZ A Gem,ZZ C Gem,ZZ C Tonic", `${k}: they return`, names(s));
    }
    await t.shot("pinned-again", ["A"]);
  });

add("L7d", "One scouts ahead and shares a find; the others share one; regroup; each side tells: bar and eyes right on both screens", ABCD,
  () => ({ heroes: { A: { items: [gem("ZZ Cellar Key")] }, D: { items: [gem("ZZ Scout Find")] } }, doors: { d2: "closed" } }),
  async t => {
    await shareOnSheet(t, "D", "ZZ Scout Find");
    await shareOnSheet(t, "A", "ZZ Cellar Key");
    let s = await screens(t, ABCD);
    for (const k of ["A", "B", "C"]) t.check(names(s[k]).join() === "ZZ Cellar Key" && !s[k].tell, `${k} knows only the party's`, names(s[k]));
    t.check(names(s.D).join() === "ZZ Scout Find" && !s.D.tell, "D knows only its own", names(s.D));
    t.check((await t.p("A").historyTab()).join(" ").includes("ZZ Cellar Key") && !(await t.p("A").historyTab()).join(" ").includes("Scout Find"), "A's History: not the scout's");
    t.check(!(await t.p("D").historyTab()).join(" ").includes("Cellar Key"), "D's History: not the party's");
    await t.p("B").closeStash();
    await t.p("B").clickDoor("d2", true);
    s = await screens(t, ABCD);
    await t.p("D").waitStash(x => x.tell, "D's bar after regrouping");
    const d = await t.p("D").stash();
    t.check(d.tell.startsWith(`${hero("A")}, ${hero("B")}, and ${hero("C")} don't know about 1 of these`), "D's bar names the three", d.tell);
    t.check(row(d, "ZZ Scout Find").eye === `${hero("A")}, ${hero("B")}, and ${hero("C")} don't know about this`, "D's eye names the three", row(d, "ZZ Scout Find"));
    for (const k of ["A", "B", "C"]) {
      const x = await t.p(k).waitStash(y => y.tell, "the bar about D");
      t.check(x.tell.startsWith(`${hero("D")} doesn't know about 1 of these`) && row(x, "ZZ Cellar Key").eye === `${hero("D")} doesn't know about this`, `${k}: bar and eye name D`, x);
    }
    await t.shot("regrouped", ["A", "D"]);
    await t.p("D").tellThem();
    for (const k of ["A", "B", "C"]) await t.p(k).waitStash(x => row(x, "ZZ Scout Find"), "the scout's find");
    const after = await t.p("D").waitStash(x => !x.tell, "D's bar gone");
    t.check(names(after).join() === "ZZ Scout Find", "D still does not know the key", names(after));
    await t.p("A").waitStash(x => x.tell.includes(hero("D")), "A's bar still up").then(() => t.check(true, "A's bar still names D"), e => t.check(false, "A's bar still names D", e.message));
    await t.p("A").tellThem();
    await t.p("D").waitStash(x => row(x, "ZZ Cellar Key"), "the key after being told");
    for (const k of ABCD) {
      const x = await t.p(k).waitStash(y => !y.tell && y.rows.length === 2 && y.rows.every(r => !r.eye), "both finds, no bar, no eyes");
      t.check(names(x).join() === "ZZ Cellar Key,ZZ Scout Find", `${k}: both, no bar, no eyes`, x.rows);
    }
    await t.shot("told", ["A", "D"]);
  });

/* ── loot ──────────────────────────────────────────────────────────────── */

add("L8", "Share the load: uneven Strength, one full, a pile too heavy for all: nobody over the limit, the rest stays and is named", ABCD,
  () => ({
    heroes: { A: { str: 18 }, B: { str: 8, items: [{ k: "junk", n: "ZZ B Pack", w: 60 }] }, C: { str: 10 }, D: { str: 10, items: [{ k: "junk", n: "ZZ Load", w: 149.8 }] } },
    piles: [{ key: "Hoard", spot: "pile", items: [{ k: "armor", n: "ZZ Plate" }, { k: "junk", n: "ZZ Anvil", w: 100, q: 5 }, { k: "junk", n: "ZZ Iron Bar", w: 10, q: 20 }, { k: "junk", n: "ZZ Boulder", w: 1000 }, potion("ZZ Loot Tonic", { q: 6 })] }],
  }),
  async t => {
    const start = await t.docs(), before = census(start);
    await t.p("A").openPile(t.fx.piles.Hoard);
    const b = await t.p("A").lootButtons();
    t.check(b.share && !b.share.off && b.share.label.includes("Share the load") && b.carry && b.keep, "the three buttons", b);
    await t.p("A").clearMarks();
    await t.p("A").loot("share");
    await waitDocs(t, x => ABCD.some(k => has(x, k, "ZZ Iron Bar").length), "the split to arrive");
    await sleep(1500);
    const now = await t.docs();
    for (const k of ABCD) t.check(Number.isFinite(now.heroes[k].limit) && now.heroes[k].carried <= now.heroes[k].limit + 0.01, `${k} is not over the limit`, { carried: now.heroes[k].carried, limit: now.heroes[k].limit });
    const after = census(now);
    t.check(Object.keys(before).every(n => after[n] === before[n]) && Object.keys(after).every(n => n in before), "every unit is in exactly one place", { before, after });
    const pileHas = Object.fromEntries((now.piles.Hoard?.items ?? []).map(i => [i.name, i.q]));
    t.check(pileHas["ZZ Boulder"] === 1 && pileHas["ZZ Anvil"] > 0, "what fits nobody stays in the pile", pileHas);
    t.check(!now.heroes.D.items.some(i => i.name !== "ZZ Load"), "the full one gets nothing", now.heroes.D.items);
    const added = Object.fromEntries(ABCD.map(k => [k, now.heroes[k].carried - start.heroes[k].carried]));
    t.check(added.A > added.C && added.A > added.B, "the strongest carries the most of it", added);
    await t.p("A").waitToast(/ZZ Boulder/, "what stayed, named").then(() => t.check(true, "the looter is told what stayed"), e => t.check(false, "the looter is told what stayed", e.message));
    for (const k of ["B", "C"]) t.check((await t.p(k).chat()).some(l => l.includes("shares out") && l.includes("Left behind") && l.includes("ZZ Boulder")), `${k}: the chat line names what was left`, await t.p(k).chat());
    await t.p("A").closeLoot();
    for (const [k, s] of Object.entries(await screens(t, ["A", "B"]))) {
      const carried = s.rows.map(r => `${r.name}|${r.carrier}`).sort();
      const want = ABCD.flatMap(h => now.heroes[h].items.filter(i => i.shared).map(i => `${i.name}|${hero(h)}`)).sort();
      t.check(JSON.stringify(carried) === JSON.stringify(want), `${k}'s window matches who carries what`, { carried, want });
      t.check(!s.overs, `${k}: nobody shown over`, s.overs);
    }
    await t.shot("split", ["A", "B"]);
  });

add("L9", "Coins that do not divide evenly: even shares, the odd coins to the looter", ABCD,
  () => ({ piles: [{ key: "Purse", spot: "pile", items: [gem("ZZ Coin Gem")], coins: { gp: 10, sp: 7, cp: 3 } }] }),
  async t => {
    await t.p("A").openPile(t.fx.piles.Purse);
    await t.p("A").loot("share");
    await waitDocs(t, x => (x.heroes.A.coins.gp ?? 0) > 0, "coins to arrive");
    await sleep(1500);
    const d = await t.docs();
    const coins = k => ({ gp: d.heroes[k].coins.gp ?? 0, sp: d.heroes[k].coins.sp ?? 0, cp: d.heroes[k].coins.cp ?? 0 });
    t.check(JSON.stringify(coins("A")) === JSON.stringify({ gp: 4, sp: 4, cp: 3 }), "the looter: 2+2 gp, 1+3 sp, 0+3 cp", coins("A"));
    for (const k of ["B", "C", "D"]) t.check(JSON.stringify(coins(k)) === JSON.stringify({ gp: 2, sp: 1, cp: 0 }), `${k}: 2 gp, 1 sp`, coins(k));
    t.check(!Object.keys(d.piles.Purse?.coins ?? {}).length, "no coins left in the pile", d.piles.Purse?.coins);
    for (const k of ["B", "C"]) t.check((await t.p(k).chat()).some(l => /ZZ Stash Hero B: [^:]*2 gp, 1 sp/.test(l)), `${k}: the chat line says who got what`, await t.p(k).chat());
    await t.shot("coins", ["A", "B"]);
  });

add("L10", "Two players press loot buttons on one pile together: every item in one place", ABCD,
  () => ({ piles: [{ key: "Heap", spot: "pile", items: [gem("ZZ Opal"), gem("ZZ Garnet"), potion("ZZ Heap Tonic", { q: 3 }), dagger("ZZ Heap Knife"), { k: "junk", n: "ZZ Ingot", q: 4 }], coins: { gp: 9 } }] }),
  async t => {
    for (const [run, modes] of [["share", "share"], ["share", "carry"], ["carry", "keep"], ["keep", "share"]].entries()) {
      if (run) t.fx = await t.reset();
      const before = census(await t.docs()), money = coinsAll(await t.docs());
      for (const k of ["A", "B"]) { await t.p(k).closeLoot(); await t.p(k).openPile(t.fx.piles.Heap); await t.p(k).clearMarks(); }
      await Promise.all(["A", "B"].map((k, i) => t.p(k).hover(t.p(k).lootFinder(), modes[i], `the button ${modes[i]}`)));
      await Promise.all(["A", "B"].map(k => t.p(k).press()));
      await waitDocs(t, x => !x.piles.Heap?.items.length, "the pile to be taken", { timeout: 15_000 });
      await sleep(2500);
      const d = await t.docs(), after = census(d);
      // "I'll carry it" puts the coins into a Party Purse on the looter, the one new thing there may be: when that press won, once, with all nine
      const purses = Object.entries(d.heroes).flatMap(([k, h]) => h.items.filter(i => i.name === "Party Purse").map(i => ({ k, q: i.q, coins: i.coins, shared: i.shared })));
      if (purses.length) {
        const by = ["A", "B"].indexOf(purses[0].k);
        t.check(purses.length === 1 && modes[by] === "carry" && purses[0].q === 1 && purses[0].shared && JSON.stringify(purses[0].coins) === JSON.stringify({ gp: 9 }), `run ${run + 1}: one shared Party Purse, on who pressed "I'll carry it", with the coins`, purses);
        delete after["Party Purse"];
      }
      t.check(Object.keys(before).every(n => after[n] === before[n]) && Object.keys(after).every(n => n in before), `run ${run + 1} (${modes.join(" + ")}): every unit in exactly one place`, { before, after });
      t.check(JSON.stringify(coinsAll(d)) === JSON.stringify(money), `run ${run + 1}: coins neither lost nor doubled`, { money, after: coinsAll(d) });
      t.check((await t.gm.intents()).every(i => i.state === "done"), `run ${run + 1}: no move left open`, await t.gm.intents());
      t.note(`run${run + 1}Toasts`, { A: await t.p("A").toasts(), B: await t.p("B").toasts() });
      await t.shot(`run-${run + 1}`, ["A", "B"]);
    }
  });

/* ── GMs ───────────────────────────────────────────────────────────────── */

add("L11", "The GM bot on another scene: works; no GM: \"No GM connected\"", ["A", "B"],
  () => ({ heroes: { B: { items: [shared("ZZ Bot Gem"), shared("ZZ Second Gem")] } }, piles: [{ key: "Botpile", spot: "pile", items: [gem("ZZ Bot Loot")] }] }),
  async t => {
    await t.gm.close();
    try {
      await sleep(1500);
      const gm = await t.p("A").ev(`const g = game.users.activeGM; return { name: g?.name ?? null, scene: g?.viewedScene ?? null }`);
      t.check(gm.name === t.options.bot && gm.scene !== CELLAR, "premise: only the headless bot is GM, on another scene", gm);
      await t.p("A").openStash();
      await t.p("A").take("ZZ Bot Gem", { carrier: hero("B") });
      await waitDocs(t, x => has(x, "A", "ZZ Bot Gem").length === 1, "the bot to carry out the claim");
      t.check(true, "a claim works with the bot on another scene");
      await t.p("A").closeStash();
      await t.p("A").openPile(t.fx.piles.Botpile);
      await t.p("A").loot("carry");
      await waitDocs(t, x => has(x, "A", "ZZ Bot Loot").length === 1, "the bot to carry out the loot");
      t.check(true, "loot works with the bot on another scene");
      await t.p("A").closeLoot();
      await t.shot("bot-only", ["A"]);

      // "No GM": on this client core is told there is none (the server is not touched)
      await t.p("A").openStash();
      await t.p("A").ev(`Object.defineProperty(game.users, "activeGM", { configurable: true, get: () => null }); Hooks.callAll("pentaryn-stash.changed", { kinds: ["party"] }); return true`);
      try {
        const s = await t.p("A").waitStash(x => x.status.includes("No GM connected."), "the window to say there is no GM");
        t.check(s.rows.length >= 2, "the window still reads", names(s));
        await t.p("A").clearMarks();
        await t.p("A").take("ZZ Second Gem", { carrier: hero("B") });
        await t.p("A").waitToast(/No GM connected\./).then(() => t.check(true, "a claim says \"No GM connected.\" (simulated on the client)"), e => t.check(false, "a claim says No GM connected", e.message));
        t.check(has(await t.docs(), "B", "ZZ Second Gem").length === 1, "nothing moved");
        await t.shot("no-gm-simulated", ["A"]);
      } finally {
        await t.p("A").ev(`delete game.users.activeGM; Hooks.callAll("pentaryn-stash.changed", { kinds: ["party"] }); return true`);
      }

      if (!t.options.stopBot) t.note("realNoGm", "not run: pass --stop-bot to restart the headless GM for a moment (the bridge goes away with it)");
      else {
        const back = t.options.restartBot();
        try {
          await waitFor(() => t.p("A").ev("return !game.users.activeGM"), "no GM at all", { timeout: 60_000 });
          await t.p("A").openStash();
          await t.p("A").waitStash(x => x.status.includes("No GM connected."), "the window to say there is no GM").then(() => t.check(true, "real: the window says No GM connected"), e => t.check(false, "real: window says no GM", e.message));
          await t.p("A").clearMarks();
          await t.p("A").take("ZZ Second Gem", { carrier: hero("B") });
          await t.p("A").waitToast(/No GM connected\./).then(() => t.check(true, "real: a claim is told No GM connected"), e => t.check(false, "real: claim told no GM", e.message));
          t.check(await t.p("A").ev("return !game.users.activeGM"), "premise: the GM was still away when the claim was told so");
          t.check(has(await t.docs(), "B", "ZZ Second Gem").length === 1, "real: nothing moved");
          await t.shot("no-gm-real", ["A"]);
        } finally {
          await back;
          await waitFor(() => t.p("A").ev("return game.users.activeGM?.name === A", t.options.bot), "the headless GM to be back", { timeout: 240_000, every: 2000 });
        }
        await t.p("A").waitStash(x => !x.status.includes("No GM connected."), "the notice to go with the GM back").then(() => t.check(true, "real: the notice goes when the GM is back"), e => t.check(false, "real: the notice goes", e.message));
      }
    } finally {
      await t.gm.open();
    }
  }, { timeoutMs: 600_000 });

add("L12", "Equipped, attuned, unidentified, in a bag, a whole bag; no real name shown to players", ["A", "B", "C"],
  () => ({ heroes: { A: { items: [
    { k: "sword", n: "ZZ Longsword", equipped: true }, { k: "ring", n: "ZZ Signet", attuned: true }, { k: "claws", n: "ZZ Claws" },
    { k: "potion", n: "ZZ Potion of Secret Truename", hidden: "ZZ Cloudy Vial", code: "Q7" },
    { k: "bag", n: "ZZ Satchel" }, { k: "trinket", n: "ZZ Map Case", in: "ZZ Satchel" }, { k: "trinket", n: "ZZ Chalk", in: "ZZ Satchel" },
    { k: "bag", n: "ZZ Field Pack" }, { k: "trinket", n: "ZZ Rope Coil", in: "ZZ Field Pack" }, gem("ZZ Camp Gem", { in: "ZZ Field Pack" }),
  ] } } }),
  async t => {
    const a = t.p("A"), secret = "Secret Truename";
    const noSecret = async (when, keys = ["B", "C"]) => {
      for (const k of keys) t.check(!(await t.p(k).screenText()).includes(secret), `${k}: the real name is nowhere (${when})`);
    };
    await a.openSheet();
    for (const [name, label] of [["ZZ Longsword", "equipped"], ["ZZ Signet", "attuned"]]) {
      const icon = await a.iconState(name);
      t.check(icon && icon.locked && !icon.on && /Take it off first/.test(icon.tip), `${label}: the icon is locked with the reason`, icon);
      await a.clearMarks();
      await a.rowIcon(name);
      await a.waitToast(/Take it off first/).then(() => t.check(true, `${label}: the icon press is refused`), e => t.check(false, `${label}: icon refused`, e.message));
      await a.clearMarks();
      await a.itemMenu(name);
      await a.menuClick("Share with party");
      await a.waitToast(/Take it off first/).then(() => t.check(true, `${label}: the menu entry is refused`), e => t.check(false, `${label}: menu refused`, e.message));
    }
    t.check((await a.iconState("ZZ Claws")) === null, "a natural weapon has no stash icon");
    // a sheet may not list a natural weapon among the inventory at all; then there is no menu to look at
    const listed = await a.ev(`return !!game.actors.get(A.actor).sheet.element.querySelector('li.item[data-item-id="' + A.id + '"]')`, { actor: a.def.hero, id: t.fx.items.A["ZZ Claws"] });
    if (listed) {
      const menu = await a.itemMenu("ZZ Claws");
      t.check(!menu.includes("Share with party"), "nor a menu entry", menu);
      await a.key("Escape");
    } else t.note("claws", "not listed on the inventory tab");
    const answer = await crafted(a, `api.share({ items: "Actor.${LAYOUT.users.A.hero}.Item.${t.fx.items.A["ZZ Claws"]}" })`);
    t.check(answer.ok === false && answer.code === "NOT_STASHABLE", "and the GM refuses to share it", answer);
    await t.shot("locked-icons", ["A"]);
    let d = await t.docs();
    t.check(!has(d, "A", "ZZ Longsword")[0].shared && !has(d, "A", "ZZ Signet")[0].shared, "nothing was shared", d.heroes.A.items);
    await a.closeSheet();

    // unidentified
    await a.openSheet();
    await a.rowIcon("ZZ Potion of Secret Truename");
    await waitDocs(t, x => has(x, "A", "ZZ Potion of Secret Truename")[0]?.shared, "the unidentified one shared");
    await a.closeSheet();
    let b = await t.p("B").openStash();
    const vial = row(b, "ZZ Cloudy Vial");
    t.check(vial && vial.section === "unidentified" && vial.code === "Q7", "under its unidentified name and code, in Unidentified", vial);
    await t.p("B").openCard("ZZ Cloudy Vial");
    await noSecret("window and card");
    await t.p("B").closeWindows();
    await t.p("B").openStash();
    await t.p("B").take("ZZ Cloudy Vial", { carrier: hero("A") });
    d = await waitDocs(t, x => has(x, "B", "ZZ Potion of Secret Truename").length === 1, "B to carry the vial");
    t.check(has(d, "B", "ZZ Potion of Secret Truename")[0].shown === "ZZ Cloudy Vial", "still unidentified on B", d.heroes.B.items);
    await sleep(800);
    await t.p("C").openStash();
    await t.p("C").historyTab();
    await noSecret("chat, History, toasts", ["B", "C"]);
    t.check((await t.p("C").chat()).some(l => l.includes("ZZ Cloudy Vial")), "the chat line uses the unidentified name", await t.p("C").chat());
    await t.shot("unidentified", ["B", "C"]);

    // a thing in a private bag
    await a.openSheet();
    await a.openBag("ZZ Satchel");
    await a.itemMenu("ZZ Map Case", { bag: "ZZ Satchel" });
    await a.menuClick("Share with party");
    await waitDocs(t, x => has(x, "A", "ZZ Map Case")[0]?.shared, "the thing in the bag shared");
    await a.closeWindows();
    b = await t.p("B").openStash();
    t.check(row(b, "ZZ Map Case") && !row(b, "ZZ Satchel") && !row(b, "ZZ Chalk"), "its own row; the private bag and its other things are not listed", names(b));
    await t.p("B").take("ZZ Map Case", { carrier: hero("A") });
    d = await waitDocs(t, x => has(x, "B", "ZZ Map Case").length === 1, "B to get the thing out of the bag");
    t.check(has(d, "A", "ZZ Satchel").length === 1 && !has(d, "A", "ZZ Satchel")[0].shared && has(d, "A", "ZZ Chalk")[0]?.container === "ZZ Satchel", "only that item moved; the bag stays private", d.heroes.A.items);
    t.check(has(d, "B", "ZZ Map Case")[0].container === null, "it lies loose on B", has(d, "B", "ZZ Map Case"));

    // a whole bag
    await shareOnSheet(t, "A", "ZZ Field Pack");
    b = await t.p("B").openStash();
    t.check(row(b, "ZZ Field Pack") && !row(b, "ZZ Rope Coil") && !row(b, "ZZ Camp Gem"), "one row for the bag", names(b));
    await t.p("B").expand("ZZ Field Pack");
    b = await t.p("B").waitStash(x => x.inner.length === 2, "the bag to open");
    t.check(b.inner.map(r => r.name).sort().join() === "ZZ Camp Gem,ZZ Rope Coil", "it opens and shows its things", b.inner);
    await t.shot("bag", ["B"]);
    await t.p("B").take("ZZ Field Pack", { carrier: hero("A") });
    d = await waitDocs(t, x => has(x, "B", "ZZ Field Pack").length === 1, "B to get the bag");
    await sleep(1000);
    d = await t.docs();
    t.check(has(d, "B", "ZZ Rope Coil")[0]?.container === "ZZ Field Pack" && has(d, "B", "ZZ Camp Gem")[0]?.container === "ZZ Field Pack", "the things moved with it, still inside", d.heroes.B.items);
    t.check(!["ZZ Field Pack", "ZZ Rope Coil", "ZZ Camp Gem"].some(n => has(d, "A", n).length), "A has none of them", d.heroes.A.items);
    await t.shot("bag-moved", ["B"]);
  });

add("L13", "A fight starts with the window open; another group's fight elsewhere: claims refused only for those in the fight", ["A", "B", "C", "D"],
  () => ({ heroes: { A: { items: [shared("ZZ A Gem")] }, C: { items: [shared("ZZ C Gem")] }, D: { items: [shared("ZZ D Gem"), shared("ZZ D Spare")] }, E: { at: ["loft", "E"] } }, piles: [{ key: "Spoils", spot: "pile", items: [gem("ZZ Spoil")] }] }),
  async t => {
    const s0 = await screens(t, ["A", "B", "C"]);
    t.check(s0.B.rows.every(r => r.take === "ok"), "before: claimable", s0.B.rows);
    await t.gm.ev(`
      const L = game.scenes.get(A.cellar).flags.world.zzStash;
      for (const [sceneId, k] of [[A.cellar, "A"], [A.loft, "E"]]) {
        const combat = await Combat.create({ scene: sceneId, active: false });
        await combat.createEmbeddedDocuments("Combatant", [{ actorId: L.users[k].hero, tokenId: L.users[k].token, sceneId }]);
        await combat.update({ round: 1, turn: 0 });
      }
      return true;`, { cellar: CELLAR, loft: LOFT });
    const a = await t.p("A").waitStash(x => x.status.includes("In a fight, ask the GM."), "A's window to say it is in a fight");
    t.check(a.rows.filter(r => !r.mine).every(r => r.take === "off" && r.reason === "In a fight, ask the GM."), "A (in the fight): every claim refused", a.rows);
    const b = await t.p("B").waitStash(x => row(x, "ZZ A Gem")?.take === "off", "the fighter's thing refused to B");
    t.check(row(b, "ZZ A Gem").reason === "In a fight, ask the GM.", "B cannot take from the one in the fight", row(b, "ZZ A Gem"));
    t.check(row(b, "ZZ C Gem").take === "ok" && row(b, "ZZ D Gem").take === "ok" && !b.status.includes("In a fight"), "B (not in it) claims from others as before", b.rows);
    const no = await crafted(t.p("A"), `api.claim({ item: "Actor.${LAYOUT.users.C.hero}.Item.${t.fx.items.C["ZZ C Gem"]}" })`);
    t.check(no.ok === false && no.code === "IN_COMBAT", "the GM refuses a crafted claim too", no);
    await t.p("B").take("ZZ D Gem", { carrier: hero("D") });
    await waitDocs(t, x => has(x, "B", "ZZ D Gem").length === 1, "B's claim outside the fight").then(() => t.check(true, "the other group's fight does not count; B's claim goes through"), e => t.check(false, "B's claim goes through", e.message));
    await t.shot("in-fight", ["A", "B"]);

    // the loot buttons in a fight
    await t.p("A").closeStash();
    await t.p("A").openPile(t.fx.piles.Spoils);
    const buttons = await t.p("A").lootButtons();
    t.check(buttons.share.off && !buttons.carry.off && !buttons.keep.off, "Share the load is off in a fight; Keep it and I'll carry it work", buttons);
    const may = await crafted(t.p("B"), `api.canLoot({ pile: ${JSON.stringify(t.fx.piles.Spoils.token)} })`);
    t.check(may.share?.code === "IN_COMBAT", "B, connected to the one in the fight, cannot share the load either", may);
    await t.p("A").loot("carry");
    await waitDocs(t, x => has(x, "A", "ZZ Spoil").length === 1, "I'll carry it in a fight").then(() => t.check(true, "I'll carry it works in a fight"), e => t.check(false, "I'll carry it in a fight", e.message));
    await t.p("A").closeLoot();

    // the GM drags a row onto a carrier, fight or no fight
    await t.gm.ev("return true");
    await t.gm.key("KeyS", "Alt");
    await waitFor(() => t.gm.ev(`return !!document.querySelector('#pentaryn-stash-window .pst-row')`), "the GM's stash window");
    try {
      await t.gm.drag(() => [...document.querySelectorAll("#pentaryn-stash-window .pst-row")].find(r => r.querySelector(".pst-name").childNodes[0].textContent.trim() === "ZZ A Gem")?.querySelector(".pst-icon"), null,
        id => document.querySelector(`#pentaryn-stash-window .pst-member[data-drop-actor="${id}"] .pst-face`), LAYOUT.users.C.hero, "the GM's drag of the gem onto Hero C");
      await waitDocs(t, x => has(x, "C", "ZZ A Gem").length === 1, "the GM's drag to move it").then(() => t.check(true, "the GM moves a fighter's thing by dragging the row"), e => t.check(false, "the GM's drag", e.message));
      await waitFor(async () => (await t.p("C").chat()).some(l => l.includes(`The GM moved ZZ A Gem from ${hero("A")} to ${hero("C")}`)), "the chat line naming the GM").then(() => t.check(true, "the chat line says the GM moved it"), e => t.check(false, "the chat line says the GM moved it", e.message));
    } finally {
      await t.gm.closeWindows();
    }
    await t.shot("gm-drag", ["B", "C"]);
  });

add("L13a", "Two tabs of the same GM account; the GM reloads between create and delete: one item", ["A", "B"],
  () => ({ heroes: { B: { items: [shared("ZZ Reload Gem")] } } }),
  async t => {
    const tabs = [t.client("gm0"), t.client("gm0")];
    try {
      for (const tab of tabs) await tab.open();
      await sleep(1500);
      const active = await t.p("A").ev("return game.users.activeGM?.name ?? null");
      if (active !== LAYOUT.gm0.name) { t.skip(`the active GM is ${active}, not ${LAYOUT.gm0.name} (a GM of higher role is online): cannot reload the writing tab`); return; }
      // the write and the removal arrive at the watching GM page with their times
      await t.gm.ev(`
        window.__cut = [];
        Hooks.on("createItem", (i, o) => { if (i.name === "ZZ Reload Gem" && o.pentarynStash) window.__cut.push(["create", performance.now()]); });
        Hooks.on("deleteItem", (i, o) => { if (i.name === "ZZ Reload Gem" && o.pentarynStash) window.__cut.push(["delete", performance.now()]); });
        return true;`);
      // whichever tab writes the first half reloads at once, before the second
      for (const tab of tabs) await tab.ev(`
        const back = CONFIG.DatabaseBackend, real = back.modifyDocumentBatch;
        back.modifyDocumentBatch = async function (ops) {
          const creates = ops.some(o => o.pentarynStash && o.action === "create");
          const out = await real.call(this, ops);
          if (creates) { sessionStorage.setItem("zzCut", "1"); location.reload(); return new Promise(() => {}); }
          return out;
        };
        return true;`);
      await t.p("A").openStash();
      await t.p("A").clearMarks();
      const pressed = Date.now();
      await t.p("A").take("ZZ Reload Gem", { carrier: hero("B") });
      const d = await waitDocs(t, x => has(x, "A", "ZZ Reload Gem").length === 1 && !has(x, "B", "ZZ Reload Gem").length, "the move to be finished by the other tab", { timeout: 40_000, every: 500 });
      t.note("finishedAfterMs", Date.now() - pressed);
      await sleep(8000);
      const after = await t.docs();
      t.check(census(after)["ZZ Reload Gem"] === 1 && has(after, "A", "ZZ Reload Gem").length === 1, "one item, on the claimer", after.heroes);
      const cut = await t.gm.ev("return window.__cut");
      t.check(cut.filter(c => c[0] === "create").length === 1 && cut.filter(c => c[0] === "delete").length === 1, "created once, deleted once", cut);
      t.check(cut.length === 2 && cut[1][1] - cut[0][1] > 2000, "premise: the delete came long after the create (the writing tab was gone)", cut);
      let reloaded = 0;
      for (const tab of tabs) {
        await tab.ready().catch(() => {});
        reloaded += await tab.ev(`return sessionStorage.getItem("zzCut") ? 1 : 0`);
      }
      t.check(reloaded === 1, "premise: exactly one GM tab reloaded", reloaded);
      const intents = await t.gm.intents();
      t.check(intents.length > 0 && intents.every(i => i.state === "done"), "no move left open", intents);
      t.note("claimerToasts", await t.p("A").toasts());
      t.check(!!d, "done");
      await t.shot("after-reload", ["A", "B"]);
    } finally {
      for (const tab of tabs) await tab.close();
    }
  });

add("L13b", "A locked chest, a far pile and a Never loot this item asked for by a crafted request: refused", ["A"],
  () => ({ piles: [
    { key: "Chest", spot: "chest", type: "container", locked: true, items: [gem("ZZ Chest Gem")], coins: { gp: 5 } },
    { key: "Far", spot: "far", distance: 1, items: [gem("ZZ Far Gem")] },
    { key: "Corpse", spot: "pile", items: [{ k: "dagger", n: "ZZ Dread Blade" }, gem("ZZ Fair Gem")], never: ["ZZ Dread Blade"] },
  ] }),
  async t => {
    const before = await t.docs();
    const asks = [
      ["Chest", "carry", null, "PILE_LOCKED"], ["Chest", "keep", null, "PILE_LOCKED"],
      ["Far", "carry", null, "PILE_FAR"], ["Far", "share", null, "PILE_FAR"],
      ["Corpse", "carry", [t.fx.piles.Corpse.items["ZZ Dread Blade"]], "NOT_LOOTABLE"], ["Corpse", "keep", [t.fx.piles.Corpse.items["ZZ Dread Blade"]], "NOT_LOOTABLE"],
    ];
    for (const [key, mode, items, code] of asks) {
      const pile = t.fx.piles[key].token;
      const viaApi = await crafted(t.p("A"), `api.loot({ pile: ${JSON.stringify(pile)}, mode: ${JSON.stringify(mode)}, items: ${JSON.stringify(items)} })`);
      t.check(viaApi.ok === false && viaApi.code === code, `${key} ${mode} by the API: ${code}`, viaApi);
      const raw = await crafted(t.p("A"), `game.users.activeGM.query("pentaryn-stash.loot", { pile: ${JSON.stringify(pile)}, mode: ${JSON.stringify(mode)}, items: ${JSON.stringify(items)}, actor: "Actor.${LAYOUT.users.A.hero}", requestId: foundry.utils.randomID(), at: Date.now() }, { timeout: 10000 })`);
      t.check(raw.ok === false && raw.code === code, `${key} ${mode} by a raw query: ${code}`, raw);
    }
    await sleep(1000);
    const after = await t.docs();
    t.check(JSON.stringify(after.piles) === JSON.stringify(before.piles) && !after.heroes.A.items.length && !Object.keys(after.heroes.A.coins).length, "nothing left any pile", after);
    await t.p("A").openPile(t.fx.piles.Corpse);
    const rows = await t.p("A").lootRows();
    t.check(rows.some(r => r.includes("ZZ Fair Gem")) && !rows.some(r => r.includes("ZZ Dread Blade")), "the window does not even list the never-loot item", rows);
    await t.shot("corpse", ["A"]);
  });

add("L13c", "A scout's chat and History after the others loot: no mention", ["A", "B", "D"],
  () => ({ doors: { d2: "closed" }, piles: [{ key: "One", spot: "pile", items: [gem("ZZ Hidden Idol"), potion("ZZ Hidden Tonic", { q: 2 })], coins: { gp: 6 } }, { key: "Two", spot: "pile2", items: [gem("ZZ Hidden Charm")] }] }),
  async t => {
    await t.p("A").openPile(t.fx.piles.One);
    await t.p("A").loot("share");
    await waitDocs(t, x => !x.piles.One?.items.length, "the first pile shared out");
    await t.p("A").closeLoot();
    await t.p("B").openPile(t.fx.piles.Two);
    await t.p("B").loot("carry");
    await waitDocs(t, x => has(x, "B", "ZZ Hidden Charm").length === 1, "the second carried");
    await sleep(1500);
    const d = await t.p("D").openStash();
    t.check(d.rows.length === 0 && !d.tell, "D's window: nothing", names(d));
    t.check((await t.p("D").historyTab()).length === 0, "D's History: empty");
    const text = await t.p("D").screenText();
    for (const name of ["ZZ Hidden Idol", "ZZ Hidden Tonic", "ZZ Hidden Charm"]) t.check(!text.includes(name), `D's screen and chat never mention ${name}`);
    t.check((await t.p("D").chat()).length === 0, "no chat line reached D", await t.p("D").chat());
    t.check((await t.p("B").chat()).some(l => l.includes("ZZ Hidden")) , "while B's chat has it (the line was posted)", await t.p("B").chat());
    await t.shot("scout", ["A", "D"]);
  });

add("L13d", "A shared item is equipped, then claimed: \"in use\", refused", ["A", "B"],
  () => ({ heroes: { A: { items: [dagger("ZZ Parry Knife", { shared: "all" })] } } }),
  async t => {
    const b0 = await t.p("B").openStash();
    t.check(row(b0, "ZZ Parry Knife").take === "ok", "claimable first", b0.rows);
    await t.p("A").openSheet();
    await t.p("A").equip("ZZ Parry Knife");
    await waitDocs(t, x => has(x, "A", "ZZ Parry Knife")[0]?.equipped, "the knife equipped");
    const b = await t.p("B").waitStash(x => row(x, "ZZ Parry Knife")?.take === "off", "the claim greyed");
    t.check(row(b, "ZZ Parry Knife").reason === `${hero("A")} is using it.`, "still listed, \"Hero A is using it\"", row(b, "ZZ Parry Knife"));
    const no = await crafted(t.p("B"), `api.claim({ item: "Actor.${LAYOUT.users.A.hero}.Item.${t.fx.items.A["ZZ Parry Knife"]}" })`);
    t.check(no.ok === false && no.code === "IN_USE", "the GM refuses", no);
    const d = await t.docs();
    t.check(has(d, "A", "ZZ Parry Knife")[0]?.equipped && !has(d, "B", "ZZ Parry Knife").length, "nothing moved", d.heroes);
    await t.shot("in-use", ["A", "B"]);
  });

add("L13e", "Looting shared potions onto someone with private ones: two rows, neither lost", ["A", "B"],
  () => ({ heroes: { A: { items: [potion("ZZ Healing Draught", { q: 2 })] } }, piles: [{ key: "Vials", spot: "pile", items: [potion("ZZ Healing Draught", { q: 3 })] }] }),
  async t => {
    await t.p("A").openPile(t.fx.piles.Vials);
    await t.p("A").loot("carry");
    await waitDocs(t, x => qty(x, "A", "ZZ Healing Draught") === 5, "the potions to arrive");
    await sleep(1000);
    const d = await t.docs();
    const stacks = has(d, "A", "ZZ Healing Draught").map(i => ({ q: i.q, shared: i.shared })).sort((a, b) => a.q - b.q);
    t.check(JSON.stringify(stacks) === JSON.stringify([{ q: 2, shared: false }, { q: 3, shared: true }]), "a private 2 and a shared 3", stacks);
    const s = await t.p("B").openStash();
    t.check(s.rows.length === 1 && s.rows[0].qty === 3, "B's stash lists only the shared 3", s.rows);
    await t.p("A").openSheet();
    const rows = await t.p("A").ev(`return [...game.actors.get(A).sheet.element.querySelectorAll("li.item[data-item-name='ZZ Healing Draught']")].length`, LAYOUT.users.A.hero);
    t.check(rows === 2, "A's sheet shows two rows", rows);
    await t.shot("two-rows", ["A", "B"]);
  });

add("L13f", "An emptied ground pile with only the bot as GM: the pile goes", ["A"],
  () => ({ piles: [{ key: "Ground", spot: "pile", deleteWhenEmpty: true, items: [gem("ZZ Last Gem"), gem("ZZ Last Opal")] }] }),
  async t => {
    await t.gm.close();
    try {
      await sleep(1500);
      const gm = await t.p("A").ev("return game.users.activeGM?.name ?? null");
      t.check(gm === t.options.bot, "premise: the bot is the only GM", gm);
      await t.p("A").openPile(t.fx.piles.Ground);
      await t.p("A").loot("keep");
      await waitFor(() => t.p("A").ev(`return !game.scenes.get(A.scene).tokens.get(A.id)`, { scene: CELLAR, id: t.fx.piles.Ground.tokenId }), "the pile's token to go", { timeout: 15_000 });
      t.check(true, "the emptied pile's token is deleted");
      const d = await t.docs();
      t.check(["ZZ Last Gem", "ZZ Last Opal"].every(n => has(d, "A", n).length === 1 && !has(d, "A", n)[0].shared), "both on A, private", d.heroes.A.items);
      await t.shot("gone", ["A"]);
    } finally {
      await t.gm.open();
    }
  });

/* ── sheets, the pill, load ────────────────────────────────────────────── */

add("L14", "A player's sheet access before and after: unchanged, no other sheet opens", ["A", "B"],
  () => ({ heroes: { A: { items: [gem("ZZ Access Gem"), { k: "bag", n: "ZZ Access Bag" }, { k: "trinket", n: "ZZ Access Note", in: "ZZ Access Bag" }] } } }),
  async t => {
    const access = p => p.ev(`return game.actors.filter(a => a.name.startsWith("ZZ Stash Hero")).map(a => a.name + ":" + [1, 2, 3].filter(n => a.testUserPermission(game.user, n)).join("")).sort()`);
    const owned = () => t.gm.ev(`return game.actors.filter(a => a.name.startsWith("ZZ Stash Hero")).map(a => [a.name, a.ownership]).sort()`);
    const before = { A: await access(t.p("A")), B: await access(t.p("B")), docs: await owned() };
    await shareOnSheet(t, "A", "ZZ Access Gem");
    await shareOnSheet(t, "A", "ZZ Access Bag");
    await t.p("B").openStash();
    await t.p("B").openCard("ZZ Access Gem");
    const sheets = () => t.p("B").ev(`return [...foundry.applications.instances.values()].filter(a => a.document && a.rendered && !(a.document.actor ?? a.document.parent ?? a.document).isOwner).map(a => a.id)`);
    t.check((await sheets()).length === 0, "a click on a row opens a read-only card, not the owner's sheet", await sheets());
    await t.p("B").closeWindows();
    const token = await t.p("B").tokenDoc("A");
    await t.p("B").canvasClick(token.x + G / 2, token.y + G / 2, { times: 2 });
    await sleep(1500);
    t.check((await sheets()).length === 0, "a double click on the carrier's token opens nothing", await sheets());
    await t.p("B").openStash();
    await t.p("B").take("ZZ Access Gem", { carrier: hero("A") });
    await waitDocs(t, x => has(x, "B", "ZZ Access Gem").length === 1, "the claim");
    await t.p("B").expand("ZZ Access Bag");
    await t.p("B").openCard("ZZ Access Note");
    t.check((await sheets()).length === 0, "nor from inside a bag", await sheets());
    const after = { A: await access(t.p("A")), B: await access(t.p("B")), docs: await owned() };
    t.check(JSON.stringify(after) === JSON.stringify(before), "every permission as before", { before, after });
    await t.shot("card", ["B"]);
  });

add("L15", "The New pill with `since` 8 and 10 days back: shown, then gone; unchanged by a claim", ["A", "B"],
  () => ({ heroes: { A: { items: [shared("ZZ Week Old", { days: 8 }), shared("ZZ Stale", { days: 10 })] } } }),
  async t => {
    const days = await t.gm.ev(`return game.settings.get("pentaryn-stash", "newDays")`);
    t.check(days === 9, "premise: newDays is the default 9", days);
    const since = d => Object.fromEntries(["ZZ Week Old", "ZZ Stale"].map(n => [n, [...d.heroes.A.items, ...d.heroes.B.items].find(i => i.name === n)?.since]));
    const before = since(await t.docs());
    const b = await t.p("B").openStash();
    t.check(row(b, "ZZ Week Old").isNew && !row(b, "ZZ Stale").isNew, "8 days: New; 10 days: not", b.rows);
    await t.shot("pill", ["B"]);
    for (const n of ["ZZ Week Old", "ZZ Stale"]) {
      await t.p("B").take(n, { carrier: hero("A") });
      await waitDocs(t, x => has(x, "B", n).length === 1, `the claim of ${n}`);
    }
    const s = await t.p("B").waitStash(x => x.rows.every(r => r.mine), "both on B");
    t.check(row(s, "ZZ Week Old").isNew && !row(s, "ZZ Stale").isNew, "unchanged by a claim", s.rows);
    t.check(JSON.stringify(since(await t.docs())) === JSON.stringify(before), "`since` is the same number", { before, after: since(await t.docs()) });
  });

/** Round trip added on a player's socket: each emit and each packet in is delayed `ms` (CDP throttling does not touch websockets). */
const LATENCY = `
  if (!window.__lat) {
    const s = game.socket; window.__lat = { ms: A, on: true }; let nIn = 0, nOut = 0;
    const sched = (f, dir) => { const now = performance.now(); let at = now + window.__lat.ms; if (dir === "in") { at = Math.max(at, nIn); nIn = at; } else { at = Math.max(at, nOut); nOut = at; } setTimeout(f, at - now); };
    const emit = s.emit.bind(s); s.emit = function (...a) { if (!window.__lat.on) return emit(...a); sched(() => emit(...a), "out"); return s; };
    const eng = s.io.engine, got = eng.emitReserved.bind(eng);
    eng.emitReserved = function (ev, ...a) { if (window.__lat.on && (ev === "packet" || ev === "data" || ev === "message")) { sched(() => got(ev, ...a), "in"); return true; } return got(ev, ...a); };
  }
  window.__lat.on = true; return true;`;

add("L16", "300 ms latency; 200 shared items: correct; the window opens within 300 ms", ["A", "B", "C", "D"],
  () => ({ heroes: Object.fromEntries(ABCD.map(k => [k, { items: Array.from({ length: 50 }, (_, i) => ({ k: "trinket", n: `ZZ Bulk ${k} ${String(i + 1).padStart(2, "0")}`, w: 0.01, shared: "all" })) }])) }),
  async t => {
    const a = t.p("A"), b = t.p("B");
    for (const p of [a, b]) await p.ev(LATENCY, 150);
    try {
      await a.closeStash();
      const times = [];
      for (let i = 0; i < 3; i++) {
        await a.ev(`
          window.__open = null; let t0 = null;
          addEventListener("keydown", e => { if (e.code === "KeyS" && e.altKey) t0 = performance.now(); }, { capture: true, once: false });
          const seen = new MutationObserver(() => {
            if (t0 !== null && document.querySelectorAll("#pentaryn-stash-window .pst-row").length >= 200) { seen.disconnect(); requestAnimationFrame(() => { window.__open = performance.now() - t0; }); }
          });
          seen.observe(document.body, { childList: true, subtree: true }); return true;`);
        await a.key("KeyS", "Alt");
        times.push(await waitFor(() => a.ev("return window.__open"), "200 rows", { timeout: 15_000 }));
        const s = await a.stash();
        t.check(s.rows.length === 200 && s.rows.every(r => !r.out), `open ${i + 1}: all 200 rows`, s.rows.length);
        await a.closeStash();
      }
      t.note("openMs", times.map(Math.round));
      t.check(Math.max(...times) <= 300, "the window opens within 300 ms", times);
      await a.openStash();
      await b.openStash();
      await t.shot("two-hundred", ["A"]);
      const started = Date.now();
      await b.take("ZZ Bulk A 01", { carrier: hero("A") });
      await waitDocs(t, x => has(x, "B", "ZZ Bulk A 01").length === 1, "the claim under latency", { timeout: 20_000 });
      await a.waitStash(x => row(x, "ZZ Bulk A 01")?.carrier === hero("B"), "A's window to show the new carrier", { timeout: 20_000 });
      t.note("claimOnOtherScreenMs", Date.now() - started);
      t.check(true, "a claim under latency shows on the other screen");
      const d = await t.docs();
      t.check(Object.values(census(d)).every(n => n === 1) && Object.keys(census(d)).length === 200, "200 items, each once", Object.keys(census(d)).length);
    } finally {
      for (const p of [a, b]) if (p.online) await p.ev("if (window.__lat) window.__lat.on = false; return true");
    }
  });
