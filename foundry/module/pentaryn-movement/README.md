# Pentaryn Movement (`pentaryn-movement`)

**Read this when:** a player's token is stuck under someone else's, a player wants to walk through a wall while
exploring, ghost movement needs switching off for a scene, or you are changing or calling `pentaryn-movement`.
**Not this file:** moving at the table (dragging, followers, the right-click menu, stopping: every rule and notice) →
`context/foundry/movement.md` · how every addon is built → `context/foundry/addon-blueprint.md` · how it was designed →
`context/plans/movement-core-2026-12.md` (0.13), `context/plans/movement-feature-map-2026-12.md`

## What the player sees

**Owned tokens on top (players only).**

- On a player's screen, **their own tokens are drawn above everyone else's** and take the click
  when tokens overlap, so you can always see and grab your own token.
- **Client-side only** (nothing is written to the scene; the GM is never affected); **elevation still wins**.
  Per-player switch: *Settings → Pentaryn Movement → Show my own tokens on top* (default on).

**The dead are walked over.** A dead creature (the Dead status, a PC too; or an NPC not ticked Important at 0 HP; never a
dying PC) is in nobody's way and is drawn **under every living token** on every screen; the living one takes the click.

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
- **"A combat is running on the scene"** = an **active** or started encounter: on its linked scene once it has a
  visible combatant or has started, and on every scene with a visible combatant when it is unlinked or started. Empty
  encounters and **hidden combatants don't count**.
- **Ghost in combat for one creature** (GM only): Token HUD → the ghost button in the right column. Pressed = the
  owner may ghost it during a fight (actor flag `flags.pentaryn-movement.ghostInCombat`; on an unlinked token it
  stays with that token, on or off, whatever the world actor has). A creature whose feat already grants it shows pressed with the feat named; the click
  changes nothing. From the console: `game.pentaryn.movement.setGhost(creature, { combat: true })`.

**Moving** (dragging, *Follow me*, the right-click menu, sheep / cat / wolf): `context/foundry/movement.md`.

**How ghost works.** The constrain options core's *Unconstrained Movement* tool passes (`ignoreWalls`, `ignoreCost`,
dnd5e's `ignoreTokens`), added by wrapping `Token#_getDragConstrainOptions` and `TokenLayer#_prepareKeyboardMovementUpdates`
while ghost is in effect for a player's token: no collision code reimplemented, no GM relay. Core 14.370 / dnd5e 6.1.1.

## The core (`way/`)

There is one way to move somebody: a way and a start time, told to all pages (`pages.mjs` `launch`). The menu, the cat's
card, a finished drag, a follower that comes after: all of them end there. In a fight dragging is Foundry's own; only
the GM's converge walks.

