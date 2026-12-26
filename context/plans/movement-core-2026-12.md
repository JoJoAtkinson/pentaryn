---
title: pentaryn-movement 0.13 — one system for every move
status: agreed by Joe 2026-12-23, being built on branch movement-core/main
last_modified: 2026-12-23
tags: [foundry, module, pentaryn-movement, movement, pathfinding, plan]
---

# One system for every move

**Read this when:** building or reviewing the new movement core. **Background:** Joe's words and the measurements in [`movement-core-notes-2026-12.md`](movement-core-notes-2026-12.md); the menu and the cat's card in [`movement-commands-2026-12.md`](movement-commands-2026-12.md). Where they differ, this file wins. It replaces the engine of [`movement-party-2026-12.md`](movement-party-2026-12.md).

[J] Joe decided. [C] proposed, open to the reviews. [T] seen working in the trial (`movement-spike/core`, `movement-spike/clock`).

## In one paragraph

Somebody asks for a move. The asker's page works out everybody's way and resting square on a sheet of tiny squares made that moment. The click sends the finished plan and a start time to all, in one message. Each player's own page writes its own hero's walk, once. From the plan and the clock every page knows where everybody is. Whatever interrupts is one thing: this walk ends here. Then each settles on the nearest free square. One hero is a party of one, the GM's drag is the same request, and a fight is the same walk with its cost counted.

## Rules at the table

| Rule | |
|---|---|
| Players right-click: **Move here** (only me), **Follow me here**, **Go on ahead**, a portrait to send one person | [J], *Move here* [C] agreed |
| Players do not drag, not even their own token: it stays put, "Right-click where you want to go." Arrow keys work as in core | [J] |
| Only the GM drags, one token or many. No marked points | [J] |
| Who answers: heroes pinned, on this map and level. Sheep goes, cat is asked, wolf stays | [J] |
| Each player's page moves its own hero. The GM is not needed. The GM bot's page moves only heroes with no player online | [J] |
| Everybody starts at once; overlap is fine on the way; each rests on a square of his own | [J] |
| The giver's click on anyone in his order, his own hero included, stops all (in *Follow me here* he is the leader). Anybody else's click stops his own hero only. The GM stops all of an order | [J] |
| Two on one square: who clicked stop keeps it, else who got there first; the other steps to the nearest free square | [J] |
| A door is shut for a walker when it is shut on the page that moves him. He walks up to it and stops. Others may see him pass like a ghost; no pull-back | [J] |
| A fight starts: all stop, each on a square of his own. In a fight no party commands; a player moves on his turn with *Move here* | [J] |
| A player drops out: his hero finishes; the GM bot ends the walk at a door that shuts in the way | [J] |
| After any end nobody re-plans on his own: ask again | [J] |
| Body and combat space are two sizes. Smallest gap: Small 1 ft, Medium 1.5, Large 4, slimes nearly anything. A Large stopped in a 5 ft tunnel stays, squeezed | [J] |
| Foes block. Allies and the dead do not. A secret door this player has not found is a wall and is never hinted at | kept |
| Foes this asker cannot see do not bend or block the way; hidden tokens count on no page | [C] |
| *Move here* moves the selected token I own, else my hero; in a fight, the one whose turn it is. It moves nobody while the game is paused | [C] |
| An arrow key while walking ends the walk first | [C] |
| Ghost button on: *Move here* goes straight, through walls | [C] |

## The parts

Each part knows only what its row says. A plug-in is added without editing the core; where one needs the core changed, that is a finding, not a patch.

| Part | Does | Takes → gives |
|---|---|---|
| **sheet** (pure) | tiny squares (16 to a square), each with its distance to the nearest wall that blocks this asker | walls, doors → `Float32Array` |
| **search** (pure) | the cheapest way with room for a body, keeping to the middle; then pulled smooth | sheet, from, to, body → way, or why not |
| **settle** (pure) | nearest free squares by walking distance from a point | sheet, point, bodies, taken → a square each |
| **order** (pure) | the plan, its life, where everybody is at time t, who may end what | request → plan; plan, t → places |
| **walk** (Foundry) | writes one hero's walk; draws every walk by the clock; Foundry's quirks live here and nowhere else | |
| **post** (Foundry) | the messages, and which page answers for which hero | |
| plug-ins | bodies, menu, follow and card, GM drag, fights, doors, ghost, riders, notices | |

