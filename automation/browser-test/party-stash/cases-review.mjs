// Party stash suite: L25 to L30, one case for each fix of the loot review (2026-12-26) that only a real browser and a real server can prove.
import { CELLAR, LAYOUT, G, coinsAll, hero, sleep, waitFor, has } from "./lib.mjs";
import { add, gem, potion, waitDocs } from "./case-kit.mjs";

const there = (t, pile) => t.gm.ev(`return !!game.scenes.get(A.scene).tokens.get(A.id)`, { scene: CELLAR, id: pile.tokenId });

add("L25", "An emptied chest goes, one with a Never loot this item in it stays", ["A"],
  () => ({ piles: [
    { key: "Keeps", spot: "pile", type: "container", deleteWhenEmpty: true, items: [potion("ZZ Last Tonic"), gem("ZZ Cursed Gem")], never: ["ZZ Cursed Gem"] },
    { key: "Goes", spot: "chest", type: "container", deleteWhenEmpty: true, items: [potion("ZZ Other Tonic")] }] }),
  async t => {
    const a = t.p("A"), { Keeps, Goes } = t.fx.piles;
    for (const [pile, name] of [[Keeps, "ZZ Last Tonic"], [Goes, "ZZ Other Tonic"]]) {
      await a.openPile(pile);
      await a.loot("keep");
      await waitDocs(t, d => has(d, "A", name).length === 1, `${name} to arrive`);
      await sleep(1500);
      await a.closeLoot();
    }
    await waitFor(async () => !(await there(t, Goes)), "the emptied chest to go");
    t.check(await there(t, Keeps), "the chest with the cursed gem stays");
    t.check((await t.docs()).piles.Keeps?.items.some(i => i.name === "ZZ Cursed Gem"), "the cursed gem is still in it", (await t.docs()).piles.Keeps);
  });

add("L26", "A closed lid does not refuse a loot; a lock does, also one that stands on the chest's actor alone", ["A"],
  () => ({ piles: [{ key: "Chest", spot: "pile", type: "container", items: [gem("ZZ Lid Gem"), gem("ZZ Lid Opal")] }] }),
  async t => {
    const a = t.p("A"), pile = t.fx.piles.Chest, ask = () => a.ev(`const r = await game.pentaryn.stash.loot({ pile: A.pile, mode: "keep", items: A.items }); return { ok: r.ok, code: r.code ?? null }`,
      { pile: pile.token, items: [pile.items["ZZ Lid Gem"]] }).catch(e => ({ ok: false, code: String(e.message) }));
    const lock = (where, on) => t.gm.ev(`const t = game.scenes.get(A.scene).tokens.get(A.id); await (A.where === "token" ? t : t.actor).update({ "flags.item-piles.data.locked": A.on }); return true`, { scene: CELLAR, id: pile.tokenId, where, on });
    const lids = () => a.ev(`const t = game.scenes.get(A.scene).tokens.get(A.id); return { token: t.getFlag("item-piles", "data")?.locked ?? null, actor: t.actor.getFlag("item-piles", "data")?.locked ?? null, closed: t.getFlag("item-piles", "data")?.closed ?? null }`, { scene: CELLAR, id: pile.tokenId });
    await a.openPile(pile);
    // while the window is open the GM locks: the actor alone, as Item Piles does from a page that does not draw the scene
    await lock("actor", true);
    await sleep(800);
    t.note("lockOnActor", await lids());
    const refused = await ask();
    t.check(refused.ok === false && refused.code === "PILE_LOCKED", "a lock on the actor alone refuses the loot", refused);
    await lock("actor", false);
    await lock("token", true);
    await sleep(500);
    const again = await ask();
    t.check(again.ok === false && again.code === "PILE_LOCKED", "a lock on the token refuses the loot", again);
    await lock("token", false);
    await t.gm.ev(`await game.scenes.get(A.scene).tokens.get(A.id).update({ "flags.item-piles.data.closed": true }); return true`, { scene: CELLAR, id: pile.tokenId });
    await sleep(800);
    t.note("lidShut", { ...(await lids()), buttons: await a.lootButtons() });
    t.check(Object.values(await a.lootButtons()).every(b => !b.off), "with the lid shut and no lock the three buttons are lit", await a.lootButtons());
    await a.loot("keep");
    await waitDocs(t, d => has(d, "A", "ZZ Lid Gem").length === 1 && has(d, "A", "ZZ Lid Opal").length === 1, "both gems to arrive");
    t.check(true, "looted through the shut lid");
  });

