# Pentaryn Movement (`pentaryn-movement`)

**Read this when:** a player's token is stuck under someone else's, a player wants to walk through
a wall while exploring, ghost movement needs switching off for a scene, a dragged token should
find its way around a wall (or takes a strange route), a group drag overlaps or jams in a door, a
moving token will not stop, or you are changing or calling `pentaryn-movement`. **Not this file:**
using drag movement at the table (pathfinding, group drags, click to stop: every rule, notice and limit) →
`context/foundry/movement.md` · how every addon is built → `context/foundry/addon-blueprint.md` · how
pathfinding and group movement were designed → `context/plans/pathfinding-2026-11.md` · its origin →
`context/plans/table-feedback-2026-10-08.md` (C2)

## What the player sees

**Owned tokens on top (players only).**

- On a player's screen, **their own tokens are drawn above everyone else's** and take the click
  when tokens overlap, so you can always see and grab your own token.
- **Client-side only** (nothing is written to the scene; the GM is never affected); **elevation still wins**.
  Per-player switch: *Settings → Pentaryn Movement → Show my own tokens on top* (default on).

**The dead are walked over (everyone, 0.11).** A dead creature (the Dead status, a PC too; or an NPC not ticked Important
at 0 HP; never a dying PC) blocks no drag, route, fight step or click-stop; a group dropped on it marches onto it; it is
drawn **under every living token** on every screen, and the living one takes the click. Its square is free or Difficult
Terrain by `deadTerrain`. These are rules, not drag help: they stay on with `assist` off.

**Ghost movement (players).**

- **The ghost button** (a ghost icon) in the token tools, just under the Ruler. Click it to move
  your own tokens **through walls, doors and other creatures**, by drag or arrow keys. Click again
  to walk normally. Each player switches it for themselves.
- **You can see it's on:** the button is pressed, its tooltip says *Ghost movement: ON*, and your
  own tokens look see-through. Walking through a wall puts your token's vision on the other side (accepted).
- When ghost stops being allowed (a fight starts, or the GM turns it off) the button is **switched off** with a
  toast and does not come back by itself (a second toast says when it is allowed again). During a fight it stays
  visible, dimmed, with a small swords badge; clicking it explains why.
- **Incorporeal creatures keep ghosting through a fight.** A token with a **feat** named *Incorporeal Passage*,
  *Incorporeal Movement* or *Ethereal…* (the Summon Undead spirit, a ghost), or one the GM marked (below), keeps the
  button usable while a fight runs and passes through walls and creatures; your other tokens walk normally. Feats
  only (the *Etherealness* **spell** does not count); walls still block light and sight. One toast when one arrives.

**GM control.**

- *Settings → Pentaryn Movement → Player ghost movement*: **Off** (no button), **Exploration only**
  (default: off while a combat runs on the scene), **Always allowed**.
