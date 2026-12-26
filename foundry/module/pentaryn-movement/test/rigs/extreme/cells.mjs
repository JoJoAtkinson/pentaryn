/**
 * Mazes carved from cells: any cells (squares of a lattice, pieces of a ring, whatever a warp makes of them), any lines
 * between them. A maze is a tree over the cells, so from one cell to another there is exactly one way and it is known
 * before anything is searched: `way`. In squares.
 */
export class Cells {
  centre = [];      // cell -> [x, y]
  sides = [];       // { a, b, line, open }: the line between two cells; b is -1 at the outside
  of = [];          // cell -> its sides' numbers

  cell(at) { this.centre.push(at); this.of.push([]); return this.centre.length - 1; }
  side(a, b, line, open = false) {
    const n = this.sides.push({ a, b, line, open }) - 1;
    this.of[a].push(n); if (b >= 0) this.of[b].push(n);
    return n;
  }
  over(n, a) { const s = this.sides[n]; return s.a === a ? s.b : s.a; }

  /**
   * Carve from the `roots` at once, each its own tree, in turn a step each: always on from the newest cell (long halls,
   * long dead ends), now and then (`turn`) from an older one. `may(cell)`: which cells to carve. Gives { root, up, deep }.
   */
  carve(rand, roots, { may = () => true, turn = 0, into = null } = {}) {
    const n = this.centre.length, t = into ?? { root: new Int32Array(n).fill(-1), up: new Int32Array(n).fill(-1), deep: new Int32Array(n) };
    const stacks = roots.map(r => { t.root[r] = r; return [r]; });
    for (let left = stacks.length, k = 0; left; k = (k + 1) % stacks.length) {
      const stack = stacks[k];
      for (let tries = 0; stack.length; tries++) {
        const at = turn && rand() < turn ? rand.under(stack.length) : stack.length - 1, a = stack[at];
        const free = this.of[a].filter(s => { const b = this.over(s, a); return b >= 0 && t.root[b] < 0 && may(b); });
        if (!free.length) { stack.splice(at, 1); if (!stack.length) left--; continue; }
        const s = rand.pick(free), b = this.over(s, a);
        this.sides[s].open = true; t.root[b] = t.root[a]; t.up[b] = s; t.deep[b] = t.deep[a] + 1; stack.push(b);
        break;
      }
    }
    return t;
  }

  /** The sides crossed from cell a to cell b through what is open, the fewest; null where nothing leads. `not`: a side taken as shut. */
  path(a, b, not = -1) {
    const from = new Int32Array(this.centre.length).fill(-2), queue = [a];
    from[a] = -1;
    for (let i = 0; i < queue.length && from[b] === -2; i++) for (const s of this.of[queue[i]]) {
      const c = this.sides[s].open && s !== not ? this.over(s, queue[i]) : -1;
      if (c >= 0 && from[c] === -2) { from[c] = s; queue.push(c); }
    }
    if (from[b] === -2) return null;
    const out = [];
    for (let c = b; c !== a; c = this.over(from[c], c)) out.push(from[c]);
    return out.reverse();
  }

  /** Those of `sides` nobody can go without: with it shut nothing leads from the start to the end. One walk over all cells. */
  bridges() {
    const n = this.centre.length, seen = new Int32Array(n), low = new Int32Array(n), out = new Set(), next = new Int32Array(n), up = new Int32Array(n).fill(-1);
    let now = 0;
    for (let r = 0; r < n; r++) {
      if (seen[r]) continue;
      const stack = [r]; seen[r] = low[r] = ++now;
      while (stack.length) {
        const a = stack.at(-1);
        if (next[a] < this.of[a].length) {
          const s = this.of[a][next[a]++], b = this.sides[s].open && s !== up[a] ? this.over(s, a) : -1;
          if (b < 0) continue;
          if (seen[b]) low[a] = Math.min(low[a], seen[b]); else { up[b] = s; seen[b] = low[b] = ++now; stack.push(b); }
        } else {
          stack.pop();
          if (!stack.length) continue;
          const p = stack.at(-1); low[p] = Math.min(low[p], low[a]);
          if (low[a] > seen[p]) out.add(up[a]);
        }
      }
    }
    return out;
  }

  /** The middle line of a way: cell, middle of the opening, next cell ... */
  way(a, sides) {
    const out = [this.centre[a]];
    for (const s of sides) { a = this.over(s, a); out.push(middle(this.sides[s].line), this.centre[a]); }
    return out;
  }
  draw(drawing) { for (const s of this.sides) if (!s.open) drawing.line(s.line); }
}

/** The point halfway along a line. */
export function middle(line) {
  const n = line.length;
  if (n % 2) return line[(n - 1) / 2];
  const [a, b] = [line[n / 2 - 1], line[n / 2]];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

/** A random tree over a rows x cols lattice, grown from anywhere on its edge (bushy, many short arms): set of "a-b" with a < b. */
export function bush(rand, rows, cols, may = () => true) {
  const start = [...Array(rows * cols).keys()].filter(may), inside = new Set([rand.pick(start)]), rim = [], links = new Set();
  const near = a => {
    const r = Math.floor(a / cols), c = a % cols;
    return [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].filter(([i, j]) => i >= 0 && j >= 0 && i < rows && j < cols).map(([i, j]) => i * cols + j).filter(may);
  };
  const grow = a => { for (const b of near(a)) if (!inside.has(b)) rim.push([a, b]); };
  grow([...inside][0]);
  while (rim.length) {
    const [a, b] = rim.splice(rand.under(rim.length), 1)[0];
    if (inside.has(b)) continue;
    inside.add(b); links.add(a < b ? `${a}-${b}` : `${b}-${a}`); grow(b);
  }
  return links;
}

/**
 * The tour: walk round a tree with one hand on it, and you pass every quarter of every place once and come back. For a
 * tree over rows x cols places that is a ring through all 2 rows x 2 cols blocks. Gives the blocks [row, col] in order.
 */
export function tour(links, rows, cols, may = () => true) {
  const has = (a, b) => links.has(a < b ? `${a}-${b}` : `${b}-${a}`), W = 2 * cols, id = (r, c) => r * W + c;
  const joined = (r, c, dr, dc) => {
    const a = (r >> 1) * cols + (c >> 1), r2 = r + dr, c2 = c + dc, b = (r2 >> 1) * cols + (c2 >> 1);
    if (r2 < 0 || c2 < 0 || r2 >= 2 * rows || c2 >= W || !may(a) || !may(b)) return false;
    if (a !== b) return has(a, b);
    // Inside one place: a link going out between the two blocks keeps them apart.
    const out = dc ? (r & 1 ? a + cols : a - cols) : (c & 1 ? a + 1 : a - 1);
    const real = dc ? (r & 1 ? (r >> 1) < rows - 1 : (r >> 1) > 0) : (c & 1 ? (c >> 1) < cols - 1 : (c >> 1) > 0);
    return !(real && has(a, out));
  };
  const first = [...Array(rows * cols).keys()].find(may), start = [2 * Math.floor(first / cols), 2 * (first % cols)], out = [start], seen = new Set([id(...start)]);
  for (let [r, c] = start;;) {
    const go = [[0, 1], [1, 0], [0, -1], [-1, 0]].find(([dr, dc]) => joined(r, c, dr, dc) && !seen.has(id(r + dr, c + dc)));
    if (!go) return out;
    r += go[0]; c += go[1]; seen.add(id(r, c)); out.push([r, c]);
  }
}
