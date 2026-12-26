/**
 * A map of the answer key: squares of floor, rock and difficult ground, and on each line between two squares nothing, a
 * wall, a door or a one-way wall. It reads and writes as a picture (`art`), so a failing map is data a person can read
 * and a shrinker can cut, and it becomes Foundry walls and regions for the table.
 *
 *   +-+-+-+      art has 2H+1 rows of 2W+1 characters; square (r, c) is at art[2r+1][2c+1]
 *   |. . .|      squares   . floor   # rock   ~ difficult ground
 *   + +-+ +      lines     | - wall   + door shut   / door open   L door locked
 *   |. #+~|                > v  one way: passable only east or south;   < ^  only west or north
 *   +-+-+-+      (the corners and the outer ring say nothing: the map's edge is always a wall)
 */
export const OPEN = 0;
export const WALL = 1;
export const SHUT = 2;
export const AJAR = 3;
export const LOCKED = 4;
export const FORE = 5;
export const BACK = 6;

export class Grid {
  /** `rock`, `rough`, `east` (the line right of a square) and `south` (the line under it): one byte a square. */
  constructor(H, W) {
    Object.assign(this, { H, W, rock: new Uint8Array(H * W), rough: new Uint8Array(H * W), east: new Uint8Array(H * W), south: new Uint8Array(H * W) });
  }
  i(r, c) { return r * this.W + c; }
  inside(r, c) { return r >= 0 && c >= 0 && r < this.H && c < this.W; }
  floor(r, c) { return this.inside(r, c) && !this.rock[r * this.W + c]; }
  /** The line between a square and its neighbour (dr, dc: one of them 0): its code. */
  line(r, c, dr, dc) { return dc ? this.east[this.i(r, Math.min(c, c + dc))] : this.south[this.i(Math.min(r, r + dr), c)]; }
  setLine(r, c, dr, dc, code) { if (dc) this.east[this.i(r, Math.min(c, c + dc))] = code; else this.south[this.i(Math.min(r, r + dr), c)] = code; }
  fill(r0, c0, r1, c1, rock = 1) { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (this.inside(r, c)) this.rock[this.i(r, c)] = rock; return this; }
  squares() { const out = []; for (let r = 0; r < this.H; r++) for (let c = 0; c < this.W; c++) if (!this.rock[this.i(r, c)]) out.push([r, c]); return out; }

  art() {
    const { H, W } = this, rows = Array.from({ length: 2 * H + 1 }, () => Array(2 * W + 1).fill(" "));
    const across = [" ", "|", "+", "/", "L", ">", "<"], down = [" ", "-", "+", "/", "L", "v", "^"];
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const i = this.i(r, c);
      rows[2 * r + 1][2 * c + 1] = this.rock[i] ? "#" : this.rough[i] ? "~" : ".";
      if (c < W - 1) rows[2 * r + 1][2 * c + 2] = across[this.east[i]];
      if (r < H - 1) rows[2 * r + 2][2 * c + 1] = down[this.south[i]];
    }
    return rows.map(r => r.join(""));
  }

  static parse(art) {
    const H = (art.length - 1) / 2, W = (art[0].length - 1) / 2, g = new Grid(H, W);
    const code = { " ": OPEN, "|": WALL, "-": WALL, "+": SHUT, "/": AJAR, L: LOCKED, ">": FORE, v: FORE, "<": BACK, "^": BACK };
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const i = g.i(r, c), ch = art[2 * r + 1][2 * c + 1];
      g.rock[i] = ch === "#" ? 1 : 0; g.rough[i] = ch === "~" ? 1 : 0;
      if (c < W - 1) g.east[i] = code[art[2 * r + 1][2 * c + 2]] ?? OPEN;
      if (r < H - 1) g.south[i] = code[art[2 * r + 2][2 * c + 1]] ?? OPEN;
    }
    return g;
  }

  /** Doors in reading order, each { name: "door1", r, c, dr, dc, code }. */
  doors() {
    const out = [];
    for (let r = 0; r < this.H; r++) for (let c = 0; c < this.W; c++) for (const [dr, dc] of [[0, 1], [1, 0]]) {
      if (!this.inside(r + dr, c + dc)) continue;
      const code = this.line(r, c, dr, dc);
      if (code === SHUT || code === AJAR || code === LOCKED) out.push({ name: `door${out.length + 1}`, r, c, dr, dc, code });
    }
    return out;
  }

  /**
   * The table's map (maps.mjs): walls round the rock and on the lines, one segment a door, whole runs as one wall, and
   * the difficult ground as regions. Core's one-way: `dir` says which side of the drawn line it blocks from.
   */
  table(G = 100) {
    const { H, W } = this, walls = [], doors = {}, named = new Map(this.doors().map((d, n) => [`${d.r},${d.c},${d.dr}`, [d.name, `door${String(n + 1).padStart(12, "0")}`]]));
    const wall = (c, more = {}) => walls.push({ c: c.map(v => v * G), move: 20, sight: 20, ...more });
    for (const c of [[0, 0, W, 0], [0, H, W, H], [0, 0, 0, H], [W, 0, W, H]]) wall(c);
    const kind = (r, c, dr, dc) => {
      const a = this.rock[this.i(r, c)], b = this.rock[this.i(r + dr, c + dc)];
      if (a || b) return a && b ? OPEN : WALL;
      return this.line(r, c, dr, dc);
    };
    // `along`: the squares a line runs beside; `at(k, s)`: the square before line k at s; `seg`: its ends.
    const runs = (lines, along, at, [dr, dc], seg, dirs) => {
      for (let k = 0; k < lines; k++) {
        let from = 0, code = OPEN;
        for (let s = 0; s <= along; s++) {
          const now = s < along ? kind(...at(k, s), dr, dc) : OPEN;
          if (now === code && (code === WALL || code === FORE || code === BACK)) continue;
          if (code === WALL) wall(seg(k, from, s));
          else if (code === FORE || code === BACK) wall(seg(k, from, s), { dir: dirs[code] });
          code = now; from = s;
          if (now === SHUT || now === AJAR || now === LOCKED) {
            const [name, _id] = named.get(`${at(k, s).join(",")},${dr}`);
            wall(seg(k, s, s + 1), { _id, door: 1, ds: now === AJAR ? 1 : now === LOCKED ? 2 : 0 });
            doors[name] = _id;
          }
        }
      }
    };
    runs(W - 1, H, (c, r) => [r, c], [0, 1], (c, a, b) => [c + 1, a, c + 1, b], { [FORE]: 1, [BACK]: 2 });
    runs(H - 1, W, (r, c) => [r, c], [1, 0], (r, a, b) => [a, r + 1, b, r + 1], { [FORE]: 2, [BACK]: 1 });
    const regions = [];
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      if (!this.rough[this.i(r, c)] || (c && this.rough[this.i(r, c - 1)])) continue;
      let w = 1;
      while (c + w < W && this.rough[this.i(r, c + w)]) w++;
      regions.push({ name: `rough${regions.length + 1}`, at: [r, c, 1, w], terrain: 2 });
    }
    return { name: `key ${H}x${W}`, grid: G, width: W * G, height: H * G, padding: 0, walls, doors, regions, points: {}, tokens: [], rock: p => !this.floor(Math.floor(p.y / G), Math.floor(p.x / G)) };
  }
}
