import { isEnd } from "./bind.mjs";

/**
 * What one page saw: every move it heard of, and every painted frame's token positions with the walls they passed.
 * The judge's facts, taken where a player would see them.
 */
export class Recorder {
  /** { at, name, id, by, stop, from, to, drawn, route: [{ x, y, jump }] }: every token move heard here, its way as centres; `drawn`: where its centre was painted as it came in (null: this page does not draw it, or is hidden). */
  moves = [];
  /**
   * { at, name, wall, door, shutFor, route, snap, undo }: past a wall that blocks that way, drawn (frame to frame) or,
   * `route`, in a move's way. `shutFor`: ms since this page knew it shut (null: always was). `snap`: one frame's leap to
   * where a stop heard late put it, or a tab that drew nothing for a while catching up. `leap`: any other of more than a square. `undo`: on the way back of an undo, which core draws in a straight line.
   */
  crossings = [];
  /** { at, name, from, to }: more than a square in one frame. */
  jumps = [];
  /** name -> [[ms, x, y], ...]: where its centre was drawn, a row for each frame that moved it. */
  tracks = new Map();
  #last = new Map();
  #walls = null;
  /** The shut ones, and their boxes (left, top, right, bottom): most steps are nowhere near most walls. */
  #shut = [];
  #boxes = new Float64Array(0);
  #frameAt = 0;
  #backAt = -Infinity;
  #hidden = false;
  /** name (or "name route") -> [[wall, the side it came from]]: standing exactly on the line of that wall, not through it yet. */
  #on = new Map();
  #put = new Map();
  /** The new core's orders as they came by, { token, id, start, to: where he will rest }, and the ends, { token, walk, at }. */
  goes = [];
  ends = [];

