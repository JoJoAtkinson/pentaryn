/**
 * One scenario played to its end: people sit down, do what the steps say with their own hands, everybody is watched
 * until nothing moves, and the judge (judge.mjs) says what was wrong. A scenario is plain data, so that a case is a
 * few lines, a generated one can be printed, shrunk and played again from a file, and all of them have one judge.
 *
 *   { map: "vault:open",               a map of maps.mjs
 *     world: { at, heroes, change },   what differs in it (worlds.mjs worldOf)
 *     seats: ["a", "b", "chief"],      who opens the game; the bot always does (bot: false: he is not there)
 *     latency: 20, jitter: 0, cpu: 0.12, seed: 1,
 *     lines: { b: { latency: 300, jitter: 50 } },     one person's line; timeOff: { b: 230 }: his server time is so far off (net.mjs)
 *     others: ["wall-height"],         other people's installed modules, loaded beside ours
 *     engine: "core",                  judged by the new core's rules, characters pinned (engine.mjs); without it by 0.12's
 *     steps: [{ who: "a", do: "party", to: [11, 16] },            the first starts at once
 *             { who: "bot", do: "door", door: "carpet", open: false, at: 900 }],     ms after the first was done
 *     expect: { arrive: ["Hero 1"], stay: [], exact: { "Hero 1": [11, 16] }, named: [], told: { a: "door is shut" } } }
 *
 * A place is a square [row, col] of the token's top left, a point of the map by name, or { x, y } in pixels (a centre).
 * When a step starts: `at` ms after the first was done, `early` ms after the first began, or `when`: { walking:
 * "Hero 5", squares: 1 } (drawn that far from its start, on the page of whoever acts, or of `on`) plus `at` if given;
 * or { writes: "Hero 5", n: 2 }: as that page hears of the n-th write of the token's walk, before anything else happens.
 */
import { BIND, converges, missing } from "./bind.mjs";
import { Hand } from "./hand.mjs";
import { judge } from "./judge.mjs";
import { Recorder, drawn } from "./record.mjs";
import { Table, UNLOADING } from "./table.mjs";
import { CHIEF, ELSEWHERE, GM, HELPER, PLAYER, SCENE, worldOf } from "./worlds.mjs";

const PEOPLE = { bot: { user: GM, canvas: false }, bot2: { user: GM, canvas: false }, chief: { user: CHIEF }, chief2: { user: CHIEF }, helper: { user: HELPER } };
const person = key => PEOPLE[key] ?? { user: PLAYER[key] };
/** Still this long (ms), and at least this long after the last step, is the end; and the longest a run may take (a scenario may say `longest`). */
const STILL = 2000, AT_LEAST = 4500, LONGEST = 180000;
/** How often to look, and how much of that time a page spends when it is doing something (ms). */
const LOOK = 250, BUSY = 125;

/** Is a point within `within` squares of any of these lines of squares? As a rule of explored ground, in pixels. */
const corridor = ({ near, within }, G) => p => near.some(line => line.some((b, i) => { const a = line[i - 1] ?? b, x = p.x / G, y = p.y / G, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) <= within; }));

/** The module being played cannot do these steps yet: the case is not run. */
export class Waiting extends Error { constructor(what) { super(`the module has no ${what.join(", ")} yet`); this.what = what; } }

