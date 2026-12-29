# Party stash: headless Chrome suite

The live table of `context/plans/party-stash-2026-12.md` §6 (L1 to L16 with every sub-row, 26 cases) for `pentaryn-stash`, L17 to L22: one case for each thing the player tester and the visual review found on 2026-12-22, L23 and L24: who is in the party, whose stash the GM sees, and L40 to L45: the party market, with real clicks and typing in one browser context per player. How browser tests work here: `context/foundry/browser-testing.md`.

## What it needs

`pentaryn-stash` 0.4.0 or newer synced and enabled, `pentaryn-dropbin` 0.7.0 and `pentaryn-importer` 1.6.0 (L40 to L45), the first fill of the Party tab done (it runs once, at the first start of a GM page after the install, and only while nobody has ever had a tick: look at the Party tab before the first run), the headless GM restarted since (its tab answers the writes), pinning on (it already is), and the BOSS GPU Chrome running (`automation/browser-test/wingpu-start.sh` starts it; the runner only connects and opens its own contexts, it never restarts or closes the shared browser). Node 24 and puppeteer-core from `automation/headless-gm`.

No real user may be online (`--force` overrides). Its own documents only: users "ZZ Stash A" to "E" (player role) and "ZZ Stash GM", "ZZ Stash GM0" (Assistant GM, L13a), no passwords; heroes "ZZ Stash Hero A" to "E"; scenes "ZZ Stash Cellar" and "ZZ Stash Loft"; piles "ZZ Stash Pile …". No vault scene, no real character, nothing of the movement tests. No world setting is changed (an already paused game is unpaused for the run and paused again).

## Run

First time, and again after a teardown: paste `setup.js` into `mcp__foundry__eval-js` (timeoutMs 60000). It creates the users, including the GM login the runner uses. Then:

    node run.mjs --list
    node run.mjs all                    # every case, L4 with 50 same-instant runs
    node run.mjs L4 --runs 50           # one case
    node run.mjs L1,L7a,L12             # several
    node run.mjs L11 --stop-bot         # also the real "no GM": the case runs while the headless GM restarts
    node run.mjs all --keep             # leave the documents afterwards, to look

Other flags: `--browser-url http://<gateway>:9334`, `--out <dir>`, `--bot <name of the headless GM user>`, `--guard <script>` (or `FOUNDRY_GUARD`): when somebody else restarts the same server meanwhile. `<script> epoch` prints something that changes with every restart of the server or its GM bot, `<script> wait` returns when both are up, `<script> bot stash` restarts the bot. A case that a restart hit is thrown away and run again, neither a pass nor a failure (`interrupted` in the results).

The whole suite takes about 15 minutes.

Results: `out/<time>/results.json` (per case: status pass/fail/error/skip, every check with its detail, notes, page errors, screenshot paths) and `out/<time>/shots/`. The exit code is 1 when anything failed. `out/` is not committed.

At the end the runner runs `teardown.js`, which removes everything except the "ZZ Stash GM" user it is logged in as. To remove that too, paste `teardown.js` into `mcp__foundry__eval-js` (with `globalThis.ZZSTASH = { dryRun: true };` in front it only lists what it would remove).

## Files

