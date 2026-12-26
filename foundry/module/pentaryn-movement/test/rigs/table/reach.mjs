/**
 * Is there a way with room to spare? Asked when the module says there is none, on maps the answer key (key/answer.mjs)
 * cannot read: stations, the vault, walls off the grid. Nothing of the module's code: every wall, shut door and foe is
 * drawn onto small cells as wide as the body needs plus one cell, and what is left is flooded. So a "yes" is sure (the
 * way is wider than it must be), and a "no" says nothing. One-way walls and secret doors count as walls.
 */
const PER = 12;
/** Half the narrowest gap a body fits through, in squares, by its size on the map (the design: Medium 1.5 ft, Large 4; the bigger ones are not in it). */
const ROOM = { 1: 0.15, 2: 0.4 };

/** From a token's middle to within half a square of `to` (pixels), on its side of every wall. `walls`: Foundry's data; `shut`: ids of shut doors; `bodies`: [{ x, y, size }] middles. Null: a size nobody has given a width for. */
export function surelyReaches({ width, height, grid: G, padding = 0 }, { walls, shut, bodies = [], from, to, size = 1 }) {
  if (!ROOM[size]) return null;
  // (Foundry's coordinates begin at the padding round the scene.)
  const [px, py] = [width, height].map(v => Math.ceil((v * padding) / G) * PER), W = Math.ceil((width / G) * PER) + 2 * px, H = Math.ceil((height / G) * PER) + 2 * py, bad = new Uint8Array(W * H), room = (ROOM[size] + Math.SQRT2 / PER) * PER;
  const mark = (x0, y0, x1, y1, r) => {
    const dx = x1 - x0, dy = y1 - y0, long = dx * dx + dy * dy || 1;
    for (let j = Math.max(0, Math.floor(Math.min(y0, y1) - r)); j <= Math.min(H - 1, Math.ceil(Math.max(y0, y1) + r)); j++) for (let i = Math.max(0, Math.floor(Math.min(x0, x1) - r)); i <= Math.min(W - 1, Math.ceil(Math.max(x0, x1) + r)); i++) {
      const x = i + 0.5, y = j + 0.5, t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / long));
      if (Math.hypot(x - x0 - t * dx, y - y0 - t * dy) < r) bad[j * W + i] = 1;
    }
  };
  const c = v => (v / G) * PER;
  const stand = walls.filter(w => w.move !== 0 && (!w.door || shut.includes(w._id))).map(w => w.c.map(c));
  for (const w of stand) mark(...w, room);
  for (const b of bodies) mark(c(b.x), c(b.y), c(b.x), c(b.y), room + (b.size / 2) * Math.SQRT2 * PER);
  for (const [a, b] of [[px, py], [W - px, H - py]]) { mark(a, 0, a, H, room); mark(0, b, W, b, room); }
  const cell = p => Math.floor(c(p.y)) * W + Math.floor(c(p.x)), start = cell(from), seen = new Uint8Array(W * H), list = [start], near = PER / 2;
  // He may stand closer to a wall than that: from the free cells within half a square of his middle.
  if (bad[start]) { list.length = 0; for (let d = 1; d <= near && !list.length; d++) for (let j = -d; j <= d; j++) for (let i = -d; i <= d; i++) { const k = start + j * W + i; if (k >= 0 && k < bad.length && !bad[k]) list.push(k); } }
  for (const k of list) seen[k] = 1;
  const side = (x0, y0, x1, y1, x, y) => (x1 - x0) * (y - y0) - (y1 - y0) * (x - x0), goal = [c(to.x), c(to.y)], beyond = (x, y) => stand.some(w => side(...w, x, y) * side(...w, ...goal) < 0 && side(x, y, ...goal, w[0], w[1]) * side(x, y, ...goal, w[2], w[3]) < 0);
  while (list.length) {
    const k = list.pop(), x = k % W, y = (k - x) / W;
    if (Math.hypot(x + 0.5 - goal[0], y + 0.5 - goal[1]) < near && !beyond(x + 0.5, y + 0.5)) return true;
    for (const [n, ok] of [[k - 1, x > 0], [k + 1, x < W - 1], [k - W, y > 0], [k + W, y < H - 1]]) if (ok && !bad[n] && !seen[n]) { seen[n] = 1; list.push(n); }
  }
  return false;
}
