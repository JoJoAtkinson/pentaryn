/** The categories, tiers, causes and the baseline: which cases are played, and what is new about a failure. Nothing is played here. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { verdict } from "./baseline.mjs";
import { causeOf, grouped, plain } from "./causes.mjs";
import { scenarioOf } from "./gen.mjs";
import { HARD, KEYS, askIn, kindOf, scenarioIn } from "./kinds.mjs";
import { CASES, COUNT, jobNamed, jobsOf, kindOfJob, nameOf } from "./tiers.mjs";
import { ifHere, noVault } from "./vault.mjs";

test("every named case has one category, and every category has generated scenarios of its kind", () => {
  for (const id of Object.keys(CASES)) assert.ok(KEYS.includes(kindOfJob({ case: id, run: 0 })), id);
  const says = { doors: s => s.steps.some(x => x.do === "door"), stopping: s => s.steps.some(x => x.do === "click"), changes: s => s.steps.length > 1, line: s => s.latency >= 200, fights: s => s.steps.some(x => x.do === "fight"),
    people: s => s.steps.some(x => ["reload", "leave", "offline"].includes(x.do)), maps: s => s.steps.some(x => x.do === "view"), single: s => s.steps.length === 1 && !s.steps[0].with, party: s => ["party", "api"].includes(s.steps[0].do) };
  for (const kind of KEYS) for (let n = 1; n <= 12; n++) {
    const s = ifHere(() => scenarioIn(kind, n));
    if (!s) continue;                                      // on the vault, which is not here
    assert.equal(kindOf(s), kind);
    assert.ok(says[kind]?.(s) ?? true, `${kind}:${n} ${JSON.stringify(s.steps)}`);
    assert.deepEqual(scenarioIn(kind, n), s, "the same from the same number");
  }
});

test("a category's hard maps ask what it is about", () => {
  const says = { doors: s => s.steps.some(x => x.do === "door"), changes: s => s.steps.some(x => x.do === "api"), line: s => s.latency >= 200, large: s => s.world.add[0].size === 2, single: s => s.steps[0].do === "drag" && !s.steps[0].with, party: s => s.steps[0].do === "party" };
  for (const kind of HARD) for (let n = 1; n <= 6; n++) {
    const s = askIn(kind, n);
    assert.ok(s.key && kindOf(s) === kind && (says[kind]?.(s) ?? true), `${kind}:h${n} ${JSON.stringify(s.steps)}`);
    assert.deepEqual(askIn(kind, n), s, "the same from the same number");
  }
});

test("a plain seed gives the scenario it always gave", { skip: noVault() ?? false }, () => {
  assert.equal(createHash("md5").update(JSON.stringify(Array.from({ length: 300 }, (_, i) => scenarioOf(i + 1)))).digest("hex"), "1690566302bed5156a61eb31b00eb859");
});

test("each tier holds the one before it, no case twice, all categories alike; other numbers for unseen ones", () => {
  const names = t => jobsOf(t).map(nameOf), [glance, wide, full] = ["glance", "wide", "full"].map(names);
  for (const l of [glance, wide, full]) assert.equal(new Set(l).size, l.length);
  assert.ok(glance.every(n => wide.includes(n)) && wide.every(n => full.includes(n)));
  assert.ok(full.length >= 10000);
  assert.ok(jobsOf("category", { kinds: ["doors"] }).every(j => kindOfJob(j) === "doors"));
  assert.ok(jobsOf("wide", { from: 5000 }).every(j => j.n >= 5000 && j.n < 5000 + COUNT.wide));
  for (const n of [...glance, "doors:h17", "seed 48", "ask 17.4", "S05.a.1", "R4-1.2"]) assert.equal(nameOf(jobNamed(n)), n);
  assert.ok(!full.some(n => n.startsWith("R3-1.")), "what is not for the module of today is not in a tier");
});

const failed = (rule, text, known = null) => ({ ok: false, fails: [{ rule, text, known }] });
test("a cause is the broken rule in its words, without who, where and when, or the open bug it looks like", () => {
  const a = failed("wall", "Hero 1 was drawn through the shut door carpet at 2300 ms, shut for 700 ms (a's page)"), b = failed("wall", "MT 12 was drawn through the shut door x5 at 11 ms, shut for 1200 ms (bot's page)");
  assert.equal(causeOf(a).id, causeOf(b).id);
  assert.notEqual(causeOf(a).id, causeOf(failed("wall", "Hero 1 was sent through wall wall000000000012 at 3 ms (a's page)")).id);
  assert.match(plain("a: TypeError: no x\n    at get (/x/scripts/foundry.mjs:1:2)\n    at stopAll (/m/stop.mjs:3:4)"), /in stopAll \(stop\.mjs\)$/);
  assert.equal(causeOf(failed("wall", "x", "FOUND 1")).id, "found-1");
  assert.deepEqual(grouped([{ result: failed("late", "x") }, { result: a }, { result: b }]).map(g => g.all.length), [2, 1]);
});

test("against the baseline: new, known, fixed; what is not on record is judged by its cause", () => {
  const a = failed("wall", "Hero 1 was drawn through wall w1 at 3 ms"), ok = { ok: true }, b = { covers: { "doors:": 10 }, cases: ["V01.1"], failing: { "doors:3": causeOf(a).id } };
  assert.equal(verdict(b, "doors:4", ok), "ok");
  assert.equal(verdict(b, "doors:3", ok), "fixed");
  assert.equal(verdict(b, "doors:3", a), "known");
  assert.equal(verdict(b, "doors:3", failed("late", "x")), "new", "on record, but of something else");
  assert.equal(verdict(b, "doors:4", a), "new", "on record as passing, whatever the cause");
  assert.equal(verdict(b, "doors:400", a), "known", "unseen, a cause on record");
  assert.equal(verdict(b, "doors:400", failed("late", "x")), "new");
  assert.equal(verdict(b, "V01.1", a), "new");
  assert.equal(verdict(b, "V02.1", a, { marked: true }), "known", "marked as an open bug");
});