### Sheet
- Made when the menu opens or a GM drag starts, and again if a wall changes while either is open. Never kept, never patched [J]. Vault 3 ms, 150x150 maze 46 ms on BOSS.
- Only the map itself, not its padding. One flood per body size serves the whole party. Square grids only.
- Walls come from the level's own edge list, so floors, levels and walls other modules add are in it, filtered by the Wall Height module, which the world uses.
- Geometry is ours: segments that block movement, open doors left out, an undiscovered secret door as a wall, one-way walls by direction. **A one-way wall cannot be a distance only:** it blocks a step across it in its direction; the search asks that where one is near.
- 16 to a square. At 4, ways went through walls; at 8 the 2 ft stair was refused. On giant maps a search in a worker or coarser squares far from walls [C], if a slow laptop needs it: 150x150 could take 3 s there.
- The limit has slack for the size of a tiny square: a gap of exactly the smallest width passes, one a hand narrower does not.
- **Proof:** the table compares ways and steps with Foundry's own wall test on every map, random doors and one-way walls included.

### Search
- One body is `{ room }`: half the narrowest gap it fits through. Bodies come from a plug-in: `bodyOf(token) → { room, throughWalls?, blockedBy? }`.
- Foes block their squares. Difficult ground costs double. Length in squares for the menu; in a fight the cost comes from Foundry's own measure on the grid, so the module never disagrees with the sheet.
- A search ends when it has seen everything it can reach. "No route there" is said only then. Long searches yield between slices.

### Settle — the only rule about where anybody ends
Used for arriving, an early stop, a fight, a door, two on one square, monsters round a hero.
- **Arriving:** squares round the goal, nearest first by walking distance. **Any early end:** each from HIS OWN place at the end time, so nobody walks on after "stop"; where the square is taken he goes back along his way, never ahead.
- In a one-wide tunnel that lines them up behind each other.
- The flood runs in the walkers' direction, so one-way walls hold.
- Every page works it out for all and writes only its own hero. Pages can still differ (a door heard late, a wall not known yet), so: **a fixed rank decides** (who clicked stop; planned arrival; token id). While two rest on one square the lower rank moves to the next free one, repeated until clear. "Once" was not enough: 38 % of a crammed model still shared a square; repeating cleared it in 5 rounds at most.

### Order, clock, messages
| Message | When | Holds |
|---|---|---|
| `go` | the click | the whole plan: id, giver, ways, resting squares, start time |
| `end` | the giver, the GM or a starting fight ends all | id, end time |
| `answer` | each page, for its heroes | goes at t, or stays and why; none: "no answer" |

- Nothing is sent while a menu is only open; the asker's page plans for its own preview and plans again if a wall, door or token changes meanwhile.
- Sent over the module's own socket (`"socket": true`, needs one Foundry restart). It needs no permission and the server adds the sender's id, so he can be trusted. All users are named as recipients, the sender too, so every page gets messages in one order.
- **The page that hears decides** whether its hero goes. A forged message can do no more than ask.
- A cat's *Go* is its own *Move here* to a free square by the group; no square is kept.
- Two orders for one hero: the later start time wins, then the id. The newer ends the older walk where he is.
- `at(plan, t)` gives every hero's place, slower on difficult ground as core draws it. A page that hears late speeds its picture up along the way until in step; it never leaps.
- Core's `serverTime` averages four pings every 30 s: usually under 50 ms off, about 230 ms at times on a bad line. We take our own samples and keep the quickest.

### Walk
- One write starts a walk, by the page that answers for the hero: his player's if online now, else the active GM's. The write carries the way, order id and start time, so a page that reloads knows the walk again.
- Core cuts a way at a region that reacts to tokens and the writer sends the rest; if he leaves, the hero stays there. So: the search avoids teleport and level-change regions unless the goal is inside; other regions make several writes; the GM's page sends the rest when the player is gone. A stop or teleport by a region is an end.
- An end is one write with `isUndo` and, in a fight, the shortened history; else Ctrl+Z sends the hero to the far end and a 25 ft walk is charged 60. Such a write skips core's wall test, so settle has to be right.
- Writes for one token queue and have a time limit. If a walk's write never lands, pages show the document again and the giver is told.
- Core's own wall test stays on for the start of a walk (`ignoreTokens` set); where it cuts the way, that is an end.

