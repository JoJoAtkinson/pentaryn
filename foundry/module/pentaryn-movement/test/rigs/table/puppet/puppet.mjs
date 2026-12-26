/**
 * No module: a stand-in for the new core on an open field, for judge.cases.mjs. It does as much of context/plans/
 * movement-core-2026-12.md as the table must see done once to know that it can see it (the plan in one message over the
 * module's own socket, each page writing its own hero, an end worked out on every page alike), and `break` makes it do
 * one thing wrong, so that a judge's rule can be shown to notice. No walls but one line of doors at a column (`gate`),
 * no foes, no search: nothing here is meant for the module.
 */
const ID = "pentaryn-movement", CH = `module.${ID}`, SPEED = 6;
const plans = new Map();
const wrong = what => game.settings.get(ID, "break") === what;
const G = () => scene().grid.size, scene = () => canvas.scene ?? game.scenes.active, tokenOf = id => scene().tokens.get(id);
const own = (user, doc) => !user.isGM && doc.actor?.testUserPermission(user, "OWNER"), ownerOf = doc => game.users.find(u => own(u, doc));
const writer = doc => { const o = ownerOf(doc); return o?.active ? o : game.users.activeGM; };
const mid = doc => ({ x: doc._source.x + (doc.width * G()) / 2, y: doc._source.y + (doc.height * G()) / 2 }), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const now = () => game.time.serverTime, say = text => ui.notifications.info(text), all = () => game.users.map(u => u.id);
const send = (type, data) => game.socket.emit(CH, { type, ...data }, { recipients: all() });
const gate = () => { const w = scene().walls.find(w => w.door); return w && { x: (w.c[0] + w.c[2]) / 2, y: (w.c[1] + w.c[3]) / 2, shut: w.ds !== 1, id: w.id }; };

/** Where he is on his way at time t. */
function at(way, start, t) {
  let left = Math.max(0, ((t - start) / 1000) * SPEED * G());
  for (let i = 1; i < way.length; i++) { const d = dist(way[i - 1], way[i]); if (left < d) return { x: way[i - 1].x + ((way[i].x - way[i - 1].x) * left) / d, y: way[i - 1].y + ((way[i].y - way[i - 1].y) * left) / d }; left -= d; }
  return way.at(-1);
}
const square = p => ({ x: (Math.floor(p.x / G()) + 0.5) * G(), y: (Math.floor(p.y / G()) + 0.5) * G() });
/** A square of his own for each, in order, nearest to his place; behind `door` where he came from. */
function settle(list, taken = []) {
  const out = {}, used = [...taken];
  for (const { id, p, from } of list) {
    const c = square(p), spots = []; for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) spots.push({ x: c.x + j * G(), y: c.y + i * G() });
    const g = gate(), rect = canvas.dimensions?.sceneRect ?? { x: 0, y: 0, width: scene().width, height: scene().height }, side = q => !g || (q.x < g.x) === (p.x < g.x);
    const ahead = q => from && dist(q, from) > dist(p, from) + 1;
    out[id] = spots.filter(q => side(q) && !ahead(q) && q.x > G() && q.y > G() && q.x < rect.width - G() && q.y < rect.height - G() && (wrong("share") || !used.some(u => dist(u, q) < G() / 2))).sort((a, b) => dist(a, p) - dist(b, p) || a.x - b.x || a.y - b.y)[0] ?? c;
    used.push(out[id]);
  }
  return out;
}

/* ── an order ── */
function command({ how, x, y, token }) {
  const me = game.user, mine = scene().tokens.filter(d => own(me, d)), hero = mine[0], goal = square({ x, y });
  const modeOf = d => ownerOf(d)?.getFlag(ID, "follow") ?? "follow", stays = [], cats = [];
  const list = scene().tokens.filter(d => {
    if (how === "here") return d === (token ? tokenOf(token) : hero);
    if (!d.actor?.hasPlayerOwner || (how === "one" && d.id !== token) || (how === "ahead" && own(me, d))) return false;
    if (own(me, d)) return true;
    if (!writer(d)) { stays.push(`${d.name}: no answer`); return false; }
    if (modeOf(d) === "ask") cats.push(d); else if (modeOf(d) === "follow") return true; else stays.push(`${d.name} is a lone wolf`);
    return false;
  });
  const fight = game.combats.some(c => c.started);
  if (fight && how !== "here") { say("No party commands in a fight"); return { ok: false, reason: "a fight" }; }
  if (wrong("noway")) { say("No route there"); return { ok: false, reason: "No route there" }; }
  if (stays.length && !wrong("silent")) say(stays.join(", "));
  const g = gate(), shut = g?.shut && !wrong("wall"), wall = g && list.some(d => (mid(d).x < g.x) !== (goal.x < g.x));
  const rest = settle(list.map(d => ({ id: d.id, p: shut && wall ? { x: g.x - G() / 2, y: g.y } : goal })), scene().tokens.filter(d => !list.includes(d)).map(mid)), ways = {};
  for (const d of list) {
    const a = mid(d), b = rest[d.id], cost = (Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / G()) * 5;
    if (fight && cost > 30 && !wrong("overspent")) { say("too far"); return { ok: false, reason: "too far" }; }
    ways[d.id] = [a, ...(wall && !shut && !wrong("collision") ? [{ x: g.x - G() / 2, y: g.y }, { x: g.x + G() / 2, y: g.y }] : []), b];
  }
  const go = { id: foundry.utils.randomID(), giver: me.id, ways, start: now() + 150, goal };
  send("go", { plan: go });
  if (cats.length) send("ask", { goal, giver: me.id, ids: cats.map(d => d.id) });
  return { ok: true };
}
let card = null;

