---
title: pentaryn-movement 0.12 — "Move party here", pass-through, and a group core that holds on real maps
status: built
last_modified: 2026-12-22
tags: [foundry, module, pentaryn-movement, pentaryn-pins, movement, pathfinding, plan]
---

# pentaryn-movement 0.12: "Move party here" and the group-move rebuild

**Read this when:** building or reviewing pentaryn-movement 0.12 (Move party here, Follow, pass-through, the group-engine rebuild) or pentaryn-pins 0.6.0's player menu entry. **Not this file:** using the drag help at the table → [`../foundry/movement.md`](../foundry/movement.md).

History, not instructions: this is how 0.12 is to be built. Once it ships, the use-doc is [`../foundry/movement.md`](../foundry/movement.md). The earlier design record for the pathfinder is [`pathfinding-2026-11.md`](pathfinding-2026-11.md).

Tags: **[E]** measured or run, **[C]** read in code, **[I]** inference. The reviewer re-ran the vault failures offline on 2026-12-21 (section 2.2); that changed the diagnosis and the delivery.

## 1. Goal (Joe's wanted behaviour, already decided)

- **Move party here.** Any player right-clicks the map and picks "Move party here". Their own character leads, and the click point is the drop. It behaves exactly like the existing group drag (box-select, drag one, the rest march behind). The GM's "Move party here" and the GM's own select-and-drag of monsters run the same engine.
- **Permissions are a non-issue.** Players never gain ownership of other tokens, never select them, never open their sheets. The requester broadcasts the move, and the other side responds: the requester moves the tokens it may move, and the active GM client (on BOSS, the always-on headless GM user "Claude" when Joe is not connected) moves the rest.
- **Follow (opt-in/opt-out).** Every party character subscribes. A Follow toggle, default ON, in the LEFT scene-controls token tools next to ghost and drag help. Bright orange when on. Tooltip: "You will follow 'Move here' requests". One button covers every token the player owns, pets and summons included.
- **Pass-through.** Party members and allies walk through each other. Each needs only its own free square at the end (2024 rule: you may move through an ally's space but not end there).
- **Out of combat only.** In a fight everyone moves on their own turn.
- **Always works.** The Flooded Dwarven Vaults (a large real map), doors open and shut, one token or the whole group crossing the whole map, and the edge cases. Joe asked whether the pathfinding approach itself is right, or whether this is patch on patch; rebuild the group core if that is what it takes.

## 2. Evidence

### 2.1 The live reproduction (copy scene `Lrc1fwnpCHcgsLr9`)

- **Scene:** "ZZ Vault Copy — movement tests", id **`Lrc1fwnpCHcgsLr9`**, a copy of the Flooded Dwarven Vaults (`fEa93ES1ZzmxGrCZ`, never touched). 30×40 squares of 150 px, scene rect at (1200, 1500), padding 0.25, 1,018 walls, 11 doors (4 open, `5Ill` closed, 6 locked), no regions. Tokens ZZ Hero 1–8 (in the hall at about rows 33–34, columns 20–23) and ZZ MT 1–16 (parked at column 8, rows 19–34; actor folder "ZZ Movement Tests" `fqJSkFuHsqw6oREu`). Coordinates below are (row, column) in absolute canvas squares.
- **Results [E]:** single-token sweeps reach 705 of 719 squares from most starts, but only 656 from (35,21) or (47,9): the NE round room and the carpet room are missed. Group drops into those rooms leave 2 of 4 and 3 of 8 behind (D8/D9), 2 of 8 (D10); whole-map drops leave 1 of 8 and 14 of 24 (D4/D7); D5 moves nobody; D14 parks five members 20–35 squares back along the route, unnamed. Allies block a single drag (D0). A drop on an unreachable square does not snap (V10 spots). No search cap tripped except the group plan's 1,500 ms `LEAD.totalMs` (24 tokens, 1,547 ms).

### 2.2 Root cause of the "one-way" failures, pinned by the reviewer [E]

The design and the repro both read this as a graph that "connects some squares in one direction only" because of the part/plain node model. It is not. Run offline with the module's own router fixture (`test/fixtures/narrow.mjs`) on the copy's walls, every door treated open:

- The A* **finds** the route. (47,9)→(16,33) expands exactly **364** nodes offline, the same count the live repro reported for its "No route there". The search never runs dry.
- The route is then thrown away by the narrow walk. The path is plain squares all the way except the start, which is a part node because (35,21) and (47,9) are tight squares (a pillar or curved wall runs through them). One plain step, **(16,28)→(16,29)**, passes **0.033 square** from a wall. Those two squares straddle the NE room's doorway at x = 4350 px, where the map has a row of tiny diamond walls (`s2Gh`, `HckJ`, `EWul`, `Jx6U`, … each about 10 px, `move` 20, not doors) with gaps of about 19 px. The plain test (one centre ray, core's own rule) passes between them; the walk's rule (every sample keeps 0.15 square of clearance) does not. The carpet room door `5Ill` at x = 2250 px has the same diamond row (`xS9q`, `aBrn`, …).
- `pathfind.mjs` `legPlan` (lines ~278–300) then decides by whether the path holds any part node anywhere: with one (a tight start square), "No walk that keeps the radius: a path through a part of a tight square is no route"; with none, it falls back to the plain route and succeeds. That is the whole "one-way" pattern: (35,20) is not a tight square and is found; (35,21) is tight and is refused.
- `walkForSteps` (core/narrow-walk.mjs ~380) builds one band over the whole leg out of combat and `checkWalk` applies the 0.15 clearance to the plain stretches too. In a fight it already checks only the stretches that touch tight squares.