- **GM toolbar button** (token tools, next to core's own ghost): pressed = players may ghost; click
  to turn it off for everyone, again to restore the previous mode (repeat clicks apply in order).
- **"A combat is running on the scene"** = an **active** encounter linked to the scene that has a combatant or has
  started, or an unlinked one with a combatant standing there. Empty encounters and **hidden combatants don't count**.
- **Ghost in combat for one creature** (GM only): Token HUD → the ghost button in the right column. Pressed = the
  owner may ghost it during a fight (actor flag `flags.pentaryn-movement.ghostInCombat`; on an unlinked token it
  stays with that token). A creature whose feat already grants it shows pressed with the feat named; the click
  changes nothing. From the console: `game.pentaryn.movement.setGhost(creature, { combat: true })`.

**Drag movement (everyone).** Nothing to learn: you drag, it works out the rest. Every rule, notice, known limit and
debugging recipe is in `context/foundry/movement.md`. One rule: **within 4 s of the drop every token is on its way, or
named in a notice; nothing ever waits for another mover.** Walls, shut doors, tokens standing still, overlap at rest and
fight charges are hard; two tokens that are both moving may brush.

- **One token** (`pathfinding`): past a wall the ruler goes around it, through open doors only, round standing tokens;
  players route only over ground they have explored or can see. What the ruler shows is what the drop walks and
  charges. No way there: nothing moves, "No route there". A way narrower than the token still passes while its centre
  keeps 0.15 square from every wall (a curved stair, a slit of 1.5 ft or more); a Large goes only where its body fits.
- **Click a moving token to stop it** (always on): out of combat it stops exactly where it is drawn; in a fight it
  finishes the square it is in. A click on any member of a moving group stops the whole group.
- **Several tokens** (`groupDrags`, up to 24): the token you grab leads. Dropped on the floor, a march: the rest rest
  behind it. Dropped on a visible token outside the group, a swarm: the rest close in round it. In a fight the leader
  walks first, then the others one at a time, each charged exactly. `planGroup(tokens, point)` dry-runs a drop.
- **Fail-open and the circuit breaker:** an exception inside a drop sends core's own move. After 3 errors or 6 failed
  plans in a session the drag help switches itself off on that screen (on the GM's, `assist` turns off for the table).
- **"That move was wrong"** (Alt+W, rebindable) files the last ten seconds of telemetry as a Bug through
  pentaryn-feedback. **The GM's drag-help button** (Token controls, the route icon) turns pathfinding and group drags
  off for the whole table; click to stop keeps working. Not for arrow keys, gridless or hex scenes.
- **Known limits (0.11.0; the list is in `context/foundry/movement.md`):** the door plug (a leader dropped just past a
  one-wide door brings in as many as fit within 2.5 squares, behind and beside it, never ahead), a fight walk on an
  off-grid way is charged core's measure (5 ft per square entered), a Large leader at a narrow mouth moves nobody.

**How ghost works.** The constrain options core's *Unconstrained Movement* tool passes (`ignoreWalls`, `ignoreCost`,
dnd5e's `ignoreTokens`), added by wrapping `Token#_getDragConstrainOptions` and `TokenLayer#_prepareKeyboardMovementUpdates`
while ghost is in effect for a player's token: no collision code reimplemented, no GM relay. Core 14.370 / dnd5e 6.1.1.

## Settings

| Key | Scope | Default | |
|---|---|---|---|
| `ghostPolicy` | world | `exploration` | Off / Exploration only / Always allowed — `game.settings.get("pentaryn-movement", "ghostPolicy")` |
| `ghostPolicyLast` | world, hidden | `exploration` | the mode the GM button restores |
| `ghost` | client, hidden | `false` | this player's button |
| `ownedOnTop` | client | `true` | owned tokens on top — `game.settings.get("pentaryn-movement", "ownedOnTop")` |
| `pathfinding` | world | `everyone` | tier A, drag pathfinding: Everyone / GM only / Off (read live on every drag) |
| `pathfindMine` | client | `true` | this client's drags find a path (corners always rounded where free, 0.8.0) |
| `groupDrags` | world | `true` | group drags: out of combat the file, in a fight one member at a time (0.8.0; was `groupMovement`, migrated once; 0.9.0 folded tier C's `fightGroupDrags` in, its row deleted once; 0.10 deleted 0.9.0's `groupStagger`, B1 against B0, its stored row removed once) |
| `assist` | world | `true` | the table's drag help; off = plain Foundry dragging for everyone (pathfinding reads off, both tiers false); the GM's toolbar button flips it (0.4.9); the circuit breaker turns it off (0.8.0) |
| `deadTerrain` | world | `free` | a dead creature's square: Free / Difficult Terrain (0.11; read live, no reload; `assist` does not touch it) |

Keybinding: `wrongMove` (Alt+W) files "that move was wrong". Retired in 0.8.0: `smoothCorners` and `clickToStop` (folded
in, always on) and `groupMovement` (moved to `groupDrags` once); `status().migrated` says what was carried over.
`status().settings` lists the keys with their scopes. Client settings live in the browser's storage, shared by its tabs.

## API — game.pentaryn.movement

Canonical: `game.modules.get("pentaryn-movement").api`; `game.pentaryn.movement` is the same
frozen object. Ask it what it offers: `game.pentaryn.movement.describe()` (offline:
`test/golden/describe.json`). Every row except `inspect`, `pathfind.status`, `pathfind.route`, `planGroup`, `stop`, `telemetry`, `reportTelemetry`, `fileWrongMove` and `selftest` is `legacy` (today's signatures).

| Method | GM | Writes | Returns |
|---|---|---|---|
| `status(opts?)` | — | — | policy, `combatOnScene`, allowed and why not, the player's switch, `patched.{drag,keyboard}`, then `sceneId`, `version`, `settings` (key → scope), `combatExempt` (ids of your tokens there that may ghost through the fight; `[]` when no fight blocks), `group` (0.4.0: the two settings, the drop/click wraps, the regime, the last drop and recent fallback reasons). `opts.sceneId` (or a bare scene id or Scene) asks about another scene (default: the viewed one); `sceneId` comes back as the id |
| `ghostFor(token)` | — | — | is ghost in effect for that token (a placeable or a TokenDocument) on this client; during a fight under *Exploration only*, true only for an incorporeal or GM-flagged token |
| `combatActive(sceneId?)` | — | — | does a combat stop ghosting there; takes a scene id or a Scene (default: the viewed one) |
| `setGhost(on)` | — | client setting `ghost` | the player's button. **Player clients only:** on a GM client (and so from the MCP bridge) it changes nothing for players |
| `setGhost(creature, { combat })` | yes | actor flag `ghostInCombat` | the GM's ghost-in-combat override for one creature (Actor, Token, TokenDocument, uuid, id or exact name; `combat` true sets, false clears); `{ ok, uuid, name, ghostInCombat, feat }` or a refusal object (`NOT_GM`, `NOT_FOUND`, `AMBIGUOUS`, `BAD_ARGS`) |
| `inspect(ref)` | — | — | `{ uuid, name, flag, feat, ghostInCombat }` for one creature (a token gives its own actor): the GM flag, the incorporeal feat's name or null, and whether either grants ghost in combat; throws coded `NOT_FOUND` / `AMBIGUOUS` / `BAD_ARGS` |
| `setPolicy(value)` | yes | world settings `ghostPolicy`, `ghostPolicyLast` | `"off" \| "exploration" \| "always"`; rejects with `Error("GM only")` on a player client |
| `pinsUnderTokens(scene?)` | — | — | map pins whose centre sits under a visible token on the same scene level (a pin shown on every level, or a token with no level, always counts), player-owned first; `scene` is a Scene or a scene id (an unknown id answers `[]`) (pins belong **beside** tokens: owned-on-top makes a pin under your token unclickable) |
| `pathfind.status()` | — | — | the mode, this client's two settings, `patched` (the `findMovementPath` wrap), the step-cache size, the limits, and `last`: what the last search did (`nodes`, `ms`, `reached` of `of` explicit waypoints, `arcs`, `improved`, `async`) |
| `pathfind.route(ref, { to, preview?, smooth? })` | — | — | dry run: the path a drag of that token to `to` (top-left pixels) would get, with its cost in feet; needs a browser tab showing the scene (the headless GM has no canvas) |
| `planGroup(refs, point)` | — | — | dry run of a group drop by the leader rule (0.10; the first ref is the grabbed one, the leader, `point` its top-left drop point): `shape` (`march` / `swarm`), `leader`, `target` (the token dropped on, or null), the plan's `ms`, `searches` and `failed`, the planning `order`, the start order (`starts`) and the last start (`total`), and per member its `slot` (top-left), `route` (its waypoints, top-left pixels), `waypoints` (their count), `delay` (ms after the drop; null when it does not move) and `stay` (why it stays: `noSpot`, `noRoute`, `blocked`, `budget`; null when it goes or is in place); `result` `none` when the leader has no way; needs a browser tab |
| `stop(ref)` | — | token position / its pending move | stop a moving token as a click would (no 400 ms arming); in combat a player's stop of a move the GM started goes to the active GM through the relay query `pentaryn-movement.stop`, a GM's goes to whoever started it (`pentaryn-movement.stopOwn`) |
| `telemetry(opts?)` | — | — | this client's drag telemetry (0.8.0): `summary` (counts per kind; plan time median / p95 / max; fallbacks and notices by reason code; fires per plan; the breaker's tallies), `tripped`, `events` (the ring buffer, or the last `opts.seconds`), `filed` |
| `reportTelemetry()` | — | a whisper | whispers this client's summary to the logged-in GMs (after a session); `NO_GM` with none |
| `fileWrongMove()` | — | a feedback report | what Alt+W does: the last ten seconds, filed as a Bug through pentaryn-feedback; `NO_FEEDBACK` without it |
| `selftest()` | — | — | `{ ok, checks }` |

Kit members: `describe()`, `version`, `contract`, `settings()`, `trace()`, `uninstall()`.
`core` is the pure module (`movement-core.mjs`), published as a frozen copy. Two queries: the `stop` relay
row (any sender, run on the active GM, which stops only a move it started) and the hand-registered `stopOwn`
(a GM sender only, run on the user who started the move; exceptions.json C30/C56: the kit cannot target a user).

## Data written

| Where | Path | Who | What |
|---|---|---|---|
| Actor (a token's synthetic actor for an unlinked token) | `flags.pentaryn-movement.ghostInCombat` | GM | `true` = its owner may ghost it during a fight (Token HUD toggle, `setGhost(creature, { combat })`); cleared with `unsetFlag` |

Settings: the world ones (GM), the client ones (each player). Group waves and stops move tokens by core's own updates.

## Flags other modules read

n/a — no other module reads `ghostInCombat` (ask `inspect(ref)`), and movement reads no foreign flag.

## Events

Emits none of its own. The kit fires two hooks at publish: `pentaryn-movement.ready` `(api)` and `pentaryn.ready` `("movement", api, { when: "ready" })`.

Listens to, in the order pinned in `test/golden/hooks.json`: `ghost.mjs` (init / setup, toolbar, canvas, token, actor,
combat and combatant hooks; 0.11: hit points, Important, a token delta or a status `ActiveEffect` re-rank);
`pathfind.mjs` (wall, region and token changes drop its step cache, 0.11: so do hit points, Important and a status; dnd5e's
`determineOccupiedGridSpaceBlocking` / `…Difficult` lose the dead); `drop.mjs`
(`preMoveToken`, `updateToken`, `createWall` / `updateWall`); `file.mjs` (`updateToken`, `deleteToken`, `updateCombat`,
`deleteCombat`); `stop.mjs` (`moveToken`, `updateToken`, `canvasReady`, `refreshToken`); `telemetry.mjs`; `ready`.

## Patches and adjustments

| Patch (`describe().patches`) | Adjustments row | What |
|---|---|---|
| `Token#_getDragConstrainOptions` | `movement-drag-constrain-ghost` | adds the three flags to a ghosting player's drag |
| `TokenLayer#_prepareKeyboardMovementUpdates` | `movement-keyboard-constrain-ghost` | the same for arrow keys (reads the private result shape `result[1].movement[id].constrainOptions`) |
| `TokenLayer.objects#sortChildren` | `movement-layer-sort-owned` | core's interaction sort plus the owned rank (reads `_lastSortedIndex`) |
| `Token#findMovementPath` | `movement-pathfind-find-path` | drag pathfinding: splices the found corners in and runs the original again (marker `__pentarynMovementPath`) |
| `Token#_prepareDragLeftDropUpdates` | `movement-group-drop` | the drop (`drop.mjs`): core's updates, then a single drag's route round standing tokens, a group's leader plan, combat cell checkpoints (marker `__pentarynMovementGroup`) |
| `Token#_onClickLeft` | `movement-click-stop` | click to stop, before core's click (marker `__pentarynMovementStop`) |
| `Token#stopAnimation` | `movement-stop-animation-defuse` | every client: empties the tweens' queued links before core terminates them, so no stop throws core's "reading 'chain'" (marker `__pentarynMovementDefuse`) |
| `CanvasAnimation.animate` | `movement-canvas-animation-registration` | every client: a fresh movement tween's first frame counts only the time since it began, and a chained tween that completes inside its own first frame leaves no running next link registered (marker `__pentarynMovementAnimReg`; `status().stop.firstFrames`) |

Not patches: `dnd5e-movement-pathfind-blocking` (dnd5e's `TokenLayer5e#isOccupiedGridSpaceBlocking`) and
`core-movement-group-drag-internals` (the drag contexts, `_draggedToken`, `_movementPlanningContext`, the movement
animation, `_shouldRecordMovementHistory`). Patches carry the `__pentarynMovement` marker and go through the kit.

## Two sessions / who writes

Client-only: nothing is elected. Each client decides ghost and the sort for its own user; a drop is planned and sent
by the client that dropped it (never the headless GM, which has no canvas). Every client learns which tokens move
together, and who sent them, from the option `pentarynMovementGroup` on those updates: a click on one member on any
client stops it there, and the sender's client stops the rest. Two movers may brush, and each client's next-square test
acts only on the moves it drives (`doc.movement.user.isSelf`). The `stop` relay is answered by the active GM only for
a move that client started; `stopOwn` by the client that started it, for a GM. Only a GM writes the world settings and
the `ghostInCombat` flag.

## Extending

1. A pure rule → `movement-core.mjs`, with a case in `test/core-rules.test.mjs`.
2. A label → a literal key in one of core's key maps (`TOOL_KEYS`, `NOTIFY_*`, …) and `lang/en.json`.
3. A hook → `reg.on(...)` inside `install()` in `ghost.mjs` (order matters: re-pin `hooks.json`
   only as a declared change).
4. A setting → a row in `settings.mjs` with literal `name`/`hint` and `onChange: forward(key)`;
   react to it through `ctx.onSettingChange(key, fn)`.
5. An API method → a row in `api-manifest.mjs` + its implementation in `api.mjs`, then
   `GOLDEN_UPDATE=1 node --test test/api.test.mjs` and review the diff.
6. Drag assist: a pure rule goes in its core (`file-core.mjs` and `narrow-core.mjs` are barrels over `core/`); pin it
   in the simulator or a `pin-*` test first, and change behaviour only as a declared change.

## Pitfalls

- It wraps **private** core members (`_getDragConstrainOptions`, `_prepareKeyboardMovementUpdates`,
  `_lastSortedIndex`). After a core or dnd5e update, check `status().patched` is
  `{ drag: true, keyboard: true }` and run the adjustments rows' check.
- Ctrl+Z undoes the whole move. A reload mid-walk does not resume it: the token stays on its square.
- In a fight each next square of a move this client drives is tested before it is sent: against the movement walls
  as they are now (closed doors, new walls, a Wall of Stone; never vision, so dark squares and blinded creatures
  still move), never from a page that no longer draws the token, never into a token standing still. A token stopped
  there stays on the square it holds, charged for the squares it walked.
- The next-square test touches only moves the module drove (a drag, or a move carrying its options): a macro's or
  MCP's `update({x, y})`, Argon's Dash and forced movement go as core moves them (C10).
- The incorporeal test is by **feat name** (`INCORPOREAL_FEATS`); a differently named trait needs the GM toggle.
- **Who is dead** is `core.isDeadActor` (twin of pentaryn-dropbin's; never dropbin's corpse flag): a GM who removes the
  Dead status from a 0-HP unimportant NPC still sees it walked over until its HP changes or it is ticked Important.
- The simulator runs only the pure cores and its own model of `stop.mjs` / `drop.mjs` / `file.mjs`; for the glue and
  the narrow ways the judges are the node tests (`pin-*`, `drop`, `narrow`, `pathfind`).

## Files

| File | Role |
|---|---|
| `movement.mjs` | entry: wiring only (lifecycle, publish) |
| `movement-core.mjs` | pure rules, constants, label key maps |
| `settings.mjs` | the `SETTINGS` and `KEYBINDINGS` tables, the assist switch and the breaker's trip, the 0.8.0 migration |
| `combat-adapter.mjs` | combats and scenes → plain core inputs |
| `ghost.mjs` | the feature: patches, sort (the leader of a moving group drawn on top on every screen), toolbar, refresh, the incorporeal exception |
| `ghost-combat.mjs` | the GM's ghost-in-combat flag: Token HUD toggle, `setGhost(creature, { combat })`, `inspect` |
| `pathfind-core.mjs` | pure: A* (extra neighbours through narrow ways), cost-preserving string pulling, corner arcs, the skip rules |
| `narrow-core.mjs` | barrel over `core/narrow-*.mjs` (pure): narrow ways, any passage shape |
| `core/narrow-geom.mjs`, `core/narrow-field.mjs`, `core/narrow-walk.mjs` | the shared geometry; the lazy cell field a wall set makes (tight squares, cells, clearance); the fine path, the band settled on the centre line, a fight's checkpoints, the rest point, the line behind a leader |
| `pathfind-adapter.mjs` | a token and its drag options → wall / creature / cost step tests, and the scene's narrow-way field for a token up to 1×1 (reads only) |
| `pathfind.mjs` | the feature: the `findMovementPath` wrap, the step cache, `pathfind.status` / `route` |
| `motion-core.mjs`, `group-core.mjs` | pure: trajectories, conflicts, `closeTime`, waves, cell chains, `clearAlong`, one-way walls; cuts (`freePrefix`), the flood, one undo entry per move, tokens that start stacked (`stacksOf`) |
| `file-core.mjs` | barrel over `core/lead.mjs` and `core/stagger.mjs` (pure): `planLead`, the leader rule (march and swarm ranks, each member's square and one route, the members that stay), `walkFrom`; `staggerFile`, the motion (the leader at once, the pack a wave later, single file at a narrow point, the last within 4 s) |
| `telemetry-core.mjs`, `telemetry.mjs` | pure: the ring buffer, its summary and report text, the breaker's rule; the feature: telemetry, the circuit breaker, the Alt+W key |
| `group-adapter.mjs` | tokens and drag contexts → member records, rest and wall tests (reads only) |
| `drop.mjs` | the feature: the drop wrap — single drops, the file's first update and later waves, the fight queue, a fight's every square, a wall across a walk, riders, undo |
| `file.mjs` | the feature: the shape from the drop, `planLead`'s oracles on the canvas, a fight's order, the dry run, which tokens move together, the waves' timers, the fight queues, the group-wide stop |
| `stop.mjs` | the feature: the click wrap and `stop` |
| `api-manifest.mjs`, `api.mjs` | the published API |
| `styles/movement.css`, `lib/` | the dimmed combat badge (`.pm-blocked`); the vendored kit (`vendor.py`; never edited here) |

## Tests

`node test/run.mjs` from this folder (or `make foundry-movement-check`): core rules, the glue driven through its
hooks and settings, the hook manifest, patch records, the API goldens, i18n keys and logging; the pathfinder, narrow
ways (generated stairs and the ZZ Playground's S05 / S06) and the group drag (`lead`, `file-core`, `fight`, `plug`,
`sliced`, `drop`); the dead (`dead`, `drop`'s 0.11 block); telemetry; `regressions.test` (every round ID a comment cites names a test). The `pin-*` tests
(`pin-plan`, `pin-motion`, `pin-api`, `pin-stop`) are the cleanup's characterisation net: they pin the pure cores, the
API and the click-stop through their exports, so a refactor that changes behaviour fails them. `test/sim/` is the
simulator (`make foundry-movement-sim SEEDS=10000`; bodies: `OPTS='{"kind":"corpse"}'`). Fixtures are synthetic (`test/` is published). One golden:
`GOLDEN_UPDATE=1 node --test test/<file>.test.mjs`, review the diff.

**Verify live (as a player):**

1. Policy *Exploration only*, no combat: the ghost button shows; on, a drag goes through a wall and a hostile creature.
2. Start a combat with a combatant there: the button switches off with a toast, is dimmed, and a drag stops at walls
   (a **hidden** combatant alone changes nothing). An Undead Spirit (Incorporeal Passage) still ghosts, with one toast.
3. The GM button removes and restores the players' buttons. Overlapping tokens: your own is on top and takes the click;
   a body under a living token stays under it. `selftest().ok` is true. Drag movement: `context/foundry/movement.md`.

## Sync

`.mjs`, `.css` and `lang/` changes need a reload; `module.json` changes need a Foundry restart.
