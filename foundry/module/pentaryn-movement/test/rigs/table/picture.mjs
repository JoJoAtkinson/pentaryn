/**
 * A run in text: the map's squares with walls between them, and the ways the tokens were drawn on.
 *   |  -  a wall between two squares (the straight line between their centres is blocked)     +  a shut door   '  an open one
 *   1-9 a-z   a token where it rests at the end       .  a square one was drawn on       :  more than one       o  a start left behind
 */
import { blocks } from "./record.mjs";

const SIGNS = "123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function picture(report, { margin = 2 } = {}) {
  const { map, tracks, start, end } = report, G = map.grid, cell = (x, y) => [Math.floor(y / G), Math.floor(x / G)], key = (i, j) => `${i},${j}`;
  const going = Object.keys(start).filter(n => tracks[n]?.length > 1 || start[n].x !== end[n].x || start[n].y !== end[n].y);
  const marks = new Map(), passed = new Map(), box = { i0: Infinity, i1: -Infinity, j0: Infinity, j1: -Infinity };
  const see = ([i, j]) => { box.i0 = Math.min(box.i0, i); box.i1 = Math.max(box.i1, i); box.j0 = Math.min(box.j0, j); box.j1 = Math.max(box.j1, j); return key(i, j); };
  for (const n of going) {
    for (const k of new Set((tracks[n] ?? []).map(([, x, y]) => see(cell(x, y))))) passed.set(k, (passed.get(k) ?? 0) + 1);
    marks.set(see(cell(start[n].cx, start[n].cy)), "o");
  }
  const legend = [];
  Object.keys(start).forEach((n, k) => {
    const { size } = start[n], c = cell(end[n].x + (size * G) / 2, end[n].y + (size * G) / 2), sign = SIGNS[k % SIGNS.length];
    if (going.includes(n)) { see(c); legend.push(`${sign} ${n}`); }
    marks.set(key(...c), sign);
  });
  if (!going.length) for (const t of Object.values(start)) see(cell(t.cx, t.cy));
  const i0 = Math.max(0, box.i0 - margin), j0 = Math.max(0, box.j0 - margin), i1 = box.i1 + margin, j1 = box.j1 + margin;
  const walls = map.walls.filter(w => w.move !== 0), mid = (i, j) => ({ x: (j + 0.5) * G, y: (i + 0.5) * G });
  const edge = (a, b, line) => { const w = walls.filter(w => blocks(w, a, b) || blocks(w, b, a)); return !w.length ? " " : w.some(x => !x.door) ? line : w.some(x => x.ds !== 1) ? "+" : "'"; };
  const rows = [`     ${Array.from({ length: j1 - j0 + 1 }, (_, k) => String((j0 + k) % 100).padStart(2)).join("")}`];
  for (let i = i0; i <= i1; i++) {
    let row = `${String(i).padStart(4)} `, under = "     ";
    for (let j = j0; j <= j1; j++) {
      row += edge(mid(i, j - 1), mid(i, j), "|") + (marks.get(key(i, j)) ?? (passed.has(key(i, j)) ? (passed.get(key(i, j)) > 1 ? ":" : ".") : " "));
      under += ` ${edge(mid(i, j), mid(i + 1, j), "-")}`;
    }
    rows.push(row.trimEnd(), ...(under.trim() ? [under.trimEnd()] : []));
  }
  return `${rows.join("\n")}\n     ${legend.join(", ")}`;
}

/** The whole story of a run for a person to read: what failed, what everybody was told, the picture. */
export function story(report) {
  const { facts: f } = report, out = [report.ok ? "OK" : "FAILED"];
  for (const x of report.fails) out.push(`  ${x.rule}: ${x.text}`);
  for (const x of report.soft) out.push(`  (soft) ${x.rule}: ${x.text}`);
  for (const o of report.orders) out.push(`  ${o.who}'s ${o.kind} at ${o.at} ms for ${o.members.length}: first move after ${Number.isFinite(o.firstMove) ? `${o.firstMove} ms` : "never"}, last sent after ${o.lastSent} ms${o.cut ? ", cut into" : ""}`);
  for (const [who, list] of Object.entries(report.toasts)) if (list.length) out.push(`  ${who} was told: ${list.join(" | ")}`);
  out.push(`  ${f.tableMs} ms of table time in ${f.realMs} ms; ${f.moves} moves, ${f.messages} messages; plan ${f.planBusyMs ?? "-"} ms busy, longest task ${f.longestTaskMs} ms`);
  return `${out.join("\n")}\n${picture(report)}`;
}
