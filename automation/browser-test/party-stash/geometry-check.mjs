// Offline premise check for the suite's scenes: runs the module's own pure reach core over the walls setup.js builds. No Foundry, no server.
//   node geometry-check.mjs        (from anywhere; exits 1 on a wrong premise)
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connected, reachOf } from "../../../foundry/module/pentaryn-stash/core/reach.mjs";
import { wallSegmentsOf } from "../../../foundry/module/pentaryn-stash/core/sight.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(HERE, "setup.js"), "utf8");
const block = name => src.split(`/*${name}-BEGIN*/`)[1].split(`/*${name}-END*/`)[0];
const { LAYOUT, wallsOf } = new Function(`${block("LAYOUT")}\n${block("WALLS")}\nreturn { LAYOUT, wallsOf };`)();
const G = LAYOUT.grid;
const spots = LAYOUT.spots.cellar;

const walls = (doors = {}) => wallsOf(LAYOUT.scenes.cellar, G).map(w => ({ ...w, sight: 20, ds: w.name ? ((doors[w.name] ?? (w.name === "dE" ? "closed" : "open")) === "open" ? 1 : 0) : 0 }));
const token = at => ({ sceneId: "cellar", level: null, x: at[0] * G, y: at[1] * G, w: G, h: G });

let bad = 0;
/** places: { A: spot name | [c,r] }; expect: { from: "B,C" } — who `from` reaches besides itself. */
function scene(title, places, expect, doors) {
  const members = Object.entries(places).map(([id, at]) => ({ id, online: true, tokens: [token(Array.isArray(at) ? at : spots[at])] }));
  const cut = { members, scenes: { cellar: { grid: { size: G, distance: 5 }, walls: walls(doors) } } };
  for (const [from, want] of Object.entries(expect)) {
    const got = reachOf(from, cut).inReach.filter(id => id !== from).join(",");
    if (got !== want) { bad++; console.log(`FAIL ${title}: ${from} reaches [${got}], expected [${want}]`); }
    else console.log(`ok   ${title}: ${from} -> [${got}]`);
  }
}
/** Direct sight only, no chain. */
function sees(title, a, b, want, doors) {
  const segs = wallSegmentsOf({ grid: { size: G, distance: 5 }, walls: walls(doors) });
  const got = connected(token(spots[a]), token(spots[b]), segs, G);
  if (got !== want) { bad++; console.log(`FAIL ${title}: ${a} sees ${b} = ${got}, expected ${want}`); }
  else console.log(`ok   ${title}: ${a} sees ${b} = ${got}`);
}

const four = { A: "A", B: "B", C: "C", D: "D" };
sees("L1 neighbours", "A", "B", true); sees("L1 neighbours", "B", "C", true); sees("L1 neighbours", "C", "D", true);
sees("L1 not neighbours", "A", "C", false); sees("L1 not neighbours", "A", "D", false); sees("L1 not neighbours", "B", "D", false);
scene("L1 one stash", four, { A: "B,C,D", B: "A,C,D", C: "A,B,D", D: "A,B,C" });
scene("L1 E behind its door", { ...four, E: "E" }, { E: "", A: "B,C,D" });
scene("L2 B stepped into the niche", { ...four, B: "niche" }, { A: "B", C: "D", D: "C" });
scene("L3 door d1 shut", four, { A: "B", C: "D" }, { d1: "closed" });
scene("L7a E's door open, E stepped in", { ...four, E: [2, 2] }, { E: "A,B,C,D", A: "B,C,D,E" }, { dE: "open" });
scene("L7a E behind the open door before walking", { ...four, E: "E" }, { E: "A,B,C,D" }, { dE: "open" });
scene("L7d D behind d2", four, { D: "", A: "B,C" }, { d2: "closed" });
scene("L7d d2 open again", four, { D: "A,B,C" });
scene("L13c D behind d2, B looting", { A: "A", B: "B", D: "D" }, { A: "B", D: "" }, { d2: "closed" });
console.log(bad ? `${bad} wrong premise(s)` : "all premises hold");
process.exit(bad ? 1 : 0);
