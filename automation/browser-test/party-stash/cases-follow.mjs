// Party stash suite: L35 and L36, following in a real browser (pentaryn-movement 0.14.0): dropped on a hero, dragged off, taken through a wall by the GM.
import { CELLAR, LOFT, LAYOUT, G, sleep, waitFor } from "./lib.mjs";
import { add } from "./case-kit.mjs";

// REST: how near two may stand at rest (the module's resting circle leaves 0.68 of a square between two middles).
const PET = "ZZ Stash Pet", SCALE = 0.8, REST = 0.65;
const spot = (t, scene, name) => t.gm.ev(`const d = game.scenes.get(A.scene).tokens.find(d => d.name === A.name); return d ? { x: d._source.x / ${G}, y: d._source.y / ${G}, leader: d.flags["pentaryn-movement"]?.leader ?? null } : null`, { scene, name });
const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const heroName = k => LAYOUT.users[k].heroName;

/** A real mouse drag from the middle of one square to the middle of another, on this client's canvas. */
async function drag(client, from, to) {
  const [a, b] = [from, to].map(([c, r]) => ({ x: (c + 0.5) * G, y: (r + 0.5) * G }));
  const [p, q] = await client.ev(`
    ui.notifications.clear();
    await canvas.animatePan({ x: (A.a.x + A.b.x) / 2, y: (A.a.y + A.b.y) / 2, scale: ${SCALE}, duration: 0 });
    await new Promise(r => setTimeout(r, 300));
    return [A.a, A.b].map(m => { const c = canvas.clientCoordinatesFromCanvas(m); return { x: c.x, y: c.y, top: document.elementFromPoint(c.x, c.y)?.id }; })`, { a, b });
  if (p.top !== "board" || q.top !== "board") throw new Error(`something covers the map: ${p.top} / ${q.top}`);
  const { mouse } = client.page;
  await mouse.move(p.x - 20, p.y - 20);
  await mouse.move(p.x, p.y, { steps: 4 });
  await sleep(400);
  await mouse.down();
  await sleep(80);
  await mouse.move(q.x, q.y, { steps: 20 });
  await sleep(500);
  await mouse.up();
}
/** Wait until nobody has moved for a second. */
async function atRest(t, scene, names) {
  let last = "", still = 0;
  await waitFor(async () => {
    const now = JSON.stringify(await Promise.all(names.map(n => spot(t, scene, n))));
    still = now === last ? still + 1 : 0; last = now;
    return still >= 5;
  }, "the tokens to come to rest", { timeout: 20000, every: 300 });
}

add("L35", "A player drops their hero on another: it follows; dragged off, it stops", ["A", "B"],
  () => ({ heroes: { A: { at: ["loft", [3, 3]] }, B: { at: ["loft", [6, 3]] } } }),
  async t => {
    const [A, B] = ["A", "B"].map(heroName), both = [A, B], at = n => spot(t, LOFT, n);
    await drag(t.p("B"), [6, 3], [3, 3]);
    await waitFor(async () => (await at(B)).leader, "B to follow A");
    await t.p("B").waitToast(/now follows/);
    t.check(true, "B is told");
    await atRest(t, LOFT, both);
    let [a, b] = [await at(A), await at(B)];
    t.check(apart(a, b) > REST && apart(a, b) < 2.3, "B stops beside A, not on them", { a, b });
    await t.shot("joined");
    await drag(t.p("A"), [a.x, a.y], [9, 5]);
    await waitFor(async () => (await at(A)).x > 8, "A to arrive");
    await atRest(t, LOFT, both);
    [a, b] = [await at(A), await at(B)];
    t.check(apart(a, b) > REST && apart(a, b) < 2.3 && b.x > 6, "B came along when A moved", { a, b });
    await drag(t.p("B"), [b.x, b.y], [2, 1]);
    await waitFor(async () => (await at(B)).x < 3, "B to walk off");
    await atRest(t, LOFT, both);
    b = await at(B);
    t.check(!b.leader, "dragged off, B follows nobody", b);
    await drag(t.p("A"), [a.x, a.y], [9, 2]);
    await waitFor(async () => (await at(A)).y < 3, "A to move again");
    await sleep(2500);
    t.check(apart(b, await at(B)) < 0.05, "B stays where they are", await at(B));
  });

