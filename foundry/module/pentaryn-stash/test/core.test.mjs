// The core is imported FIRST and BARE — no Foundry stub installed. If it touched a Foundry
// global at load, this file would fail before any test ran: that is the purity proof.
import * as core from "../stash-core.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { manifestOf } from "./kit/harness.mjs";

const ROOT = new URL("..", import.meta.url);

test("core loads with no Foundry globals present, and core/ names none", () => {
  for (const name of ["game", "canvas", "ui", "Hooks", "CONFIG", "foundry"]) {
    assert.equal(name in globalThis, false, `${name} is defined in a bare node process`);
  }
  for (const f of readdirSync(new URL("core/", ROOT))) {
    const code = readFileSync(new URL(`core/${f}`, ROOT), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    assert.doesNotMatch(code, /\b(game|canvas|ui|Hooks|CONFIG|foundry)\.|\b_loc\(|Math\.random|Date\.now/, f);
  }
});

test("VERSION === module.json version; ids agree", () => {
  const manifest = manifestOf(ROOT);
  assert.equal(core.VERSION, manifest.version);
  assert.equal(core.MODULE, manifest.id);
  assert.equal(core.NS, manifest.flags.pentaryn.namespace);
  assert.equal(core.CSS, manifest.flags.pentaryn.cssPrefix);
  assert.equal(core.FLAG_SCOPE, manifest.flags.pentaryn.flagScope);
  assert.equal(core.CONTRACT, `${core.MODULE}/api@1`);
});

test("every HOOKS row is named pentaryn-<short>.* (or carries a legacyName with an until)", () => {
  for (const [key, row] of Object.entries(core.HOOKS)) {
    assert.ok(row.name.startsWith(`${core.MODULE}.`), key);
    if (row.legacyName) assert.ok(row.until, `${key}: legacyName needs until`);
  }
});

test("ids: 16 characters, the same for the same request, different for another item or receiver", () => {
  const a = core.newItemId("reqreqreq1", "item1", "Actor.a");
  assert.match(a, /^[A-Za-z0-9]{16}$/);
  assert.equal(a, core.newItemId("reqreqreq1", "item1", "Actor.a"));
  const all = new Set();
  for (let r = 0; r < 20; r++) for (let i = 0; i < 20; i++) for (const to of ["Actor.a", "Actor.b"]) all.add(core.newItemId(`request${r}`, `item${i}`, to));
  assert.equal(all.size, 800);
  assert.notEqual(core.hashId("ab", "c"), core.hashId("a", "bc"));
});

test("request ids and ages: a made-up id is refused, a stamp that says nothing is no age", () => {
  for (const [v, want] of [["abcDEF123456wxyz", true], ["short", false], ["bad id with spaces", false], ["a.b.c.d.e.f", false], [null, false], [12345678, false],
    ["constructor", false], ["hasOwnProperty", false], ["toString", false]]) {   // a flag path through these reaches every object's own
    assert.equal(core.isRequestId(v), want, String(v));
  }
  for (const [at, now, want] of [[3585000, 3600000, 15000], [3600000, 3600000, 0], [undefined, 3600000, 0], ["3585000", 3600000, 0], [3585000, undefined, 0], [NaN, 3600000, 0], [3600500, 3600000, 0]]) {
    assert.equal(core.requestAge(at, now), want, `${at} at ${now}`);
  }
});

test("the seeded source repeats itself and stays in [0, 1)", () => {
  const take = seed => { const r = core.seededRandom(seed); return Array.from({ length: 1000 }, r); };
  assert.deepEqual(take("req1"), take("req1"));
  assert.notDeepEqual(take("req1"), take("req2"));
  const all = take("req1");
  assert.ok(all.every(x => x >= 0 && x < 1));
  assert.ok(Math.abs(all.reduce((a, b) => a + b) / 1000 - 0.5) < 0.05);
});