| File | Role |
|---|---|
| `setup.js` | body: users, scenes with walls and doors, heroes; holds the layout (the single source of the geometry) |
| `reset.js` | body: one case's start state from a spec (items, tokens, pins, doors, piles, fights; clears History, chat lines and move records of the suite) |
| `teardown.js` | body: removes everything the suite made |
| `lib.mjs` | CDP, one context per user, real mouse and keys, window and document readers |
| `cases.mjs` | the cases of the plan, L1 to L16 |
| `cases-findings.mjs` | L17 to L22: double presses, wrong numbers, a drag onto a sheet, icons on an unpinned sheet, what the windows look like (measured, both themes), lost races; L23: two parties and the ticks between them; L24: the GM's window |
| `cases-review.mjs` | The loot review of 2026-12-26: L25 an emptied chest with a *Never loot this* item; L26 lids and locks; L27 the GM's connection cut in the middle of *Share the load*; L28 a `noLedger` character stays out of the lost-item log; L29 the dead, linked and unlinked, looted and healed; L30 a Party Purse in a shared bag. `pentaryn-movement` with real mouse drags on the same map: L31 round the corner and a shut door; L32 a click stops a walk; L33 the party comes along |
| `cases-follow.mjs` | Following (movement 0.14.0): L35 a player drops a hero on another and drags it off again; L36 the GM takes a hero with a pet through a wall; L37 a chain of four round two corners, drawn frame by frame (halts, jumps, who is on top of whom); L38 the same chain through a wall |
| `cases-market.mjs` | The party market: L40 Wish and no Buy; L41 two players dragging at the same moment; L42 coins in, then a D&D Beyond sync; L43 a buy while the others are offline, who log in afterwards; L44 Undo; L45a and L45b the GM's page closed after 1 and after 4 steps of a buy |
| `case-kit.mjs` | what the case files share, and the list of cases |
| `run.mjs` | preflight, run-one and run-all, screenshots, JSON, teardown |
| `geometry-check.mjs` | offline: the corridor's sight premises, by the module's own reach core |

## Things to know

**L23, L24 and L40 to L45, and the changes the party market made to L6, L7a, L9, L10, L17, L27 and L30, were written on 2026-12-29 and have not been run yet:** the live world still had the old modules. Expect to correct a selector or two in the first run.

The suite's heroes are on lists of their own (`flags.pentaryn-stash.party`, set by `reset.js`; E is on none unless the case says so), so they never share a party with a real hero, and no buy of theirs can touch one. L42 writes the update ddb-importer makes, by hand: a test hero has no D&D Beyond character. L45, L27 and L13a cut the writing GM's page: they name "ZZ Stash GM0" in the setting `writer` (*Always-on GM login*; put back when the case ends), and it must be core's active GM too.

What a case must do like a hand, or it tests nothing: press a menu or a tab only once it stands still (`hover` waits for it); hold a move key (core reads the keys 50 ms after the press) and use WASD, because in core 14 the arrows pan the map; end a drag with a few small moves on the target (Chrome drops only where a `dragover` was answered); give a pile's items ids before Item Piles gets them, or only the last one arrives.

The 404 lines and Argon's `_onUpdateCombat … innerHTML` (enhancedcombathud, when a fight starts for somebody who has no HUD open) in `pageErrors` are not the stash's.

Each case records `activeGM`: whose client carried the writes out (since pentaryn-stash 0.4.0 the bot whenever it is connected). A GM page that is still loading when a pile is made holds that pile without its things until it is reloaded (Foundry replays the messages it missed in one go; an item that comes before its token has landed is dropped), and refuses a loot with "The GM's side doesn't see that in the pile". Look at `activeGM` first when a loot is refused for no reason.

A window that is open shows a change 50 to 100 ms after the documents have it (the module gathers a burst for 80 ms). After waiting for the documents, wait for the screen too (`waitStash`), or the check reads the moment before: L12 failed once that way.

Every case resets its own state, so any one runs alone. A case that ends in an exception closes all player contexts, so the next starts clean.

A player's actions are real input (click, double click, right click, drag, keys). The GM's preparation (moving a token to another map, unpinning, starting a fight, crafting a date) goes through the API on the suite's GM page, and "a crafted request" is by nature a call from a player's page.

L11 "no GM" is by default simulated on the player's client (there every GM counts as gone); `--stop-bot` does it for real, in the half minute the headless GM needs to restart, and takes the MCP bridge away for that moment. With another GM online (the movement tests' pages) there is no moment without one: the case waits a minute for them to go and otherwise says so in its notes (`realNoGm`) and runs only the simulated part. L11 and L13f close the suite's GM page so that only the headless bot is GM. L13a needs "ZZ Stash GM0" to be the active GM: it is skipped when a GM of higher role (the movement tests' "ZZ GM8", or "Gamemaster") is online.

L2 ("within a second") and L16 ("within 300 ms") are timings: run them on the GPU Chrome and not under load. L16's latency is added on the players' sockets (150 ms each way), because CDP throttling does not reach websockets.