/** What people can do. Each gets (seat, step, run); an order (a drag, a party move) is noted with when it was given. */
const ACTS = {
  async select({ hand, client }, { tokens }) { await hand.select(...tokens.map(n => tokenOf(client, n))); },
  /**
   * The new core's orders (bind.mjs): `how` here (my own hero, or `token` I selected), follow (the party behind me), ahead
   * (the party without me) or one (`token` alone, by its portrait). By the menu, or with `api` without its half second;
   * `linger`: so long the menu is open before the click; `with`: a GM who has these selected beside `token`.
   */
  async go(seat, step, run) {
    const { how, token } = step, to = run.place(step.to), { client, hand } = seat;
    if (step.with) await hand.select(...[token, ...step.with].map(n => tokenOf(client, n)));
    if (how === "here" && token && !client.g.canvas.tokens.controlled.some(t => t.document.name === token)) await hand.select(tokenOf(client, token));
    const several = run.chosen(seat).length > 1, order = { who: seat.key, chosen: several, kind: ["follow", "ahead", "converge"].includes(how) ? "party" : "single", how, members: run.called(seat, step), asked: how === "here" ? [] : run.cats(step), to, at: Infinity, sees: run.sees(client) };
    // The GM's selection converges, and his page writes it.
    order.converge = converges(client, how);
    if (step.riders) order.members.push(...step.riders);
    run.orders.push(order);
    if (step.api) order.at = run.now;
    const { menu, answer } = await BIND.go.act(seat, step, to);
    order.menu = menu;
    if (!step.api) order.at = run.now;
    if (answer !== undefined) Promise.resolve(answer).then(r => { order.refused = r && !r.ok; if (r) run.answers.push({ who: seat.key, ...JSON.parse(JSON.stringify(r)) }); }, err => client.realm.onError(err));
  },
  /** The cat's card: Go or Stay. A Go is an order of its own, for that hero alone, to a place by the group. */
  async answer(seat, step, run) {
    const mine = run.heroOf(seat.key), last = run.orders.findLast(o => o.asked?.includes(mine));
    if (step.go && last) run.orders.push({ who: seat.key, kind: "single", how: "card", of: last, members: run.withFollowers(mine), to: last.to, at: run.now, sees: run.sees(seat.client) });
    step.had = await BIND.answer.act(seat, step);
  },
  /** Sheep, cat or wolf: "follow", "ask", "never". */
  async mode(seat, step, run) { await BIND.mode.act(seat, step); run.modes[seat.key] = step.to; },
  /** The GM pauses the game, or lets it go on. */
  async pause({ client }, { on = true }) { client.game.togglePause(on, client.data({ broadcast: true })); },
  /** The keys that move a token, W A S D in Foundry 14 (its arrow keys pan the map): `times` times one square. */
  async arrow({ hand, client }, { token, key = "KeyD", times = 1 }, run) {
    if (!client.g.canvas.tokens.controlled.some(t => t.document.name === token)) await hand.select(tokenOf(client, token));
    run.orders.push({ who: null, kind: "arrow", members: run.moves(token), to: run.place({ ...drawn(tokenOf(client, token)) }), at: run.now });
    for (let i = 0; i < times; i++) { hand.key(key, true); await hand.wait(80); hand.key(key, false); await hand.wait(70); }   // (core looks 50 ms after the press which keys are still held)
  },
  /** "Follow me" / "Stop following" on `token`: from now on it follows `to`, a token's name (null: nobody). */
  async link({ client }, { token, to }, run) { run.links.set(token, to); await client.api.follow(tokenOf(client, token), to && tokenOf(client, to)); },
  /** A message of the module's own no hand would send: an end of `token`'s walk, `u` ms from its start, or (`to`) an order that has him leave from `ahead` squares further along the row he walks, `wait` ms from now. */
  async forge({ client, seen: [seen] }, { token, u, to, ahead, wait }, run) {
    const id = run.id(token), G = run.map.grid, x = tokenOf(client, token).position.x + ahead * G, y = run.start[token].y, order = seen.goes.findLast(g => g.token === id).id;
    client.game.socket.emit("module.pentaryn-movement", client.data(to ? { kind: "go", id: "forged", order: "forged", boss: null, scene: SCENE, start: client.game.time.serverTime + wait, speed: 6, ask: [], heroes: [{ token: id, way: [{ x, y }, { x: to[1] * G, y }], times: [0, ((to[1] * G - x) / G / 6) * 1000], ghost: false }] }
      : { kind: "end", heroes: [{ token: id, walk: order, u }] }), client.data({ recipients: [...client.game.users].map(x => x.id) }));
  },
  /** Nothing happens for `ms` (a card that runs out). */
  async wait(_seat, { ms }, run) { await run.table.run(ms); },
  /** The same selection without the clicks: a box drawn round them. */
  async control({ client }, { tokens }) { tokens.forEach((n, i) => tokenOf(client, n).control({ releaseOthers: !i })); },
  /** Drag `token`, with those it was selected `with`, to a place. */
  async drag(seat, step, run) {
    const { hand, client } = seat, t = tokenOf(client, step.token), members = [step.token, ...(step.with ?? [])];                 // `riders`: stacked on it, not chosen, and expected along
    if (step.with?.length) await hand.select(...members.map(n => tokenOf(client, n)));
    const to = run.place(step.to), marks = (step.waypoints ?? []).map(run.place);
    await hand.view(drawn(t), to, ...marks);
    const order = { who: seat.key, kind: "drag", token: step.token, members: run.core ? run.moves(...members) : [...members, ...(step.riders ?? [])], to, at: Infinity, sees: run.sees(client) };
    // Whom the hand itself moves: of a leader and who follows him, the grabbed one alone, with whom he sits on (a rider and his horse).
    const on = n => { const [a, b] = [drawn(t), drawn(tokenOf(client, n))]; return Math.hypot(a.x - b.x, a.y - b.y) < ((t.w + tokenOf(client, n).w) / 2) * 0.7 - 0.05 * run.map.grid; };
    order.held = members.filter(n => n === step.token || !run.leaderOf(run.tokens.find(t => t.name === n)) || on(n));
    run.orders.push(order);
    const mid = drawn(t), hold = hand.grip(t) ?? mid, off = { x: hold.x - mid.x, y: hold.y - mid.y };
    const box = { x: to.x + off.x + (step.exact ? 0 : t.w / 2 - run.map.grid / 2), y: to.y + off.y + (step.exact ? 0 : t.h / 2 - run.map.grid / 2) };
    await hand.drag(hold, box, { via: (step.via ?? []).map(run.place), waypoints: marks, ms: step.ms, settle: step.settle ?? 600, shift: step.shift, flick: step.flick, drop: false });
    order.at = run.now;
    hand.up();
    await hand.wait(20);
  },
  /** Right-click there and pick Move party here (or Move selected here). */
  async party(seat, step, run) {
    const order = { who: seat.key, kind: "party", members: run.followers(seat, step.tokens), to: run.place(step.to), at: Infinity };
    run.orders.push(order);
    order.menu = await seat.hand.menu(run.place(step.to), /Move (party|selected) here/);
    order.at = run.now;
  },
  /** The same through the module's API, without the menu's half second. */
  async api(seat, step, run) {
    const order = { who: seat.key, kind: "party", members: run.followers(seat, step.tokens), to: run.place(step.to), at: run.now };
    run.orders.push(order);
    seat.client.api.partyMove(seat.client.data({ ...run.place(step.to), ...(step.tokens ? { tokenIds: step.tokens.map(run.id) } : {}) })).then(r => { order.refused = !r.ok; run.answers.push({ who: seat.key, ...JSON.parse(JSON.stringify(r)) }); }, err => seat.client.realm.onError(err));
  },
  async click({ hand, client }, step) { Object.assign(step, await hand.clickToken(tokenOf(client, step.token))); },
  /** Open or shut a door: by its icon with a canvas (a locked one only rattles for a player), by its document without. */
  async door({ hand, client }, { door, open }, run) {
    const wall = client.game.scenes.get(SCENE).walls.get(run.map.doors[door]);
    run.doors.add(wall.id);
    if (!client.canvas || (wall.ds === 2 && client.game.user.isGM)) await void wall.update(client.data({ ds: open ? 1 : 0 }));
    // A secret door has no icon on a player's page (core, DoorControl#isVisible): nothing to click.
    else if ((wall.ds === 1) !== !!open && wall.object?.doorControl) await hand.door(wall);
  },
  /** The pointer rests where the token `token` will come by (`to`), and clicks as it does: the token walks under a hand that did not move. */
  async clickUnder({ hand, client }, step, run) {
    const p = run.place(step.to), t = tokenOf(client, step.token);
    await hand.view(p);
    if (step.cold) hand.at = p; else hand.to(p);                 // `cold`: the page has heard of no move of the pointer to there
    step.reached = await run.table.until(() => { const d = drawn(t); return Math.hypot(d.x - p.x, d.y - p.y) < (step.within ?? 0.3) * run.map.grid; }, 15000);
    hand.down(); await hand.wait(40); hand.up();
    await hand.wait(20);
  },
  /** Press on a door's icon as a token walks by it: `within` squares of it (drawn, centre to icon). */
  async clickDoor({ hand, client }, step, run) {
    const wall = client.game.scenes.get(SCENE).walls.get(run.map.doors[step.door]), t = tokenOf(client, step.token), p = hand.doorIcon(wall);
    await hand.view(p);
    hand.to(p);
    step.reached = await run.table.until(() => { const d = drawn(t); return Math.hypot(d.x - p.x, d.y - p.y) < step.within * run.map.grid; }, 15000);
    hand.to(p); hand.down(); await hand.wait(40); hand.up();
    await hand.wait(20);
  },
  /** The fight is over. */
  async peace({ client }, _step, run) { run.over = true; await client.game.combats.find(c => c.started).delete(); },
  /**
   * A new token of `token`'s, with its middle at `to`: copied and pasted by the keys (`cut`: cut out and put back in), or `drop`ped from the
   * sidebar. `rest`: where it is, [row, column] of its top left; `joined`: and once it is in the encounter (`join`). Then it goes again, a new one.
   */
  async paste({ hand, client }, step, run) {
    const { game, g } = client, scene = game.scenes.get(SCENE), t = tokenOf(client, step.token), to = run.place(step.to), was = new Set(scene.tokens.map(d => d.id)), G = run.map.grid, ctrl = code => { hand.key("ControlLeft", true); hand.press(code); hand.key("ControlLeft", false); };
    if (step.drop) await g.canvas.tokens._onDropActorData(client.data({ shiftKey: false, altKey: false }), client.data({ type: "Actor", uuid: t.actor.uuid, ...to }));
    else {
      await hand.select(t);
      ctrl(step.cut ? "KeyX" : "KeyC");
      await hand.view(drawn(t), to);
      hand.to(to);
      await hand.wait(100);
      ctrl("KeyV");
    }
    await hand.wait(1500);
    const doc = step.cut ? t.document : scene.tokens.find(d => !was.has(d.id)), at = () => [doc._source.y / G, doc._source.x / G];
    step.rest = at();
    if (step.join) { await [...game.combats][0].createEmbeddedDocuments("Combatant", client.data([{ tokenId: doc.id, sceneId: SCENE, actorId: doc.actorId }])); await hand.wait(3000); step.joined = at(); }
    if (!step.cut) await doc.delete();
  },
  /** Start a fight with these tokens (all of them) in it; `active: false`: an encounter that runs without being the scene's active one; `begin: false`: it is made, and not begun. */
  async fight({ client }, { tokens = null, active = true, begin = true }, run) {
    const { game, g } = client, scene = game.scenes.get(SCENE), list = scene.tokens.filter(t => !tokens || tokens.includes(t.name));
    run.fought ||= begin;
    for (const t of list) run.fighters.add(t.name);
    const c = await g.Combat.implementation.create(client.data({ scene: SCENE, active }));
    await c.createEmbeddedDocuments("Combatant", client.data(list.map((t, i) => ({ tokenId: t.id, sceneId: SCENE, actorId: t.actorId, ...(begin ? { initiative: 20 - i } : {}) }))));
    if (!begin) return;
    run.foughtAt ??= run.now;
    await c.startCombat();
  },
  /** These tokens join the encounter that is there. */
  async join({ client }, { tokens }, run) {
    const { game } = client, [c] = game.combats, list = tokens.map(n => game.scenes.get(SCENE).tokens.getName(n));
    for (const n of tokens) run.fighters.add(n);
    await c.createEmbeddedDocuments("Combatant", client.data(list.map(t => ({ tokenId: t.id, sceneId: SCENE, actorId: t.actorId }))));
  },
  /** The encounter that is there begins. */
  async begin({ client }, _step, run) { run.fought = true; run.foughtAt ??= run.now; await [...client.game.combats][0].startCombat(); },
  /** One of them rolls initiative. */
  async roll({ client }, { token }) { const [c] = client.game.combats; await c.setInitiative([...c.combatants].find(b => b.token.name === token).id, 12); },
  /** The GM's Next Turn, in the first encounter that has begun; `last`: in the last. */
  async turn({ client }, { last = false }) { await client.game.combats.filter(c => c.started).at(last ? -1 : 0).nextTurn(); },
  /** A wall is raised: `line` in squares [row, col, row, col], or `c` in pixels; with `then`, a line too, it is dragged there `after` ms later. */
  async wall({ client }, { line, c = null, then = null, after = 1000 }, run) {
    const px = l => [l[1], l[0], l[3], l[2]].map(v => v * run.map.grid);
    const [wall] = await client.game.scenes.get(SCENE).createEmbeddedDocuments("Wall", client.data([{ c: c ?? px(line), move: 20, sight: 20 }]));
    if (then) { await run.table.run(after); await wall.update(client.data({ c: px(then) })); }
  },
  /** Fields of a token change: its height, its size. */
  async change({ client }, { token, data }) { await client.game.scenes.get(SCENE).tokens.getName(token).update(client.data(data)); },
  /** In what of its place, size and path this page has a token otherwise than the server (`step.differs`); `size`: as it is drawn, in squares. */
  async compare({ client }, step, run) {
    const doc = client.game.scenes.get(SCENE).tokens.getName(step.token), is = (await run.table.server.source("Scene", SCENE)).tokens.find(t => t._id === doc.id), G = run.map.grid, own = JSON.parse(JSON.stringify(doc._source)), { object } = doc;
    step.differs = [...["x", "y", "elevation", "width", "height", "level", "_movementHistory"].filter(k => JSON.stringify(own[k]) !== JSON.stringify(is[k])), ...["elevation", "width", "height", "level"].filter(k => doc[k] !== is[k]).map(k => `${k} as prepared`), ...(object && (object.w !== is.width * G || object.h !== is.height * G || object.shape?.getBounds?.().width < is.width * G * 0.9) ? ["the size it is drawn in"] : [])];
  },
  /** A token is put elsewhere by something that is no drag of this module's: a macro's plain update, a teleport's displace, or (`walk`) a move that counts in a fight. */
  async put({ client }, { token, to, how = "displace" }, run) {
    const doc = client.game.scenes.get(SCENE).tokens.getName(token), { x, y } = run.place(to), G = run.map.grid, p = { x: x - G / 2, y: y - G / 2 };
    run.orders.push({ who: null, kind: "put", members: [token], to: { x, y }, at: run.now });
    if (how === "update") await doc.update(client.data(p));
    else if (how === "walk") await doc.move(client.data([{ ...p, action: "walk", snapped: false, explicit: true, checkpoint: true }]), client.data({ method: "api" }));
    else await doc.move(client.data([{ ...p, action: "displace", snapped: false, explicit: true, checkpoint: true }]), client.data({ animate: false, method: "api" }));
  },
  /** The GM makes another scene the active one: every page goes there. */
  async activate({ client }, { scene = "elsewhere" }) { await client.game.scenes.get(scene === "elsewhere" ? ELSEWHERE : SCENE).activate(); },
  /** This page freezes for `ms`, `times` times, 40 ms apart: slow frames (core reading the fog back from the GPU, a busy machine). */
  /** From now on this page is slow (`cpu` as of the scenario). */
  async slow({ client }, { cpu }) { client.realm.cpu = cpu; },
  async stall({ client }, { ms = 600, times = 1 }, run) { for (let i = 0; i < times; i++) { client.realm.heldUntil = Math.max(client.realm.heldUntil ?? 0, run.now) + ms; await run.table.run(ms + 40); } },
  /** The GM deletes a token: nothing is asked of it any more. */
  async remove({ client }, { token }, run) {
    await client.game.scenes.get(SCENE).tokens.getName(token).delete();
    delete run.start[token];
    for (const o of run.orders) o.members = o.members.filter(n => n !== token);
  },
  /** Hit points change: a sheet, a damage card. Every page prepares the token anew (an unlinked one's own data changes with it). */
  async hurt({ client }, { token, hp = 5 }) { await client.game.scenes.get(SCENE).tokens.getName(token).actor.update(client.data({ "system.attributes.hp.value": hp })); },
  /** How these are drawn on this page, the lowest first (`step.drawn`), and which of them a click meets first (`step.top`). */
  async layers({ client }, step) {
    const all = step.tokens.map(n => tokenOf(client, n)), { children } = client.g.canvas.tokens.objects;
    client.g.canvas.tokens.objects.sortChildren();
    step.drawn = all.toSorted((a, b) => a.mesh.sort - b.mesh.sort).map(t => t.document.name);
    step.top = all.toSorted((a, b) => children.indexOf(b) - children.indexOf(a))[0].document.name;
  },
  /** The GM changes the light: an update of the scene itself, on which every page prepares every token on it anew. */
  async dim({ client }, { to = 0.3 }) { await client.game.scenes.get(SCENE).update(client.data({ environment: { darknessLevel: to } })); },
  /** A button of the token toolbar. */
  async tool({ hand }, { name, on = true }) { hand.tool(name, on); await hand.wait(20); },
  async follow({ hand }, { on }) { hand.tool("pentarynFollow", on); },
  async undo({ hand }) { await hand.undo(); },
  /** The line drops for `ms` (`slept`: as the machine sleeps, and the page's own count of time stands still). Away for 5 s or more, Foundry reloads the page. */
  async offline(seat, { ms = 1500, loading = 2500, slept = false }, run) {
    seat.stale = true;
    seat.client.offline();
    run.here(seat, false);
    await run.table.run(ms);
    if (slept) seat.client.realm.slept = (seat.client.realm.slept ?? 0) + ms;
    seat.client.online();
    run.here(seat, true);
    if (ms >= 5000) await run.reload(seat, loading);
  },
  async reload(seat, { ms = 2500 }, run) { await run.reload(seat, ms); },
  async hide(seat, { ms = 5000 }, run) { seat.client.hide(true); await run.table.run(ms); if (!seat.client.gone) seat.client.hide(false); },
  async leave(seat, _step, run) { run.here(seat, false); await seat.client.leave(); },
  async sit(seat, { loading }, run) { await run.sit(seat, loading); },
  async view({ client }, { scene }) { await client.game.scenes.get(scene === "elsewhere" ? ELSEWHERE : SCENE).view(); },
};