### Plug-ins
- **Doors:** a wall or door now blocks a way still ahead → end at that point.
- **Fights:** planned square to square, not curved: core charges the grid squares crossed, and a curve cost up to 7 ft more. Turn, movement left and cost by Foundry's measure, known before the click; ends on whole squares; the menu shows "25 ft, 5 left" or "too far". The GM's drag of several is the same request.
- **GM drag:** the ruler is the plan's preview; letting go is `go` with no lead. A group keeps its shape: each settles from his own place in it. The GM is warned ("too far"), never refused. Monsters dropped on a hero settle round him.
- **Ghost:** a body that no wall holds. **Riders:** go where the mount goes.
- **Notices:** everyone who does not go has a reason, told to the giver.

## What must hold in every case
1. Nobody's walk crosses a wall that was shut on the page moving him.
2. At rest nobody shares a square, except a squeezed Large (named) or where no free square can be reached (named).
3. A way that exists is found. "No route" is never a time-out.
4. All pages agree on every place once the walks are over.
5. No page writes a hero it does not answer for.
6. All of it, except heroes without a player, works with no GM connected, and with a GM who leaves and returns mid-walk.
7. Nobody stays behind without a reason told.

## Tests
- The table with its 12,000 cases, scored against `movement-0.12-old-engine`, and the old-bug replays that still apply.
- **Cases a rule of Joe's changes** are converted in commits of their own and listed for him: players' drags become *Move here*; a member's click stops one; the door that would not shut; marked points; staggered starts.
- New: no GM at all; GM leaves mid-walk; cat late; two end events at once; six in a one-wide tunnel; each body at its smallest gap and just under; walls off the grid; sheet against Foundry's wall test.
- The table needs module sockets (stubbed today), Wall Height loaded, and regions that react.
- Every fix is broken again on purpose. Speed against the old figures each step. A slow laptop is CPU=0.25 in the table, then the real browser.

## Size
Old replaceable part: 7,876 code lines. The trial put a rebuild with the *same* behaviour at 4,800 to 6,150. This design drops behaviour as well, so the aim is **under 4,000**, a target and not a measurement. With the 2,519 that stay, the module would go from 10,400 to about 6,500. Budget by part is set in step 2; a part that passes its budget by half stops for a look.

## Order of work
1. This design, two reviews, Joe's yes. *(reviews done 2026-12-23)*
2. **The riskiest first, a short trial:** two pages, no GM, over the real module socket: one walk across a reacting region, stopped by a door, undone, and once in a fight. If this does not hold, back to the design.
3. Sheet, search, bodies, settle; compared with Foundry, Wall Height loaded; slow laptop and giant maps timed. **Stop here if the old narrow-way cases do not pass.**
4. Order, clock, walk, post: one hero, then the party.
5. Menu, follow, card.
6. GM drag, then fights, ghost, riders.
7. Old code out, tidy pass, live check in the browser, docs, PR for Joe to merge.

## Decided by Joe 2026-12-23
1. A click beyond a shut door he can see: walk up to it, not "No route". Never for a secret door, and never a hint of one [J].
2. Summons and familiars come along in their owner's mode [J].
3. The newest order wins, also over a hero's own *Move here* [J].
4. Tests are updated to match the design. Each converted case names the rule that changed it; no case is loosened for any other reason [J].

New branch from `movement-0.12-old-engine`, own worktree. The old engine stays installable by its tag.

## Changed after the first stage, 2026-12-24 (these lines win over the sections above)
Stage one is done and accepted (movement-core/main 973bf4c7): the path system is 431 code lines for 2,878; all seven questions of the live trial answered yes. What it taught [T]:
- **An end is written until it lands.** The server silently drops a move whose origin is out of date. Look at the document after each write and write again from where the hero is by then. One write lost 5 of 6 stops on a 300 ms line. Never `doc.stopMovement()`: called twice on a cut way, core throws.
- **One Ctrl+Z a walk.** Core makes an undo entry for each part of a way cut by a region; keep only the first.
- **The picture ends at the click** on the giver's page, and when `end` is heard on the others, not when the write arrives. A part of an ended walk that arrives later is not drawn (still open in the trial: 310 px of overrun at 300 ms).
- **Takeover by the clock.** The GM's page sends the rest when a part is about a second overdue, not only when the player is reported gone (a dead line counted as online for 618 s). It looks at the hero's place again just before writing.
- **A newer `go` makes every page forget the hero's older plans**, for doors and takeover too.
- **A door:** the page that moves the hero sends an `end` with the stopping point for that hero as soon as it hears the door. So the page that answers for a hero may send `end` for him.
- **One sheet per different set of blocking walls:** walkers who differ in elevation, or in height where walls have heights, get their own.
- **Clock:** on a line slower one way pages stay half the difference apart; accepted. The lead follows the slowest player's ping, between a quarter and half a second.
- An end write carries `{ "pentaryn-movement": { end: true } }`; `isUndo` alone looks like Ctrl+Z.

