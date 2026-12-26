# The extreme set

Mazes far beyond any map anybody will play on, to push a finished engine until time or memory gives way, and to look at. Each has a known answer that shares no code with the module. No Foundry is needed for any of it.

| Maze | What is hard about it |
|---|---|
| `jail` | start and goal are two cells with one wall between them; the way leads out, through every block of the prison, and back in |
| `warren` | from the middle room out to the rim through a round maze, and all the way back in to the room's other half |
| `gathering` | eight mazes wound into each other round one goal room: eight heroes, not a step shared until the goal |
| `helix` | a spiral round seven spirals, each round seven more; every one is wound two or three times into itself, out of short straight walls, with blind arms beside the true ones, more or fewer in each whirl as the seed has it; one way through all of them |
| `gorge` | long, all bends, walls at any angle, long dead ends, now and then two ways that meet again |
| `masterpiece` | out of a warren, through every block of a prison of straight, rugged and twisted mazes, whirls and whirls of whirls, and back to the cell next door |

`make(name, difficulty, seed)` in [`mazes.mjs`](mazes.mjs); the difficulty can be raised without end (more of everything, and narrower, never under 2 ft or so: a Medium body needs 1.5 ft).

```
make foundry-movement-rig RIG=extreme ARGS="--engine core --maze jail --grow 1.5"     climbs until something gives way (options: top of run.mjs)

--self                                        the self-tests in full, about a minute; a short part of them runs with the module's suite
draw --maze helix --difficulty 4              pictures: the maze, its solution, the scattered party (PYTHON= one with cairosvg)
answers [--write]                             the answers, and answers.json after a change of a generator
explored --maze jail --difficulty 1,5         who has explored a part of the maze only (top of explored.mjs)
table --maze jail                             played at the table, the whole module and real pages (needs the installed app)
```

**How long:** a climb runs until a minute an ask or 4 GB is not enough, an hour or more for a maze; `--to 3` ends it early. Exit 1 where an answer was wrong or the engine broke, not where time or memory gave way.

No picture is in the repo: `draw` writes them to `.tmp/pentaryn-movement/extreme/`. Good ones to show: `gathering` 5 (the party), `helix` 4, `jail` 6, `warren` 8, `gorge` 3, `masterpiece` 2.

## The answers

- **By building:** every maze is drawn round a way that is known before anything is searched. `proof` walks it and checks the room along it, so that there is a way needs no search to believe. Each has openings nobody can do without (`gates`); shut one and there is no way: the twin.
- **By the key** ([`key.mjs`](key.mjs)): the shortest way for a round body of a given size, on the walls as lines. It gives two lengths with the truth between them, under 1 % apart on the answers on record. It looks at everything that can be reached, and in a passage hardly wider than the body it measures ever finer, so its No is a No for all but a body that fits by less than about a ten-thousandth of a pixel.
- **By a raster** in the test, a third reckoning, on the smallest mazes.

The asks ([`asks.mjs`](asks.mjs)): `one`, `four`, `eight` from one room, `scattered` (eight, each elsewhere), `again` (a second order halfway), `door` (shuts ahead of them), `sealed` (the twin), `crack` (one hero, and a crack a foot wide in the wall where whoever fits through saves the most: a body too thin takes it, in every kind of maze). In all mazes but the gathering there is one way through, so the scattered soon walk on each other's; `own` says how far each goes alone.

## An engine for the runner

`export default { name, sheet(map), plan(sheet, { heroes, goal }) }`, described in [`engines/own.mjs`](engines/own.mjs), which is the key itself standing in. [`engines/broken.mjs`](engines/broken.mjs) is that with one fault at a time; the judge must notice each.

The judge ([`judge.mjs`](judge.mjs)) asks:

