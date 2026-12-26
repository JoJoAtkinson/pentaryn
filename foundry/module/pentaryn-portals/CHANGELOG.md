# Changelog — pentaryn-portals

## 0.9.1 — 2026-12-26 (the movement review)

Needs a Foundry restart (`module.json` version). CONTRACT stays `pentaryn-portals/api@1`.

- **[declared] Followers come along inside one map.** When a PC takes a teleport, or stairs to another level, of its own map,
  the active GM's page puts whoever followed it beside it (new hook `moveToken`). Not in a started fight on that map, not
  for an undo, and only with a pentaryn-movement that has `followersOf`.
- **[declared] A hero who follows another hero to the next map takes his own player's view along** (portal hop, `teleportToken`,
  so pins' Teleport and Gather). `pulled` in `teleportToken`'s answer names that player too, and `pentaryn-portals.prePull` is
  asked for each such hero.
- Outside a fight only pentaryn-movement decides whether an arrival steps aside, so he no longer moves twice. During a fight
  on that map, for a PC already in an encounter, on a map without squares, with *Movement help for the table* off, or without
  that module, `spreadArrivals` works as before.
- A landing place no longer avoids the square of a hidden creature, which gave it away.

## 0.9.0 — 2026-12-24 (followers, `context/plans/movement-feature-map-2026-12.md`)

Needs a Foundry restart (`module.json` version). CONTRACT stays `pentaryn-portals/api@1`.

- **[declared] Who comes along is who follows.** With pentaryn-movement 0.13 on, a portal hop, Teleport party and
  `teleportToken` (so pins' Teleport and Gather) take exactly the tokens that follow the one that moves (`linked` asks its
  `followersOf`), another PC told to follow included. A pet nobody told to follow, a summon told to stop, a hidden one and
  one on another floor stay. Without that module the owner rules of 0.8.0 hold.

- **[declared] No grid outside a fight.** Where a token lands (Teleport party, `teleportToken`, so pins' Teleport and Gather,
  and the followers of a portal hop) is not snapped when pentaryn-movement's `loose(scene, tokens)` says so: the first is
  exactly at the point, the rest beside him. In a fight, for who is in an encounter, and without that module: on the grid.

## 0.8.0 — 2026-10-17 (pins gather, `context/plans/pin-2026-10-gather.md` §11, Joe's answer Q1)

Needs a Foundry restart (`module.json` version). Behaviour change, no published-shape change:
CONTRACT stays `pentaryn-portals/api@1`.

- **Co-owned companions: one new rule for every move — [declared].** Replaces "a co-owned steed
  comes when all its owners go together" (`followersOf`, bringFollowers' "several PCs together"
  pass). The rule is the new pure `companionsOf(leaders, records, { near, gather })` in
  `portals-core.mjs`; `followersOf` returns its records. A summon still goes with the PC it names; a
  companion whose players all own the moving PC still always follows it, at any distance. A
  companion **shared** with other players' characters (a steed two players co-own):
  - **single move** (portal hop, `teleportToken`, so pins' Teleport): comes only within **10 ft** of
    the moving PC in 5e distance — adjacent is 5 ft, one empty square between is 10 ft, so an
    `edgeGap` between the token boxes (a diagonal square counts as one) of at most one square on a
    5-ft grid (`reachFeet`, code review G3) — in the scene's grid units (`feetPerSquare`: feet as
    given, metres at 1.5 m = 5 ft, any other unit 5 ft a square), on the same level (`reachTest` in
    `scene-adapter.mjs`; a portal hop measures where the PC stood). Several owners moving in one
    operation and within reach: the **last** takes it. Otherwise it stays.
  - **gather** (`teleportToken` `opts.gather`, below): always comes, with the last-moved of its
    gathered owners on its scene.
  - **Teleport party** (everyone moves): it comes as before, but `leaderOf` now lands it beside the
    **last** of its owners' PCs (was the first); a PC whose players own all of it still wins. The
    confirm's "lands beside" says so.
  - Limit: a companion only comes from its leader's own scene.