Calls on what the design left open [C], for Joe to overrule:
- Tiny 0.5 ft, Huge 9, Gargantuan 14; oozes a tenth of a square. A Large may go up to 4 squares further for a place that fits; ended early it stays, squeezed.
- **Tobbin:** a member of the primary party without a player comes along like a sheep, moved by the GM's page.
- *Go on ahead:* the giver's own summons stay with him. A summon is what dnd5e marks as summoned by the hero, or a pinned pet.
- A locked door is a shut door: walk up to it. A click into rock ends beside it within 2.5 squares, else "No route there". **Only into rock:** where the goal is floor the body has room to stand on and no way leads there, the answer is "No route there" and nobody moves; he does not walk up to the wrong side of the wall. (Fault found 2026-12-24 in planTo at d3adc750: `beside` is called for any goal without a way. The gate checks it is mended.)
- A square held by a foe the asker cannot see may be shared, and nothing is said of it.
- **The GM's drag is not a request to anybody:** the GM's page answers for every token dragged, whatever its mode, and one Ctrl+Z takes the whole drag back. In a group each keeps his place in the shape; where that is rock, the nearest free square to it.
- Next Turn while somebody walks in a fight: he finishes the square he is on. In a fight a rest place is a whole square. No ghosting through walls in a fight, as today.
- An order overtaken by a newer one needs no notice.

**For Joe, not patched:** two vault doors (north-east room, carpet room) are portcullises whose bars are walls that stay when the door opens. No Medium fits between them. The cases on them (V02, V11.1, 16 tight ones) stay red until he chooses: delete the small walls, or an open door clears its opening.

## The extreme set, asked by Joe 2026-12-23
After the normal cases and speed figures pass, the finished engine is pushed until it breaks, to find and record the limit [J].
- **Maps:** the jail cell taken to the extreme (start and goal a wall apart, the way leads all the way out and back in); a centre room to the outside and back; long maps with many curves; rugged, off-grid walls; an outright maze a person would need hours for; a spiral inside a spiral inside a spiral, each a stair one has to wind through.
- **Who walks:** one hero; the party from one room; the party with **each hero in a different part of the maze**, each solving his own way and joining up without a seam. It should not matter which: it is one system.
- **Harder and harder** until time or memory runs out. The limit is written down with what gave way first. No special case may be added to the engine for these maps.
- **To show friends:** pictures and, if the live browser holds it, a recording of the walk in Foundry.
- The mazes are built now, beside the engine, each with an answer known without the engine's code.

### Real maps too, asked by Joe 2026-12-23
- Find the hardest real maps for pathing and make cases from them, **realistic** (a party through the rooms and doors, as at the table) and **unreal** (farthest corner to farthest corner, every door shut but one way round, scattered heroes, a crowd) [J].
- Sources: walled scenes in the installed map modules and the four worlds. The OneDrive library is pictures without walls.
- Bought maps and other people's walls stay out of the repo: cases name module, pack and scene, and read them at run time.

### The real maps: accepted 2026-12-24 (branch movement-core/realmaps)
301 asks on 27 maps (140 realistic, 129 unreal, 32 doubtful gaps); every answer worked out again by an independent solver, none wrong. The path system at 24b4a4d1: 301 right; ways 1.05 times the shortest in the middle, 1.11 at worst; slowest plan 2.9 s on a busy PC. SPIRAL's 10 to 50 s are gone. To do when the set is joined to movement-core/main:
- Add the Seafoot temple plan (places 16 to 21 of the ranking, 21 doors). MANOR.retreat: heroes 3 and 4 start a storey too low. CROSSROADS hardly tests body size (slack larger than the body). Name the KEEP level left out: all its 263 walls begin 1 ft above the floor, so with Wall Height they hold nobody.
- Play all of them at the table with the whole 0.13 module, not only its path system. ROOFS.height and VAULT.large failed there with 0.12.

