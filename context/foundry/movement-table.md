---
title: The movement table — real Foundry clients in memory
status: active
last_modified: 2026-12-25
tags: [foundry, module, pentaryn-movement, testing]
---

# The movement table

**Read this when:** running or reading `make foundry-movement-rig RIG=table`, a case or seed of it fails, or you add a case or teach its judge. **Not this file:** how movement behaves at the table → [`movement.md`](movement.md) · the bugs it found → [`FOUND.md`](../plans/movement-table/FOUND.md).

One Node process with an in-memory Foundry server, the canvas-less GM bot and any number of players. Each of them runs the installed Foundry 14 and dnd5e files and this module's own unmodified code, from `movement.mjs` and its hooks, with pentaryn-pins beside it (its right-click menu holds "Move party here"). No browser, no GPU, no HTTP, no waiting: a 30-second walk takes as long as its work, and a run repeats exactly from its seed.

The table runs the module's own glue where it meets core's, and the pure files under it; the pure ones have unit tests too (`test/way/`).

## Run it

```
make foundry-movement-rig RIG=table [ARGS="..."]

(nothing)                     climbs: a glance, a wide sample, 12,000 cases; stops where something new fails
--tier glance                 one tier: glance, wide or full (--fresh: unseen seeds)
--category doors,stopping     those categories: their named cases, 150 generated ones and 60 on hard maps each
--cause wall-3f2a             every case that failed for one cause, in the last run or on record
--case V09,R4-1.2             named cases (cases.mjs, history.mjs)
--case <file.json>            a scenario from a file, as a failure writes it
--seed doors:17               one generated scenario, told in full with its picture (doors:h17: on a hard map; --seed 48: one of the mixed kind)
--seeds 500 --from 1          generated scenarios of the mixed kind only
--history 1                   the bugs the module had: each must show in the version before its fix, and not in the fix (--history R4-1,D-4 some)
--key 30 [--from 1]           hard maps of the whole mix judged by the answer key, 12 asks a map (below); --ask 17.4 one of those
--big 100 [--from 1]          maps of 100 and 150 squares a side, full of walls, one ask on each (below); --seed big:17 one of those
--perf 1 | --perf record      the speed cases against their stored figures (below)
--same 50                     copied tables against tables of their own
--module <folder> | git:<commit>   another version of the module; --latency 300, --cpu 0.48 for every run; --workers 4; --json; --baseline
```

A run of many cases ends in one page, printed and written to `report.md` in `.tmp/pentaryn-movement/table/` (git ignores it): per category run, failed and share, then the failures by cause (the same broken rule in the same words, for an error the same place in the code), new ones first, ranked by how many there are and how much a player would notice, each with its smallest example and the command that plays only those. A few cases are told one by one: what was wrong, what everybody was told, a picture of the map with the ways walked, and the line that plays it again. A generated failure is made as small as it will go (fewer events, people, tokens, delay) and that scenario is written to a file. The runner is [`run.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/run.mjs). On BOSS put a long run behind the shared lock: `foundry-share.sh heavy <who> -- make foundry-movement-rig RIG=table`.

A short part (a party into the vault's carpet room and the drawn cases, [`table.test.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/table.test.mjs)) runs with the module's suite, `node test/run.mjs`. Where Foundry or dnd5e is not installed it is one skipped test that says so. `FOUNDRY_APP_ROOT` (the app's `resources/app`) and `FOUNDRY_DATA_ROOT` (the user data's `Data`) say where the files are; the usual places on BOSS and the Mac are tried first. `TABLE_LOG=1` prints every page's console with table time.

**Nothing of Foundry's or dnd5e's is in this repo.** Their files are licensed; they are read at run time by path. Do not paste any of their code here.

**Nor is the vault.** The Flooded Dwarven Vaults were bought and this repo is public, so [`vault.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/vault.mjs) reads their walls from the `pentaryn` world on this machine (a copy of its database; the original is never opened) and sets the doors as the cases have them. Without that world, or once a wall in it was changed, every case on the vault is **not run** and named on the page: about a third of the glance. After a change Joe wants kept: `run.mjs make VAULT` of the real maps works the fingerprint out anew.

Beside it are two more rigs: [`extreme`](../../foundry/module/pentaryn-movement/test/rigs/extreme/README.md) (mazes that push the path system until time or memory gives way) and [`realmaps`](../../foundry/module/pentaryn-movement/test/rigs/realmaps/README.md) (the hardest installed maps). A short part of each runs with the module's suite, all of it with `ARGS="--self"`.

## Categories, tiers, the baseline

Every case has one category ([`kinds.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/kinds.mjs)): `single` `group` `party` `doors` `stopping` `tight` `large` `changes` (while a move is on its way) `line` (slow) `page` (slow or hidden) `people` (joining and leaving) `fights` `maps` (several; several levels of one map are not built) `unreachable`. A named case says it with `kind`, or is listed there, or is sorted by what happens in it. A generated one is asked of its category: `doors:17` is number 17 of the scenarios with the dice turned towards doors, on a good line and a quick page, so that a failure is the category's own. Every fourth of each kind (number 2, 6, 10 ...) plays with token vision on and the map explored, as real games do; a failure there that is gone without `explored` is vision's: what the player's page does not know, a foe round the corner or a wall. A plain seed mixes everything, as before.