- **`teleportToken` `opts.gather` (new).** `{ later: [{ user: userId, token: tokenId }] }`, set by
  pentaryn-pins' gather on each member's call: the members that move after this one. A shared
  companion waits while a later member owns it and stands on this scene; the result then lists it
  in `held: [{ id, name }]` (present with `gather` only; pure `heldCompanions`), so pins can carry it
  if that later move fails (code review G5). The call's `pentaryn-portals.prePull` carries the
  `gather` (Teleport party's and a single move's: `gather: null`), a per-call mark for a listener
  (code review G6). Any other shape → `BAD_ARGS`. dryRun honours it.
- **Fix: a same-scene `teleportToken` (and `spreadArrival`'s step) no longer fails on a scene no
  client has drawn.** Foundry v14.369's teleport branch of `RegionDocument#segmentizeMovementPath`
  reads the region's private polygon tree without its lazy getter, so a `displace` update threw
  "Cannot read properties of undefined (reading 'testPoint')" in `_preUpdate` and nothing moved
  (live S20: pins' gather of a player already on the target scene, from a GM page drawing another
  scene; reproduced on the bot with `_clearPolygonTree()`). New `warmRegionTrees(scene)` in
  `scene-adapter.mjs` reads every region's `polygonTree` once before the update (adjustments
  `core-region-polygon-tree-warm`). Tests: `teleport-token.test.mjs` (a lazy-tree scene that throws
  like core unless every tree was built; a region whose tree cannot build is logged and the move
  still goes), `party.test.mjs` (spreadArrival builds the trees before its displace step).
- Tests: `core.test.mjs` (edgeGap, companionsOf: own, single move, several leaders and the tie,
  gather), `legacy-core.mjs` (the guard flipped: the shared steed only within reach; leaderOf → the
  last owner), `party.test.mjs` (bringFollowers at 5 / 10 / 15 / 20 ft (5e distance), another level, the tie, the first
  only within reach), `teleport-token.test.mjs` (the same on both paths, grid distance and units,
  gather waits / comes / `held` / BAD_ARGS, the prePull's `gather`, and owner T's sequential-spread
  case: two calls to one point never overlap). Goldens re-pinned one file at a time: `landing-party.json`, `confirm-party.json`,
  `teleport-same-scene.json` (the steed now lands by Marrith, the last owner), `describe.json` (the
  teleportToken row).

## 0.7.0 — 2026-10-17 (pins rebuild, `context/plans/pin-2026-10-rebuild.md` §2, owner A)

Needs a Foundry restart (`module.json` version). Additive API: CONTRACT stays `pentaryn-portals/api@1`.

- **teleportToken pulls, as core's own Teleport Token region does — [declared].** A cross-scene
  move now ends with one `dest.pullUsers(users, { level, controlledTokens: [token] })`: the users
  core's rule picks (`usersToPull` in `portals-core.mjs`, a line-for-line copy of the private
  `#getUsersToPull`, `client/data/region-behaviors/teleport-token.mjs:212-236`, v14.369, for a GM
  mover: active players viewing the token's scene and source level who observe it and own no other
  non-hidden sighted token there; nobody for a hidden token), plus the new **`opts.pull`** (users or
  user ids, pulled whatever the rule says; not an array of those → `BAD_ARGS`). `level` is the
  carried token's landed level. The rule's records are built after the carry (`pullCandidates`), so
  a company that came along never keeps its owner behind (review R6; core's own hop carries the
  company a tick later and does). The result adds **`pulled: [{ id, name }]`** (`[]` on the same
  scene; absent on dryRun). The same scene never pulls (core's same-scene rule pulls only a
  non-self mover; this mover is a GM). dryRun, `REFUSED` and `CONFLICT` pull nobody. A pull that
  throws after the carry is warned (`teleportToken: the pull failed (the move stands)`), `pulled: []`. Before:
  "nobody pulled". For pentaryn-pins 0.2.0, whose pinned players now follow their token through
  core's pull (the mover pulls the owner) instead of a `Scene#view` patch.