/** Can walk when called: not hidden, dead or held. */
const CAN = t => !t.hidden && !t.statuses?.some(s => ["dead", "grappled", "paralyzed", "restrained", "stunned", "unconscious", "petrified"].includes(s));

const tokenOf = (client, name) => client.g.canvas.tokens.placeables.find(t => t.document.name === name) ?? (() => { throw new Error(`${client.name} sees no "${name}"`); })();

class Run {
  orders = []; answers = []; modes = {};
  /** Who is in an encounter. */
  fighters = new Set();
  /** Who came and went: [{ key, at, on }]. */
  presence = [];
  here(seat, on) { this.presence.push({ key: seat.key, at: this.now, on }); }
  loading = []; doors = new Set(); fought = false; seats = new Map();

  constructor(scenario, table, { map, tokens }) {
    Object.assign(this, { scenario, table, map, tokens });
    this.core = scenario.engine === "core";
    if (this.core) this.modes = Object.fromEntries(Object.entries(scenario.world?.follow ?? {}).map(([k, v]) => [k, v]));
    this.place = p => {
      if (typeof p === "string") return map.points[p] ?? (() => { throw new Error(`no point "${p}" on ${map.name}`); })();
      return Array.isArray(p) ? { x: (p[1] + 0.5) * map.grid, y: (p[0] + 0.5) * map.grid } : p;
    };
    this.id = name => Object.values(this.start).find(t => t.name === name).id;
  }
  get now() { return this.table.clock.now; }