- **One message.** The page that asks plans everybody's way (`plan.mjs`) and sends it to all pages with a start time a little ahead (250 ms, more on a slow line). Each hero is written once by the one page that answers for him (his player's; without one the GM's). Nobody waits for an answer: a cat who says Go later gets a way of his own.
- **One clock.** Where somebody is follows from the way and the server's time (`order.mjs`, `clock.mjs`). A page that hears late draws him faster until he is in step.
- **An end is an end.** A click, a door that shuts, a new wall, a fight, a region that reacts, a line that drops, a player who leaves: the walk ends where he is, and nothing takes it up again; the next click does. The page that moves him says so to all. Of several ends the one soonest on his way counts, whichever is heard first. A newer order takes the place of an older one.
- **They rest loosely** (`rest.mjs`): out of a fight each keeps a circle clear of the others' where there is room (`restCircle`, 70 % of his token), arriving round the goal, or stopped: then all stand first, and from the places the server has every page works out by one rule who steps aside (who was clicked stays, then by token id; the nearest clear place in sight, 2 squares at most, a Huge one 3, a Gargantuan one 4, through no wall) and moves its own, once. Two exceptions, for whoever is put on another by hand (`apart.mjs`): those on each other before who are moved together (a rider and his horse) stay so, and out of anybody else they step as one, by the same way; and a monster a GM moves steps out of nobody the players do not see (`eyes.mjs`: Foundry's own sight, from each of their tokens on that floor; with none there, everybody counts), so that no step gives a hidden creature away. Round a creature (*Converge on*) they stand whole widths apart. No room is no reason to stop, delay or refuse anything.
- **No grid outside a fight** (`grid.mjs`): nobody is snapped by a drag, the keys, an order, or a teleport to a region's middle or to the same place in it (a random place in a region is still a free square). A new token, pasted or dropped from the sidebar, is not snapped either, also during a fight, until it joins. A step by the keys is one square and keeps the place in it; one a wall cuts short is none. Whoever comes into an encounter, rolls initiative in one or is in one that begins, heroes, monsters and hidden ones, on any map, is put on the nearest free square he can walk to by the active GM's page, onto no stair, portal or trap he was not in while there is another; without one he stays. When a fight ends nobody is moved. In a fight, and for who is in an encounter not begun, dragging is Foundry's own. With the movement help off all of this is Foundry's, and nobody is put on a square. `loose(scene, tokens)` is the one question; pentaryn-portals asks it too.
- **A second click takes the open door** (`plan.mjs`): towards a place no open way leads to on the ground he knows, the way goes by a shut door where known ground leads on through it, else by whichever is nearer, the shut door or the edge of what he knows (ground he does not know counts four times). A long way to that door (`TIMES`, `MORE`) gives way to a shorter one of the other kind. Asked again there, whoever would not move for that door goes the long way by open doors, as far as he knows it. The clicks are not remembered; the walk is: while he is on the long way round a door, or stands where that walk left him (stopped or arrived, `walk.mjs` `roundOf`), the next click takes him on. The memory is each page's own and goes with a reload.
- **What core still does:** a write is an ordinary `TokenDocument` movement, so regions (traps, teleporters, stairs) and Foundry's own wall test cut it as ever, and one Ctrl+Z takes a walk back.
- **Who stays is named with the reason**, to whoever asked, in one notice (`notices.mjs`, `PENTARYN_MOVEMENT.way.*`).
- **Known limits:** the region events `tokenAnimateIn` / `tokenAnimateOut` do not fire for these walks (the picture is one animation held to the clock); any region that reacts to entering, leaving or moving ends a walk at its edge, a harmless one too, and it takes a click more to go on; a hero whose player leaves with no GM and no other owner there can be written by nobody and walks on to where his document is; a page loaded in the middle of a walk shows him at its end; riders come next. An order that comes while his player holds a drag of him has him walk under the hand; let go, he is sent from where he is by then to where the pointer is, and points marked on the way are not kept.
- **Known limits, rare:** on a GM's page without a map (the bot's) every wall of the floor counts, whatever its Wall Height, so the hero of an absent player stops before a low wall. A click to stop may not end an order still being worked out for a hero whose walk is already forgotten; a second click does. Of two orders in quick succession the older one's card may reach a cat last.
- **A drag** (`drag.mjs`): while it lasts the ruler asks `Token#findMovementPath`, which has the core's way. The map is read
  before: a moment after the pointer comes to rest on a token he may drag, and, once it has been quiet for a second, while
  the page is idle, for the token under the pointer, the one selected or his hero (a GM with nothing selected: only under
  the pointer). At pick-up it is used even if he has explored a little more since; it never shows ground he does not know. Let go outside
  a fight, Foundry's move is refused in `preMoveToken` and the same way is walked as a walk of ours, by the page that
  dragged it. Several dragged at once, a token that changes height, a scene without squares, a fight: Foundry's own move.
- **Who follows** (`link.mjs`): one token flag, `leader`. `leaderOf` / `followersOf` are the only two questions anybody
  asks; pentaryn-portals asks them too, so teleports, stairs inside one map and *Gather* take the same ones along. Moved
  alone one is unlinked, but not while its leader is on another floor. Let go on a hero one is linked to him (`onto`, `join`).