add("L27", "The writing GM's connection is cut in the middle of Share the load: the page reloads itself, everything is there once", ["A", "B"],
  () => ({ piles: [{ key: "Cut", spot: "pile", items: [gem("ZZ Cut Gem"), gem("ZZ Cut Opal"), potion("ZZ Cut Tonic", { q: 4 })], coins: { gp: 8 } }] }),
  async t => {
    const gm0 = t.client("gm0");
    await gm0.open();
    await sleep(1500);
    await t.writer(LAYOUT.gm0.name);
    const active = await t.p("A").ev("return game.users.activeGM?.name ?? null");
    if (active !== LAYOUT.gm0.name) { t.skip(`the active GM is ${active}`); return; }
    await gm0.ev(`
      window.zzSame = true;
      const back = CONFIG.DatabaseBackend, real = back.modifyDocumentBatch;
      let cut = false;
      back.modifyDocumentBatch = function (ops) {
        const out = real.call(this, ops);
        if (!cut && ops.some(o => o.pentarynStash && o.action === "create")) {
          cut = true;
          game.socket.io.engine.close();   // the answer to this write is lost; socket.io connects again by itself
        }
        return out;
      };
      return true;`);
    await t.p("A").openPile(t.fx.piles.Cut);
    await t.p("A").loot("share");
    await waitFor(() => gm0.page.evaluate(() => window.zzSame !== true && globalThis.game?.ready === true).catch(() => false), "the GM's page to reload itself", { timeout: 60_000 });
    t.check(true, "the GM's page reloaded itself after the cut");
    await waitFor(async () => (await t.gm.intents()).every(i => i.state === "done"), "the move to be finished", { timeout: 30_000 }).catch(e => t.check(false, e.message));
    await sleep(2500);
    const d = await t.docs(), all = [...Object.values(d.heroes), ...Object.values(d.piles)].flatMap(h => h.items), count = n => all.filter(i => i.name === n).reduce((s, i) => s + i.q, 0);
    t.check(count("ZZ Cut Gem") === 1 && count("ZZ Cut Opal") === 1 && count("ZZ Cut Tonic") === 4, "every thing is there once", all.map(i => [i.name, i.q]));
    const gp = coinsAll(d).gp;
    t.check(gp === 8, "8 gp in all", gp);
    t.check(!d.piles.Cut?.items.length, "nothing is left in the pile", d.piles.Cut);
  });

add("L28", "What a character marked as a test loses is not written into the lost-item log", ["A"],
  () => ({ heroes: { A: { items: [gem("ZZ Lost Gem")] } } }),
  async t => {
    const rows = () => t.gm.ev(`const l = game.settings.get("pentaryn-dropbin", "log"); return (Array.isArray(l) ? l : l?.rows ?? l?.entries ?? Object.values(l ?? {})).length`);
    const before = await rows(), id = await t.p("A").itemId("ZZ Lost Gem");
    await t.p("A").ev(`await game.actors.get(A.actor).items.get(A.id).delete(); return true`, { actor: LAYOUT.users.A.hero, id });
    await sleep(2500);
    t.check(await rows() === before, "the log has as many rows as before", { before, after: await rows() });
  });