add("L36", "The GM drops a pet on a hero, then takes the hero through a wall: the pet goes through too", ["A"],
  () => ({ heroes: { A: { at: ["cellar", [6, 2]] } } }),
  async t => {
    const A = heroName("A"), at = n => spot(t, CELLAR, n), gm = t.gm;
    try {
      await gm.ev(`
        let pet = game.actors.getName(A.pet);
        pet ??= await Actor.create({ name: A.pet, type: "npc", img: "icons/svg/pawprint.svg", ownership: { default: 0, [A.user]: 3 }, system: { attributes: { hp: { value: 10, max: 10 }, movement: { walk: 40 } } },
          prototypeToken: { name: A.pet, actorLink: true, disposition: 1, width: 1, height: 1, sight: { enabled: false } }, flags: { "pentaryn-dropbin": { noLedger: true } } });
        await game.scenes.get(A.scene).createEmbeddedDocuments("Token", [(await pet.getTokenDocument({ x: 3 * ${G}, y: 2 * ${G} })).toObject()]);
        return true`, { pet: PET, user: LAYOUT.users.A.id, scene: CELLAR });
      await gm.view(CELLAR);
      await sleep(800);
      await gm.ev(`canvas.tokens.activate(); return true`);
      await drag(gm, [3, 2], [6, 2]);
      await waitFor(async () => (await at(PET)).leader, "the pet to follow A");
      await atRest(t, CELLAR, [A, PET]);
      let [a, pet] = [await at(A), await at(PET)];
      t.check(apart(a, pet) > REST && apart(a, pet) < 2.3, "the pet stops beside A", { a, pet });
      await gm.ev(`await game.settings.set("core", "unconstrainedMovement", true); return true`);
      const path = [];
      await drag(gm, [a.x, a.y], [14, 8]);
      for (let i = 0; i < 40; i++) {
        path.push(await gm.ev(`const o = canvas.tokens.placeables.find(o => o.name === A); return [o.x / ${G}, o.y / ${G}].map(n => Math.round(n * 10) / 10)`, PET));
        await sleep(150);
      }
      [a, pet] = [await at(A), await at(PET)];
      t.note("path", path.filter((p, i) => !i || p.join() !== path[i - 1].join()));
      t.check(Math.abs(a.x - 14) < 0.6 && Math.abs(a.y - 8) < 0.6, "A is through the wall", a);
      t.check(apart(a, pet) > REST && apart(a, pet) < 2.3, "the pet is beside A on the other side", { a, pet });
      t.check(!path.some(([x, y]) => x > 7.9 && y < 3), "it did not run round by the corridor", path);
      t.check(!!pet.leader, "it still follows A", pet);
    } finally {
      await gm.ev(`await game.settings.set("core", "unconstrainedMovement", false); await game.actors.getName(A)?.delete(); return true`, PET);
    }
  });

const CHAIN = ["A", "B", "C", "D"];
/** Four heroes in the corridor, each dropped by their own player on the one ahead: D on C on B on A. */
async function chain(t) {
  const names = CHAIN.map(heroName), at = n => spot(t, CELLAR, n);
  for (let i = 1; i < 4; i++) {
    const [me, ahead] = [await at(names[i]), await at(names[i - 1])];
    await drag(t.p(CHAIN[i]), [me.x, me.y], [ahead.x, ahead.y]);
    await waitFor(async () => (await at(names[i])).leader, `${names[i]} to follow ${names[i - 1]}`);
    await atRest(t, CELLAR, names);
  }
  const all = await Promise.all(names.map(at));
  t.note("lined up", all.map(p => [p.x, p.y]));
  t.check(all.slice(1).every((p, i) => p.leader === LAYOUT.users[CHAIN[i]].hero), "each follows the one ahead", all);
  t.check(all.every((p, i) => all.every((q, j) => i >= j || apart(p, q) > REST)), "nobody stands on another", all);
  return { names, at, all };
}
/** Record where the page draws the four, every frame, until `stop`. */
const record = (client, names) => client.ev(`
  const rec = globalThis.zzRec = { on: true, f: [] }, toks = A.map(n => canvas.tokens.placeables.find(o => o.name === n)), t0 = performance.now();
  const step = () => { if (!rec.on) return; rec.f.push([Math.round(performance.now() - t0), ...toks.map(o => [o.x / ${G}, o.y / ${G}])]); requestAnimationFrame(step); };
  step(); return true`, names);