## Settings

| Key | Scope | Default | |
|---|---|---|---|
| `ghostPolicy` | world | `exploration` | Off / Exploration only / Always allowed — `game.settings.get("pentaryn-movement", "ghostPolicy")` |
| `ghostPolicyLast` | world, hidden | `exploration` | the mode the GM button restores |
| `ghost` | client, hidden | `false` | this player's button |
| `ownedOnTop` | client | `true` | owned tokens on top — `game.settings.get("pentaryn-movement", "ownedOnTop")` |
| `pathfinding` | world | `everyone` | whose drag of one token goes round walls: Everyone / GM only / Off (read live) |
| `assist` | world | `true` | the GM's one switch (the toolbar's route icon): off = plain Foundry dragging, nobody follows, nobody is sent; ghost movement has its own switch (`ghostPolicy`) |
| `partyMoves` | world | `everyone` | who may send the party: Everyone / GM only / Off |
| `restCircle` | world | `70` | how close heroes come to rest: the circle each keeps clear of the others', in % of the token's width (0.13; read live) |

Keybinding: `wrongMove` (Alt+W) files "that move was wrong". `status().settings` lists the keys with their scopes.

## API — game.pentaryn.movement

Canonical: `game.modules.get("pentaryn-movement").api`; `game.pentaryn.movement` is the same
frozen object. Ask it what it offers: `game.pentaryn.movement.describe()` (offline:
`test/golden/describe.json`). Every row except `inspect`, `stop`, `leaderOf`, `followersOf`, `loose`, `follow`, `fileWrongMove`, `command`, `plan`, `moveMenu`, `keepsSelection`, `answer`, `setMode` and `selftest` is `legacy` (signatures from before the blueprint).