add("L29", "The dead can be looted, linked or not; healed they are creatures again with their old ownership and sight", ["A"],
  () => ({}),
  async t => {
    const a = t.p("A"), look = id => t.gm.ev(`const t = game.scenes.get(A.scene).tokens.get(A.id); const d = t.getFlag("item-piles", "data"); return { pile: d?.enabled === true, dead: t.actor.statuses.has("dead"), sight: t.sight.enabled, own: t.actor.ownership.default, base: game.actors.get(t.actorId).ownership.default }`, { scene: CELLAR, id });
    try {
      for (const linked of [false, true]) {
        const label = linked ? "linked" : "unlinked";
        const id = await t.gm.ev(`
          const actor = await Actor.create({ name: "ZZ Stash Goblin " + A.label, type: "npc", ownership: { default: 0 }, system: { attributes: { hp: { value: 7, max: 7 } } }, prototypeToken: { actorLink: A.linked, sight: { enabled: true } }, flags: { "pentaryn-dropbin": { noLedger: true } },
            items: [{ name: "ZZ Goblin Coinbox " + A.label, type: "loot", system: { quantity: 1 } }] });
          const td = (await actor.getTokenDocument({ x: A.x, y: A.y }, { parent: game.scenes.get(A.scene) })).toObject();
          const [t] = await game.scenes.get(A.scene).createEmbeddedDocuments("Token", [{ ...td, actorLink: A.linked, sight: { ...td.sight, enabled: true } }]);
          return t.id;`, { label, linked, scene: CELLAR, x: 4 * G, y: 2 * G });
        const was = await look(id), hp = n => t.gm.ev(`await game.scenes.get(A.scene).tokens.get(A.id).actor.update({ "system.attributes.hp.value": A.n }); return true`, { scene: CELLAR, id, n });
        t.check(!was.pile, `${label}: alive it is no pile`, was);
        await hp(0);
        await waitFor(async () => (await look(id)).pile, `${label}: the body to become lootable`);
        await sleep(1000);
        await a.openPile({ tokenId: id });
        t.check((await a.lootRows()).some(r => r.includes(`ZZ Goblin Coinbox ${label}`)), `${label}: the player opens the body and sees its things`, await a.lootRows());
        await t.shot(`body-${label}`);
        await a.closeLoot();
        await hp(5);
        await waitFor(async () => !(await look(id)).pile, `${label}: the healed one to be a creature again`);
        await sleep(1500);
        const now = await look(id);
        t.check(!now.dead && now.sight === was.sight && now.own === was.own && now.base === was.base, `${label}: healed, with its old sight and ownership`, { was, now });
        await t.gm.ev(`await game.scenes.get(A.scene).tokens.get(A.id).delete(); return true`, { scene: CELLAR, id });
      }
    } finally {
      await t.gm.ev(`await Actor.deleteDocuments(game.actors.filter(a => a.name.startsWith("ZZ Stash Goblin")).map(a => a.id)); return true`);
    }
  });

add("L30", "A Party Purse in a shared bag has its own row; Put in works, and a player has no Take out", ["A", "B"],
  () => ({ heroes: { A: { items: [{ k: "bag", n: "ZZ Purse Sack", shared: "all" }, { k: "purse", n: "Party Purse", in: "ZZ Purse Sack", shared: ["A"], coins: { gp: 5 } }] }, B: { coins: { gp: 6 } } } }),
  async t => {
    const b = t.p("B"), s = await b.openStash();
    t.check(s.rows.filter(r => r.name === "Party Purse").length === 1 && !s.inner.some(r => r.name === "Party Purse"), "one row of its own, not listed in the bag as well", { rows: s.rows.map(r => r.name), inner: s.inner.map(r => r.name) });
    t.check(await b.ev(`return !document.querySelector('#pentaryn-stash-window button[data-action="purseOut"]')`), "no Take out for a player");
    await b.click(() => document.querySelector('#pentaryn-stash-window .pst-row button[data-action="purseIn"]'), null, "Put in");
    await b.type(() => document.querySelector('.pst-ask input[name="gp"]'), null, "the coins box", 2);
    await b.click(b.okButton(), null, "OK");
    const d = await waitDocs(t, x => x.heroes.B.coins.gp === 4, "2 gp to leave B");
    t.check(has(d, "A", "Party Purse")[0]?.coins.gp === 7, "7 gp are in the purse", has(d, "A", "Party Purse"));
  });

/* ── pentaryn-movement on the same map: the corridor is one square wide, Z-shaped (setup.js) ─────────────────── */

const where = (t, k) => t.gm.ev(`const t = game.scenes.get(A.s).tokens.find(t => t.actorId === A.a); return [t._source.x / ${G}, t._source.y / ${G}]`, { s: CELLAR, a: LAYOUT.users[k].hero });
/** Press on a square, carry the pointer to another and let go: a real drag of the token that stands there. */
async function dragToken(p, from, to, { hold = 400 } = {}) {
  const at = await p.ev(`
    await canvas.animatePan({ x: 1000, y: 650, scale: 0.55, duration: 0 });
    await new Promise(r => setTimeout(r, 300));
    ui.notifications.clear();
    return A.map(([c, r]) => { const q = canvas.clientCoordinatesFromCanvas({ x: (c + 0.5) * ${G}, y: (r + 0.5) * ${G} }); return { x: q.x, y: q.y, top: document.elementFromPoint(q.x, q.y)?.id }; });`, [from, to]);
  if (at.some(q => q.top !== "board")) throw new Error(`a square lies under a window: ${JSON.stringify(at)}`);
  await p.page.mouse.move(at[0].x - 20, at[0].y - 20);
  await p.page.mouse.move(at[0].x, at[0].y, { steps: 3 });
  await sleep(hold);
  await p.page.mouse.down();
  await p.page.mouse.move(at[0].x + 12, at[0].y + 4, { steps: 3 });
  await p.page.mouse.move(at[1].x, at[1].y, { steps: 14 });
  await sleep(500);
  await p.page.mouse.up();
}
/** Every square the token's picture was over on this page while it walked. */
const watch = (p, k) => p.ev(`
  window.zzSeen = new Set(); const id = A;
  const look = () => { const o = canvas.tokens.placeables.find(t => t.document.actorId === id); if (o) zzSeen.add(Math.floor(o.center.x / ${G}) + "," + Math.floor(o.center.y / ${G})); window.zzLook = requestAnimationFrame(look); };
  look(); return true`, LAYOUT.users[k].hero);