- a way where there is one and none where there is none, no wall crossed
- **every gap wide enough.** A gap a hand (4 inches) or more under the body's width is refused. One that falls short by less is only told, as a note, and so is a way that is shorter for it: the plan leaves that open
- **no nearer to one wall** than tiny squares, 16 to a square, make it: 0.38 ft for a Medium, who needs 0.75
- from where he stands (a way that begins elsewhere is wrong, and nothing is said of its length) to a place of his own, each as near the goal on foot as the free ones are, with a square and a half to spare. Heroes rest loosely (the design, "Loose resting and push-apart"): **nobody in another's circle**, 70 % of a token wide, where there was room to be clear of it
- **a shut door in the way is a goal like any other:** the place right before it. Up to it, clear of each other, not there and back. "None, a door" is right only for one who stands there already
- no longer than 1.15 times the shortest and a square. The new engine, which keeps to the middle of a hall where the key cuts every corner, needed 1.07 at most and never the square (2026-12-24, small mazes of each kind)

Where an engine's own way, with room all along, shows that the key is wrong, the judge says that (`key`) and the engine is not blamed. An engine that ends the process early counts as a crash of the engine.

How far the key itself got as the engine (BOSS, 2026-12-23, other jobs running, 4 GB), time giving way first each time:

| Maze | Held | Gave way |
|---|---|---|
| `masterpiece` | 8 (292 x 292 squares, 377,000 walls) | 11 (394 x 394, 724,000 walls), 60 s an ask |
| `helix` | 10 (423 x 418, 301,000 walls) | 11 (1008 x 1003, 1.4 million walls, 3 GB), at the door, 120 s an ask |
| `warren` | 62 (272 x 272, 256,000 walls) | 93, 60 s an ask |
| `gorge` | 27 (2659 x 60, 309,000 walls) | 41, 60 s an ask |
| `jail` | 57 (344 x 344, 432,000 walls) | not driven further |
| `gathering` | 41 (220 x 220, 169,000 walls) | not driven further |

All of this is from before the judge of 2026-12-24 (one square by overlap, 1.15, the ask `crack`). What held was played again after the judge and the key were made stricter the day before; except for the helix, the levels that gave way were not. These say that the runner and the key reach that far, nothing of the module.

The movement core (0.13, `engines/core.mjs`; BOSS, 2026-12-24, 10 to 18 other jobs running, so times are high). Every answer it gave was right, all eight asks, sealed twins too; only time and memory gave way:

| Maze | Last level right within 60 s an ask and 4 GB | Slowest plan, memory | Then |
|---|---|---|---|
| `helix` | 10 (423 x 418 squares, 301,000 walls; `one` and `sealed` only, 8 with all asks) | 8 s, 1.3 GB | **memory first**: 11 (1008 x 1003) finds the way in 33 s and passes 6 GB on the sealed twin; 12 passes 4 GB at `one` |
| `gorge` | 27 (2659 x 60, 309,000 walls) | 21 s, 1.2 GB | time: 41 (5432 x 81) over 60 s at `eight`; right in 84 s when it may |
| `masterpiece` | 8 (292 x 292, 377,000 walls) | 33 s, 1.3 GB | time: 12 (428 x 428) over 60 s at `eight`; right in 62 s when it may |
| `jail` | 62 (373 x 373, 510,000 walls) | 58 s, 2.4 GB | not driven further |
| `gathering` | 93 (482 x 482, 810,000 walls) | 15 s, 3.3 GB | the set itself: 140 cannot be built with seed 1 |
| `warren` | 140 (600 x 600, 1.2 million walls) | 26 s, 3.1 GB | the set itself: 210 cannot be built with seed 1 |

One way longer than some 610,000 squares was "No route there" then: the cost of a way was a whole number of 31 bits (a square is some 3,500 of it). Since 2026-12-25 it has 32, and on a sheet where that could fall short it is counted in floats, with twice the memory for it.

[`leaps.mjs`](leaps.mjs) has the smallest cases of what the walks showed at the table (the case `SLOWDOOR` keeps them), two tests in `plan.test.mjs` those of the partly explored maps. All are mended since 2026-12-25.

Do not edit a file here while a climb runs: each level loads them anew, and the asks and the judge would then speak of two mazes.

## At the table

[`../table/maps.mjs`](../table/maps.mjs) knows the maps by name (`"extreme:jail:2"`); [`scene.mjs`](scene.mjs) makes an ask a scenario of the new core's, for `sealed` and `crack` on the twin; [`table.mjs`](table.mjs) plays them and judges twice, by the table's rules and by this set's judge, with the ways the pages wrote. One maze a process: pages stay in memory.