### The GM's many units: two features, 2026-12-24
- Joe: "for the GM, i can still have units converge onto a spot? like managing 20 units etc.?" [J]
- **Drag** keeps the group's shape, or surrounds the creature it is dropped on. Scattered units stay scattered, so a drag alone does not converge.
- **Converge** [C, proposed to Joe]: the GM's right-click menu gets a line for the selected tokens, "Bring selected here (20)": each finds its own way from wherever it is and takes the nearest free square to the click, by the same plan and `settle` as *Follow me here*. The GM's page answers for all, no mode is asked, one Ctrl+Z takes it back. Only on the GM's menu.
- Cases, both features: 20 units from one room, 20 scattered over the map, mixed sizes, through one door, onto a creature, and a room too small for all (each one left out is named). Stage: with the GM's drag.
- Joe's answer, same day, wins over anything above that differs: **converging is the GM's**, for the tokens selected, with the pathing, **in or out of combat** [J]. **Players' party calls** (*Follow me here*, *Go on ahead*, portraits) are **out of combat only, and by right-click only** [J]: in a fight those lines are not on a player's menu, and `command()` refuses them too, with a reason.
- A player's own *Move here* stays in a fight for the hero whose turn it is, with the feet shown [C, told to Joe]: without it a player who cannot drag would have only the arrow keys.
- The GM's converge in a fight: whole squares, feet counted, "too far" warns and never refuses, no turn needed [C].
- Cases: every player's call in a fight (menu and API), a fight that starts while the menu is open, converge of 20 in a fight.

### No pathing on a drag at all, 2026-12-24 (wins over every line above on the GM's drag)
- Joe: "we can drop selecting and dragging entirally. its all right clicks. for the players its requests. for the gm its who they select." [J]
- **One entry for everybody: the right-click menu.** Player: a request, each page answers for its own hero. GM: the tokens he has selected with Foundry's own selection just go, from the GM's page, in or out of combat.
- The GM's lines with tokens selected: on floor "Converge here (20)"; on a creature "Converge on <name> (20)", they settle round it. One selected token is the same line for one.
- The module no longer touches the GM's drag: no ruler preview, no group shape, no wrapper. It is Foundry's plain drag, for placing things by hand [C]. Players still cannot drag [J].
- Dropped with it: keeping the group's shape. `drop.mjs` (1,223 lines) goes without a successor; the cases of the group drag become converge cases or go, each listed for Joe with this rule.
- A right-click on a token is core's for the GM (selection, HUD). With tokens selected and an unselected token clicked, the menu opens instead, the selection stays, and a line opens the usual token buttons [C].

### Dragging and selecting are Foundry's own, for everybody, 2026-12-24 (wins over every line above on drags)
- Joe: "in combat they can still drag, and everything, we leave the darg alone. this addon only toughes the right click request. we are going to leave the dragging, adn selection all natative so we don't have to override taht at all anymore" [J]
- **The module adds the right-click request and nothing else to moving.** No patch, wrapper or veto on drag, ruler or selection, for the GM or a player, in or out of combat. This takes back "Players do not drag": the refusal, its hint "Right-click where you want to go." and the NODRAG cases go (rule change, listed for Joe).
- **Players' right-click lines are out of combat only, *Move here* included** [C, follows from J: in a fight they drag]. This takes back "Move here stays in a fight". So fights cost plug-in serves only the GM's converge.
- A native drag of a hero in one of our walks is a newer order: it ends our walk for him, and the walk engine must not draw over it. A native drag is never stopped, settled or re-drawn by us.
- Check: with the module on, a drag, a multi-drag, waypoints and the ruler behave the same as with it off, out of and in combat (a test that the drag and ruler prototypes are untouched).
- Open, for Joe: the ghost button. It works by a patch on wall checks during a drag.

### The GM's right-click on a token, 2026-12-24
- Joe chose A [J]: with tokens selected, a right-click on a token not among them is caught before core's `_onClickRight`: the selection stays and our menu opens ("Converge on <name> (N)", and a line that does what core would have done). With nothing selected, or on a selected token, core is untouched. This is the one override of Foundry's selection.
- GM only; a player's right-click is as before. Cases: selection kept, HUD line works, nothing selected, clicked a selected one, a hidden token, core's Shift+right-click.
- Open: the ghost button (my pick: keep).

