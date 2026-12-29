---
title: Moving tokens — dragging, followers, the right-click menu, stopping
status: active
last_modified: 2026-12-26
tags: [foundry, module, pentaryn-movement, movement, pathfinding]
---

# Moving tokens (pentaryn-movement)

**Read this when:** a dragged token takes a strange route or will not go round a wall; a summon, familiar or pet does not come along (or should not); "Follow me" / "Stop following"; somebody stayed when the party was sent; a moving token will not stop when clicked, or stops in the wrong place; a token will not walk over a dead creature. **Not this file:** the right-click menu itself (who sees it, Gather, Teleport) → [`pins.md`](pins.md) · ghost movement, own tokens on top, the API, every patch → [the module README](../../foundry/module/pentaryn-movement/README.md) · a bug about order, timing or permissions → [`movement-table.md`](movement-table.md) · why it is built so → [`../plans/movement-core-2026-12.md`](../plans/movement-core-2026-12.md)

> **0.13.1** (branch `movement-review/main` until Joe merges it; `main` carries 0.11). The page describes 0.13.

## At the table

- **Drag one token.** The ruler shows the way round walls, through open doors only and round foes one can see; let go, and it walks that way. Everybody may drag what he owns. Where no way leads there it ends where it can (up to a shut door, beside a rock) and the ruler marks the rest as out of reach. Marked waypoints (F) are kept.
- **The map of a drag is the one at pick-up.** A door that opens or shuts meanwhile does not change the line. Let go, the drawn way is checked once: where a shut door, a new wall or a foe he can see is on it now, nobody moves and he is told "That way is no longer open"; pick him up again and the line knows the new map. A change off the way does not matter.
- **The first drag** has its map read beforehand, while the page is idle: for the token under the pointer, the one selected, or your own hero (a GM with nothing selected: only the one under the pointer). Pressed the moment a page has loaded, the line can still take a little.
- **No grid outside a fight,** the GM included. Dragged, sent by the right-click, or put there by *Gather* or a teleport, a token rests exactly where it was sent, not on a square. The arrow keys step one square and keep the place in it; a step a wall cuts short is not taken. Shift and a drag puts it exactly there, also on somebody. A token pasted, or dropped from the sidebar, stays where it is put too, also during a fight until it joins the encounter.
- **Drag several.** Tokens that do not follow each other are dragged as Foundry drags them. Of a leader selected with his followers only the one under the hand is dragged; the others walk after it.
- **Nobody living rests on another**, outside a fight: whoever stops in somebody's circle, by whatever kind of move, steps beside him a moment later; with no room he stays. Hold **Shift** as you let go to stack on purpose (a rider). **Tokens already on each other and moved together stay so**, without Shift: a rider and his horse dragged as one selection; put on somebody else, both step out of him as one. The dead, loot, markers, hidden and Secret tokens and other heights do not count. Ctrl+Z puts him back exactly where he was, and a foe the player does not see never causes a step (so a hero the GM puts on a foe stays there). Nor does **a monster the GM puts on a creature the players do not see** step aside; on a creature they see and one they do not, it steps out of the first as if the second were not there, and may rest on that one.
- **Click a walking token to stop it.** Whoever gave the order, and a GM, stop everybody in it; anybody else only his own. They stop where they are and step apart if they stand on each other. The next click or drag sets out from there; nothing takes the old way up again. Of two orders for one hero the one asked for last counts.
- **Right-click the map, a player, out of a fight:** *Move here* (you, or the token of yours you selected, and who follows it), with the feet and whether a shut door is as far as you get; *Follow me here* (the party behind you), *Go on ahead* (all but you), or one portrait. Each player's sheep / cat / wolf button says whether he comes, is asked, or stays; a GM has the same button for him on the token buttons of his hero (it works while he is offline, and he can change it back). The heroes shown are those of the floor your own hero stands on. Whoever stays is named with the reason.
- **Right-click the map, a GM:** with tokens selected, *Converge here (N)*, or on a creature *Converge on … (N)*: each finds its own way there, or to a place round the creature; one Ctrl+Z takes it back. With nothing selected he has *Follow me here*, *Go on ahead* and the portraits. With two or more selected, a right-click on another token keeps the selection and opens this menu; *Token buttons for …* in it, or Shift and a right-click, gives the usual buttons.
- **Ground a player has not explored:** his way uses only what he has explored or sees now. A click beyond it takes him as far as that goes ("You haven't seen the rest of the way. Go on from here."); click again from there. Somebody he calls from a place he has never seen comes all the same; to a spot the caller has not seen either, only where somebody else goes, and as far as that one gets. A GM knows the whole map. A secret door is a wall, and nothing is said of it.
- **A shut door is nearer, an open one leads there too** (ground he does not know): the first click goes up to the shut door and stops. Click again and he goes the long way, by the open doors he knows; stopped on the way, the next click takes him on. Never by itself, and each hero for himself. A shut door a long way off (more than twice the straight line and 5 squares) comes after a shorter way towards ground he does not know; it is walked to only where there is no other way.
- **While the game is paused** nobody is sent, and a pause stops everybody where he is; nobody goes on by himself afterwards.
- **Drop it on him and it follows.** Outside a fight, a pet or a hero dropped on a hero follows him from now on ("… now follows …") and rests beside him; drag it off by itself and it stops. Players do it with what they own, the GM with anybody's hero or pet. A pet is a token a player owns, a summon, or one that was told to follow before (the paw, once, for a pet only the GM owns); a monster dropped on a hero does not follow. A hero who follows comes along each time his leader moves, as a lone wolf too. With **Shift** he is put exactly there, and follows as well.
- **The GM takes a leader through a wall** (Unconstrained Movement on): those who follow him go through it too, and rest on his side.
- **Follow me.** On a token's own buttons (right-click it), the paw: it follows your hero from now on; with others selected, those follow this token. It comes along on a drag, the keys, *Move here*, party moves, *Converge*, teleports and *Gather*, takes its own best way and ends beside its leader. By stairs or a teleport to another place or floor of the same map it is put beside him too, as between maps (a character as leader, [pentaryn-portals](../../foundry/module/pentaryn-portals/README.md) and a GM logged in, not in a fight). Press again to stop. **Drag it alone and it stays where you put it** (you are told), until you press the paw again; while its leader is on another floor it goes on following.
- **Who follows without being told:** whatever a character summoned that walks or flies. Placed spell effects have no speed and stay. A pet that nobody summoned follows only once told to.
- **Left behind a shut door** it is named, still follows, and comes the next time its leader moves.
- **Doors and walls:** a door that shuts, or a wall that rises, ends the walks across it, before it.

