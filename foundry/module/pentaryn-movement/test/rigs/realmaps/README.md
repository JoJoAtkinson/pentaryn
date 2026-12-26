# The real maps

The hardest real maps for walking that are installed here, with asks whose answers are known without the module's code. The mazes of `../extreme/` are made to break an engine; these are drawn by people, with gaps, posts and leaning doors nobody planned.

**Nothing of the maps is in this repo.** They are bought or private. A case names module or world, scene id and level, and holds squares, door ids and lengths of its own; the walls are read when it is played, from a copy of the database (the original may be open in the running server and is never opened). A map that is not installed, or whose walls were changed since (`print`), is skipped and named. Pictures are written to `.tmp/pentaryn-movement/realmaps/`, which git ignores: leave them there.

```
make foundry-movement-rig RIG=realmaps ARGS="play --only VAULT"      the whole module at the table (below)

play [--fog off|all|path|seen] [--only ...] [--workers 4] [--pictures]
[--engine way] [--only VAULT,ICE.party,real] [--out result.json] [--pictures]      the path system alone
--self                    the self-tests in full, about a minute; a short part of them runs with the module's suite
make [KEY,KEY]            work the cases out again, after a change of a map or of a body's size (all: about ten minutes)
pictures                  the contact sheet and one picture a map
rank                      every walled scene here, measured and sorted (about four minutes)
```

`WAY=<folder>` plays another version of the module's `way/`. VAULT alone takes seconds; all 27 maps some minutes for the path system, far longer with `play`.

`FOUNDRY_APP_ROOT`, `FOUNDRY_DATA_ROOT` as for the table; `REALMAPS_TMP` says where the copies go (the system's temporary folder), they are removed after reading.

## Files

| File | |
|---|---|
| [`sources.mjs`](sources.mjs) | finds and reads the scenes; one level of a scene as lines in squares: `levels`, the Wall Height module's own rule (a token of 6 ft on the level's floor), doors, one-way walls, the grid's shift |
| [`solve.mjs`](solve.mjs) | the solver: is there a way for a disc of this width, and how long |
| [`answer.mjs`](answer.mjs) | its three readings: `yes`, `no`, `unsure` |
| [`measure.mjs`](measure.mjs), [`rank.mjs`](rank.mjs) | how hard a map is |
| [`chosen.mjs`](chosen.mjs), [`make.mjs`](make.mjs) → [`cases.json`](cases.json) | the chosen maps, how their asks are picked, and the asks with their answers |
| [`asks.mjs`](asks.mjs), [`judge.mjs`](judge.mjs), [`run.mjs`](run.mjs), [`engines/`](engines) | playing them. An engine has the interface of `../extreme/engines/own.mjs`, and an ask its form |
| [`table.mjs`](table.mjs) | the same asks as scenarios for `../table/play.mjs`, with real Foundry clients |
| [`self.test.mjs`](self.test.mjs) | runs with the module's suite, in full with `--self`: the solver against formulas and random walls, the judge against faulty engines, some recorded answers worked out again |

## The answers

A body is a disc as wide as its narrowest gap. **Whether** a way exists is not asked of a raster: walls that stand closer than that get a bar between them, and a point's walk that crosses no wall and no bar exists exactly when the disc's does. A one-way wall and the map's edge have no thickness, and only the body's middle may not cross them; where one lies nearer to a wall than the body's half that stretch is shut from both sides and joined to the wall, or a body would slip between the two. **How long** is a bracket: `far: [least, most]`, usually 2 to 4 % apart. Three readings:

| | |
|---|---|
| `yes` | open at the body's size (Small 1 ft, Medium 1.5, Large 4), all of it on the map: an engine must find it |
| `no` | shut even for a body a hand (4 inches) narrower whose middle alone stays on the map: it must refuse |
| `unsure` | between the two: a gap honest readers differ on. Its width in feet is in `gap`; either answer passes, and the run says which it was |