| Tier | Cases | When |
|---|---|---|
| glance | 16 short named ones, 2 generated of each category, 1 on a hard map | every change |
| category | all named ones of it, 150 generated, 60 on hard maps | working on that area |
| wide | all named ones, 35 of each and 15 on hard maps, the self-checks, 23 cases at copied and fresh tables | the glance and the category pass |
| full (about an hour, half as long again beside other jobs) | all named ones, 715 of each and 200 on hard maps: 12,000; 65 at both kinds of table; the bugs the module had, before their fixes and in them | before a merge, overnight, before a Foundry or dnd5e update |

The numbers are fixed ([`tiers.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/tiers.mjs)), so a tier plays the same cases every time and each holds the one before. `--fresh` takes numbers nobody has played and says the `--from` that plays them again.

[`baseline.json`](../../foundry/module/pentaryn-movement/test/rigs/table/baseline.json) holds what is expected: which cases fail, and everything each complains of. A case that fails for a cause not on its record is a new failure, not a known one. A run says of each failure whether it is new, and which cases pass now; only a new one stops the climb and makes the command fail. A case that is not on record (`--fresh`, more seeds) is new when its cause is neither on record nor an open bug of [`known.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/known.mjs). After a fix, or a change of the generator or the judge: play the tier, read the page, and run it again with `--baseline` (it replaces what was played and keeps the rest; when the generator changed, everything starts afresh, and the runner says so).

## Two engines: the old one and the new core

0.12 and before is `old`, 0.13 is `core` (the design: `context/plans/movement-core-2026-12.md`). The version in `module.json` says which one a module is ([`engine.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/engine.mjs)); `--engine old|core` says otherwise. Each is played by its own cases, judged by its own rules and held against its own record (`baseline.json`, `baseline-core.json`), so the old one is still scored on what it was built for.

- **The cases:** the core plays every old one as [`convert.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/convert.mjs) turns it (several dragged by the GM become *Move selected here*, the menu's new names, and what else a rule of Joe's changed: [`CONVERTED.md`](../plans/movement-table/CONVERTED.md), written by `node convert.mjs`), and its own, [`core-cases.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/core-cases.mjs).
- **The rules:** [`judge-core.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/judge-core.mjs), top: the seven that must hold in every case, and the design's rules at the table. What the core plays with has each character pinned to his player.
- **Waiting:** what the module being played cannot do yet makes the case wait, as a missing vault does. It is counted as **not run**, neither passed nor failed, and never put on record.
- **The one place to bind the new menu, card and Follow button is [`bind.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/bind.mjs)**: three steps (`go`, `answer`, `mode`), each with `built` (is it there) and `act` (do it), and `isEnd`, how a written end is told from Ctrl+Z. The names on the API in it are the table's proposal; change them there.
- **Does the judge notice?** [`judge.cases.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/judge.cases.mjs) plays a stand-in ([`puppet/`](../../foundry/module/pentaryn-movement/test/rigs/table/puppet/puppet.mjs), a plan over the socket on an open field, no search) through some cases and then makes it do one thing wrong at a time.

## Why it is quick

A table is loaded once and copied for every case. [`mother.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/mother.mjs) loads the server and some pages up to the point in Foundry's start where the world's documents are made (`Game#setupGame`), the same for every user and map ([`ready.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/ready.mjs)), and builds a few documents to warm the compiled code ([`warm.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/warm.mjs)). For each case it calls `fork()`: the copy is there in 10 ms with everything loaded, takes the case's world, seed, line and page speed, plays, answers and is gone. **Nothing is put back between two cases, because no case is ever played in the original**: no scene, token, door, timer, hook, cache or setting can leak from one to the next.

A copied table plays exactly what one of its own plays, to the millisecond: what a page read, drew and sent before it was handed out is made up for. Every wide and full run compares some, `--same <n>` as many as you like. What needs other pages gets them: other world settings (`party`, `settings`), a reload or a fifth player after the ready pages are used up load on the spot; another module version has its own mother.

Node has no `fork()`, so [`fork.c`](../../foundry/module/pentaryn-movement/test/rigs/table/fork.c) (short, and without headers of Node's) is compiled with `cc` into the temporary folder when first needed. Where that cannot be done (no compiler, not Linux, `TABLE_FORK=0`) every case loads its own table, as before, with the same results at about half the speed. `TABLE_WORKERS` or `--workers` sets how many play at once; the default is all threads but two, as far as the free memory goes. [`shortcuts.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/shortcuts.mjs) skips work of core's that has no effect (`TABLE_SHORTCUTS=0` does it all).

## Maps with a known answer

The judge above knows what must never happen. [`key/`](../../foundry/module/pentaryn-movement/test/rigs/table/key) also knows what should: it has its own answer to every question, worked out from the rules and nothing of the module's code.

- **The key** ([`answer.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/key/answer.mjs)): a plain exhaustive search over the squares. 5 ft a step in eight directions, difficult ground twice; walls, shut and locked doors, one-way walls; a Large fits where its four squares do; foes are walked round, friends through, nobody ends on anybody. It reads corners twice, because the book and Foundry differ: what the book's reading reaches, a token must reach; what even Foundry's does not, it never may. [`core.cases.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/key/core.cases.mjs) holds both readings to core's collision on real walls (and the module's own virtual map to the same, after random changes of walls and doors), and [`self.test.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/key/self.test.mjs) (in the module's suite, no Foundry needed) holds the key to 3,600 maps whose answer the building fixes.
- **The maps** ([`builds.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/key/builds.mjs)): mazes of rock and of thin walls, spirals, combs, halls, one-wide tunnels, rooms with doors open, shut and locked, pillars, closed islands, one-way walls, difficult ground; 10 to 150 squares a side. [`grid.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/key/grid.mjs) writes a map as a picture, so a failing one can be read.
- **The asks** ([`asks.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/key/asks.mjs)): one token, a Large, a party of 4 or 8 (Move party here or the GM's drag), a crowd of 24; to the far end, anywhere, close by, into rock, onto a foe, into a crowd; lines of 20 to 200 ms with jitter; now and then a second order or a door moved on the way. `--ask <map>.<n>` is the same from the same number.
- **The rules** ([`rules.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/key/rules.mjs), top) on top of the general ones: there when the key finds a way, no further than a tenth over its shortest; nobody where no way leads; "a door is shut" and "No route there" when they are the truth; a group gathers behind the leader, nobody left behind while there is room, nobody silent. Of a run something cut into, only "nobody where no way leads".
- **How it runs:** the categories it has something to say to (`single` `group` `party` `doors` `tight` `large` `changes` `line` `unreachable`) have hard maps of their own, `doors:h17` being number 17 of those, a map each ([`kinds.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/kinds.mjs) `hard`); the tiers, the baseline and the page treat them like any other case. `--key 30` plays 30 maps of the whole mix with 12 asks each, `--ask 17.4` one of those, told. Of each kind of new failure one is cut down: tokens, events, then the map itself ([`shrink.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/key/shrink.mjs)). The file it writes plays with `CASE=`; the cut-down maps of the named cases are in [`found.json`](../../foundry/module/pentaryn-movement/test/rigs/table/key/found.json).
- **Big maps** (`--big 100`, [`asks.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/key/asks.mjs) `bigAsk`): 100 and 150 squares a side, mostly mazes, ways of up to 500 squares, for one token, a Large, 4, 8 and 24; every third with token vision on (60 or 100 squares then: core's sight over thousands of walls costs minutes here). Among them Joe's jail cell ([`builds.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/key/builds.mjs) `jail`): start and goal side by side with a wall between, the only way round the whole map and back; or no way at all, or a shut door at the far end. They are in no tier, a map takes some 30 s; the named cases JAIL, JAILED, WARDEN and WARREN are. The runs are not made smaller when they fail.
- **What it does not judge:** walking through difficult ground in a straight line (core's own: the module searches only past walls); a Large that goes as far as it fits and says so; which of two equally good spots; fights and fog (the other kinds of run cover some of those).

## Speed of the module

`--perf 1` plays the cases of [`perf.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/key/perf.mjs) three times each and prints, against [`perf-baseline.json`](../../foundry/module/pentaryn-movement/test/rigs/table/key/perf-baseline.json), the page's planning work and its longest single block (counted in clock reads: they repeat exactly) and this machine's time for the same (noisy), with a warning where one got 30 % worse. `--perf record` writes the figures; do that on the version you compare with, `--module git:<commit>`.

**These figures compare one version of the module with another on one machine. They do not replace measuring in a browser:** there is no drawing in them, no GPU, no fog read-back and not the browser's engine settings.

## A case in five lines

An entry in [`cases.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/cases.mjs):

```js
  DOOR: { title: "a door opened by the player's own click",
    runs: [{ map: ROOMS, seats: ["a", "b"],
      steps: [{ who: "a", do: "door", door: "door", open: true }, { who: "a", do: "party", to: "x", at: 500 }, { who: "b", do: "click", token: "Hero 3", when: { walking: "Hero 3", squares: 2 } }],
      expect: { arrive: ["Hero 1", "Hero 2", "Hero 4"] } }] },
```

- **`map`:** `"vault"` or `"vault:open"` (the Flooded Dwarven Vaults with the live matrix's tokens), a playground station with its scenario (`"S07"`, `"S13:noround"`), a drawing in text (`#` rock, `.` floor, `1`-`9` heroes, `+` a shut door, `/` an open one, a letter a named point), or `{ sim: "tunnel", seed: 5 }`. `world` changes it: `at`, `heroes`, `without`, `change: { "Hero 8": { size: 2 } }`, `doors`, `add` (more tokens), `regions` (a scene link, costly ground), `follow: { c: false }` (for the core also `"follow"`, `"ask"`, `"never"`), `lines` (more walls and doors, `[row, col, row, col]` in squares, anywhere: `door`, `ds`, `dir`, `heights: [bottom, top]`, `name`), regions with `react: "bell" | "trap" | "door"` (they cut a way into several writes, or end it), `party: ["MT 2"]` (dnd5e's primary party), `settings` ([`worlds.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/worlds.mjs)).
- **`seats`:** players `a` to `d`; `chief`, a GM with a canvas who outranks the bot (`chief2` is his second tab); `helper`, a GM who does not. The bot is always there unless `bot: false`.
- **`steps`:** `party` (right-click, the menu entry), `api`, `drag` (`token`, `with`, `riders`, `waypoints`, `via`, `settle`, `shift`, `ms` a leg takes: 20 is a quick hand, `flick`: let go as it gets there), `select`, `click`, `clickUnder` (a token walks under the pointer), `clickDoor` (a press on a door's icon as a token passes), `door`, `wall` (raised; `then`: dragged elsewhere), `fight`, `turn`, `follow`, `tool`, `undo`, `put` (a macro's update, a teleport, or with `how: "walk"` a move that counts in a fight), `change` (fields of a token: its height, its size), `compare` (what a page has of a token otherwise than the server), `hurt`, `dim`, `stall` (a slow frame), `hide`, `remove` (a token is deleted), `offline` (`slept`: the machine slept meanwhile, and the page's own count of time stood still), `reload`, `leave`, `sit` (`loading`: ms his page takes to load), `view`, `activate`, `pause`, `arrow`, `wait`; and for the core `go` (`how`: `here`, `follow`, `ahead`, or `one` with `token`, a portrait), `answer` (the cat's card, `go: true` or `false`), `mode` (`to`: `follow`, `ask`, `never`). The first starts at once; the others `at` ms after the first is done, `early` ms after it began, or `when` a token is drawn `walking` so many `squares` from its start (`on` somebody else's page), or `writes: "Hero 5", n: 2`: as the n-th write of his walk is heard.
- **The line and the rest:** `latency`, `jitter`, `cpu` for all; `lines: { b: { latency: 300 } }` one person's; `timeOff: { b: 230 }` his server time is so many ms off; `bot: false` no headless GM; `others: ["wall-height"]` other installed modules, loaded from where they are.
- **`expect`:** `arrive` (on its spot, or named in a notice), `exact`, `stay`, `none`, `named`, `unnamed`, `told: { a: "regex" }`, `untold`. What that cannot say goes in `check(report, i)`. The general rules hold for every run without being asked for ([`judge.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/judge.mjs), top): no error or fallback, no wall crossed, nobody rests in anybody, all pages agree with the server, nothing left moving, everyone sent within 4 s, on a spot or named, a stop that stops, no member of a fight's group drag past its speed.

For anything stranger, write a test against the pieces, as [`live-bugs.cases.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/live-bugs.cases.mjs) does: `Table.open`, `table.sit`, `new Hand(client)`, `new Recorder(client)`, `table.run(ms)`, `table.until(done, ms)`. Two traps there: data handed to Foundry goes through `client.data({ ... })`, because each page has its own `Object` and Foundry takes only its own page's for plain data; and `drawn(token)` is where a token is painted, while `token.center` comes from the document, already at the end of the move.

## Is it like the game? The score

**66 of the 69 bugs that were tried show here in the version just before their fix, for the reason they were reported for, and are gone in the fix.** They come from the CHANGELOG, the plans and the feedback: seen in the live browser rounds of 0.4.0 to 0.12.0, at Joe's hands-on, or reported by a player. Bugs found by reading or by the older simulator were left out, others of those rounds were not tried, and every one that was tried is counted. 63 are entries of [`history.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/history.mjs), and `--history 1` proves them all again in about two minutes; the other three (V02, V09, V19) are tests in [`live-bugs.cases.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/live-bugs.cases.mjs).

| | Caught |
|---|---|
| Dragging, the hand | D-9, D-10, R2-7, R5-4, H1-04, H3-04, H3-13, HX1-01, S05.a, S05.j3, AR1-03, AR1-12, UsK0VE, D0, V02 |
| Groups | D-1, R2-1, H4-01, S1R1-07, AR1-05, AR1-09, AR3-01, HX1-02, S02.d, S6-V04, D8 |
| Narrow ways, routes, the page's time | TUNNEL, S05.p, S05.q, S05.i, S06.a, VAULT |
| Doors and walls | R2-5, R4-1, R5-1, R5-3, R6-1, R6-3, R7-1, R7-3, H1-01, V09 |
| Stopping | D-2, D-4, R2-9, R3-2, R3-4, R4-4, R4-5, H3-05, AR1-08, AR2-08, V19 |
| Fights | R4-3, R7-2, H3-01, HX1-04, S1R1-04, AR1-01, AR1-06, AR1-07, AR2-02, AR3-03 |
| Reloads, the relay | R3-1, R5-2, S6-V17 |

What speaks for it beyond the count: a repair that did not hold live does not hold here either (AR1-01: 0.8.3's, found out by the next live round), and a fix that cured half (D-4 cured the clicker's page, R4-4 the pages that watch) cures the same half here.

**Not caught, tried and given up:**

| | Why |
|---|---|
| H4-06, a stopped token drawn 780 to 1400 px away for one round trip | something drew the token anew while its stop was on its way; the record does not say what. A change of the scene, of the token and of its hit points, about 150 runs, did not |
| AR2-14, "reading 'position'" as the GM activates another scene in a group's walk | seen once, no stack on record; about 80 runs. Probably another module's or core's drawing, which is not here |
| AR3-08, a teleport undone by a later wave (1 live run in 3) | the live teleport was pentaryn-portals', which is not at the table; a bare displace, about 70 runs, stayed where it was put, but for those that crossed a click's stop on the wire (the fix does not change these) |

**Read the score for what it is.** It says the table *can* show such a bug, not that it would have *found* it: about 40 showed on the first scenario written from the record, some 22 more once the hand was as quick, the page as slow or the moment as exact as the record says, and six of those (H1-01, R3-2, R3-4, H4-01, HX1-04, AR1-08) only after trying some tens of moments. Four showed after the table itself was put right: R3-1 and R5-2 (a reload lost the tab's storage, and its page died at once) and S05.p and S05.q (the hand let go of tokens that were selected already).

The live matrix's figures it was set by or compared with: V04 before f3ab145c, 24 tokens, the first off 0.8 s after the click, the last 4.2 to 4.7 s after, here 0.8 s and 4.6 s; on 0.11.0 (`--case V02,V05,V25 --module git:movement-0.11.0-rollback`) 29 of 30 tight starts fail, four dragged into the carpet room leave 2 (live 2), eight leave 6 (live 3), an ally bars a single drag; the NE drag passes here, live it left 2 of 8 (the start places are not on record). S05.i: the page stood still 0.57 to 0.89 s live, 0.2 to 0.37 s here.

**The other way round: break the module on purpose, does anybody notice?** (2026-12-22, a second pair of eyes; the 42 changes were written down before any was tried: a dropped condition, a wrong flag, a forgotten call, one at a time, in all the glue and the cores.) The named cases, 40 seeds and 8 hard maps noticed 12; the module's unit tests 31; the older simulator none (it runs the cores only, 6 of the 42). Four of the 42 change nothing one could see (F4, C1, P2, P5 of that list: dead timers, a check made twice, a line FOUND 16 already spoils, a stamp the GM does not believe). Since then a rule and ten cases were added for what was missed, and 23 are noticed, 4 of them by no unit test. Still missed: the GM's own checks of what a player sends (no honest page sends such a thing: unit tests), another user's stop of a token in a doorway, two screens cutting one walker, a spot half in a wall, a wait for a relayed mate, walls a player has not seen yet, and an old drop's search that ends after a new drop. **So a green run says that what the cases walk through works, not that a change is safe: the unit tests stay as necessary as they were.** Try it again after a big change: a copy of the module with one line broken, `--module <folder>`.

A new bug seen live gets an entry in `history.mjs` with its fix: `shows` is what the judge says of it in the old version, `now` why the module of today is not held to it, `found` when it is back.

## What is real, and what stands in

| Part | At the table |
|---|---|
| Client | `public/scripts/foundry.mjs` and `vendor.mjs` (what a browser loads), PIXI 7 and its plugins, clipper, handlebars; its own start from `DOMContentLoaded` through `init`, `setup`, `canvasReady`, `ready` |
| Movement | all of core's and dnd5e's: `TokenDocument` move, checkpoints, pause, resume, stop, history; `Token` drag, path finding, constrain, animation; `TokenRuler`; edges and collision; the grids; vision polygons |
| Input | PIXI's event system, Foundry's mouse handler and keyboard manager, from pointer and key events on the page |
| Server | `dist/database` (the backend, every document class, permission checks, its semaphores) and `dist/components/activity.mjs` (who is online, `userQuery`, pause) |
| System, modules | `dnd5e.mjs`, whole, without compendiums; pentaryn-movement and pentaryn-pins |

Every stand-in that carries behaviour:

| Stand-in | What the real thing does | What this one does |
|---|---|---|
| [`dom.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/dom.mjs) | the page | elements, attributes, listeners, event dispatch with capture and bubbling; no layout, no styles, `innerHTML` makes only its first element, empty |
| [`gl.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/gl.mjs), `client.mjs` `#noPixels` | WebGL drawing | every GL call answers and draws nothing; a frame updates the transforms and tells `prerender` and `postrender`; textures are blank 100 x 100, the token ring's sheet is absent |
| fog (`client.mjs` `TableFog`) | explored fog is pixels read back from the GPU, and saved | a rule, `client.explored(point)`, by default true everywhere. A scenario has token vision off, as the live matrix has, unless it says `explored: "all"` (vision on, the map explored) or `explored: true` (vision on, explored are the squares whose middle a token has seen; Foundry's `explored` event follows half a second later); never saved |
| applications (`client.mjs` `#quietUI`) | render HTML | exist and answer `render`, no HTML; the scene controls prepare their tools, and [`hand.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/hand.mjs) `tool` calls the tool's own handler instead of clicking a button; notifications go to `client.toasts` |
| [`clock.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/clock.mjs) | time, frames, timers | one virtual timeline; each page's wall clock is a second or so off the server's (`SKEWS` in `table.mjs`). Work costs time through `cpu` (ms per `performance.now()` read), or an 8 ms slice would never end; a page that spent time is busy that long. A hidden tab has no frames and its timers run once a second, as in Chrome; `scheduler.yield` and a `MessageChannel` go on at once. Not here: the 4 ms Chrome puts between `setTimeout(0)`s that follow one another |
| [`net.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/net.mjs) | socket.io over a WebSocket | in-order delivery per connection as JSON, `latency`, `jitter` (each person's own, if `lines` says so), a server time that is off by `timeOff`, `delay(event, args, way)`, acknowledgements and their timeouts; `offline` and `online` (own emits wait, the server's are lost, and the same socket comes back, where the real server makes a new one), `leave` |
| [`server.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/server.mjs) `seat`, `vend` | logins, sessions, `World` | a client is seated as its user; the world payload is put together from the real documents' `dump()`; `template` requests answer an empty element |
| a module's socket (`server.mjs`) | the server relays `module.<id>` for a module whose manifest says `socket: true` | the same: to the `recipients` named, the sender only if he is one, else to all others; the sender's id added; in order |
| reload ([`table.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/table.mjs), `client.mjs` `leave`) | the browser loads the page again | `beforeunload`, the line closes with it (socket.io's `closeOnBeforeunload`), the old page's timers run on for 250 ms, `pagehide`; 2.5 s after the key the same user sits down in a new page with the tab's localStorage and sessionStorage |
| [`memory-level.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/memory-level.mjs) | LevelDB on disk | the same `abstract-level` interface over a Map |
| jQuery, AudioContext | | absorb every call |
| dnd5e's spell list registry | reads journal compendiums | registers nothing |

Not here at all: other modules (but those a case names in `others`: Wall Height is tried), compendiums, file storage, audio and video.

## Limits to keep in mind

- **It proves logic, order and timing, not feel.** Smoothness, real frame times and GPU cost still need the browser rounds.
- **`cpu` is a model.** Work that never reads the clock is free (S05.i above: a third to two thirds of the live time). A page's work is counted in clock reads, not measured. The default (0.12) is set by one live figure (V04 above), so plan times here are about right for that page, but no budget is judged on them. `longest task` in a run's story is the most a page worked in one go, in the same measure: a lead for a profile in a browser, not a measurement. At four times that (`--cpu 0.48`) being late is only reported.
- **An undo is drawn straight through walls** (`undoStraight`) and puts a token back on a place somebody took since: that is core's own undo. A stop heard late puts a token back in one leap, sometimes past a corner or back over a one-way wall, however short the leap (`snap`). Both are reported as soft, not failed. So is `missed`: a page whose line dropped never hears of the moves of that time and draws the next one straight from where it last had the token, core's own too (`table.cases.mjs`).
- **What a soft line hides:** two people sending tokens to one spot in the same moment, a member nobody named after something cut into the order. Read them now and then.
- **A finding is a finding once it is checked.** Look at the picture, then at the code. Of the generated failures looked at while this was built, more were the judge's or the hand's than the module's.
- **Node 24 never frees a context that held ES modules:** each table leaves about 100 MB behind. A copy ends with its case; where every case loads its own, the pool ([`pool.mjs`](../../foundry/module/pentaryn-movement/test/rigs/table/pool.mjs)) replaces a process after five. Keep a `*.cases.mjs` file under about eight tables.
- **The other modules are not here** (portals, Argon, Dice So Nice, ties' badges): what they draw or write onto a moving token is one way a live bug still gets past this.
- **A version test needs its commit** in the checkout (`git archive`): in a shallow clone, or after a squash, those tests skip and `--history 1` names them. Every version from 0.3.0 on starts here on core 14.370 and dnd5e 6.1.1.

Open bugs it found: [`FOUND.md`](../plans/movement-table/FOUND.md).
