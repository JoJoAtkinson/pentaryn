# Movement, a smaller core: Joe's ideas for the design sessions

**Not a plan yet.** The trial on `movement-spike/core` answers YES or NO first; Joe decides. [J] = Joe's decision, [C] = Claude's suggestion, not decided.

- [J] A small core for a normal-sized creature with fixed rules; everything else (Large first) plugs in without editing the core.
- [J] Heroes may overlap anywhere on the way. Only the resting squares are their own: they fan out at the end, and on an early stop.
- [J] Prepare, then go. The right-click sends the order out to be planned by the time the player clicks; the click gives every page one start time, well under a second ahead (about half or less), on the server's clock. All start together.
- [J] The player only REQUESTS. Each player's own page hears it and moves its own hero with its own permissions; no page writes for somebody else's hero. (A hero with no player online: the GM bot's page [C].)
- [J] The request is a broadcast. Who picks it up: heroes that are pinned and set to sheep (a cat asks first). The GM is not needed: he can drop out and come back, also in the middle of a walk, and nothing breaks. Must-pass test: the same party move with no GM connected at all.
- [C] With no GM connected only heroes without a player online (Tobbin) stay behind, and the requester is told.
- [J] The Follow mode is answered there: a sheep goes at the start time; a cat goes whenever its player accepts, with a start time of its own, overlap allowed so nothing can collide; a wolf ignores it. Nobody waits for either.
- [C] The plan keeps a resting square for a cat until it answers or its card runs out.
- [J] From the plan and the start time every page knows where everybody is, without asking the others. Less chatter, smooth.
- [J] Every interruption is the same event: this walk ends here. After it the player asks for a new move; nobody re-plans on their own.
- [J] Doors: shut when shut on the screen that navigates the walker; he walks up to it and stops. Others may see him pass like a ghost; no pull-back.
- [C] One page works the ways out and sends the finished plan to all as the menu opens, because pages differ (token vision, undiscovered secret doors, a door change not heard yet) and own plans could differ. The click then sends only the start time.
- [C] At the click, check that nothing the plan rests on changed since the menu opened (a door, a wall, somebody moved); if it did, plan again. A menu closed without a click drops the plan.
- Open: two heroes on one spot when each walker's own page decides about a door (seen in the trial); a stop in a one-wide tunnel; whether a start can be held in Foundry without patching core.

## Result of the trial, 2026-12-23: NO to a full rewrite, replace the moving half

Branches `movement-spike/core` and `movement-spike/clock` (worktree `pentaryn-wt/movement-spike`, new code in `order/`). Code-only lines.

- Module 10,395; 2,519 stay (kit, API, settings, ghost); 7,876 replaceable. Rebuilt with the same behaviour: 4,800-6,150 (60-80 %). Bar for YES was about half.
- Slice "Move party here" (sending, stopping, relaying): about 2,900 old, 630 new (about 950 in the old style). Wide 596 cases: 2 failed old, 4 new (3 of them fight cases that assume staggered starts). Unseen 312: 0 and 0. Not covered: fights, ruler, marked points, `planGroup`.
- Saving from replacing named pieces: 1,500-2,100 lines. Risk: fights use the old code until they move over.
- Dearest rules: narrow gaps down to 0.3 square 1,190 (whole squares only: curved stairs fail, saves ~1,100); fights 656; members as separate timed writes 602; GM writes and retries 486; who stands where 394. Dead code 141.
- Each hero's own page decides about doors: 251 overlapping pairs in 60 door runs; one page an order: 0; with the shared clock: 0 at 20 and 120 ms, 26 pairs at 300 ms.
- A start can be held or joined midway without patching core. A late page leaps to its place, sometimes past a wall: let it run to catch up.
- Messages until all walk: 18 (4 heroes) and 38 (8) now; 8 with one sender; about 24 if each page writes its own hero with four players (estimate).
- Not tested: a real browser, feel, unit suites, old-bug replays, big maps.

## Decided by Joe, 2026-12-23

- [J] Keep the pathfinding; redesign the moving half (sending, stopping, relaying) on the design above.
- [J] The hardening rounds are stopped after wave 5. Its last commit c68d7b11 is tagged `movement-0.12-old-engine`; wave 5 passed its own runs (wide 896, 5 on record, 0 new) but its gate had not finished. Its tests judge the new engine.
- Next: the design session with Joe. Nothing is built before he has agreed to the design.

## Tiny squares: speed test, 2026-12-23

Joe's idea [J]: one system for all cases instead of special rules for narrow ways, corners and Large; tiny squares where needed, or everywhere if fast enough. Tried in a scratch script (own wall geometry, Node on BOSS, one hero, plain walls and doors; no one-way walls, foes, difficult ground or Large). Each tiny square holds its distance to the nearest wall; A* over those with room enough; then the way is pulled straight where there is room.

| Map, 1/16 squares everywhere | sheet | route | smoothing |
|---|---|---|---|
| Vault, farthest square (40 squares away) | 3 ms | 15 ms | 0.3 ms |
| S05 spiral stair, 0.4 wide | 0.6 ms | 2 ms | 0.2 ms |
| Maze 150x150, 11,174 walls, 1,127 squares | 46 ms | 172 ms | 4 ms |
| Jail cell 150x150 | 24 ms | 856 ms | 6 ms |

- 1/8 squares: vault 1 + 4 ms, jail 150 5 + 208 ms, but the S05 stair is "no way". 1/4 squares are wrong: they walked through walls (2 crossings each on S05 and the vault). At 1/12 and finer no crossing on the routes checked.
- A 0.2 slit is refused, right. The 0.3 funnel is refused too, wrong: the limit needs a little slack for the square size.
- Suggestion [C]: 1/16 everywhere on normal maps; coarser far from walls on giant ones.
- To settle: agreement with Foundry's own wall test (one-way, doors, secret doors); fights and cost stay on the grid.
- [J] Two sizes, not one: the combat space (where a creature rests and fights) and the body (what it fits through). A human is about 2 ft wide, not 5; a Large may fit a 5 ft way though it fights in 10 x 10; a slime distorts itself. The body width comes from a plug-in, so special creatures get their own rule without touching the core.
- [J] Tiny squares must suit maps drawn off the grid: a walker keeps to the middle between the walls, wherever they lie. Many short straight pieces look like a curve.
- Open: body width per size, and what a creature does that is stopped where its combat space does not fit (a Large in a 5 ft tunnel).

## Joe took all six picks, 2026-12-23 [J]

1. Two heroes stop on one square: who clicked stop keeps it, else who got there first; the other steps to the nearest free one.
2. A click on your own hero in a party move stops only yours; a click on the leader stops everyone. (Changes today's "any member stops all".)
3. A fight starts: everyone stops, each on a square of their own.
4. A player drops out mid-walk: the hero finishes; the GM bot stops him at a door that shuts in the way.
5. Smallest gap: Small 1 ft, Medium 1.5, Large 4, slimes nearly anything (body width, from the plug-in).
6. A Large stopped in a 5 ft tunnel stays, squeezed; the GM makes the call.
Tiny squares are settled as the way to go [J].

## Further simplifications to weigh in the design [C]

- The whole sheet of tiny squares is made from the wall lines in 3 ms (vault) to 46 ms (150x150), so on any wall or door change make it anew: no filling in idle time, no patching round a door, no questions to Foundry in play. The table's tests compare it with Foundry's own wall test, since the geometry is then ours.
- One "settle" rule, nearest free squares by walking distance from a point, for arriving, an early stop, a fight and two on one square.
- A drag is the same order with the ruler as a preview of the same planner; a single hero is a party of one.
- Open for Joe: group drags in a fight. Refusing them saves about 300 of the 656 fight lines (estimate).

## Joe, 2026-12-23, later

- [J] Yes to all four simplifications: the system behaves the same in every situation.
- [J] Only the GM drags. Players get the right-click menu and no dragging.
- [C] So the menu needs "Move here" for the player's own hero alone, and shows the way and its length while it is open (in a fight: feet used and left), since the drag ruler did that for players.
- [C] The GM may drag a group in a fight too, if it is the same walk with the cost counted; no separate code for it.
- Open: a player's way round a danger without marked points (two shorter moves?); arrow keys for players.
- [J] The whole sheet is made anew whenever anything changes; never patched.
- [C] Simplest form of that: make it at the moment somebody asks (menu opens, GM starts a drag), as Joe first proposed on 2026-12-23. Nothing is kept, so nothing can be stale and no change has to be listened for. While a walk is under way a door that shuts still ends it, and an open menu or a drag plans again when a wall changes. Check the cost on a slow laptop and on a 150x150 map (46 ms on BOSS).

## Feature review and build order, proposed to Joe 2026-12-23 [C until he agrees]

**Where the map is made.** Foundry's server runs no module code; the only stand-in is the GM bot, which would put the GM back in the loop. Core already sends wall changes to every page, so each page makes its own sheet when asked; no map travels.

**Keep, on the new core:** the menu (Move here, Follow me here, Go on ahead, portraits); sheep/cat/wolf; the GM's drag, one or many; monsters dropped on a hero surround him (the settle rule); click to stop; doors; foes block, allies and the dead do not; undiscovered secret doors never shown or used; fights count the cost on the grid; Large and other bodies; riders go with their mount; a clear reason whenever somebody does not go; Alt+W.
**Ghost movement:** players no longer drag, so with the button on "Move here" goes straight, through walls. A body rule that ignores walls, not a second system. Own tokens on top stays.
**Drop:** members sent as separate timed writes; the relay's ticks and retries; the step cache, idle filling, door patches; narrow-way code; a door refusing to shut on a jam; leader drawn on top; the setting for a dead creature's square (free); the circuit breaker and player-side drag settings; own undo grouping (check what core's undo does first); `planGroup`; 141 lines of dead code.
**Ask Joe:** the GM's marked points in a drag.

**Order of work** (each step scored on the table against the old engine; a case that fails because Joe changed the rule is listed for him, never quietly edited):
1. The full design, reviewed for the table and against the code.
2. Tiny squares and bodies, compared with Foundry's own wall test; slow laptop and giant maps timed.
3. The core: request, plan, shared start, walk, end, settle. One hero, then the party.
4. The menu, sheep/cat/wolf and the card.
5. The GM's drag, then fights.
6. Old code out, tidy pass, live check in the browser, PR.

**Joe agreed, 2026-12-23 [J]:** players never drag, their own token included (hint: right-click where you want to go); the GM drags. Arrow keys stay for small steps. Marked points in a drag are dropped: the search finds the way however complex. Step 1, the written design, is under way.

## Joe's go, 2026-12-23
- [J] Yes to all three: a click beyond a visible shut door walks up to it (never hint at a secret door); summons and familiars come along in their owner's mode; the newest order wins.
- [J] Build and test on full auto, and update the tests to match the design's changes. A test changed because a rule changed is listed with the rule that changed it. Joe merges the PR.
