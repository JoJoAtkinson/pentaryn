# Party market: browser tests

The 41 use cases of `context/plans/party-market-2026-12/use-cases.md`, played by real clicks in headless Chrome: one browser context per player, a ZZ copy of the market, and every item and coin counted on the server. Needs pentaryn-stash 0.4.0, pentaryn-dropbin 0.7.0 and pentaryn-importer 1.6.0 installed.

```bash
automation/browser-test/wingpu-start.sh          # Chrome with the GPU; prints its URL
export BROWSER_URL=http://<that host>:9334
cd automation/browser-test/market
node run.mjs check --live     # texts, selectors, templates, start numbers; needs no installed modules
node run.mjs setup            # the ZZ bed; a second time makes only what is missing
node run.mjs A1               # one case; also A1,F2 · a group: A · must · all
node run.mjs teardown         # lists what it would remove
node run.mjs teardown --yes   # removes it
node run.mjs fingerprint      # is the real world as baseline.md says?
```

| Option | Does |
|---|---|
| `--list` | the cases, which must pass, how long each may take (stopped at twice that) |
| `--baseline <file>` | compare with this instead of baseline.md. After real play: explain the differences, then `fingerprint --save <file>` |
| `--runs <n>` | repeats of the race and cut cases, for a quick try |
| `--restart-cmd <command>` | restarts Foundry for the parts that want a real server restart (E3, F2, I7). Without it they are noted as not run |
| `--force` | run although real people are online |
| `--any-version` | run without the new modules, only to try the runner |
| `--out <dir>` | default `out/<time>/`: `results.md`, `results.json`, `shots/` |

Exit code: 0 all passed; 1 one failed, broke off or did not run; 2 the run could not start.

**R, the fingerprint.** Before the run against the baseline, after every case (failed ones too) against the start: real heroes, purses, piles, stock, the lost-item log, world counts. Any difference stops the run. It also stops when somebody really plays meanwhile, so test when the table is empty.

**Who writes.** pentaryn-stash asks the GM login named in its setting `writer`, "Claude", whenever it is connected, else core's active GM; `WRITER` in `../party-stash/lib.mjs` says so once more, independent of the module. Every reset puts the setting at "Claude".

**Cut cases.** E3, F2 and the third part of I7 kill the page of the GM who does the work. That has to be the login ZZ GM0: `k.cut` names it in the setting `writer` (F2 does from its start) and waits until every page agrees. It must be core's active GM too, so that nobody but the headless GM is left to go on: the real Gamemaster's page must be closed; otherwise they are "not run".

**F9** puts ZZ GM0 to sleep with the debugger (`freeze`): no script runs, and the server takes it for connected. It has role 3 and not 4, because the headless GM may not make a login of role 4. Its id sorts before the headless GM's, so `game.users.activeGM` is ZZ GM0 on every page, as it would be Joe's; the case checks that.

**What is played differently from the document**

- F6: a made-up D&D Beyond sync (the same item writes), not the real importer against D&D Beyond.
- F9: the sleeping page is an Assistant GM's that core takes for the active GM (above).
- F7: "no GM" is only so on the player's page; the real GMs stay logged in.
- G1: *Shop prices…* lists the shops of the viewed map, so the three floors take one round each.
- H1, H2: vaults, bodies, *Move to…*, *Tell them* and the eye signs are in `../party-stash`.
- I1, I5, I6: the real party is only read.

**Logins.** Passwords are random per run, in memory only. The two ZZ GM logins exist only during a run; a run that was killed leaves them, and `teardown --yes` removes them. The start state is set by the headless GM through the bridge, so `make foundry-headless-status` first when nothing answers.

**Files.** `layout.mjs` the bed (ids, places, goods) · `bodies/` what runs in Foundry · `bot.mjs` sends it · `people.mjs` hands and eyes of a player · `count.mjs` the counting · `kit.mjs` what a case can use · `cases-*.mjs` the cases · `check.mjs`. A new case is one `add(id, …)`.