const constrain = { constrainOptions: { ignoreWalls: true, ignoreTokens: true, ignoreCost: true } };
function write(id, plan, points) { const d = tokenOf(id); return d.move(points.map((p, i) => ({ x: p.x - (d.width * G()) / 2, y: p.y - (d.height * G()) / 2, snapped: false, explicit: true, checkpoint: i === points.length - 1 })), { ...constrain, autoRotate: false }); }

function hearGo({ plan }, sender) {
  if (sender !== plan.giver) return;
  for (const [id, p] of plans) for (const t of Object.keys(plan.ways)) if (p.ways[t] && !p.done.has(t)) { p.done.set(t, now()); void id; }
  plans.set(plan.id, { ...plan, done: new Map() });
  if (wrong("agree") && game.user.name === "playerB") setTimeout(() => { const t = tokenOf(Object.keys(plan.ways)[0])?.object; if (t) t.position.x += 40; }, 5500);
  Object.entries(plan.ways).forEach(([id, way], i) => {
    const d = tokenOf(id); if (!d) return;
    if ((wrong("writer") ? game.users.activeGM : writer(d)) !== game.user) return;
    setTimeout(() => { if (!plans.get(plan.id).done.has(id)) write(id, plan, way.slice(1)); }, Math.max(0, plan.start - now()) + (wrong("together") ? 900 * i : 0));
  });
}

/** `ids` end at time t: every page works out all of them, and writes its own. */
function end(plan, ids, t, first) {
  const on = ids.filter(id => !plan.done.has(id) && dist(at(plan.ways[id], plan.start, t), plan.ways[id].at(-1)) > 1);
  const places = settle([...on].sort((a, b) => (b === first) - (a === first) || (a < b ? -1 : 1)).map(id => ({ id, p: at(plan.ways[id], plan.start, t), from: plan.ways[id][0] })), Object.keys(plan.ways).filter(id => !on.includes(id)).map(id => plan.ways[id].at(-1)));
  for (const id of on) {
    plan.done.set(id, t);
    const d = tokenOf(id), p = wrong("offSquare") ? at(plan.ways[id], plan.start, t) : places[id];
    if (writer(d) === game.user) d.update({ x: Math.round(p.x - G() / 2), y: Math.round(p.y - G() / 2) }, { isUndo: true, animate: false, autoRotate: false, [ID]: { end: true } });
    if (writer(d) === game.user && wrong("pushed")) setTimeout(() => d.update({ x: d._source.x - 3 * G() }, { isUndo: true, [ID]: { step: true } }), 600);
  }
}
const planOf = id => [...plans.values()].findLast(p => p.ways[id] && !p.done.has(id));

Hooks.once("init", () => {
  game.settings.register(ID, "break", { scope: "world", config: false, type: String, default: "" });
  game.pentaryn = { ...game.pentaryn, movement: { status: () => ({ version: "0.13.0", telemetry: { fallbacks: {} } }), command, setMode: m => game.user.setFlag(ID, "follow", m),
    answer: go => { const c = card; card = null; if (!c) return false; if (go) command({ how: "here", ...c.goal, token: c.id }); return true; } } };
});
Hooks.once("ready", () => {
  game.socket.on(CH, (m, sender) => {
    if (m.type === "go") hearGo(m, sender);
    if (m.type === "end" && plans.has(m.id)) end(plans.get(m.id), Object.keys(plans.get(m.id).ways), m.t, m.token);
    if (m.type === "one" && plans.has(m.id) && own(game.users.get(sender), tokenOf(m.token))) end(plans.get(m.id), [m.token], m.t, m.token);
    if (m.type === "ask") for (const id of m.ids) if (own(game.user, tokenOf(id))) card = { id, goal: { x: m.goal.x, y: m.goal.y } };
  });
  document.getElementById("board")?.addEventListener("pointerdown", ev => {
    if (ev.button || wrong("wentOn")) return;
    const p = canvas.canvasCoordinatesFromClient({ x: ev.clientX, y: ev.clientY }), t = canvas.tokens.placeables.filter(t => t.animationContexts.size && dist({ x: t.position.x + t.w / 2, y: t.position.y + t.h / 2 }, p) < t.w / 2)[0], plan = t && planOf(t.id);
    if (!plan) return;
    if (plan.giver === game.user.id || game.user.isGM || wrong("heldBack")) send("end", { id: plan.id, t: now(), token: t.id });
    else if (own(game.user, t.document)) send("one", { id: plan.id, t: now(), token: t.id });
  }, true);
});
Hooks.on("updateWall", (w, ch) => {
  if (!w.door || !("ds" in ch) || w.ds === 1 || wrong("wall")) return;
  for (const p of plans.values()) { const before = Object.keys(p.ways).filter(id => writer(tokenOf(id)) === game.user && (at(p.ways[id], p.start, now()).x < gate().x) !== (p.ways[id].at(-1).x < gate().x)); if (before.length) end(p, Object.keys(p.ways).filter(id => (at(p.ways[id], p.start, now()).x < gate().x) !== (p.ways[id].at(-1).x < gate().x)), now()); }
});
/** A region that reacts ends the walk there: whoever wrote him sends no more, the giver is told. */
Hooks.on("moveToken", (d, _move, _options, user) => {
  if (d.movement.state !== "pending") return;
  const plan = planOf(d.id);
  if (plan) { plan.done.set(d.id, now()); if (plan.giver === game.user.id) say(`${d.name}: stopped on the way`); }
  if (user.isSelf) d.stopMovement();
});
Hooks.on("combatStart", () => {});
Hooks.on("updateCombat", (c, ch) => { if (c.started && "round" in ch && !wrong("fightOn")) for (const p of plans.values()) end(p, Object.keys(p.ways), now()); });