## In a fight

- Players have no movement lines on the right-click menu: they drag, or use the keys. Dragging is Foundry's own, with the ruler's way round walls for one token.
- The GM's *Converge* stays, for whoever is selected, on anybody's turn: whole squares, the feet counted, and "Too far" only warns.
- A follower moves for itself and keeps following: when the fight is over it walks back to its leader.
- **Into a fight, onto the grid.** Whoever is put into an encounter, rolls initiative, or is in one that begins, heroes, monsters and hidden ones, on any map, goes onto the nearest free square on his side of the walls and shut doors, onto no stair, portal or trap he was not in while there is another. With none free he stays where he is. From then on dragging him is Foundry's own, square by square, also before the encounter begins. Who is not in it stays loose. When it ends nobody is moved. The page of the active GM does it (on BOSS the headless one).
- A fight that begins stops every walk; Next Turn stops whoever *Converge* still has walking.

## Switches (Settings → Pentaryn Movement)

| Setting | |
|---|---|
| Movement help for the table | the GM's one switch, also the route icon in the token tools. Off: plain Foundry dragging, no followers, nobody is sent, nobody put on a square. Ghost movement has its own switch |
| Drag pathfinding | whose drags of one token go round walls: Everyone / GM only / Off |
| Who may send the party | Everyone / GM only / Off |
| How close heroes stand | how far they may overlap at rest, out of a fight |

## When something looks wrong

1. **Alt+W** right after it files the last ten seconds as a bug report.
2. *It does not go round the wall:* is *Drag pathfinding* on for him, is the ghost button on (then it goes straight), has he several selected, is the scene without squares, or the GM's unconstrained tool on? `game.pentaryn.movement.plan({ how: "here", x, y, token })` says what the core would do and why not.
3. *It does not come along:* `game.pentaryn.movement.leaderOf(token)`. `null`: press the paw. A hidden token, or one on another floor, does not come.
4. *A spell's hand or wall comes along:* it has a speed on its sheet (Arcane Hand has 60 ft); *Stop following* on it.
5. *The summon stays behind at a portal:* portals ask the same link; see 3.
6. After an update of Foundry or dnd5e: `game.pentaryn.movement.selftest()`.

## Known limits

- One Ctrl+Z takes back a drag and the followers this page moved with it. After the keys the followers' walk is an entry of its own. A follower another player's page moved is that player's to undo.
- Moves by the keys, in a fight, and of several dragged at once are Foundry's own: a click does not stop them.
- A slime squeezes through gaps from about 0.8 ft, not less: the search looks at sixteenths of a square.
- The hero of an absent player, moved by the headless GM, stops before a low wall that Wall Height would let him pass.
- A region that reacts to entering ends a walk at its edge, harmless or not.