The judge asks of every way: no wall, shut door or undiscovered secret door crossed, no one-way wall against its direction; no nearer to a wall than the body needs, less a sixteenth of a square; it ends by the goal; at most 1.6 times the shortest (as in the extreme set; the ratio is always printed; for an unsure gap the shortest is the way through the widest gap there is, since an engine may refuse a narrower one). **Wherever somebody ends, by the goal, at a shut door or below a ledge, it is on a square of his own**; who is told there is no way keeps the square he stands on. "No route" only where there is none; where a shut door is why, a walk up to a door he can reach (the first within a square and a half, each next where there is room or a square behind the one before him) or a word about it; of a secret door never a word.

## The asks

Realistic: `party` (4 to 6 from an entrance, the walk of 15 to 60 squares with the most doors and corners), `retreat` (five from about the last room back), `next` (the room next door), `large`, `toobig` (a Large to where it does not fit), `shut` (a door on the way is shut), `secret`. Unreal: `corners` (farthest place to farthest place), `doors` (every door shut that can be while one way is left), `scattered` (eight from eight parts of the map), `crowd` (24), `again` (a second order halfway). `height`: a walk over walls that Wall Height leaves out on this floor. `slip` is a hole that a line passes and a body does not (Foundry's own wall test lets a token through there), `doubt` an unsure gap. A map has those it has a place for.

**Realistic means on ground.** Walls do not say where there is any: lava, sea, a cliff's air and the dark round a building are as open as a floor. `off` in `chosen.mjs` lists such areas, read by eye from each map's own picture with the asks drawn over it; a realistic ask begins, ends and walks outside them (a self test holds the recorded ones to it). Water one can wade is not listed. On ROOFS people do walk on roofs.

## How they were ranked

Fourteen figures, each map's place among all: walls; the farthest walk; its turns and how far it winds round one way; the worst walk against the straight line; share of the squares lost to a body 2.5 ft and 4 ft wide; short walls (curves); walls off the grid; doors in a row; places that only a line gets into; levels; size; doors. The chosen are not the first of that list (many maps are one floor plan in several weathers) but the worst of each kind. In a drawn cave the rock behind the cave's line is a region too, as long and as winding: the part people play in is told by its lamps and by doors with the part on both sides. Where that chose wrong (three maps) `inside` in `chosen.mjs` names a square of the right part; it was found by how flat the map's picture is under each part. Three were added for what the rest lacks: CRYPT (the harder drawing of CATACOMB's plan, with whole walls for one-way ledges), ROOFS (53 walls left out for their height) and CROSSROADS (25 ft to a square; nobody is a square wide there, and it has no Large). On the other 26 maps no wall is left out for its height. In `.tmp/realmaps/ranking.json` the three still stand with the figures of the wrong part.

## At the table

`../table/maps.mjs` reads `{ real: { source, scene, level } }` through `sources.mjs`, so every ask is a scenario of the table (`table.mjs`, by the new core's rules): up to four players with a pinned hero each, the fifth to eighth hero their summon; a party is player a's *Follow me here*, a single hero *Move here*, a Large one and a crowd the GM's *Converge here*. `play.mjs` plays them and adds to the table's judge that whoever has a way arrives, and that somebody stands before a shut door with no way round.

| `--fog` | |
|---|---|
| `off` | no token vision: everything is known |
| `all` | token vision, all explored |
| `path` | only a corridor 2.5 squares either side of the shortest ways is explored: he has been there |
| `seen` | nothing but what the tokens have seen themselves; nobody is asked to arrive |

A full set of 315 asks takes a quarter of an hour with `off` on four workers; with token vision the big maps are several times slower (the 146 realistic ones: 8 to 30 minutes on a busy PC).

## Not covered

One level at a time: nobody takes the stairs, and regions (teleports, difficult ground) are left out. The tokens standing on the scenes are left out. Two of the scenes have no square grid and are not used.