const stop = client => client.ev(`globalThis.zzRec.on = false; return globalThis.zzRec.f`);
/** For each of the four: when it set off after the leader, when it stopped, its longest halt on the way, its biggest jump between two frames (squares), its length walked. */
function walks(frames) {
  const rows = CHAIN.map((k, i) => {
    let first = null, last = null, halt = 0, jump = 0, len = 0;
    for (let n = 1; n < frames.length; n++) {
      const [p, q] = [frames[n - 1][i + 1], frames[n][i + 1]], d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < 0.001) continue;
      if (first === null) first = frames[n - 1][0]; else halt = Math.max(halt, frames[n - 1][0] - last);
      last = frames[n][0]; jump = Math.max(jump, d); len += d;
    }
    return { k, first, last, halt, jump: +jump.toFixed(2), len: +len.toFixed(1) };
  });
  const gaps = frames.slice(1).map((f, n) => f[0] - frames[n][0]);
  // how long each pair is drawn on top of each other (middles nearer than half a square) while anybody walks
  const on = {}, going = frames.filter(f => rows.some(r => r.first !== null && f[0] >= r.first && f[0] <= r.last));
  for (let n = 1; n < going.length; n++) for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (Math.hypot(going[n][i + 1][0] - going[n][j + 1][0], going[n][i + 1][1] - going[n][j + 1][1]) < 0.5) on[CHAIN[i] + CHAIN[j]] = (on[CHAIN[i] + CHAIN[j]] ?? 0) + going[n][0] - going[n - 1][0];
  const sorted = [...gaps].sort((a, b) => a - b);
  return { rows, onTopMs: on, medianFrame: sorted[sorted.length >> 1], longestFrame: Math.max(...gaps), near: +Math.min(...frames.flatMap(f => [1, 2, 3].flatMap(i => f.slice(i + 1).map(q => Math.hypot(f[i][0] - q[0], f[i][1] - q[1]))))).toFixed(2) };
}

add("L37", "A chain of four walks round two corners after its leader, smoothly", CHAIN,
  () => ({ heroes: { A: { at: ["cellar", [6, 2]] }, B: { at: ["cellar", [5, 2]] }, C: { at: ["cellar", [4, 2]] }, D: { at: ["cellar", [3, 2]] } } }),
  async t => {
    const { names, at, all } = await chain(t), a = t.p("A");
    await a.ev("return document.hidden").then(h => t.note("hidden page", h));
    await record(a, names);
    await drag(a, [all[0].x, all[0].y], [17, 8]);
    await waitFor(async () => (await at(names[0])).y > 7, "A to arrive");
    await atRest(t, CELLAR, names);
    await sleep(1500);
    const m = walks(await stop(a)), ends = await Promise.all(names.map(at));
    t.note("walks", m);
    t.note("ends", ends.map(p => [p.x, p.y]));
    t.check(ends.every(p => p.y > 7 && p.x > 11), "all four are round both corners", ends);
    t.check(ends.every((p, i) => ends.every((q, j) => i >= j || apart(p, q) > REST)), "nobody ends on another", ends);
    t.check(m.rows.every(r => r.halt < 400), "nobody halts on the way", m.rows);
    t.check(m.rows.every(r => r.jump < 1), "nobody jumps", m.rows);
    t.check(m.rows.every(r => r.first - m.rows[0].first < 1500), "all set off within 1.5 s of the leader", m.rows);
    t.check(ends.every(p => ends[0] === p || p.leader), "the chain still holds", ends);
    await t.shot("line", ["A"]);
    // four steps by the keys: the others come after each
    await record(a, names);
    await a.ev(`canvas.tokens.placeables.find(o => o.name === A).control({ releaseOthers: true }); return true`, names[0]);
    for (let i = 0; i < 4; i++) { await a.key("KeyA", null, { hold: 200 }); await sleep(250); }
    await atRest(t, CELLAR, names);
    t.note("by the keys", { ...walks(await stop(a)), ends: (await Promise.all(names.map(at))).map(p => [p.x, p.y]) });
  });

add("L38", "The GM takes the leader of a chain through a wall: all of them go through", CHAIN,
  () => ({ heroes: { A: { at: ["cellar", [6, 2]] }, B: { at: ["cellar", [5, 2]] }, C: { at: ["cellar", [4, 2]] }, D: { at: ["cellar", [3, 2]] } } }),
  async t => {
    const { names, at, all } = await chain(t), gm = t.gm;
    try {
      await gm.view(CELLAR);
      await sleep(500);
      await gm.ev(`canvas.tokens.activate(); await game.settings.set("core", "unconstrainedMovement", true); return true`);
      await record(gm, names);
      await drag(gm, [all[0].x, all[0].y], [15, 8]);
      await waitFor(async () => (await at(names[0])).y > 7, "A to arrive");
      await atRest(t, CELLAR, names);
      await sleep(1000);
      const frames = await stop(gm), m = walks(frames), ends = await Promise.all(names.map(at));
      t.note("walks", m);
      t.note("ends", ends.map(p => [p.x, p.y]));
      t.check(ends.every(p => p.y > 7 && p.x > 9), "all four are on the other side", ends);
      t.check(ends.every((p, i) => ends.every((q, j) => i >= j || apart(p, q) > REST)), "nobody ends on another", ends);
      t.check(m.rows.every(r => r.len < 11.5), "nobody ran round by the corridor (13 squares and more)", m.rows);
      t.check(m.rows.every(r => r.halt < 400 && r.jump < 1.5), "no halts, no jumps", m.rows);
    } finally {
      await gm.ev(`await game.settings.set("core", "unconstrainedMovement", false); return true`);
    }
  });
