// A sample of the table's cases against the search and the settling alone (proof.mjs plays all of them).
import { test } from "node:test";
import assert from "node:assert/strict";
import { scenarioFor, jobNamed } from "./tiers.mjs";
import { proof } from "./proof.mjs";
import { ifHere } from "./vault.mjs";

/** (Null for one on the vault where that is not installed.) */
const play = name => ifHere(() => proof(scenarioFor(jobNamed(name))));

test("tight places, the stairs, the tunnel, the jail cell and a maze: all get there, through no wall, and settle apart", () => {
  const names = ["S05.i.1", "S05.p.1", "S06.a.1", "TUNNEL.1", "JAIL.1", "JAILED.1", "WARDEN.1", "SLIT.1", "V02.1", "WARREN.1", ...Array.from({ length: 12 }, (_, i) => `tight:${i + 1}`), ...Array.from({ length: 12 }, (_, i) => `tight:h${i + 1}`)];
  const wrong = names.flatMap(n => play(n)?.wrong.map(w => `${n}: ${w}`) ?? []);
  assert.deepEqual(wrong, []);
  assert.match(play("JAILED.1").none.join(), /no way$/);
  assert.match(play("WARDEN.1").none.join(), /up to a door/);
});