So the defect is **two predicates for one question**: the graph admits a step by core's centre ray, the walk validates it by clearance, and the tie-break depends on an unrelated square. A* is the right algorithm; the graph it searches is fine; the validator disagrees with it. A second, smaller defect [C]: `narrow-field.mjs` `cellLink` caches under an unordered key while `segOk` tests one-way walls by direction (line ~196), so the first caller decides both directions (the vault has no one-way walls, so it is not in the repro).

### 2.3 The group failures [E]/[C]

- **Cascade:** a member that stays becomes an obstacle for every later member (`oraclesFor` puts every token outside the drag in `standing`, and stayed members too): 23 of 37 searches failed for 24 tokens. Pass-through removes this class.
- **Parking:** `lineBehind`'s fallback ("spots back along the leader's narrow way", `pointsBack`) hands a member a point 20+ squares back; it walks there and stops, unnamed (D14). A correctness bug.
- **Budget:** the plan is one A* per member, up to `ROUTE_MS` 250 each, inside `LEAD.totalMs` 1,500. Whole-map plans took 0.55 s busy for 8 and 1.3–1.55 s for 24 (2.8 s wall). 24 tripped it once.
- **Allies block single drags (D0):** the module's own avoid circles count allies, although dnd5e 6.1.1's `isOccupiedGridSpaceBlocking` already lets a same-disposition creature through [C].

## 3. Decision: rebuild or patch

- **Pathfinder: fix at the root, do not replace.** Keep A*, string-pull, fillet, the narrow field and walk, and core's `checkCollision` as the authority for a plain step. Make the graph and the walk use **one predicate**: a stretch is validated by the rule that admitted it (plain steps by the centre ray, part steps by the clearance rule), and a walk failure never silently becomes "No route". This is a fix of the rule, not another patch on top of it.
- **Changed from the design:** the design's compiled navigation graph (`core/nav-graph.mjs`, its PR-A) and moving single drags onto it (its PR-G) are **dropped**. They were motivated by the misdiagnosis in 2.2, would re-implement core's movement collision canvas-free (levels, wall types, scene bounds) and risk the stair and narrow-way work that took R9 to get right. Two things the graph was for are kept another way: exact "no route" (a whole-lattice field, unreached = Infinity) and a cheap group plan (one reverse Dijkstra per request on the existing lattice).
- **Group core: rebuild.** The out-of-combat planner (`lead.mjs` floods and plugs, `stagger.mjs`, `lineBehind`, the wave scheduler, mate checks) exists to keep members from colliding. Under pass-through most of it is moot, and it carries the cascade and parking bugs. One engine replaces it and serves the drag, the GM's selection and Move party here.

## 4. Design

### 4.1 Pathfinder correctness (slice S1)

