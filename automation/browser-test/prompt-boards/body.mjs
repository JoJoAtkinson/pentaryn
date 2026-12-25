#!/usr/bin/env node
/**
 * Prints an eval-js body that runs scenarios.mjs in the GM client:
 *   node automation/browser-test/prompt-boards/body.mjs "return await S.build()"
 *
 * A module's test/ folder is never installed, so the client cannot import the boards or the
 * fixtures they use. The body carries both files as data: modules; only the fixtures' import of
 * geometry-core.mjs goes to the installed module.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FIXTURES = "../../../foundry/module/pentaryn-prompts/test/fixtures.mjs";
const read = rel => readFileSync(new URL(rel, import.meta.url), "utf8");

/** Swap one import path; a path that is not there exactly once means the source moved on. */
function swap(source, from, to) {
  const parts = source.split(`"${from}"`);
  if (parts.length !== 2) throw new Error(`expected one import of ${from}, found ${parts.length - 1}`);
  return parts.join(`"${to}"`);
}

export function body(calls) {
  const fixtures = swap(read(FIXTURES), "../geometry-core.mjs", "@MODULE@/geometry-core.mjs");
  const boards = swap(read("./scenarios.mjs"), FIXTURES, "@FIXTURES@");
  return `const asModule = s => "data:text/javascript;charset=utf-8," + encodeURIComponent(s);
const fixtures = asModule(${JSON.stringify(fixtures)}.replace("@MODULE@", () => location.origin + "/modules/pentaryn-prompts"));
const S = await import(asModule(${JSON.stringify(boards)}.replace("@FIXTURES@", () => fixtures)));
${calls}
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) {
    console.error('usage: body.mjs "return await S.build()"');
    process.exit(2);
  }
  process.stdout.write(body(process.argv[2]));
}