  /**
   * `asks`: what this page sends is held against the walls it knows as it sends it, not as the answer is back (a round trip
   * later, when it may have heard of another), and by Foundry's own wall test too (`hits`: the middle of the legs it finds a wall in).
   */
  constructor(client, sceneId = null, { asks = false } = {}) {
    Object.assign(this, { client, asks });
    const { Hooks, canvas } = client.g, { clock } = client.table;
    this.scene = sceneId ?? canvas?.scene?.id ?? null;
    // (Core adds the squares passed as intermediate points: they are counted, not walked.)
    const wayOf = (doc, move) => { const size = doc.parent.grid.size, mid = p => ({ x: Math.round(p.x + (doc.width * size) / 2), y: Math.round(p.y + (doc.height * size) / 2), jump: p.action === "displace" }); return [move.origin, ...(move.passed?.waypoints ?? []), ...(move.pending?.waypoints ?? [])].filter(p => !p.intermediate).map(mid); };
    const through = (name, route, more) => { this.#on.delete(`${name} route`); for (const [i, p] of route.entries()) if (i && !p.jump) this.#pass(name, route[i - 1], p, true, 0, more); };
    const sent = new Map();
    if (asks && canvas) Hooks.on("preMoveToken", (doc, move, options) => {
      if (this.scene && doc.parent?.id !== this.scene) return;
      const route = wayOf(doc, move);
      if (doc.object?.checkCollision) sent.set(move.id, this.#foundry(doc, route));
      through(doc.name, route, { by: client.g.game.user.name, undo: move.method === "undo" && !isEnd(options) && !options["pentaryn-movement"]?.step });
    });
    // (Core sends the later parts of a way cut by a region itself: they name their walk by the chain alone.)
    const walks = new Map();
    Hooks.on("moveToken", (doc, move, options, user) => {
      if (this.scene && doc.parent?.id !== this.scene) return;
      const m = { at: Math.round(clock.now), name: doc.name, id: doc.id, by: user?.name, stop: isEnd(options), from: point(move.origin), to: point(move.destination), drawn: this.client.realm.hidden ? null : this.#last.get(doc.id) ?? null,
        route: wayOf(doc, move) };
      m.step = !!options["pentaryn-movement"]?.step;
      if (move.method === "undo" && !m.stop && !m.step) m.undo = true;
      m.walk = options["pentaryn-movement"]?.walk ?? walks.get(move.chain?.at(-1));
      walks.set(move.id, m.walk);
      if (m.stop || m.undo || m.route.some(p => p.jump)) this.#put.set(m.name, { at: clock.now, undo: !!m.undo });
      else this.#put.delete(m.name);
      this.moves.push(m);
      if (sent.has(move.id)) m.hits = sent.get(move.id); else through(m.name, m.route);
    });
    // The new core puts him where a stop heard late left him as it hears of it, not only when the write is there.
    client.game.socket.on("module.pentaryn-movement", msg => { if (msg.kind === "go") for (const { token, way } of msg.heroes) this.goes.push({ token, id: msg.id, start: msg.start, to: way.at(-1) }); if (msg.kind === "end") for (const { token, walk } of msg.heroes) { this.ends.push({ token, walk, at: clock.now }); this.#put.set(client.game.scenes.get(this.scene)?.tokens.get(token)?.name, { at: clock.now, undo: false }); } });
    for (const h of ["createWall", "updateWall", "deleteWall"]) Hooks.on(h, () => this.#look());
    this.#look();
    if (!canvas?.ready) return;
    canvas.app.renderer.on("postrender", () => this.#frame());
    client.g.document.addEventListener("visibilitychange", () => { this.#hidden = true; });
  }

  #foundry(doc, route) {
    const { client } = this;
    return route.slice(1).flatMap((b, i) => { const a = route[i]; return !b.jump && doc.object.checkCollision(client.data({ x: b.x, y: b.y }), { origin: client.data({ x: a.x, y: a.y }), type: "move", mode: "any" }) ? [{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }] : []; });
  }

  /** The walls as this page knows them, each with when it became shut. */
  #look() {
    const was = this.#walls, { now } = this.client.table.clock;
    this.#walls = new Map((this.client.game.scenes.get(this.scene)?.walls ?? []).map(w => {
      const shut = !!w.move && !(w.door && w.ds === 1), old = was?.get(w.id);
      const { bottom = -Infinity, top = Infinity } = this.client.game.modules.get("wall-height")?.active ? w.flags?.["wall-height"] ?? {} : {};
      return [w.id, { id: w.id, c: w.c, dir: w.dir, bottom: bottom ?? -Infinity, top: top ?? Infinity, door: !!w.door, shut, since: !shut || !was ? null : old?.shut ? old.since : now }];
    }));
    this.#shut = [...this.#walls.values()].filter(w => w.shut);
    this.#boxes = new Float64Array(this.#shut.flatMap(({ c: [x0, y0, x1, y1] }) => [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]));
  }

  /** The shut walls the step a -> b goes through; a step that ends on a wall's very line is through it once a later one leaves on the other side. */
  #passed(key, a, b) {
    const out = [], on = [], boxes = this.#boxes, left = Math.min(a.x, b.x), right = Math.max(a.x, b.x), top = Math.min(a.y, b.y), bottom = Math.max(a.y, b.y);
    for (const [w, side] of this.#on.get(key) ?? []) {
      const now = sideOf(w, b), known = this.#walls.get(w.id);
      if (!now) on.push([w, side]);
      else if (now !== side && known?.shut && !lets(w, side)) out.push(known);
    }
    for (let i = 0, k = 0; k < boxes.length; i++, k += 4) if (right >= boxes[k] && left <= boxes[k + 2] && bottom >= boxes[k + 1] && top <= boxes[k + 3]) {
      const w = this.#shut[i];
      if (blocks(w, a, b)) out.push(w);
      else if (!sideOf(w, b) && sideOf(w, a) && b.x >= boxes[k] - ON && b.x <= boxes[k + 2] + ON && b.y >= boxes[k + 1] - ON && b.y <= boxes[k + 3] + ON) on.push([w, sideOf(w, a)]);
    }
    on.length ? this.#on.set(key, on) : this.#on.delete(key);
    return out;
  }

  /** `froze`: the page drew nothing for so long (ms) and this is a leg of the way walked meanwhile. */
  #pass(name, a, b, route, froze = 0, more = {}) {
    const { elevation = 0 } = this.client.game.scenes.get(this.scene).tokens.getName(name) ?? {}, passed = this.#passed(route ? `${name} route` : name, a, b).filter(w => elevation >= w.bottom && elevation <= w.top);
    if (!passed.length) return;
    const now = this.client.table.clock.now - froze, put = this.#put.get(name), far = Math.hypot(b.x - a.x, b.y - a.y) / this.client.game.scenes.get(this.scene).grid.size;
    const how = route ? { route, ...more } : froze ? {} : put?.undo ? { undo: true } : far > 0.25 && now - Math.max(put?.at ?? -Infinity, this.#backAt) < 100 ? { snap: true } : far > 1 ? { leap: true } : {};
    const walked = route || froze ? null : this.#walked(name, a, b, this.client.game.scenes.get(this.scene).grid.size);
    for (const w of passed) if (route || !this.#graze(w, a, b, passed) && !(walked?.length > 2 && walked.every((p, i) => away(p, ...ends(w)) > ON && !(i && blocks(w, walked[i - 1], p))))) this.crossings.push({ at: Math.round(now), name, wall: w.id, door: w.door, shutFor: w.since === null ? null : Math.max(0, Math.round(now - w.since)), ...how });
  }

  /**
   * Round the end of a wall the straight line between two frames cuts the corner the token did not: right at an end that
   * no other wall goes on from, or round whose corner it went past them all. (And wherever the way he was drawn along between the two, `walked`, goes round it.)
   */
  #graze(w, a, b, passed) {
    const [x0, y0, x1, y1] = w.c, dx = x1 - x0, dy = y1 - y0, k = ((a.x - x0) * dy - (a.y - y0) * dx) / ((a.x - b.x) * dy - (a.y - b.y) * dx);
    const at = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, near = Math.max(0.05 * this.client.g.canvas.grid.size, Math.hypot(b.x - a.x, b.y - a.y) / 4);
    return [[x0, y0], [x1, y1]].some(([x, y]) => Math.hypot(at.x - x, at.y - y) < near
      && [...this.#walls.values()].every(o => !o.shut || passed.includes(o) || !((o.c[0] === x && o.c[1] === y) || (o.c[2] === x && o.c[3] === y))));
  }

  #frame() {
    const { canvas } = this.client.g, { now } = this.client.table.clock, size = canvas.grid.size;
    if (this.scene && canvas.scene?.id !== this.scene) { this.#last.clear(); return; }
    const gap = now - this.#frameAt;
    if (gap > 100) this.#backAt = now;
    if (this.#hidden) { this.#last.clear(); this.#on.clear(); }   // what a hidden tab did not draw is no drawn step
    this.#hidden = false;
    this.#frameAt = now;
    for (const t of canvas.tokens.placeables) {
      const c = drawn(t), was = this.#last.get(t.id), { name } = t.document;
      if (was && was.x === c.x && was.y === c.y) continue;
      this.#last.set(t.id, c);
      (this.tracks.get(name) ?? this.tracks.set(name, []).get(name)).push([Math.round(now), Math.round(c.x), Math.round(c.y)]);
      if (!was) continue;
      if (Math.hypot(c.x - was.x, c.y - was.y) > size) this.jumps.push({ at: Math.round(now), name, from: point(was), to: point(c) });
      const way = gap > 100 ? this.#walked(name, was, c, size) : null;
      if (way) for (let i = 1; i < way.length; i++) this.#pass(name, way[i - 1], way[i], false, gap);
      else this.#pass(name, was, c, false);
    }
  }

  /** The way a token went on its route while the page stood still, from where it was drawn last to where it is drawn now: its points, or null when that is not on one route. */
  #walked(name, was, c, size) {
    const route = this.moves.findLast(m => m.name === name)?.route ?? [], legs = route.slice(1).map((b, i) => [route[i], b]);
    if (!legs.length || route.some(p => p.jump)) return null;
    const on = (p, from) => { const far = legs.map(([a, b], i) => (i < from ? Infinity : away(p, a, b))), least = Math.min(...far); return least < 0.05 * size ? far.findIndex(d => d < least + 0.01) : -1; }, i = on(was, 0), k = i < 0 ? -1 : on(c, i);
    return k < 0 ? null : [was, ...route.slice(i + 1, k + 1), c];
  }

  movesOf(name) { return this.moves.filter(m => m.name === name); }
}

/** A token's centre where it is painted: its place on the canvas (its document may be ahead of it, or at its end). */
export const drawn = t => ({ x: t.position.x + t.w / 2, y: t.position.y + t.h / 2 });

/** How far p is from the segment a - b. */
export const away = (p, a, b) => { const x = b.x - a.x, y = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1))); return Math.hypot(p.x - a.x - t * x, p.y - a.y - t * y); };
const point = p => ({ x: Math.round(p.x), y: Math.round(p.y) });
/** Which side of u -> v is p on: core's Edge#orientPoint (1 left, 2 right as WALL_DIRECTIONS). */
// (A way along a wall's very line is a float's hair to either side: within a hundredth of a pixel is on it.)
const ON = 0.01;
const orient = (u, v, p) => { const c = (u.y - p.y) * (v.x - p.x) - (u.x - p.x) * (v.y - p.y); return Math.abs(c) <= ON * Math.hypot(v.x - u.x, v.y - u.y) ? 0 : Math.sign(c); };
/** Which side of the wall p is on (0: on its line), and whether the wall lets out what is on that side. */
const sideOf = ({ c: [x0, y0, x1, y1] }, p) => orient({ x: x0, y: y0 }, { x: x1, y: y1 }, p);
const ends = ({ c: [x0, y0, x1, y1] }) => [{ x: x0, y: y0 }, { x: x1, y: y1 }];
const lets = ({ dir }, side) => !!dir && (side < 0 ? 1 : 2) === dir;
/** Does the step a -> b go through this wall, against the way it blocks (a one-way wall lets its own side out)? */
export function blocks({ c: [x0, y0, x1, y1], dir }, a, b) {
  if (Math.max(a.x, b.x) < Math.min(x0, x1) || Math.min(a.x, b.x) > Math.max(x0, x1) || Math.max(a.y, b.y) < Math.min(y0, y1) || Math.min(a.y, b.y) > Math.max(y0, y1)) return false;
  const u = { x: x0, y: y0 }, v = { x: x1, y: y1 }, side = orient(u, v, a);
  if (side * orient(u, v, b) >= 0 || orient(a, b, u) * orient(a, b, v) >= 0) return false;
  return !dir || (side < 0 ? 1 : 2) !== dir;
}