| Method | GM | Writes | Returns |
|---|---|---|---|
| `status(opts?)` | — | — | policy, `combatOnScene`, allowed and why not, the player's switch, `patched.{drag,keyboard}`, `sceneId`, `version`, `settings` (key → scope), `combatExempt` (your tokens there that may ghost through the fight) |
| `ghostFor(token)` | — | — | is ghost in effect for that token (a placeable or a TokenDocument) on this client; during a fight under *Exploration only*, true only for an incorporeal or GM-flagged token |
| `combatActive(sceneId?)` | — | — | does a combat stop ghosting there (*GM control*, above); takes a scene id or a Scene (default: the viewed one) |
| `setGhost(on)` | — | client setting `ghost` | the player's button. **Player clients only:** on a GM client (and so from the MCP bridge) it changes nothing for players |
| `setGhost(creature, { combat })` | yes | actor flag `ghostInCombat` | the GM's ghost-in-combat override for one creature (Actor, Token, TokenDocument, uuid, id or exact name; `combat` true sets, false takes it away); `{ ok, uuid, name, ghostInCombat, feat }`, `ghostInCombat` true where the flag or the feat grants it, or a refusal object (`NOT_GM`, `NOT_FOUND`, `AMBIGUOUS`, `BAD_ARGS`, `INTERNAL`) |
| `inspect(ref)` | — | — | `{ uuid, name, flag, feat, ghostInCombat }` for one creature (a token gives its own actor): the GM flag, the incorporeal feat's name or null, and whether either grants ghost in combat; throws coded `NOT_FOUND` / `AMBIGUOUS` / `BAD_ARGS` |
| `setPolicy(value)` | yes | world settings `ghostPolicy`, `ghostPolicyLast` | `"off" \| "exploration" \| "always"`; rejects with `Error("GM only")` on a player client |
| `pinsUnderTokens(scene?)` | — | — | map pins whose centre sits under a visible token on the same scene level (a pin shown on every level, or a token with no level, always counts), player-owned first; `scene` is a Scene or a scene id (an unknown id answers `[]`) (pins belong **beside** tokens: owned-on-top makes a pin under your token unclickable) |
| `command({ how, x, y, token? })` | — | token positions | send somebody (0.13): `how` is `here` (your own hero, `token` or the one you selected, and who follows it), `follow` (all behind you), `ahead` (all but you), `one` (`token` alone) or `converge` (a GM's selected tokens, round the creature `token` if given; one write by his page, the others each by the page of its own player, else the active GM's); in a fight only `converge`; `x`, `y` a point and `token` a token id on the viewed map: another `how`, or for `here` an id not there, moves nobody. Resolves to `{ ok, id, reason, going: [names], stays: [{ name, why }] }` as soon as it is sent; what a player has to know he is told in a notice |
| `plan({ how, x, y, token?, over? })` | — | — | the same order, not sent: `{ ok, reason, asks, stays: [{ token, name, reason }], walkers: [{ token, name, length, way: [{ x, y }], left?, lead?, why? }] }`; `way` in map pixels (the token's middle; its end alone for one who comes from ground the asker has never seen), `length` in the map's units, `left` in a fight what is left of his movement after this way (below 0: too far), `lead` whose order it is, `why` he ends short: `door` or `dark`; `over`, a function: true gives the plan up |
| `stop(ref)` | — | token positions | what a click on a walking token does; `false` when there was no walk to end; a bad ref: a refusal object |
| `leaderOf(ref)` | — | — | the id of the token this one follows, or `null` |
| `followersOf(ref, { level }?)` | — | — | ids of those who come along with it, and with them; `level`: who followed it while it stood on that level (default: where it stands) |
| `loose(scene, tokens?)` | — | — | does nothing hold these tokens to the grid on that scene: the help is on, it has squares, no fight there, none of them in an encounter |
| `follow(ref, leader)` | — | token flag `leader` | *Follow me*; `leader` `null`: *Stop following*. Resolves to whether it was written; a bad ref: a refusal object; a bad `leader` rejects (looked for on the token's own scene) |
| `moveMenu(point, { changed })` | — | — | 0.13: the lines of pentaryn-pins' right-click menu at a scene point, or `null` (no square grid, no point, no line for this user) |
| `keepsSelection(token)` | — | — | does a GM's right-click on it, without Shift, keep his two or more selected tokens and open the movement menu |
| `answer(go)` | — | the card's hero | 0.13: Go or Stay on the cat's card; `false` when none is open |
| `setMode(mode, user?)` | with `user` | user flag `follow` | 0.13: `"follow"` (sheep), `"ask"` (cat), `"never"` (wolf), your own; a GM may give `user` (User, id or name); rejects with `BAD_ARGS`, `NOT_GM`, `NOT_FOUND` or `AMBIGUOUS` |
| `fileWrongMove()` | — | a feedback report | what Alt+W does: the orders, stops and moves of the last ten seconds, filed as a Bug; `NO_FEEDBACK` without pentaryn-feedback |
| `selftest()` | — | — | `{ ok, checks }` |

Kit members: `describe()`, `version`, `contract`, `settings()`, `trace()`, `uninstall()`.
`core` is the pure module (`movement-core.mjs`), published as a frozen copy. No queries: pages talk over the module's socket.

## Data written

| Where | Path | Who | What |
|---|---|---|---|
| Actor (a token's synthetic actor for an unlinked token) | `flags.pentaryn-movement.ghostInCombat` | GM | `true` = its owner may ghost it during a fight (Token HUD toggle, `setGhost(creature, { combat })`); switched off: cleared with `unsetFlag`, but stored as `false` on an unlinked token, so that it overrides the world actor |
| User | `flags.pentaryn-movement.follow` | that user, or a GM | `"never"` (or 0.12's `false`) = the wolf, `"ask"` = the cat; else the sheep |
| Token | `flags.pentaryn-movement.leader` | an owner | whom it follows: an actor id (a linked token) or a token id; `""` = nobody; absent = whoever summoned it, if it walks or flies |

## Flags other modules read

None. Movement reads, as data: pentaryn-pins' pinned character (whose hero is whose), dnd5e's primary party and dnd5e's
`summon.origin` / `originalActor` flags.

## Events

Emits none of its own. The kit fires two hooks at publish: `pentaryn-movement.ready` `(api)` and `pentaryn.ready` `("movement", api, { when: "ready" })`.
What it listens to, in order: `test/golden/hooks.json`.

## Patches and adjustments

| Patch (`describe().patches`) | Adjustments row | What |
|---|---|---|
| `Token#_getDragConstrainOptions` | `movement-drag-constrain-ghost` | adds the three flags to a ghosting player's drag; the creatures' to a drag our way leads |
| `TokenLayer#_prepareKeyboardMovementUpdates` | `movement-keyboard-constrain-ghost` | the same for arrow keys (reads the private result shape `result[1].movement[id].constrainOptions`) |
| `TokenLayer.objects#sortChildren` | `movement-layer-sort-owned` | core's interaction sort plus the owned rank (reads `_lastSortedIndex`) |
| `Token#findMovementPath` | `movement-drag-path` | one dragged token's way |
| `Token#_prepareDragLeftDropUpdates` | `movement-drag-path` | let go: is that way still open |
| `Token#_updateDragDestination`, `#_addDragWaypoint`, `#_getShiftedPosition`, `#_pasteObject`, `Token._getDropActorPosition`, `Region#teleportTokens` | `movement-no-grid` | outside a fight nobody is snapped: a drag, a point marked on it, a step by the keys, a teleport; nor is a new token, pasted or from the sidebar, in a fight either until it joins |
| `Token#_canDragLeftStart` | `movement-drag-linked` | of a leader and his followers only the grabbed one is dragged |
| `Token#_onClickRight` | `movement-right-click-keeps-selection` | a GM's right-click on another token keeps two or more selected |
| `Token#_onUpdate` | `movement-walk-picture` | a walk is drawn by the clock, not from when its write arrives |

## Two sessions / who writes

Nobody is elected and nobody is asked for leave. Each token is written by the page that answers for it (`post.mjs`
`answererOf`: its player's, else the active GM's; a dragged one by whoever dragged it). A canvas-less GM (the headless
bot) writes what it answers for. Only a GM writes the world settings and `ghostInCombat`.

## Extending

1. A pure rule → `movement-core.mjs` or a pure file of `way/`, with a unit test in `test/` or `test/way/`.
2. A new way to be sent somewhere → a `how` in `moves.mjs` `called`. A new end → `endWalks` (`ends.mjs`). Nothing else moves tokens.
3. A setting → a row in `settings.mjs` with literal `name`/`hint`; an API method → a row in `api-manifest.mjs` and its
   line in `api.mjs`, then `GOLDEN_UPDATE=1 node --test test/api.test.mjs`.
4. What people do with it → a case in `test/rigs/table/core-cases.mjs` (`context/foundry/movement-table.md`).

## Pitfalls

- It wraps **private** core members. After a core or dnd5e update: `selftest()`, the adjustments rows' checks, and
  `make foundry-movement-rig RIG=table ARGS="--tier wide"`.
- It calls more private core members without wrapping them. `selftest()` names one that is gone: `TokenDocument#_constrainTestPoints`,
  `RegionBehaviorType#_getTerrainEffects`, `CONFIG.Canvas.polygonBackends.move#_testEdgeInclusion`, `Token#_getVisionBlindedStates`,
  `Token#_getVisionSourceData`. It does not check two in `way/walk.mjs`: `DatabaseBackend._activateSocketListeners` (`tellWalls`: core's
  handler tells a page of the walls it missed; renamed, a warning is logged and the rest goes on) and `Token#animationContexts` (`animate`).
- Foundry lets the ruler's way through its own rules twice (while dragging and at the drop): what our search allows and
  dnd5e does not must be told to it (`_getDragConstrainOptions`), or the drop is cut.
- The incorporeal test is by **feat name** (`INCORPOREAL_FEATS`); a differently named trait needs the GM toggle.
- **Who is dead** is `core.isDeadActor` (twin of pentaryn-dropbin's; never dropbin's corpse flag).
- Some spells' summons have a speed (Arcane Hand): they start as followers; *Stop following* on the token.

## Files

| File | Role |
|---|---|
| `way/order.mjs`, `way/sheet.mjs`, `way/bodies.mjs`, `way/search.mjs`, `way/rest.mjs` | pure: one walk by the clock; the map as small squares; how wide a body is; the shortest way; who rests where |
| `way/read.mjs`, `way/who.mjs`, `way/plan.mjs` | the scene as this page knows it; whom an order calls; ways for everybody who goes, and why others stay |
| `way/clock.mjs`, `way/post.mjs`, `way/walk.mjs` | the server's time; the socket and who answers for a token; one walk in Foundry: the write and the picture |
| `way/moves.mjs` | feature: `command`, `plan`: whom an order calls, and what comes of it |
| `way/pages.mjs` | feature: an order sent to all pages, heard there, and what is said back; a drag let go; those who come after |
| `way/ends.mjs` | feature: every end of a walk |
| `way/stand.mjs` | feature: who steps aside where walkers have come to rest |
| `way/apart.mjs` | feature: outside a fight whoever has come to rest in another, however he came there, steps out of him once; a rider and his horse as one |
| `way/eyes.mjs` | what the players' tokens see, asked on a GM's page |
| `way/drag.mjs`, `way/link.mjs`, `way/doors.mjs`, `way/notices.mjs` | feature: dragging; followers; shut doors and new walls; what is told |
| `menu.mjs`, `core/asking.mjs`, `card.mjs`, `follow.mjs`, `screen-adapter.mjs` | the right-click lines; their rules; the cat's card; the sheep / cat / wolf button; what is drawn |
| `ghost.mjs` | feature: installs ghost and owned on top; what a change sets off, the GM's movement help switch (`assist`) included |
| `ghost-effect.mjs`, `ghost-rank.mjs`, `ghost-tools.mjs` | its parts: ghost in effect, with the drag and arrow-key wraps (the drag wrap also serves `way/drag.mjs`); who lies on top; the module's toolbar buttons, the GM's movement help switch among them |
| `ghost-combat.mjs`, `combat-adapter.mjs` | the incorporeal exception; combats and scenes as plain values |
| `report.mjs` | Alt+W |
| `movement.mjs`, `movement-core.mjs`, `settings.mjs`, `api-manifest.mjs`, `api.mjs` | wiring; pure rules and constants; settings; the API |
| `styles/`, `icons/`, `lib/` | the vendored kit is `lib/` (`vendor.py`; never edited here) |

## Tests

`node test/run.mjs` from this folder (or `make foundry-movement-check`): the pure core (`test/way/`), the glue through its hooks,
patch records, API goldens, i18n, and a short part of each rig. The rigs are the heavier tests, run by hand, each with its README:
`test/rigs/table/` (what people do, judged on real Foundry code), `test/rigs/extreme/` (mazes until something gives way) and
`test/rigs/realmaps/` (the hardest installed maps): `make foundry-movement-rig RIG=table ARGS="--tier wide"`
(`context/foundry/movement-table.md`). No bought map is in the repo: they are read where they are installed.

**Verify live (as a player):**

1. Policy *Exploration only*, no combat: the ghost button shows; on, a drag goes through a wall and a hostile creature.
2. Start a combat with a combatant there: the button switches off with a toast, is dimmed, and a drag stops at walls
   (a **hidden** combatant alone changes nothing). An Undead Spirit (Incorporeal Passage) still ghosts, with one toast.
3. The GM button removes and restores the players' buttons. Overlapping tokens: your own is on top and takes the click;
   a body under a living token stays under it. `selftest().ok` is true. Drag movement: `context/foundry/movement.md`.

## Sync

`.mjs`, `.css` and `lang/` changes need a reload; `module.json` changes need a Foundry restart.