## The table

`make foundry-movement-rig RIG=table` plays the module's own unmodified code on real Foundry 14 and dnd5e clients and Foundry's real server code, in memory, on a virtual clock: the headless GM bot, a GM with a canvas, up to four players, real right-clicks, drags, doors, fights, undo, reloads, hidden tabs, a line with any latency. No browser and no live server, so it is safe at any time; it reads the installed app's files, so it runs only where Foundry is installed. The first place to go with a movement bug that is about order, timing or permissions, before a live round: write it as a case, see it fail, fix it, see it pass; and keep it, in `history.mjs` with the fix it had. It does not show feel, real frame times or GPU cost.

- No argument climbs: `--tier glance` (66 cases, half a minute), `wide` (all named cases, the vault matrix V01-V26 among them, the bugs the module had, and 625 generated), `full` (12,000), and stops where something fails that is neither on record nor a known bug. While working on one area: `--category doors,stopping` (14 categories). It ends in one page: per category, then the failures by cause with the smallest example and the command that plays only those (`--cause <id>`). `--fresh` plays unseen seeds.
- One case, told with a text picture of the map and the ways walked: `--seed doors:17`, `--seed 48` or `--case V09`. `--module git:<commit>` another version of the module, to see whether an old one had the bug; `--latency 300`. After a fix, `--baseline` puts the new results on record. On BOSS run long ones through `foundry-share.sh heavy <who> --`.
- Hard maps (mazes, rooms and doors, one-way walls, difficult ground, up to 150 by 150) whose right answer a separate key knows from the rules are part of every tier: `--seed doors:h17` is one, `--key 30` plays 360 of the whole mix. A failing one is cut down to the smallest map that still fails.
- `--history 1`: the bugs the module had, each in the version before its fix, where it must show, and in the fix: 66 of the 69 tried are caught. `--perf 1` compares planning work and the longest block with stored figures and warns at 30 % worse: it compares versions, it does not replace a browser measurement.
- How to add a case in five lines, what is real and what stands in, and which live bugs it was checked on: [`movement-table.md`](movement-table.md). The open bugs it found: [`FOUND.md`](../plans/movement-table/FOUND.md).

## The playground

The ZZ Playground is the test bed in the world: ZZ actors, one scene, three macros, one journal; nothing real is touched. **Its suite and the vault matrix (`automation/browser-test/movement-playground/suite/`, `vault/`) drive the 0.12 module and were not converted to 0.13.**

- **The scene:** `ZZ Playground`, 100 by 125 squares (0.12: a fifth row), no art, global light. Seventeen stations, four to a row (S01 open field, S02 arena with a target to swarm, S03 a one-wide tunnel, S04 twenty monsters in a tunnel, S05 the spiral C stair, S06 passage shapes, S07 doors, S08 an unexplored room, S09 a dead end, S10 a narrow bridge, S11 mud, S12 one-way walls, S13 a door too narrow for a Large, S14 a two-way lane, S15 a crowd behind a wall, S16 a fight yard, S17 Move party). Each station has a drawn title and instruction, its own heroes (Player8A owns Hero 1-4, Large, Huge, Slow Hero, Fast Hero 1-3; Player8B owns Hero 5-8, Tiny, Horse, Rider; S17's Party Hero 1-2 are Player8C's and 3-4 Player8D's) and named drop points. View it, do not activate it. The station table is `automation/browser-test/movement-playground/pg/stations.md`.
- **The reset:** the journal `ZZ Playground` links the macros (a click on a macro link runs it); the macro folder `ZZ Playground` holds `ZZ PG reset: paths (vision off)` (the default: token vision off, fog off), `ZZ PG reset: sight (heroes only)` (vision on, fog explored and wiped, sight on the player-owned heroes only) and `ZZ PG scenario...` (a dialog: station, scenario, mode). A reset puts every token of the chosen station back on its start square, restores doors, regions and scenario walls, deletes the scene's combats, clears movement history and removes stray tokens. Run it on a page that has a canvas: the headless GM page (`Claude`) has none, so use a real GM tab or the suite's harness.
- **Rebuilding:** `pg/gen.py` writes `stations.json`, `stations.md`, `build.js`, `reset.js`, `install.js` and `verify.js` from one description; `build.js` rebuilds the scene (it deletes only the scene named ZZ Playground), `install.js` the macros and the journal, `verify.js` (`run-verify.sh`) checks the geometry (556 checks on the last run). They are bodies of async functions: run them with eval-js on a GM page.
