/**
 * How long one ask takes: the sheet, the first look from the goal, and the way, on the vault, the stair, the mazes and
 * the jail cell. A quarter of a processor: systemd-run --user --scope -p CPUQuota=25% node test/rigs/table/time.mjs
 */
import { bodyFor } from "../../../way/bodies.mjs";
import { makeSheet } from "../../../way/sheet.mjs";
import { floodTo, now, wayFor } from "../../../way/search.mjs";
import { onMap } from "./key/asks.mjs";
import { noVault } from "./vault.mjs";
import { worldOf } from "./worlds.mjs";
import { lengthOf, sheetInput } from "../../way/maps.mjs";

const asked = (build, size, how) => { const s = onMap(build, size, size, "one", how), at = ([r, c]) => ({ x: c + 0.5, y: r + 0.5 }); return [`${build}${how ? ` (${how})` : ""} ${size}`, worldOf(s.map).map, at(s.world.add[0].at), at(s.steps[0].to)]; };
const S05 = worldOf("S05").map, on = name => ({ x: S05.points[name].x / S05.grid, y: S05.points[name].y / S05.grid });
if (noVault()) console.log(`not timed: ${noVault()}`);
const CASES = [...(noVault() ? [] : [["vault", worldOf("vault:open").map, { x: 12.5, y: 24.5 }, { x: 1.5, y: 37.5 }]]), ["stair S05", S05, on("dropA"), on("dropB")],
  ...[100, 150].flatMap(n => [asked("maze", n), asked("thinMaze", n), asked("rooms", n), asked("pillars", n), asked("jail", n, "open"), asked("jail", n, "none")])];
const RUNS = 9, ms = v => String(Math.round(v)).padStart(5);
console.log("ms: the first ask, the quickest and the middle of the next eight"); console.log("".padEnd(38), "first  best   all    sheet  look   way");
for (const [name, map, from, to] of CASES) {
  const body = bodyFor(), runs = [];
  let way;
  for (let k = 0; k < RUNS; k++) {
    const t = [performance.now()], tick = () => t.push(performance.now());
    const sheet = makeSheet(sheetInput(map)); tick();
    const along = now(floodTo(sheet, body, to, [from])); tick();
    way = now(wayFor(sheet, body, from, to, { along })); tick();
    runs.push([t[3] - t[0], t[1] - t[0], t[2] - t[1], t[3] - t[2]]);
  }
  const later = runs.slice(1).sort((a, b) => a[0] - b[0]), mid = later[RUNS >> 1];
  console.log(`${name}: ${way ? `${Math.round(lengthOf(way))} squares` : "no way"}`.padEnd(38), ms(runs[0][0]), ms(later[0][0]), ms(mid[0]), " ", ...mid.slice(1).map(ms));
}