- **One predicate.** Out of combat, `walkForSteps` settles a band only over the fine runs (runs that touch a part node, plus one plain node of context each side), exactly as the fight branch does; plain runs keep their string-pulled plain points; `checkWalk` with clearance runs only over the fine stretches, the plain stretches are already proven by the plain test. Invariant, tested on every pair: **a path A* found always yields a walk**.
- **No silent "none".** If a fine stretch still has no walk, ban that part edge and re-run the search (at most 3 times); then the plain-only search; only then "No route there". Reasons are distinct: `noRoute` (exhausted), `gaveUp` (a cap or budget hit), `door` (reachable with doors open).
- **`cellLink` keyed by direction** where a one-way line lies within reach of the link; unordered elsewhere.
- **Allies pass through.** Out of combat, tokens of the mover's disposition (and an explicit `through` set) are not avoided on the way; non-allies at rest still are; the rest square must not overlap any token at rest. In combat the module's avoid circles follow dnd5e's own rule (same disposition never blocks).
- **Snap.** A drop on an unreachable spot moves to the nearest reachable rest spot within 3 squares (walk distance from the field, ties by straight distance to the click), else "No route there". (40,10) and the curved-edge clicks are the tests.
- **Whole-lattice field.** `pathfind-core.dijkstraSteps({ goal, pred, bounds, maxNodes })`, a sliced reverse Dijkstra over the same `edge`/`more` the A* uses (predecessors by the directed edge into the node, so one-way walls and entering costs are right), and an optional heuristic in `search({ h })`. The adapter exposes `fieldSteps(token, goal, { through })` → `{ cost(node) | Infinity, nodeOf, … }`. Unreached is exact for the predicate: no node cap short of the lattice (scenes over 250,000 squares fall back to core's move).
- **Budgets [I, to be measured]:** single route on the vault ≤ 250 ms; field ≤ 300 ms busy on the vault and ≤ 2 s busy on the 100×100 playground, always in 8 ms slices.

### 4.2 Follow (slice S2)

- **Storage:** `user.flags["pentaryn-movement"].follow`, absent = on. The player writes their own user flag; every client reads it; `updateUser` re-renders the tool. No client setting (the GM cannot read one).
- **Tool:** `pentarynFollow`, order 4.55 (ghost 4.5, GM policy 4.6, assist 4.7 [C]), players only, toggle, icon `fa-shoe-prints`. On: "Follow: on. You will follow 'Move here' requests." Off: "Follow: off. Your tokens stay when the party moves." CSS `#scene-controls button.tool[data-tool="pentarynFollow"].active` background `#ff8c1a`, in `styles/movement.css`, no `!important`.
- **GM per-token control:** a Token HUD button cycles `token.flags["pentaryn-movement"].follow` through unset (by owner), `"always"`, `"never"`.
- **World setting `partyMoves`:** Everyone (default) / GM only / Off. The table's `assist` off disables it too.
- **Who follows (changed from the design):** a token on the leader's scene and level, not hidden, not dead, not in a started combat, not under a no-movement condition (named), and one of: flagged `"always"`; its actor is in dnd5e's **primary party** (`game.actors.party`, the Party group actor) and not flagged `"never"`; or it has a non-GM owner and is not flagged `"never"`. In the last two cases, a non-GM owner with Follow off keeps it home. The design had unowned NPCs out unless flagged; the primary party lets Joe's hirelings and NPC companions follow by default (Joe: "every character, PC or NPC, subscribes") while monsters and townsfolk never march after a player. Offline owners follow (the flag persists). The leader ignores the flag; on your own request your other tokens always come.
- **Leader:** a player's controlled token, else their pinned token (pentaryn-pins), else their assigned character's token on the scene; none: the entry is greyed. GM: the controlled token; two or more controlled: the entry reads "Move selected here" and the token nearest the click leads; none: the party member nearest the click leads.

### 4.3 The group engine (slice S3)

```
planGroupMove({ scene, leader, members, point, source: "drag" | "party" | "selected", requester, through })   // generator, 8 ms slices
  → { requestId, shape: "march" | "swarm", drop, snapped,
      members: [{ tokenId, slot, waypoints, delayMs, stay: null | reason }] }
executeGroupMove(plan, { canWrite(doc), relay(batch) })   // relay defaults to none; S4 plugs the GM relay in
reason: noRoute | door | noSpot | cannotMove | combat | refused:<code>
```

1. **Overlay.** Non-allies at rest block. Members and allies are passable but not rest-able. Hazards (traps, move-on-enter regions) and, for a player, the explored mask apply as they do for a single drag.
2. **Leader route** = the single-drag route (S1), so the leader can start in the click's own task. No route: nobody moves.
3. **Field** = one `fieldSteps` from the leader's rest node per body class and disposition present (usually one), computed in slices while the leader walks.
4. **Slots** = rest spots ranked by walk from the leader: walk + 0 behind, +1.5 beside, +4 ahead (march), or by ring (swarm round a target). The member nearest by field takes the best free slot. On a narrow way a spot is a centre-line point a token apart. When "behind" is full, beside then ahead fill before anyone is left.
5. **Member route** = A* to its slot with heuristic `field(n) − field(slot)` (admissible, expands about the path length), then the same string-pull, fillet and narrow walk as a single drag. Members are walked through each other.
6. **Start times:** leader at 0; member k (by field distance) at `base + k·gap`, `base` 150 ms (more when the leader starts behind, at most 1,500), `gap = min(one square of walk, (3800 − base)/(n − 1))`. Consecutive members reach any shared point at least `gap` apart, so door filing comes from arithmetic, not from a scheduler.
7. **No partial moves:** a member reaches its slot or stays where it is and is named with a reason. The fallback that parked members part-way is deleted.

- **Callers:** `onDrop` (the grabbed leader and its drop), the GM's selection, Move party here (S4), and `planGroup` (now a dry run of the same plan; `dryRun`'s fake contexts go).
- **Deleted:** `core/stagger.mjs`; in `core/lead.mjs` the floods, tries, choke/plug and ring sealing; in `file.mjs` `oraclesFor`'s mate-as-obstacle logic, `narrowParts`, `lineBehind`, `routeOracle`, the wave scheduler and late tagging, `dryRun`'s fake contexts; in `drop.mjs` `sendWave`'s mate checks, `inFlight`, `planLater`; the leader-on-top sort in `ghost.mjs`. Estimate [I]: about 2,300 lines out, 1,200 in.
- **Correction to the design:** the fight path is NOT independent of `lead.mjs`. `file.mjs` `fightPlan` and `slotAtTurn` call `planLead`, and the simulator imports `planLead`, `planLeadSteps`, `routeEnters`, `staggerFile` and `STAGGER` through `file-core.mjs`. The fight path must move onto the new slot ranker (`core/group-plan.mjs`), and the simulator must be rewired, in the same slice that deletes them.
- **Kept:** the fight queue (`fightFile`, `runFight`: one member at a time, each a single routed move at its turn), riders and stacks, the dead walked over, `stop.mjs` (click-stop, settle, the door cut and veto; its three "redundant" rules stay unless a 10,000-seed switch-off under pass-through changes zero seeds).

