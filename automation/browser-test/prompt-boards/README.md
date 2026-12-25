# Prompt markers: two scratch boards

Builds the scratch scenes "ZZ Prompt Test 1" (the warren) and "ZZ Prompt Test 2" (the common room) in a live world, from the same synthetic fixtures the `pentaryn-prompts` suite uses, for an LLM evaluation or a playtest of gather and replace. Everything it makes is flagged `flags.pentaryn-prompts.scratch`; no campaign scene is touched and none is activated.

A module's `test/` is not installed, so the client cannot import these files. Print a body that carries them and run it with `mcp__foundry__eval-js` as the GM (`timeoutMs` 60000):

    node automation/browser-test/prompt-boards/body.mjs "return await S.build()"
    node automation/browser-test/prompt-boards/body.mjs 'return await S.setDoor("ZZ Prompt Test 2", false)'
    node automation/browser-test/prompt-boards/body.mjs "return await S.cleanup()"

It needs `pentaryn-prompts` synced and enabled, with its Prompt marker actors made (a GM login does that). Self-test, no Foundry needed: `node --test automation/browser-test/prompt-boards/body.test.mjs`.
