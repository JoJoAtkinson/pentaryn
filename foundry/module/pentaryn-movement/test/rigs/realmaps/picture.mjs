/**
 * Pictures of a map's walls with ways on it, as PNG, by hand: no library is needed. They show other people's maps, so
 * they are written outside the repo (.tmp/pentaryn-movement/realmaps/, git-ignored) and nowhere else.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

export const OUT = fileURLToPath(new URL("../../../../../../.tmp/pentaryn-movement/realmaps", import.meta.url));

const crcs = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, "latin1"); data.copy(b, 8); let c = 0xffffffff; for (const x of b.subarray(4, 8 + data.length)) c = crcs[(c ^ x) & 255] ^ (c >>> 8); b.writeUInt32BE((c ^ 0xffffffff) >>> 0, 8 + data.length); return b; };
/** Five rows of three, for 0-9, A-Z and a few signs. */
const FONT = Object.fromEntries([["0", "75557"], ["1", "26227"], ["2", "71747"], ["3", "71717"], ["4", "55711"], ["5", "74717"], ["6", "74757"], ["7", "71122"], ["8", "75757"], ["9", "75717"], ["A", "25755"], ["B", "65656"], ["C", "34443"], ["D", "65556"], ["E", "74647"], ["F", "74644"], ["G", "34553"], ["H", "55755"], ["I", "72227"], ["J", "11152"], ["K", "55655"], ["L", "44447"], ["M", "57755"], ["N", "65555"], ["O", "25552"], ["P", "65644"], ["Q", "25563"], ["R", "65655"], ["S", "34216"], ["T", "72222"], ["U", "55557"], ["V", "55552"], ["W", "55775"], ["X", "55255"], ["Y", "55222"], ["Z", "71247"], [".", "00002"], [":", "02020"], ["-", "00700"], ["/", "11244"], ["'", "22000"], [",", "00024"], ["+", "02720"]]);

export class Sheet {
  constructor(w, h, paper = [250, 249, 245]) { this.w = Math.ceil(w); this.h = Math.ceil(h); this.px = Buffer.alloc(this.w * this.h * 3); for (let i = 0; i < this.w * this.h; i++) this.px.set(paper, i * 3); }
  dot(x, y, r, col) { for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) if (i >= 0 && j >= 0 && i < this.w && j < this.h && (i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2 <= r * r + 0.3) this.px.set(col, (j * this.w + i) * 3); }
  line([ax, ay, bx, by], wide, col) { const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 2)); for (let i = 0; i <= n; i++) this.dot(ax + (bx - ax) * i / n, ay + (by - ay) * i / n, wide / 2, col); }
  text(x, y, s, size, col) { for (const ch of s.toUpperCase()) { [...(FONT[ch] ?? "00000")].forEach((row, j) => { for (let i = 0; i < 3; i++) if (row & (4 >> i)) for (let v = 0; v < size; v++) for (let u = 0; u < size; u++) { const X = x + i * size + u, Y = y + j * size + v; if (X < this.w && Y < this.h) this.px.set(col, (Math.floor(Y) * this.w + Math.floor(X)) * 3); } }); x += 4 * size; } }
  paste(o, x, y) { for (let j = 0; j < o.h && y + j < this.h; j++) o.px.copy(this.px, ((y + j) * this.w + x) * 3, j * o.w * 3, (j * o.w + Math.min(o.w, this.w - x)) * 3); }
  write(path) { const raw = Buffer.alloc((this.w * 3 + 1) * this.h); for (let j = 0; j < this.h; j++) this.px.copy(raw, j * (this.w * 3 + 1) + 1, j * this.w * 3, (j + 1) * this.w * 3);
    const head = Buffer.alloc(13); head.writeUInt32BE(this.w, 0); head.writeUInt32BE(this.h, 4); head.set([8, 2, 0, 0, 0], 8);
    writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))])); }
}

export const INK = { wall: [40, 40, 46], door: [214, 120, 20], shut: [200, 30, 40], secret: [150, 60, 190], oneWay: [30, 130, 200], grid: [232, 230, 222], ways: [[20, 140, 90], [30, 90, 210], [210, 60, 140], [120, 100, 20], [0, 150, 170], [150, 80, 40]], gap: [255, 0, 0] };
/** The walls of a plan; `ways`: point lists in squares; `marks`: [{ at, text }]; `gaps`: segments; `shut`: ids of doors that are shut. */
export function draw(plan, { ways = [], marks = [], gaps = [], shut = null, scale = 24, title = "" } = {}) {
  const top = title ? 22 : 0, s = new Sheet(plan.W * scale, plan.H * scale + top), at = ([x, y]) => [x * scale, y * scale + top], seg = c => [...at([c[0], c[1]]), ...at([c[2], c[3]])];
  if (scale >= 12) { for (let x = 0; x <= plan.W; x++) s.line(seg([x, 0, x, plan.H]), 1, INK.grid); for (let y = 0; y <= plan.H; y++) s.line(seg([0, y, plan.W, y]), 1, INK.grid); }
  ways.forEach((w, n) => { for (let i = 1; i < w.length; i++) s.line(seg([...w[i - 1], ...w[i]]), Math.max(2, scale / 8), INK.ways[n % 6]); if (w.length) { s.dot(...at(w[0]), scale / 3, INK.ways[n % 6]); s.dot(...at(w.at(-1)), scale / 5, INK.ways[n % 6]); } });
  for (const l of plan.lines) s.line(seg(l.c), Math.max(1.4, scale / 11), l.door === 2 ? INK.secret : l.door ? (shut ? shut.has(l.id) : l.ds !== 1) ? INK.shut : INK.door : l.dir ? INK.oneWay : INK.wall);
  for (const g of gaps) { const [x, y] = at([(g[0] + g[2]) / 2, (g[1] + g[3]) / 2]); for (let a = 0; a < 40; a++) s.dot(x + Math.cos(a / 6.4) * scale / 2, y + Math.sin(a / 6.4) * scale / 2, 1, INK.gap); }
  for (const m of marks) s.text(at(m.at)[0] + 3, at(m.at)[1] - 5, m.text, 2, [0, 0, 0]);
  if (title) s.text(4, 5, title, 2, [0, 0, 0]);
  return s;
}
/** Small pictures side by side. */
export function contact(sheets, across = 5) {
  const w = Math.max(...sheets.map(s => s.w)) + 10, rows = [];
  for (let i = 0; i < sheets.length; i += across) rows.push(sheets.slice(i, i + across));
  const out = new Sheet(w * across, rows.reduce((h, r) => h + Math.max(...r.map(s => s.h)) + 10, 0), [205, 203, 198]);
  let y = 5; for (const r of rows) { r.forEach((s, i) => out.paste(s, i * w + 5, y)); y += Math.max(...r.map(x => x.h)) + 10; }
  return out;
}