### A drag of one token still finds its way round walls, 2026-12-24 (changes "Dragging and selecting are Foundry's own" above)
- Joe: "i need it so when a play drags their own character it does the pathing correctly." [J]
- One dragged token gets our way, from the same path system, through `Token#findMovementPath` (Foundry's place for a pathfinder; 0.12's `pathfind.mjs` wraps it). Only the path: selection, the ruler's look, the drop and the move stay core's. Fights: whole squares, feet by core's measure.
- Several tokens dragged at once: core's own, untouched. The whole party is the right-click request.
- GM's drag of one token the same [C, proposed to Joe]; the setting Everyone / GM only / Off stays.
- Cases: the old single-drag pathfinding cases carry over; a multi-drag equals module-off.

### Followers (pets, buddies): brainstorm, 2026-12-24, not yet agreed
- Joe [J]: one selected token dragged = pathing; many = Foundry's own; pathing for many = right-click. A pet or buddy the player controls can be set to follow by right-click, and unset there. Dragging the character brings it behind along the path; with both selected, the one grabbed leads. In a fight each moves on his turn; after it the pet returns by itself. The player moves first.
- [C, proposed]: summons and familiars start following; the link replaces "summons come along"; GM links the same way (select followers, right-click the leader); only tokens you control can be linked.
- **Followers agreed, 2026-12-24** [J, "yes, and yes ... that perfect"]: everything in the brainstorm above is in. Familiars and summons follow from the start, other pets and buddies start off. Dragging only the follower ends its follow until it is turned on again. Stage: with the converge line.
- Cases: follow on/off, leader drag, both dragged (grabbed one leads), follower dragged alone unlinks, fight pauses and the return after it, summon follows by default, party call brings followers, follower left behind a shut door (named, stays linked).

### Vault portcullis bars deleted, 2026-12-24
- Joe said yes. 52 wall segments (13 bar diamonds) removed from the vault `fEa93ES1ZzmxGrCZ` and its test copy `Lrc1fwnpCHcgsLr9`; backup in each scene's flag `world.portcullisBarsBackup`. Doors unchanged (`8ncWspXdDrBjAnf8` is locked, `5IllErtiuB4YhSOt` closed).
- Next stage: the table's vault map still has the bars; refresh it, then V02, V11.1 and the tight cases should go green (no engine patch).

### Loose resting and push-apart, 2026-12-24 (replaces "own square at rest" outside combat)
- [J] No precise squares out of combat. Heroes spread loosely round the spot, try not to overlap, and it does not matter much if they do. Token circles (smaller than the square) judge overlap, generously.
- [J] A door shuts or a click stops: everyone stops first; then whoever overlaps is pushed apart by a fixed rule every screen can work out alone, each moving only its own hero.
- [C] The rule runs on the stopped positions as the server saved them, so every screen starts from the same picture. One round of pushing, short moves, never through a wall or a shut door; no room means they stay overlapped.
- [J] Tests are loose: did everyone stop, and did they move out of each other. [C] Also: nobody through a wall or door, nobody shuffles for ever, nobody pushed far. Exact resting spots are not asserted.
- Combat starts: the GM's page snaps heroes to free squares (one screen, nothing to agree).
- Stage three does this first, before anything is built on the square rule; the old square-settling code goes.
- [J] The overlap circle is smaller than the square, like the token art. [C] Start at 70% of the token's size (3.5 ft for Medium), one number to tune; walls still use body width.
- [J] The circle size is a setting. Overlap is allowed, in transit and at rest; avoiding it is only to look natural, so it is never a reason to fail, stop or delay a move.

### Stop, don't recover, 2026-12-24 (Joe: "take all suggestions"; replaces earlier rules where they differ)
- A dropped connection ends the walk where the hero is. No catching up, no resuming.
- A trap or area that cuts a walk ends it there. The rest is never sent.
- A screen that hears of a shut door after its hero is through leaves them through (planning a new route stays strict about shut doors).
- A player who goes offline mid-walk: the hero stops. Nobody finishes the walk for them (replaces "a dropped player's hero finishes").
- A somewhat longer route is fine if it does not look silly; screens need not start at the same instant.
- Strict as before: walls and shut doors in planning, unexplored ground, secret doors, movement counting in fights, undo.
- Promises at any connection speed: nobody moves without a fresh click, nobody is stuck, no planned route goes through a wall or shut door.
- Stage three, first part, with the loose resting: remove the code these make unneeded and change the cases and judge to match.