  async sit(seat, loading = 0) {
    const { user, canvas = true } = person(seat.key), { cpu } = this.scenario;
    if (seat.client) seat.reloaded = true;                      // back after he had left: that page has not seen it all
    // (Of a page that loads for long nobody can ask that it writes his hero.)
    if (!loading) this.here(seat, true);
    seat.client = await this.table.sit(user, { name: seat.key, canvas, cpu, loading });
    if (loading) this.here(seat, true);
    // A page that loads as a fight is made can hear of its fighters before the fight: no code of the module in it (and nobody checked whether the real server words it better).
    const { errors } = seat.client, early = errors.filter(e => !/pentaryn/.test(e?.stack ?? ""));
    this.loading.push(...early.map(e => `${seat.key}: ${e?.stack ?? e}`));
    errors.splice(0, errors.length, ...errors.filter(e => !early.includes(e)));
    // { near: [[x, y], ...], within }: a corridor he has been along, in squares (realmaps).
    if (this.scenario.explored?.near) seat.client.explored = corridor(this.scenario.explored, this.map.grid);
    else if (this.scenario.explored && this.scenario.explored !== "all") seat.client.explored = "seen";
    // Nobody ever sees into rock: the walls round it stop his sight, so its fog stays.
    else if (this.map.rock) seat.client.explored = p => !this.map.rock(p);
    seat.hand = canvas ? new Hand(seat.client) : null;
    (seat.seen ??= []).push(new Recorder(seat.client, SCENE, { asks: this.core }));
    seat.stale = false;
  }
  async reload(seat, ms) { seat.reloaded = true; this.here(seat, false); await seat.client.leave(UNLOADING); await this.table.run(ms - UNLOADING); await this.sit(seat); }

