// The printed body, run in node against the repo's module folder in place of the served one.
//   node --test automation/browser-test/prompt-boards/body.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { body } from "./body.mjs";

const AsyncFunction = (async () => {}).constructor;

test("the body loads the boards; the one file it takes from the install is geometry-core.mjs", async () => {
  const text = body("return S;");
  assert.equal(text.split("/modules/pentaryn-prompts").length, 2, "one place reaches the served module");
  assert.doesNotMatch(text, /from \\"[^"]*\/test\//, "nothing is imported from test/, which is not installed");

  const origin = new URL("../../../foundry/module", import.meta.url).href;
  const S = await new AsyncFunction("location", text.replace("/modules/pentaryn-prompts", "/pentaryn-prompts"))({ origin });
  for (const fn of ["build", "buildWarren", "buildCommon", "setDoor", "cleanup"]) assert.equal(typeof S[fn], "function", fn);
});