### 4.4 Broadcast and respond (slice S4)

- **Transport:** `CONFIG.queries` through the kit's manifest rows with `relay: true` (`lib/queries.mjs` `relayed`: any sender, runs on the active GM, sender in `ctx.user`). No `"socket"` in module.json (stays `false`), no world restart. Live precedent: the `stop` relay row. Players need core's `QUERY_USER` permission, default role PLAYER in 14.370 [C]; the menu entry is greyed without it.
- **Who writes what:** the requester plans on its own canvas and writes every member it owns, each at its delay. For the rest it sends `pentaryn-movement.partyApply { v: 1, requestId, sceneId, leaderId, moves: [{ tokenId, from, waypoints }] }` on 150 ms ticks; the GM applies each tick at once with the same update the drag uses (`scene.updateEmbeddedDocuments` with `movement` waypoints and `ignoreTokens`). The requester keeps the clock, so the GM needs no timers (a hidden or headless GM tab throttles them). If the requester's own tab goes hidden, it sends the remainder at once.
- **Why the GM applies:** core stops a move when its initiating user disconnects, and only the initiator may `stopMovement` (14.370 `token.mjs` `#stopMovement`) [C]. A player's tab may be asleep, reloading or on another scene; one applier is one validator. A canvas-less GM applies the waypoints it is given: core constrains a move only when the token is rendered (`token.mjs` ~1801, `this.rendered`) [C].
- **GM validation** (pure, canvas-free, in `core/party.mjs`; per member a code): sender owns the leader and views the scene; `partyMoves` allows the sender; at most one new request per user per second; the token is on the scene and level, follows (4.2), is in no started combat; `from` equals its `_source` position, or lies within 0.75 square of a route the GM applied to it in the last 60 s; **no leg crosses a move-blocking wall or a shut or locked door** in the scene's wall documents now (centre-ray segment test, one-way walls by direction, the same rule core applies to a plain step; changed from the design, which tested against its compiled graph); at most 256 waypoints; the end is free of tokens at rest outside the request. A stale plan (a door shut since) is refused per member with `door`, and the requester names it.
- **Receiver choice (added):** the requester asks `game.users.activeGM` (the highest-role active GM: Joe's role-4 tab over the bot when Joe is on). On `TIMEOUT` it retries once on the next active GM, if any, else once more after 1 s. The `from` check makes a late duplicate a no-op.

| Case | Behaviour |
|---|---|
| No GM online | The requester's own tokens move. Notice: "No GM connected: only your own tokens moved." |
| Bot restarting (`TIMEOUT`, ~15 s at 03:00) | Retry as above, then name the members. |
| Two GMs or two GM tabs | One receiver per tick; a duplicate fails the `from` check. |
| Owner offline | The flag persists; the GM moves the token. |
| Latency | Followers start one relay round trip after the leader; the requester takes its measured round trip off `base`. Gated at 300 ms emulated. |
| Second request mid-move | The GM keeps one active request per scene; the newer wins; older ticks get `SUPERSEDED` and that requester cancels and is told. |
| Follower clicks own token | Only that token stops (an owner's displace, as today). |
| Requester clicks a member, or GM clicks any | The whole group stops: unsent ticks cancelled, `partyStop { requestId, stops }` carries drawn positions, each within 0.75 square of its route, settled by today's settle. |
| Door shut mid-walk | The requester's client cuts as today and sends stops for relayed members. |
| Requester gone, then a door shuts | Relayed walkers finish their walk. Known limit. |
| Combat starts | Unsent members stay, named; walkers finish. |

### 4.5 The menu (slice S5, pentaryn-pins 0.6.0)

- Pins owns the right-click on `#board`; a second listener would race and open two menus. Pins shows the entry and calls `game.pentaryn.movement.partyMove` through `apiOf` (soft: no movement module, no entry).
- Today the menu is GM-only in four places [C]: `menuAllowed` (`pins-core.mjs` ~255, also gated by the `pinning` setting), `bind` (~323), the `ready`/`canvasReady` binders (~393, ~405) and the `hit` computation in `onDown` (~314, computed only for the GM). All four take one shared predicate: GM → the full menu as today; player → only the movement entry, when `partyMoveState()` says it is allowed. A right-click on a token still goes to core (players included).
- Entries: player "Move party here"; GM "Move party here", or "Move selected here" with two or more controlled. Greyed with its reason when `partyMoveState()` says why (no leader, combat, setting off, no permission).

### 4.6 Frozen API contract (S3, S4 and S5 build against it)

```
game.pentaryn.movement.partyMoveState({ sceneId, x, y }) → { allowed: boolean, label: "party" | "selected", reason?: string }
game.pentaryn.movement.partyMove({ sceneId, x, y, source: "menu" | "api", tokenIds?: string[] })
  → Promise<{ ok: true, requestId, moved: number, relayed: number, stayed: [{ tokenId, name, reason }] } | { ok: false, code, reason }>
game.pentaryn.movement.follow.get(userRef?) → boolean      game.pentaryn.movement.follow.set(on: boolean) → Promise<boolean>
queries: pentaryn-movement.partyApply, pentaryn-movement.partyStop (relay rows)
```

## 5. Hard cases

| Case | Behaviour |
|---|---|
| Whole map, one token | Exact: found whenever the squares connect under the one predicate. |
| Whole map, group | One field, no cascade, no `maxWalk`. Over 24 followers: the nearest 24 go, the rest are named. |
| Doorway with decorative micro-walls (the vault's diamond rows) | Passable where core's ray passes, as core moves a token. |
| Shut door on the leader's way | Nobody moves: "No route there: a door is shut." |
| Shut door cutting off a member | It stays: "Stayed behind a shut door". Doors are never opened automatically. |
| Locked or secret door | A wall. |
| Unreachable click | Snap within 3 squares, else "No route there". |
| Large token | Its own body test (no narrow field, as today); one that does not fit stays, named. |
| Crowded destination | Slots run out by rank; the farthest stay, named. |
| Other level or scene | Not eligible. |
| Teleport or level regions on the way | Avoided unless the drop is inside (as today). |

## 6. Test plan

### 6.1 Unit and property (node, `node test/run.mjs` in the module)

- **Vault fixture** `test/fixtures/vault.json`: walls (`c`, `move`, `dir`, `door`, `ds`, id), grid 150, scene rect (1200, 1500, 4500, 6000), captured read-only from `Lrc1fwnpCHcgsLr9` with one `eval-js` (`s.walls.map(...)`). Door states as named variants: all open, real states.
- **Regression pins:** (35,21)→(16,32), (47,9)→(16,33), (35,20)→(16,32) all found with every door open; each found walk crosses no wall (brute force over every wall, not the field's index) and keeps clearance on its fine stretches.
- **Found ⇒ walkable,** all 719×719 pairs with doors open and a 2,000-pair sample with the real states.
- **Reachability exact:** the field's reached set equals an independent 1/16-square raster flood that uses the same rule (centre ray between square centres, clearance only inside tight squares); A* cost equals the field cost on every pair.
- **Differential against 0.11:** 5,000 pairs on the vault and the narrow fixtures (stair, slit, hairpin): every pair 0.11 found is still found at equal cost; new finds are exactly the pairs 0.11 lost to the walk rule.
- **One-way walls:** `cellLink` both directions on a synthetic one-way slit.
- **Group plan properties,** 2,000 random groups per map (vault, playground stations, generated): every member has a slot or a reason; slots distinct; no leg crosses a wall; no non-ally entered; a reachable free slot means no stay; arrival gaps hold; deterministic; no member ever rests anywhere but its slot, its start or a stop's spot (`parked`).
- **Golden plans** for D0–D14: D0 routes past the ally, D5 moves, D8–D10 leave nobody, D14 parks nobody, D11/D12 still "No route there".
- **Validator table:** one row per refusal code.
- **Budgets** measured in node on the vault: field ≤ 300 ms, 24-member whole-map plan ≤ 600 ms busy, no slice over 16 ms.

### 6.2 Simulator (`make foundry-movement-sim`)

- Rewire to the new planner (it imports `planLead`/`staggerFile` today). `passThrough` judge narrows to non-allies; `shape` takes the new ranks; new hard judges `parked` and `unnamed`.
- New kinds: `party` (the relay over the lossy channel: GM absent, restarting, doubled; door or token drift between plan and apply; a second request; follower and requester stops; the requester dropping) and `vault` (the real map, random door states, 1–24 members).
- Gate: 10,000 default, 5,000 party and 5,000 vault seeds, zero hard failures.

### 6.3 Live (BOSS GPU Chrome over CDP, `context/foundry/browser-testing.md`)

The playground suite's 120 checks stay green (the five timing xfails allowed), plus a new S17 Move-party station. The vault matrix runs on `Lrc1fwnpCHcgsLr9` with the bot as the only GM (the production shape) and player contexts ZZ Player8A, 8B and new ZZ Player8C, 8D (ZZ users are allowed), each owning two heroes.

| Id | Case | Pass |
|---|---|---|
| V01 | Single token, whole map, doors open and real | Arrives; route within 10 % of the field cost |
| V02 | Single from 30 tight start squares (incl. (35,21), (47,9)) into the NE and carpet rooms | 30/30 arrive |
| V03 | Party of 8 (player request), whole map | All 8 on slots |
| V04 | 24 selected by a GM tab, whole map, both directions | All 24 on slots; plan ≤ 600 ms busy |
| V05 | D8–D10 rooms by drag and by menu | Nobody left |
| V06 | D14 detour (stair doors shut) | Nobody parked; all on slots or named |
| V07 | Shut door, then opened and retried | "No route there: a door is shut", then all arrive |
| V08 | Locked and secret doors | Never crossed |
| V09 | Door shut mid-walk | Cut at the door; relayed members stopped |
| V10 | Click in rock, on a curved edge, at (40,10) | Snaps within 3 squares or "No route there"; never walks into a wall |
| V11 | Crowded room | Farthest named; zero overlaps |
| V12 | Large follower at a narrow door | Stays, named |
| V13 | Owner offline | Their token follows (GM-applied) |
| V14 | Follow off | Their tokens stay, not named as failures |
| V15 | Owner on another scene | Token on the leader's scene follows |
| V16 | Bot stopped | Own tokens move; notice names the rest |
| V17 | Role-4 GM tab (hidden) plus bot; two GM tabs | Exactly one apply per member |
| V18 | Two requests 200 ms apart | Newer wins; older requester told |
| V19 | Follower stop and requester stop | Only own token / whole group |
| V20 | Combat starts mid-move | Unsent named; walkers finish |
| V21 | Requester reloads mid-move | Own walkers stop (core); relayed finish |
| V22 | Hidden, dead and grappled members | Not moved; grappled named |
| V23 | An offline owner's pet | Follows |
| V24 | Requester's tab hidden after the click | Remainder sent at once; all arrive |
| V25 | D0 single drag past allies | Routes through the allies' squares, ends on a free one |
| V26 | Primary-party NPC hireling with no owner | Follows; a monster beside it does not |

**Pass criteria,** each case 10 of 10, plus once at 300 ms emulated latency and once at 4× CPU throttle: every member on its slot or named within walk time + 2 s, everything sent within 4 s; zero rest overlaps; zero wall crossings with positions sampled per frame over CDP; zero console errors, core fallbacks and breaker trips; budgets met. Keep BOSS `uptime` load under ~3 for timing runs.

### 6.4 Results (S6, 2026-12-22)

Built on branch `movement-party/S6` (S1-S5 merged, movement 0.12.0, pins 0.6.0), deployed to BOSS through the share lock. Not merged to `main`.

**Gates.** The movement suite passes 845 of 846; the one failure is the known `foundry.utils` shim test. The pins suite passes 177 of 177. The simulator ran 10,000 default, 5,000 vault and 5,000 party seeds with zero hard failures. Conformance C16, C24 and C37 are fixed. `make check-context` is green.

**Vault matrix (`automation/browser-test/movement-playground/vault/`).** V01-V25 each passed 10/10 on the final runs. Runs the instrument broke are left out of the count and named in the commit messages. V26 was not run: the copy has no primary party, and the shared-server rules forbid changing dnd5e's party setting. Budgets: a single route took 23-65 ms (limit 250); a field took 49-299 ms busy (limit 300), but a cold field with every door open measured 411-415 ms once earlier in the session; a 24-member plan (V04) took 307-529 ms busy (limit 600). At 300 ms latency every case passed once, after re-measuring V06 (load 3.8), V16 (the bot stop did not happen, an instrument fault) and V21 (core threw once on a page still loading). At 4x CPU, V03 failed: the 8-member whole-map plan took 3.7 s busy and 6.3 s wall, and the first send came 5.7 s after the click. Most other runs at 4x CPU were lost to the harness, so that round is incomplete.

**Fixes from the live round**, each with a regression test:
- V04: the engine's 4 s send window counts from the click.
- V09: a party stop is no longer vetoed on the canvas-less GM.
- V17/V19: no "took over" notice about a request that has finished.
- V19: the requester's click stops a relayed walker it does not own (the board path).
- V02: a drag over a tight drop square no longer makes core read past its waypoints.

**Playground suite (round s6r1, load 5-14).** S17 Move party passes 6/6 (round s6r2), including the sheep on orange and the wolf. Overall: 91 pass, 15 fail, 15 "xfail", and 10 timing checks void at load above 3. The xfail checks pass on 0.10.0, so they count as regressions here. Triage is still open:
- Ally pass-through (§4, by design; the suite's standing-token judge still counts walking through an ally): S02.d, S02.e, S02.f, S02.h, S02.i, S11.b, S13.a, S16.d and S16.i.
- Whole-map routes and snap (the check expects "No route there"): S07.f and S07.h (the room is reached by an open way round, and no shut door is crossed), S09.a, S06.d and S13.c.
- To look at: S13.b (the Large ends past the narrow door, and the GM is not told), S09.c, S16.g and S16.i (5 squares off the body's square), and S04.e, S06.h and S06.i (sent at 4.0-4.3 s at load 5-14).

**Open items.**
- Doubled GM tabs: an election between tabs is still missing. V17 passed, with two GM tabs and the bot.
- On a shared server, another job's GM user can be the active GM. Hidden or busy, it times out ticks until the retry goes to the bot. Such runs were made void.
- The dry-run `pathfind.route` ignores the explored mask.

## 7. Delivery (slices)

Branches `movement-party/<id>`, each in its own worktree. Tag `movement-0.11.0-rollback` and `pins-0.5.3-rollback` on `main` before the first merge. Version bumps, README, CHANGELOG and module index only in S6 (so the slices do not conflict).

| Slice | Content | Depends | Model |
|---|---|---|---|
| S1 `pathfind` | One predicate, no silent none, cellLink direction, allies pass, snap, field + heuristic search, vault fixture and property tests | — | opus high |
| S2 `follow` | Follow flag and tool, Token HUD 3-state, `partyMoves`, pure eligibility rules, i18n, CSS, goldens | — | sonnet medium |
| S5 `menu` | pentaryn-pins: player entry, GM entries, one shared gate, against the frozen contract (stubbed) | — | sonnet medium |
| S3 `group` | The engine (4.3), deletions, fight path and simulator rewired, `parked`/`unnamed` judges, `vault` sim kind | S1 | opus xhigh |
| S4 `relay` | `partyMove`/`partyMoveState`, `partyApply`/`partyStop` relay rows, GM validator, ticks, failure table, `party` sim kind | S2, S3 | opus high |
| S6 `release` | Merge order, versions (movement 0.12.0, pins 0.6.0), docs, sync, S17 station, live matrix V01–V26 | all | opus high |

## 8. Rollback

- Sync both modules from the tags (`git checkout movement-0.11.0-rollback -- foundry/module/pentaryn-movement`, same for pins at `pins-0.5.3-rollback`, then `make foundry-movement-sync` and `make foundry-pins-sync`) and reload clients. User and token flags are inert to 0.11 and 0.5.3.
- Without rolling back: `partyMoves` Off; `groupDrags` Off; or the GM's assist toolbar button.
- No legacy-engine switch: it would keep the deleted code and double the matrix.

## 9. Docs to update (S6)

- [`../foundry/movement.md`](../foundry/movement.md): rewrite the group section and known limits; add Move party here, Follow, pass-through, the one-predicate rule; fix its header, which still says 0.11.0 is on a branch although `main` carries it.
- `foundry/module/pentaryn-movement/README.md` and `CHANGELOG.md`; `foundry/module/pentaryn-pins/README.md` and `CHANGELOG.md`; [`../foundry/pins.md`](../foundry/pins.md).
- `.claude/skills/movement/SKILL.md` description: add "Move party here", "Follow", "walk through allies"; `.claude/skills/pins/SKILL.md`: the player menu entry.
- `make foundry-module-index` and `make check-context`.

## 10. Open questions (none block building; defaults stated)

1. Unowned NPCs follow only when they are in dnd5e's primary party or GM-flagged "always" (default). Joe may prefer every NPC token on the scene; that would make monsters follow a player.
2. A shut door on the leader's way stops the whole party where it stands (default), rather than walking up to the door.
3. Decorative micro-walls in doorways (the vault's diamond rows, ~19 px gaps) are passable because core lets a token through them. If Joe wants them to block, the map should mark the door instead.
4. When Joe's own role-4 tab is the active GM and is hidden or asleep, relayed members wait for a timeout and a retry on the bot. Default: accept; alternative: always prefer the bot user (not world-agnostic).
5. Out of combat only (default). In a fight the menu entry is greyed.
6. Whole-map routes (Joe, 2026-12-21): S1 raised the caps so they are only a safety net on any map up to at least 100 x 100 squares (`maxNodes` and the widened search's own `wideNodes` 150,000 lattice nodes; a field up to 250,000 squares; 3 s busy time, 6 s wall time), answers "unreachable" from the connected areas (built in idle slices after the first refusal) instead of exhausting a search, and keeps every search and field sliced at 8 ms. Hierarchical (two-level) search is not built. It is the next step if a huge map ever gets slow: areas or rooms as the upper graph, the lattice A* only inside the rooms the upper route crosses.