  /** Who should come on this person's Move party here: everybody who follows and can, on that map, but the leader. */
  followers(seat, only) {
    const { world = {} } = this.scenario, me = PLAYER[seat.key], isGM = !!PEOPLE[seat.key];
    const chosen = seat.client.g.canvas.tokens.controlled.map(t => t.document.name);
    if (isGM && chosen.length > 1) return chosen;
    const lead = chosen[0] ?? (isGM ? null : this.tokens.find(t => t.owner === seat.key)?.name);
    const comes = t => (t.owner && PLAYER[t.owner] === me) || t.follow === "always" || (t.follow !== "never" && (t.owner ? world.follow?.[t.owner] !== false : world.party?.includes(t.name)));
    const can = t => !t.hidden && !t.statuses?.some(s => ["dead", "grappled", "paralyzed", "restrained", "stunned", "unconscious", "petrified"].includes(s));
    return this.tokens.filter(t => t.name === lead || (comes(t) && can(t) && (!only || only.includes(t.name)))).map(t => t.name);
  }

  /* ── who is called, by the new core's rules (dnd5e's primary party too: whoever of it has no player comes along) ── */
  heroOf(key) { return this.tokens.find(t => t.owner === key)?.name ?? null; }
  /** Whom a token follows: as somebody said (`link`), else the hero whose player owns it too: he summoned it (worlds.mjs `pins`), if it has a speed. */
  links = new Map();
  leaderOf({ name, owner, walk, fly }) { const hero = owner && this.heroOf(owner); return this.links.has(name) ? this.links.get(name) : hero === name || (walk === 0 && !fly) ? null : hero; }
  /** A token and those who come along with it: of its own floor (who is called is on the giver's level). */
  withFollowers(name) { return [name, ...this.tokens.filter(t => t.name !== name && !t.up === !this.tokens.find(x => x.name === name).up && this.leaderOf(t) === name && CAN(t)).flatMap(t => this.withFollowers(t.name))]; }
  /** Who moves as these are moved by hand, or sent alone. Outside a fight one of them who leaves his leader behind follows him no more. */
  moves(...names) {
    if (this.fought) return names;
    const all = [...new Set(names.flatMap(n => this.withFollowers(n)))];
    for (const n of names) if (!names.includes(this.leaderOf(this.tokens.find(t => t.name === n)))) this.links.set(n, null);
    return all;
  }
  /** Those of the party whose mode this is: each player's hero, and whoever of it has no player. */
  #party(mode) { return this.tokens.filter(t => (t.owner ? this.heroOf(t.owner) === t.name : this.scenario.world?.party?.includes(t.name)) && !t.up && (this.modes[t.owner] ?? "follow") === mode); }
  /** Whom a GM has selected. */
  chosen(seat) { return PEOPLE[seat.key] ? seat.client.g.canvas.tokens.controlled.map(t => t.document.name) : []; }
  /** The members of an order: the sheep, and whoever gives it. */
  called(seat, { how, token }) {
    const mine = this.heroOf(seat.key), chosen = this.chosen(seat);
    if (how === "here") return this.moves(token ?? mine);
    if (chosen.length > 1 || how === "converge") return this.moves(...chosen);  // the GM's Converge
    const able = names => names.filter(n => CAN(this.tokens.find(t => t.name === n))), party = this.#party("follow");
    if (how === "one") return party.some(t => t.name === token) ? able(this.withFollowers(token)) : [];
    const others = able(party.filter(t => t.owner !== seat.key).flatMap(t => this.withFollowers(t.name)));
    return how === "ahead" || !mine ? others : [...this.withFollowers(mine), ...others];
  }
  /** Who is asked first, `one` alone or everybody who is a cat. */
  cats({ how, token }) { return this.#party("ask").filter(t => t.owner && CAN(t) && (how !== "one" || t.name === token)).map(t => t.name); }
  /** Names of the tokens whoever sits here knows of now: a GM all that are not hidden, whatever his page shows him. */
  sees(client) { return this.core ? client.g.canvas.tokens.placeables.filter(t => t.visible || (client.game.user.isGM && !t.document.hidden)).map(t => t.document.name) : undefined; }

  /** Not at rest: a token on some page, a request still open, a page that has worked hard since the last look (a plan being made). */
  moving() {
    const out = new Set();
    for (const { client } of this.seats.values()) {
      if (!client || client.gone || !client.game?.ready) continue;
      for (const d of client.game.scenes.get(SCENE).tokens) if (d.movement?.state === "pending" || d.movement?.state === "paused") out.add(d.name);
      if (client.canvas && !client.realm.hidden && client.g.canvas.scene?.id === SCENE) for (const t of client.g.canvas.tokens.placeables) if (t.animationContexts.size) out.add(t.document.name);
      const { busyMs = 0, heldUntil = 0 } = client.realm;
      if (busyMs - (client.lookedAt ?? 0) > BUSY || heldUntil - this.now > BUSY) out.add(`${client.name}'s page at work`);
      client.lookedAt = busyMs;
      if (client.api?.status().party?.open?.length) out.add("a party request");
    }
    return [...out];
  }
  /** Until nothing has moved for a while. Resolves to what still does at the longest. */
  async still(since) {
    let sig = "", from = this.now;
    const { longest = LONGEST } = this.scenario;
    while (this.now - since < longest) {
      await this.table.run(LOOK);
      const moving = this.moving(), next = JSON.stringify(await this.table.tokens(SCENE));
      if (moving.length || next !== sig) { sig = next; from = this.now; if (this.now - since > longest - 1000) return moving; }
      else if (this.now - from >= STILL && this.now - since >= AT_LEAST) return [];
    }
    return this.moving();
  }

  async step(step, done) {
    // Somebody who was not there at the beginning may come later.
    if (step.do === "sit" && !this.seats.has(step.who)) this.seats.set(step.who, { key: step.who });
    const seat = this.seats.get(step.who) ?? (() => { throw new Error(`nobody called "${step.who}" sits here`); })();
    if (step.when?.writes) {
      const { writes, n = 1, on = step.who } = step.when, { seen } = this.seats.get(on);
      step.reached = await this.table.until(() => seen.at(-1).moves.filter(m => m.name === writes && !m.stop).length >= n, 15000);
      if (step.at) await this.table.run(step.at);
    } else if (step.when) {
      const { walking, squares = 1, on = step.who } = step.when, from = this.start[walking], { client } = this.seats.get(on), need = squares * this.map.grid;
      const far = () => { const t = client.g.canvas.tokens.placeables.find(x => x.document.name === walking), p = t && drawn(t); return !!p && Math.hypot(p.x - from.cx, p.y - from.cy) >= need && t.animationContexts.size > 0; };
      step.reached = await this.table.until(far, step.when.ms ?? 15000);
      if (step.at) await this.table.run(step.at);
    } else if (step.early !== undefined) await this.table.run(step.early);
    else { await done; await this.table.run(step.at ?? 0); }
    // One person does one thing at a time.
    const turn = (seat.turn ?? Promise.resolve()).then(async () => {
      if (seat.client?.gone && step.do !== "sit") return;
      step.from = Math.round(this.now);
      await ACTS[step.do](seat, step, this);
      step.until = Math.round(this.now);
    });
    seat.turn = turn.catch(() => {});
    return turn;
  }
}

/** Play it: { ok, fails, soft, facts, ... } (judge.mjs). `moduleRoot`: the version of the module to run; `ready`: pages loaded beforehand (ready.mjs), of that version. */
export async function play(scenario, { moduleRoot, fps, ready } = {}) {
  const real = performance.now(), { steps = [], seats = ["a"], bot = true, seed = 1, latency, jitter, cpu, lines, timeOff, others } = scenario;
  const made = worldOf(scenario.map, { ...scenario.world, vision: !!scenario.explored, pins: scenario.engine === "core" });
  const table = await Table.open({ world: made.world, moduleRoot, others, seed, latency, jitter, lines, timeOff, cpu, fps, ready });
  const run = new Run(scenario, table, made), acts = steps.map(s => ({ ...s }));
  try {
    for (const key of [...(bot ? ["bot"] : []), ...seats]) { const seat = { key }; run.seats.set(key, seat); await run.sit(seat); }
    const not = !run.core ? [] : missing([...run.seats.values()].map(s => s.client).find(Boolean), acts);
    if (not.length) throw new Waiting(not);
    if (scenario.meter) table.clock.blocks = [];
    const G = made.map.grid;
    run.start = Object.fromEntries(Object.entries(await table.tokens(SCENE)).map(([id, t]) => { const size = made.tokens.find(x => x.name === t.name).size ?? 1; return [t.name, { ...t, id, size, cx: t.x + (size * G) / 2, cy: t.y + (size * G) / 2 }]; }));
    if (made.map.fight) {
      let on = false;
      ACTS.fight(run.seats.get(bot ? "bot" : seats[0]), {}, run).then(() => { on = true; }, err => { (run.broken = [`no fight: ${err?.stack ?? err}`]); on = true; });
      if (!await table.until(() => on, 10000)) throw new Error("the fight this map begins with did not start");
      await table.run(250);
    }
    run.begun = table.clock.now;
    for (const { client } of run.seats.values()) { client.realm.longestMs = 0; client.realm.startedBusy = client.realm.busyMs ?? 0; }
    let left = acts.length;
    table.clock.at(0, () => {
      let first;
      for (const [i, s] of acts.entries()) {
        const p = run.step(s, first).catch(err => { (run.broken ??= []).push(`step ${i + 1} (${s.who} ${s.do}): ${err?.stack ?? err}`); }).finally(() => { left--; });
        first ??= p;
      }
    });
    await table.until(() => !left, scenario.longest ?? LONGEST);
    if (left) (run.broken ??= []).push(`${left} steps were never done`);
    run.steps = acts;
    run.leftMoving = await run.still(table.clock.now);
    run.end = await table.tokens(SCENE);
    const { walls, tokens } = await table.server.source("Scene", SCENE);
    run.spent = Object.fromEntries(tokens.map(t => [t.name, (t._movementHistory ?? []).reduce((sum, h) => sum + (h.cost ?? 0), 0)]));
    run.walls = walls;
    run.shut = walls.filter(w => w.door && w.ds !== 1).map(w => w._id);
    run.finished = table.clock.now;
    run.realMs = Math.round(performance.now() - real);
    const report = judge(run);
    if (table.clock.blocks) Object.assign(report.facts, work(table.clock, run, report));
    return report;
  } finally { table.close(); }
}

/**
 * The real work of the people's pages from the first order's hand going down until the last token of it set off (where
 * nobody did: two seconds after): what a browser would be busy with between a drop and everybody moving.
 */
function work(clock, run, { orders }) {
  const order = orders[0];
  if (!order) return {};
  const from = Math.min(...run.steps.filter(s => s.from !== undefined).map(s => s.from)), to = order.at + (order.lastSent || 2000) + 100;
  const mine = clock.blocks.filter(b => b.realm && b.realm !== "server" && b.at >= from && b.at <= to);
  return { realWorkMs: Math.round(mine.reduce((s, b) => s + b.ms, 0)), realBlockMs: Math.round(Math.max(0, ...mine.map(b => b.ms))), busyMs: Math.round([...run.seats.values()].reduce((s, x) => s + (x.client.realm.busyMs ?? 0) - x.client.realm.startedBusy, 0)) };
}