- **Teleport party pulls with the party's floor — [declared].** On another scene the pull and the
  GM's own view carry `{ level }` when the party landed on one floor (`carryTo` now returns that
  floor, else null), `{}` otherwise. Before: no level, so each player landed on core's
  `_determineInitialLevel` floor, not necessarily the party's.
- **A pinned player whose character stayed behind is not pulled — [declared] (review R2; superseded
  by the prePull hook below, CR7).** Both
  pull sites (Teleport party's every-active-player list, and teleportToken's rule list — never
  `opts.pull`) leave out a user whose pentaryn-pins `pinnedToken(user).scene` is another scene than
  the destination. Portals makes the one API read pentaryn-resume already makes (`apiOf`); pins
  absent, its switch off, a GM or an unpinned user → `null` → pulled as stock; a throw is warned
  (`pentaryn-pins pinnedToken() failed; pulling as stock`) and pulled as stock.
- **Who a pull leaves out is a hook, not a pins read — [declared] (code review 2026-10-17 CR7, CR3).**
  Portals fires `pentaryn-portals.prePull` (`Hooks.call`, HOOKS.prePull, the module's first own
  event) ONCE at each pull site with `(users, { scene, level, token, reason: "token"|"party", pull })`;
  a listener splices users out in place, `false` leaves them all behind. pentaryn-pins registers it
  to drop a player pinned to a token on another scene, with one token walk per call — before, portals
  called `apiOf("pentaryn-pins").pinnedToken(user)` once per user, each a full token walk. Portals
  no longer imports `apiOf` or calls any pins API; the old throw-warning
  (`pinnedToken() failed`) is gone — a throwing listener is caught by `Hooks.call`. `opts.pull`
  still bypasses the filter (the listener sees it as `pull`). Teleport party with every player left
  out sends no `pullUsers`; the GM's view still goes.
- **The pull rule is the kit's — [declared] (CR8).** `usersToPull` left `portals-core.mjs` and
  `pullCandidates` left `scene-adapter.mjs` for the new kit file `lib/pull-rule.mjs` (`sourceLevel`,
  `ownsOtherSighted`, `pullCandidates`, `usersToPull`; kit 1.2.0, additive), which pentaryn-pins
  vendors too for its level gap-filler, so the two cannot disagree. Ownership is
  `TokenDocument#testUserPermission` only (core delegates to the actor). The row-per-clause table
  moved to `foundry/lib/test/pull-rule.test.mjs`.
- Portal-hop follow (`party.mjs`) is unchanged: no pull added; core's region still pulls the
  PC's player.
- Not in this release: the combat-tracker remap (`replacements` on carryTo's delete) — it needs a
  carry marker and a guard in `party.mjs` `onDeleteToken` (plan §2.4, follow-up F1).
- Tests: `usersToPull` table (`core.test.mjs`); teleport-token's cross-scene test rewritten (ops
  `createEmbedded, deleteEmbedded, pullUsers`, still without `replacements`) plus the pull,
  hidden, viewing-elsewhere, sighted-token, landed-level, same-scene, dryRun/REFUSED/CONFLICT,
  BAD_ARGS and R2 rows; party's two cross-scene tests pin `{ level }`, plus the two-floor and R2
  rows. The world fixture records view options when given and answers a token's
  `testUserPermission` by its actor, as core does.

## 0.6.0 — 2026-10-17 (pins plan, `context/plans/pin-2026-10.md` §1)

Needs a Foundry restart (`module.json` version).