### A second click takes the open door, 2026-12-25
- [J] "if they click a second time. I say take the open door... The key here is it takes a 2nd request." Toward unexplored ground the first request walks to the nearer shut door and stops; a second request takes a known open door the long way. Never automatic, and a door shutting mid-walk still only stops.
- [C] No memory of clicks: if the shut-door way would not move him (he already stands at it), take the open way. Per hero.
- Not built: next round, after check of wtnnzqikw. With it: the two real-map walks drawn through a wall (SPIRAL.crowd, PRISM.again).

### No grid outside fights, 2026-12-25 (changes "drag stays Foundry's": snapping only)
- [J] Out of combat nobody is forced to the grid, GM included: drag, right-click, gathering put a token where it is sent. A token slides onto the grid when it rolls initiative or joins a combat; every combatant in every active combat, monsters too, regardless of view.
- [C] Arrow keys still step one square but keep the offset. Teleports and Gather do not snap either. Snap target: nearest free square without crossing a wall or shut door; none fits = stays put. A fight ending moves nobody. In combat, dragging is Foundry's as usual.
- Replaces "GM page snaps heroes when combat starts" with per-combatant on joining. Not built: next round.
- [J] 2026-12-25: off grid is the DEFAULT outside fights: a plain drag, no Shift. Check this on the combined build.
- 2026-12-25 correction: SPIRAL.crowd, PRISM.again and page:142 were judge faults, not walks through walls. Open for the next round: slow-line stop after a second order runs ~4 squares (seed line:264345, way/order.mjs leadIn); module check C13/C43 on the extreme and realmaps test files (Joe to choose: exception rows or move).
- 2026-12-25 URGENT: test/fixtures/vault.json (bought map walls) is in unpushed movement history; repo is public. Push only a squashed branch without it.
- [J] 2026-12-25 "Yes to all": (1) pasted and sidebar-dropped tokens stay off the grid outside fights too; (2) movement goes to GitHub as one clean commit without vault.json; (3) the six extreme-maze pictures leave the repo; (4) adopt context/plans/test-layout-standard-2026-12.md. Movement's own moves (1, 2, 3 and its rigs) follow the combine; nothing is merged without Joe.
- [J] 2026-12-25 confirmed: a token dragged in stays loose, even during a fight, until it joins combat.
- [J] 2026-12-25 "merge as needed, and into main... ensure we don't let paid content onto the github branch". PR #13 (test standard) merged. Movement: merge after the checks and the browser test, only the squashed branch.

### Drag, bug rule, no stacked tokens, 2026-12-25 (Joe: "take all recommendations")
- [J] Goal to weigh everything by: this is a VTT for a narrative game, not a live action game. Seamless independent exploration without the GM holding hands; simple and cheap to build.
- [J] Drag: one picture of the map at pick-up, look-ups while dragging, one check at the drop: is this very route still walkable? If not, nobody moves. No hooks for changes during a drag. The same check when a menu entry or the cat's Go is clicked after a change.
- [J] Bug rule: would someone at the table notice, and does clicking again fix it? Not noticed, or a click fixes it: leave it. Breaks a strict rule (walls and shut doors, secrets and hidden creatures, movement in fights) or keeps happening: fix it. Rare connection timing is good enough as it is.
- [J] A drag smoothness test in a real browser. Ghost and stacking order (ghost.mjs) may become one refresh: later, only if it gives trouble.
- [J] Living tokens never rest stacked, outside fights: when a move of any kind has ended, whoever's inner circle (not the square) is in another's is pushed out. Fast, never an endless loop.
- [C] How: rest.mjs `aside`, one pass. Who stopped last steps aside to the nearest clear place, all others count as fixed, so one step never causes the next. Several at once: a fixed order. No room within reach: he stays. Left alone: the dead, hidden tokens, things that are no creatures (loot, eyes, markers, props), other heights, a drop with Shift held (stacked on purpose, a rider).