const seen = p => p.ev(`cancelAnimationFrame(window.zzLook); return [...window.zzSeen]`);
const rock = squares => squares.filter(s => { const [c, r] = s.split(",").map(Number); return !LAYOUT.scenes.cellar.floor.some(([a, b, x, y]) => c >= a && c <= x && r >= b && r <= y); });
const arrive = (t, k, to, what) => waitFor(async () => JSON.stringify(await where(t, k)) === JSON.stringify(to), what, { timeout: 20_000 });

add("L31", "Movement: a drag goes round the corner of the corridor and never through rock; a shut door stops it", ["A"],
  () => ({ heroes: { B: { at: ["loft", "B"] }, C: { at: ["loft", "C"] }, D: { at: ["loft", "D"] } } }),
  async t => {
    const a = t.p("A");
    await watch(a, "A");
    await dragToken(a, [3, 2], [9, 6]);
    await arrive(t, "A", [9, 6], "A to come round the corner");
    await sleep(2500);
    const over = await seen(a);
    t.check(over.length >= 8 && !rock(over).length, "walked along the corridor, never over rock", over);
    await t.shot("round");
    t.fx = await t.reset();
    await t.gm.ev(`await game.scenes.get(A).walls.find(w => w.flags.world?.zzDoor === "d1").update({ ds: 0 }); return true`, CELLAR);
    await sleep(800);
    await dragToken(a, [3, 2], [9, 6]);
    await sleep(4500);
    const at = await where(t, "A");
    t.check(at[1] < 5, "with the door shut A stays on this side of it", at);
    t.note("shutDoor", { at, toasts: await a.toasts() });
  });

add("L32", "Movement: a click stops a walking hero where he is", ["A"],
  () => ({ heroes: { B: { at: ["loft", "B"] }, C: { at: ["loft", "C"] }, D: { at: ["loft", "D"] } } }),
  async t => {
    const a = t.p("A");
    await dragToken(a, [3, 2], [16, 8]);
    await sleep(900);
    const p = await a.ev(`const o = canvas.tokens.placeables.find(t => t.document.actorId === A); const q = canvas.clientCoordinatesFromCanvas(o.center); return { x: q.x, y: q.y }`, LAYOUT.users.A.hero);
    await a.page.mouse.move(p.x, p.y);
    await a.page.mouse.down();
    await a.page.mouse.up();
    await sleep(2500);
    const first = await where(t, "A");
    await sleep(2000);
    const at = await where(t, "A");
    t.check(JSON.stringify(first) === JSON.stringify(at) && JSON.stringify(at) !== JSON.stringify([16, 8]) && JSON.stringify(at) !== JSON.stringify([3, 2]), "stopped on the way, and stays there", { first, at });
  });

add("L33", "Movement: the party comes along through the corridor and nobody ends on another", ABC(),
  () => ({ heroes: { A: { at: ["cellar", [5, 2]] }, B: { at: ["cellar", [4, 2]] }, C: { at: ["cellar", [3, 2]] }, D: { at: ["loft", "D"] } } }),
  async t => {
    const a = t.p("A");
    await watch(a, "B");
    const r = await a.ev(`const r = await game.pentaryn.movement.command({ how: "follow", x: 14.5 * ${G}, y: 8.5 * ${G} }); return { ok: r?.ok ?? r, reason: r?.reason ?? null }`);
    t.check(r.ok !== false, "the order is taken", r);
    await sleep(9000);
    const ends = await Promise.all(["A", "B", "C"].map(k => where(t, k)));
    t.check(ends.every(([c, r]) => Math.abs(r - 8) < 0.2 && c >= 10), "all three are round both corners", ends);
    t.check(ends.every((p, i) => ends.every((q, j) => i >= j || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.7)), "nobody stands on another", ends);
    t.check(!rock(await seen(a)).length, "B never walked over rock", await seen(a));
    await t.shot("party");
  });
function ABC() { return ["A", "B", "C"]; }