- New API row **`teleportToken(ref, { x, y, scene, level, dryRun })`** (GM, write, dryRun): moves
  one token so its centre lands on a point, on its own scene or another, and — when it is a PC
  (character or polymorphed) — its company with it: its summons and the tokens only its players
  own, the same rule as portal travel, without the portal check. Runs on the calling GM tab; no
  confirm, no pull, no view change. For pentaryn-pins' GM canvas menu and the bridge.
- Same scene: one update with displace waypoints that carry the level (`displaceOptions`, which
  now copies a move's own level / elevation into its waypoint; see R3 below). Another scene: `carryTo` with a new optional trailing `{ level }`; the
  level always resolves (the token's own, else the destination's initial level), so a source
  level id never crosses scenes. A lost keepId race returns `fail("CONFLICT")`.
- Onto another floor (another level of the scene, or another scene) each mover's `elevation` is
  mapped onto the new floor — the same height above its base, clamped into it (core's paste rule) —
  in the update, in every displace waypoint, and in carryTo's created data; on its own floor the
  elevation is left alone. Landing (`landingPlaces` with a new optional `{ level }`) counts only
  that floor's standers and walls (a wall with no levels is on every floor).
- A wild-shaped or polymorphed PC brings its summons, on every path — teleportToken, portal-hop
  follow and Teleport party (code review 2026-10-17 #4: before, only teleportToken's lead knew its
  original, so a wild-shaped druid walking through a portal left its familiar behind, and Teleport
  party left an unowned one). `recordOf` adds `rootActorId` to a record while the token is
  transformed (`flags.dnd5e.originalActor` on the token or the form actor, else
  `previousActorIds[0]`); `followersOf`, `leaderOf` and `partySelection` match a summon's origin
  against it. An untransformed token's record keeps its shape (`golden/records.json` unchanged).
- The root-actor rule is the kit's `rootActorId` (`lib/root-actor.mjs`, kit 1.2.0, additive),
  shared with pentaryn-pins so the two cannot disagree (code review 2026-10-17 #11). **[declared]**
  Only a 16-character document id counts: a transform flag holding anything else is skipped (core's
  old `originalActorId` took any non-empty string, and is gone).
- The plain carry path (portal-hop follow, Teleport party to another scene) maps a token's
  elevation onto its new floor whenever its level changes — the same height above the floor's base,
  clamped into it, as teleportToken does — and, when the party arrives on one floor, lands counting
  only that floor's standers and walls (code review 2026-10-17 #3: a summon at 15 ft stayed at 15
  over a 0–10 ft ground, and a guard on the ground floor pushed arrivals off an upper-floor gate).
  (A token whose level id is kept across scenes is mapped too since A2-5 below.) A party split
  across floors lands counting every floor, as before.
- teleportToken's lead groups its company beside it in `assignSpots` even when it is not a linked
  character (a polymorphed NPC, an unlinked character token): a record's `leader: true` counts as
  a PC there (code review 2026-10-17 #5). A dnd5e 6.0.6 wild-shaped PC was already grouped (its form
  keeps the `character` type and the token its `actorLink`).
- A mover whose token id is already on the destination scene (a duplicated scene keeps token ids)
  returns `fail("REFUSED")` naming the tokens, before anything is written and on a dryRun too;
  `CONFLICT` is left for a create another session lands first.
- Fix (pins-live S12-S18): Teleport party and the portal-hop follow (summons follow) created their
  tokens on another scene with the SOURCE scene's level id. On a destination without that level
  (any scene with its own levels) the token stood on no floor, and core refused every later move
  of it with "level must exist". `carryTo`'s plain path now always picks a level the destination
  has (pure `carriedLevel`): a new optional `preferLevel` (the arrived PC's floor for the follow,
  the destination region's one floor for Teleport party), else the token's own id when the
  destination shares it (single-level scenes share `defaultLevel0000`), else the destination's
  initial level.
- Unchanged: `displaceOptions` for a move with no level or elevation, `landingPlaces` without `{ level }`, and the rest of `carryTo`'s
  data for its existing callers (Teleport party, summons follow) apart from the level and the
  elevation that goes with it — pinned by
  `test/teleport-token.test.mjs`'s guards and the untouched `party.test.mjs` goldens. `party.mjs`
  changes only to pass the PC's floor. `CONTRACT` stays `api@1` (additive row).

- Code review 2026-10-17 (max), same 0.6.0:
  - **A2-1 / L2** Teleport party to a region on another floor of the SAME scene put nobody on that
    floor (x/y only) and landed counting every floor; a token on a deleted level made core refuse the
    whole update ("level must exist"). The same-scene path now uses the cross-scene rule: the
    region's one floor, else the token's own level, else the initial one, with the elevation mapped
    and landing on that floor.
  - **A2-4** teleportToken on its own scene with no `level`, from a level the scene no longer has,
    sent the stale id (dryRun ok, the real move INTERNAL): it now defaults to the initial level.
  - **A2-5** (`[declared]`, flips the "same level id keeps its elevation" guard) the plain carry path
    maps elevation whenever the scene changes, not only the level id: two scenes' `defaultLevel0000`
    share an id but not a range (top = 4 grid units). Identical ranges change nothing.
  - **T1** (A2-5 follow-up) a token outside its own floor's range — a familiar flying at 30 ft over a
    default 0-20 level, a burrower at -10, a head through the ceiling — was clamped on every scene or
    floor change (to 15 / 0) although the PC it follows keeps its height. It now keeps its height above
    the base, unclamped (`elevationOnLevel`'s new optional source-floor clamp); a token inside its
    floor is mapped and clamped as before.
  - **L3** Teleport party to a scene that already holds a mover's token id (a duplicated scene) now
    warns the GM (`Notify.IdClash`) and returns `{ moved: 0, cancelled: true }` instead of rejecting
    raw; portal-hop follow leaves such a follower behind with that warning (ids read in the delete
    hook, `heldIds`, so another GM tab's carry stays the keepId election) and brings the rest.
  - **R1** teleportToken's `opts.scene` goes through the kit's `resolveRef` (adds an exact name; a
    token uuid is `BAD_ARGS`, not `NOT_FOUND`); `sceneOf` is gone.
  - **R3** one arrival rule (`arrivals`) for carryTo's two branches, moveCompany and Teleport party;
    `displaceToLevel` folded into `displaceOptions` (a move's own level / elevation go in its waypoint;
    a move with neither is unchanged).
  - **R8** `wallOnLevel` removed: landing reads core's `CanvasDocument#includedInLevel`.
  - Test: `leaderOf`'s rootActorId branch alone (an unowned familiar naming the original druid).
  - **C6** teleportToken's `ref` is resolved by the module (`resolve: false`): a bare token id held by
    more than one scene (a duplicated scene keeps ids) is `AMBIGUOUS` unless `opts.sceneId` names one;
    before, the first scene's token moved. A uuid or a document is never ambiguous.
  - **C7** `flags.reads` lists `flags.dnd5e.originalActor` and `flags.dnd5e.previousActorIds` (read
    through the vendored `root-actor.mjs`), and `adjustments.yml` `dnd5e-pins-transform-root` names
    portals too, so a dnd5e update escalates `make foundry-portals-check` as well.

## 0.5.0 — 2026-10-12 (Wave 7 restart batch, wave 5)

Releases the wave-3 blueprint migration (next section) together with the batch. `module.json`: `flags.pentaryn` blueprint keys
(`flagScope` `portals` → `pentaryn-portals`, manifest-only; the code already wrote
`flags.pentaryn-portals`), `recommends` item-piles, `verified: "14.369"`, `styles/portals.css`
(moved), `languages`.

- **[declared] D-P2** — every on-screen string comes from `lang/en.json` through
  `_loc("PENTARYN_PORTALS.…")` (finding -29): the teleport question, the dialog cards' hover, the GM
  menu, the party confirm, the Portal card window, the Region config fieldset, the notifications and
  the three settings. The English is unchanged; the party plurals are now two keys each.

### Addon-blueprint migration (wave 3)

Code layout follows the blueprint (entry, core, settings, scene adapter, the `party`, `badges` and
`cards` features, the card window, API manifest); the kit is vendored. What a player or GM can
notice:

- **[declared] D-P1** — `game.pentaryn.portals` is a frozen, kit-built API published at `ready`
  (not one tick later), also as `game.modules.get("pentaryn-portals").api`, with `describe()`,
  `version`, `contract`, `settings()`, `trace()`, `uninstall()`; it fires `pentaryn-portals.ready`
  and `pentaryn.ready`. The old members keep their signatures.
- New API members (additive): `inspect`, `destinations`, `link`, `unlink`, `badges`.
- **[declared] S7** — every class portals puts in the DOM starts `ppt-` (was `pp-`, prompts'
  prefix); the root classes are `ppt-app` and `ppt-dialog`. No visual change intended.
- **[declared] D-P3** — the six region/behavior hooks redraw the badges once, 50 ms after a burst,
  instead of once per write.
- **[declared] D-P4** — with two GM tabs open, the tab that loses the follower carry stays quiet
  (no false "summons did not follow").
- **[declared] D-P5** — `cardFor(null)` returns `null` (it threw); `teleportParty` returns
  `{ moved, cancelled }` (it returned `undefined`).
- **[declared] D-P6** — an arriving PC no longer steps off a square held only by an aoe handle
  flagged on its actor.
- **[declared]** a snapshot whose image cannot load rejects `portal snapshot: cannot load <src>`.
- **[declared] C59** — the card window's *Show where it leads* / *Ask before moving* switches and
  *Remove this destination* write every teleport behaviour of the region in one batch
  (`updateEmbeddedDocuments`) instead of one update each; hooks still fire per behaviour.
- Console only: a broken card image warns once per path; failed card-window writes log with a
  label; the other expected failures log at debug (`CONFIG.debug["pentaryn-portals"] = true`). A
  failed badge draw on `canvasReady` or the edit toggle warns `badge redraw failed`, and a failed
  GM badge-menu action (Look at, Teleport party) logs `badge menu`.
- The card window's clear-image button deletes the flag with `_del` (the `-=img` key is deprecated).

## 0.4.4 — 2026-10-11

- Badge redraw race: the badges wait for each destination's thumbnail; a scene activation or a
  second redraw during that wait left the first draw adding to a torn-down layer (`TypeError …
  reading 'addChild'` on a player client). Each draw carries a run number; canvas teardown and any
  newer draw retire it (usability U-9-6).
- Teleport is the default answer: the core question opens with Teleport focused (setting
  `teleportDefault`, U-6-13).
- Arrivals step off an occupied square (setting `spreadArrivals`; `spreadArrival(tokenDoc)`, U-6-13).
- Teleport party asks first, lands each follower by its PC and leaves aoe area handles behind
  (setting `confirmPartyTeleport`, U-8-4).
- A plain teleport question: "Teleport X to <card title>?" (U-8-4).

## 0.4.2

- dnd5e 6: declares dnd5e 6.0 (verified 6.0.6); `flags.dnd5e.summon.origin` and
  `flags.dnd5e.isPolymorphed` are unchanged.

## 0.4.1

- Same-scene links: core 14.368+ stores a same-scene destination relative to its behavior
  (`..<regionId>`); every entry is resolved against its behavior and compared by absolute uuid, so
  cards, badges, Look and Unlink work for same-scene links.

## 0.4.0

- Teleport party carries summons, familiars, steeds and transformed forms; never piles, Markers or
  crowd. Summons follow their PC through a link to another scene.

## 0.3.0

- Players see a badge only once its square has been in sight or explored; then it stays.
