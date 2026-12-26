# Pentaryn Portal Cards (`pentaryn-portals`)

**Read this when:** changing or calling `pentaryn-portals` — the teleport dialog's destination
cards, the travel badges, the Portal card window, Teleport party, summons that follow a PC.
**Not this file:** using it at the table → [`context/foundry/scene-links.md`](../../../context/foundry/scene-links.md)
§ Destination cards · how every addon is built → `context/foundry/addon-blueprint.md` · the
migration record → `context/plans/addon-blueprint-2026-10/migrate-pentaryn-portals.md` · history →
[`CHANGELOG.md`](CHANGELOG.md).

## What the player sees

- **Destination cards.** Core's Teleport Token behavior (`choice: true`) asks before it moves a
  token. Portals replaces the dialog's sentence or destination `<select>` with a **card** per
  destination: a thumbnail, a title and a description. With several destinations the cards are
  radio buttons that submit the same `destination` field core reads, so the teleport itself is
  untouched. With one revealed destination and no GM-written question, core's
  "Teleport X to <region> in <scene>?" reads "Teleport X to <card title>?". The dialog opens with
  **Teleport** focused (Enter goes; Esc and the X still decline).
- **Secrecy.** A behavior with `revealed: false` shows players no card (core shows them no name
  either); its badge shows "?" and the hover says "A way onward". A passage counts as revealed when
  every enabled teleport behavior that leads somewhere real is revealed — one rule for the card's
  hint and Revealed switch, the badge and `inspect()`; a behavior whose destinations are all gone
  does not count.
- **Travel badges.** Every region with an enabled Teleport Token behavior gets a violet ring badge
  on `canvas.interface`, just above its square, with the first destination's image inside and a
  count when there are several. It draws above lighting, so it shows at darkness 1 (a Tile does
  not). Players see a badge only once its square has been in sight or explored; then it stays. A
  hidden (sealed) region shows a faded badge to the GM only. Hit-testing is in DOM space, so a
  badge never takes a click meant for a token. **Hover** shows the destination cards.
- **GM right-click on a badge:** *Look at X* (your view only; nobody moves, no ping) · *Teleport
  party → X* · *Preview card* · *Edit card* · *Region settings*.
- **Teleport party (GM).** A confirm lists who moves, each follower "lands beside <PC>". The party
  is every linked character token plus who follows one (*Follow me*, pentaryn-movement) — never item
  piles, Markers, crowd, or pentaryn-aoe area handles. They land spread out from the region's
  centre, skipping squares a wall cuts off or someone stands on — a Large or bigger token's whole
  footprint must be clear, of standers and of the rest of the party — each follower beside its PC (a
  co-owned steed beside the last of its owners' PCs); on
  another scene the active players are pulled there — onto the party's floor when it landed on one —
  and the GM's view follows; a `pentaryn-portals.prePull` listener may leave players out
  (pentaryn-pins: a pinned player whose character stayed on another scene). A token deleted
  while the confirm is open is left behind, not recreated; if none are left it warns and moves nobody.
- **Summons follow their PC.** When a player walks their PC through a link to **another scene**,
  the active GM's client carries the tokens that follow the PC (see *Who comes along*), and lands
  them around it. Only a real portal hop counts: a GM
  cut-and-paste drags nothing. Needs a GM logged in.
- **Inside one map too (0.9.1).** A PC that takes a teleport, or stairs to another level, of its own map: whoever followed
  it there is put beside it by the active GM's page (`party.mjs` `onMoveToken`). Not in a started fight on that map, not
  for an undo, and only with a pentaryn-movement that has `followersOf`.
- **A hero who follows another hero to another scene takes his own player's view along (0.9.1)**, by a portal, `teleportToken`,
  pins' Teleport and Gather; `pentaryn-portals.prePull` is asked for each such hero.
- **Who comes along (0.9.0, every move): whoever follows the one that moves**, as pentaryn-movement has it: *Follow me* /
  *Stop following* on the token; what a PC summoned and walks or flies follows by itself; a follower told to stop, or
  moved away on its own, stays. Hidden followers and those on another floor stay too. `scene-adapter.mjs` `linked`.
- **Without pentaryn-movement (or before its 0.13) the owner rules hold.** One rule in `followersOf` (portals-core
  `companionsOf`), shared by portal-hop follow, Teleport party and `teleportToken` (so pentaryn-pins'
  Teleport and Gather too):
  - a **summon** goes with the PC it names as its origin (a wild-shaped PC's original counts), at any
    distance;
  - a companion whose players **all own that PC** (a pet only its player owns) always follows it, at
    any distance;
  - a companion **shared** with other players' characters (a steed Caven's and Marrith's players
    co-own): in a **single move** it comes only if it is within **10 ft** of the moving PC in 5e
    distance — adjacent is 5 ft, one empty square between is 10 ft (a diagonal square counts as
    one), measured in the scene's grid units (feet; metres at 1.5 m = 5 ft; any other unit 5 ft a
    square), on the same level. When several of its owners move in one operation (two PCs through a portal
    together) and more than one is within reach, the **last** of them takes it. Otherwise it stays
    and the GM drags it. In a **gather** (pentaryn-pins, `teleportToken` `opts.gather`) it always
    comes, with the last-moved of its gathered owners on its scene; offline co-owners do not count.
    **Teleport party** moves everyone, so it comes, landing beside the **last** of its owners' PCs.
  - Before 0.8.0: a co-owned steed came only when all its owners went together, beside the first.
  - Limit: a companion only ever comes from its leader's own scene. A shared steed on a scene where
    none of its gathered owners stands stays put.
- **Arrivals step off an occupied square.** A PC who comes through overlapping anyone (even off the
  grid, or a Large token) is moved by the GM's client to the nearest square its whole footprint fits
  before its company follows. While pentaryn-movement's `loose(scene, tokens)` is true for him, that
  module's own rule does this and portals leaves it alone (0.9.1).
- **On the grid only in a fight.** Where Teleport party, `teleportToken` (so pins' Teleport and *Gather*) and a hop's
  company land is not snapped while pentaryn-movement's `loose(scene, tokens)` says so; without that module it is.
- **Authoring (GM).** Region config → Appearance → *Portal card*: title, image, description, a live
  preview, and a camera button that crops the scene background around the region (8 × 5 squares,
  arrival square circled). The **Portal card window** (badge menu → Edit card) edits every
  destination's card in place, opens/seals the passage, reveals it, toggles "ask before moving",
  adds a destination (two-way by default) or removes one, and — with its edit toggle on — lets you
  drag the badge to move the travel spot (it snaps by its bounds; its travel tiles move with it).
  A drag that is interrupted — the badge redraws, the scene changes, the browser cancels the
  pointer — snaps the badge back and moves nothing.

## Settings

| Key | Scope | Default | What it does |
|---|---|---|---|
| `teleportDefault` | world | on | The teleport question opens with Teleport focused. Off: core's default, Don't Teleport. |
| `spreadArrivals` | world | on | A PC arriving through a portal onto an occupied square steps to the nearest free one (GM's client; with two GM tabs open, one claims the token and moves it). Counts during a fight on that map, for a PC already in an encounter, on a map without squares, with *Movement help for the table* off, and without pentaryn-movement; otherwise that module steps him aside, whatever this says. |
| `confirmPartyTeleport` | world | on | Teleport party lists who moves and asks first. Off: it moves at once. |

Every read is live; no reload. Labels and hints are `PENTARYN_PORTALS.Setting.<key>.Name/Hint` in `lang/en.json`.

## API — game.pentaryn.portals

Also `game.modules.get("pentaryn-portals").api`, published at `ready` (event
`pentaryn-portals.ready`). `describe()` lists every row; `settings()`, `trace()`, `uninstall()`,
`version`, `contract` are the kit's. A **region ref** is a RegionDocument, a uuid, a 16-character id
or an exact name (`opts.sceneId` scopes an id or a name) — never a substring.

| Call | Who | Returns |
|---|---|---|
| `cardFor(region)` | anyone | `{ uuid, title, img, description }`; `null` for no region. `region`: `RegionDocument\|uuid` (a uuid naming no region → `null`, logged) |
| `destinations(ref, { sceneId })` | anyone | `[{ uuid, scene, name, card, revealed, choice, behavior }]` |
| `inspect(ref, { sceneId, as })` | anyone | `{ region, hidden, card, revealed, destinations }`; a player (`as`) gets `destinations: null` for a sealed or unrevealed passage and no passage name; an Actor or Token **document** (what the root `game.pentaryn.inspect` passes) → `null`; an Actor/Token uuid or name is not a region ref → `BAD_ARGS` / `NOT_FOUND` |
| `badges()` | anyone | the badges drawn on **this** client: `[{ region, revealed, visible, cards }]` |
| `redraw()` | anyone | redraws this client's badges |
| `snapshot(regionOrUuid, { squaresWide, squaresHigh })` | GM | the saved image path, or `null` (no background, or the upload failed — warns, card image unchanged) |
| `lookAt(region)` | GM | pans **your** view; nobody moves. `region`: `RegionDocument\|uuid` (a uuid naming no region → `undefined`, logged) |
| `teleportParty(region, { confirm = true })` | GM | `{ moved, cancelled }`. `region`: `RegionDocument\|uuid` (a uuid naming no region → `undefined`, logged). Moves the party on **`canvas.scene`** (the calling client's view); no scene on the canvas → `undefined`, nothing moves. It **opens a confirm dialog** unless `confirmPartyTeleport` is off — a console or bridge caller passes `{ confirm: false }`, or it waits on a click. Nobody counting as party is always the warn and `{ moved: 0, cancelled: true }`, confirm or not: no players pulled, no view change. A destination region on one floor puts the party on that floor, on the same scene too (elevation mapped). Another scene: every active player is pulled and the GM's view follows, with `{ level }` when the party landed on one floor; the `pentaryn-portals.prePull` listeners may leave players out (pentaryn-pins: a pinned player whose character is on another scene; see Events). A destination scene that already holds a mover's token id (a duplicated scene keeps ids) → a GM warning naming them and `{ moved: 0, cancelled: true }`, nothing written |
| `link(ref, { to, twoWay, dryRun })` | GM | `ok({ from, to, twoWay })` / `fail(code, reason)`; the same writes as the card's Add a destination. A `to` with any behavior other than Teleport Token is not a landing spot (the card does not list it): `fail("BAD_ARGS", "not a landing spot: …")`, dryRun too |
| `unlink(ref, { to, dryRun })` | GM | `ok({ from, to, removed })` / `fail(…)` |
| `teleportToken(ref, { x, y, scene, level, pull, gather, dryRun, sceneId })` | GM | `ok({ token, from, to: { scene, x, y, level }, followers, moved, pulled, held? })` / `fail(…)`. `ref` is a **token** ref. Moves that token so its centre lands on (x, y) of `scene` (Scene, id, uuid or exact name, through the kit's `resolveRef`; another kind → `BAD_ARGS`; default its own scene) and, when it is a PC (character or polymorphed), its company — the same follower rule as portal travel (its summons, tokens only its players own, a companion it shares with other players when that stands within 10 ft of it), **without** the portal check. **`gather` (0.8.0)** — `{ later: [{ user: userId, token: tokenId }] }`, set by pentaryn-pins' gather on each member's call: the members that move after this one (`[]` on the last). A shared companion then comes at any distance unless a `later` member owns it and that member's token stands on this scene (it waits for them, and the result lists it in `held: [{ id, name }]`, so pins can still carry it if that member's move fails); the call's `pentaryn-portals.prePull` carries this `gather`; left out or `null`, a single move (no `held`). Same scene: one update with displace waypoints that carry the level. Another scene: keepId create + plain delete (no `replacements`, so the follow hook does not run again; combatants are not remapped). `level` defaults to the token's own on the same scene (the initial level when the scene no longer has it), the destination's initial level on another — never the source level id. Onto another floor (another level, or another scene) each token keeps its height above the floor's base, clamped into the new floor (core's paste rule); landing counts only that floor's tokens and walls. A wild-shaped PC brings its summons too (they name the original actor). No confirm; the calling GM's view does not change. **The pull (0.7.0):** another scene ends with one `pullUsers` to the destination with `{ level, controlledTokens: [token] }` (`level` = where the token landed) — the users core's own Teleport Token region would pull (a copy of its private rule: active players viewing the token's scene and level who observe it and own no other non-hidden sighted token there; nobody for a hidden token; the rule is the kit's `lib/pull-rule.mjs`, shared with pentaryn-pins), as the `pentaryn-portals.prePull` listeners leave them (see Events), plus `pull` (users or user ids, pulled whatever the rule says; inactive ones dropped). `pulled: [{ id, name }]` lists them, and the players of each hero who came along (0.9.1); the same scene pulls nobody (`pulled: []`); dryRun / `REFUSED` / `CONFLICT` pull nobody. `to.scene`/`to.level`/`from` are id strings. `NOT_GM` · `NOT_FOUND` (ref, scene) · `BAD_ARGS` (`x`/`y` not finite, a level the destination lacks, `pull` not an array of users / user ids, `gather` not `{ later: [{ user, token }] }`) · `REFUSED` (a mover's token id is already on the destination — a duplicated scene keeps token ids; dryRun too) · `CONFLICT` (another session's create landed first) |
| `open(region, { edit })` | GM | the Portal card window. `region`: `RegionDocument\|uuid` (a uuid naming no region → `undefined`, logged) |
| `spreadArrival(tokenDoc)` | GM | the token, moved off an occupied square if it was on one (left to pentaryn-movement while its `loose(scene, tokens)` says so). `tokenDoc`: `TokenDocument\|uuid` (a uuid naming no token → `undefined`, logged) |

Writes (`link`, `unlink`, `teleportToken`) never throw for a bad ref or a player: they return `fail("NOT_FOUND" |
"AMBIGUOUS" | "BAD_ARGS" | "NOT_GM", reason)`. The seven old members keep their signatures.

## Data written

| Where | What |
|---|---|
| destination Region `flags.pentaryn-portals.title` / `.img` / `.description` | the card; all optional (fallbacks: scene nav name, scene thumbnail, no text) |
| RegionBehavior `system.destinations` (teleportToken) | link/unlink; a new link with no behavior creates `Teleport` (choice, revealed, fade 1500 ms, centre, snap) |
| Region `name`, `hidden`; behaviors' `revealed` / `choice` | the Portal card window's switches |
| Region `shapes`; Tile `x`/`y` with `flags.pentaryn.travel.regionId` | moving a travel spot |
| Data `assets/tokens/custom/portals/<sceneId>-<regionId>.webp` | Snapshot (the flag gets `?v=<time>` so it refreshes) |
| Token create/delete/update | Teleport party, the summons follow, an arrival's step, `teleportToken` (x, y, level) |

## Flags other modules read

n/a — no other module reads portals' flags. **Flags portals reads:** `flags.pentaryn.travel.regionId`
on Tiles (travel glyphs), `flags.pentaryn-aoe.handle` (token) and `flags.pentaryn-aoe.handleActor`
(actor) — pentaryn-aoe's area handles, through `isAoeHandle`, a tested copy of aoe's
`isHandleTarget` — and dnd5e's `flags.dnd5e.summon.origin` / `isPolymorphed`.

**API consumer:** pentaryn-pins calls `teleportToken` (its GM canvas menu and `pins.teleport`, with
`pull: [the pinned player]`); it reads no portals flag.

**Reads:** pentaryn-movement's `followersOf` and `loose`, softly (without it the owner rules and the grid). Who a pull leaves out is the business of `pentaryn-portals.prePull`
listeners (Events; code review 2026-10-17 CR7 — 0.7.0's per-user `apiOf("pentaryn-pins").pinnedToken`
read is gone).

## Events

Besides the kit's `pentaryn-portals.ready` / `pentaryn.ready`:

| Event | Pre | Args | When |
|---|---|---|---|
| `pentaryn-portals.prePull` | yes (`Hooks.call`) | `(users, { scene, level, token, reason, pull, gather })` | once at each pull site, before `scene.pullUsers`: teleportToken onto another scene (`reason: "token"`, `token` = the carried TokenDocument, already on `scene`; `users` = core's rule's users; `pull` = `opts.pull`, pulled whatever a listener does) and Teleport party onto another scene (`reason: "party"`, `token: null`, `users` = every active player, `pull: []`). `scene` = the destination Scene, `level` = the landed level id or null; `gather` = teleportToken's `opts.gather` when this carry is one member's move of a pentaryn-pins gather, else `null` (a per-call mark: pins drops every non-GM rule user from that carry only). Fired only when `users` is not empty. A listener **removes Users from `users` in place** (`splice`) to leave them behind; returning `false` leaves all of `users` behind. A throwing listener is caught by Foundry's `Hooks.call` (logged; the others still run). pentaryn-pins listens, to leave out a player pinned to a token on another scene (one token walk per call). |

## Patches and adjustments

No prototype patches. Rows in `foundry/adjustments.yml` (non-patch rows take core's prefix):
`core-portals-relative-uuid` (same-scene destinations are stored relative to their behavior since
core 14.368), `core-teleport-default-and-spread` (DialogV2's yes/no buttons, the question `<p>`),
`core-teleport-dialog-cards` (the dialog id `dialog-<behaviorUuid>-<tokenId>`, `.dialog-content`,
`select[name="destination"]`), `core-teleport-replacements-follow` (`options.replacements` on
`deleteToken`), `core-region-config-portal-card` (the Appearance tab), `itempiles-portals-pile-pc`
(`isValidItemPile`, so a pile-PC is never left behind), `core-portals-pull-rule` (teleportToken's
pull: a copy of core's private Teleport Token `#getUsersToPull`, `usersToPull` / `pullCandidates`;
0.7.0). All seven rows are in `foundry/adjustments.yml`.

## Two sessions / who writes

- **Summons follow** runs on the active GM user — with the MCP bridge tab and a GM browser tab both
  open, in **both**. `carryTo` creates with `keepId`, so the server takes one create and refuses the
  other with "already exists"; the losing tab logs one debug line and shows no toast. Any other
  failure warns `pentaryn-portals | summons did not follow`. A follower whose id the destination
  already held **before** the hop (a duplicated scene keeps token ids) is read in the delete hook
  (`heldIds`, before any tab has carried anyone), left behind and named in a GM warning; the rest
  of the company still follows. The arrival step may be written twice
  (both tabs compute the same square).
- **Teleport party, link, unlink, snapshot, the card window** write from the GM tab that asked.
- **teleportToken** writes from the GM tab that asked (no query: a `User#query` runs in every
  socket of the recipient and would write twice). Two simultaneous cross-scene calls → one wins the
  keepId create, the other returns `fail("CONFLICT")`. An id that is already on the destination
  before the call (a duplicated scene) is `REFUSED` up front instead, naming the tokens.
- **Badges** are per client; nothing is written for them.

## Extending

- A new behaviour → a new feature file exporting `install(reg, ctx)` / `uninstall()`, added to
  `FEATURES` in `portals.mjs`; hooks only through `reg.on`. Features never import each other.
- A pure rule → `portals-core.mjs` with a test row (it must load in bare node).
- Foundry reads/writes → `scene-adapter.mjs` (it may import only core and lib).
- An API method → a row in `api-manifest.mjs` plus an implementation in `api.mjs` (or a feature's
  contribution), then re-pin `golden/describe.json` and `surface.json`.
- CSS → `styles/portals.css` under `ppt-`. A string → `lang/en.json` and `_loc("PENTARYN_PORTALS.…")` with the full key (never a prefix wrapper).

## Pitfalls

- The dialog is recognised only by core's id format `dialog-<behaviorUuid>-<tokenId>`
  (`dialogIdParts`); a core change there silently turns the cards off.
- A same-scene destination is stored relative (`..<regionId>`): always resolve with
  `{ relative: behavior }` and compare absolute uuids (`hasDestination`).
- An unrevealed destination must never reach a player's screen: `decorate` returns early for
  players, the hover shows "A way onward", `inspect(…, { as })` drops destinations.
- `teleportParty` without `{ confirm: false }` waits for a click in the calling tab.
- The Item Piles probe differs from pentaryn-aoe's on purpose: `recordOf` asks
  `isValidItemPile(actor)` with no flag fallback, while aoe's `resolve.mjs` passes the token and
  falls back to its flags. aoe tolerates a false positive (it only skips creatures); portals must
  never leave a pile-PC behind. Unifying them is a decision for Joe (finding -36).
- Region hooks redraw the badges 50 ms after the last write (debounced); `redraw()` is immediate.
- **Known gaps (teleportToken, and Teleport party before it).** A cross-scene move deletes without
  `replacements`, so core does not remap combatants: mid-combat, the PC and its company drop off the
  tracker (re-add by hand). A **wild-shaped** druid's summons name the original druid: every record
  of a transformed token carries `rootActorId` (the kit's `rootActorId`, shared with pentaryn-pins),
  so portal travel, Teleport party and teleportToken all bring them.
- `teleportToken` is not portal-hop follow: `party.mjs` (`bringFollowers`, `onDeleteToken`,
  `cameThroughPortal`) is not involved. They share `recordOf`, `followersOf` (with its 10-ft
  `reachTest`), `landingPlaces` and `carryTo`; `carryTo`'s `{ level }` is teleportToken's only. Every mover's level and elevation come
  from one rule (`arrivals` in scene-adapter), same scene or another, and one builder
  (`displaceOptions`) puts a move's level and elevation in its waypoint (a move with neither gets
  `{ x, y, action }`, as before).
- Teleport party and portal-hop follow land each token on a level the destination has: the
  destination region's one floor (Teleport party) or the arrived PC's floor (follow), else its own
  level id when the destination shares it, else the destination's initial level — never the source
  scene's level id, which left the token on no floor and core refusing every later move of it
  ("level must exist"). A token that changes floor or scene has its elevation mapped onto the new
  floor (two scenes' `defaultLevel0000` share an id, not a range) — the same height above its base,
  clamped into the floor unless it was already outside its own (flying, burrowing): that one keeps
  its height, as the PC it follows does — and a party arriving on one floor
  lands counting only that floor's tokens and walls (core's `includedInLevel` for walls). Teleport
  party on the **same** scene follows the same rule: the destination region's one floor, a token
  stranded on a deleted level going to the initial one.

## Files

| File | Role |
|---|---|
| `portals.mjs` | entry: wiring, lifecycle, publish |
| `portals-core.mjs` | pure: constants, party and landing rules (`companionsOf`: who comes with whom, the 10-ft co-owned rule), card HTML, dialog-id parse, geometry, `isAoeHandle` |
| `settings.mjs` | the `SETTINGS` table, `setting()` |
| `scene-adapter.mjs` | adapter: records, snapshot, region move, Teleport party, `moveCompany` (teleportToken), link/unlink |
| `card-app.mjs` | ui: the Portal card window |
| `party.mjs` · `badges.mjs` · `cards.mjs` | features: summons follow · badges, hover, menu, drag · dialog cards, Region-config fieldset |
| `api-manifest.mjs` · `api.mjs` | API rows · implementations, `inspect`, `buildApiFor` |
| `styles/portals.css` | styles, every class `ppt-` |
| `lang/en.json` | every on-screen string, `PENTARYN_PORTALS.*` |
| `lib/` | vendored kit — never edited here |

## Tests

`node test/run.mjs` from this folder (one process per `*.test.mjs`, the legacy core suite among them).
Goldens in `test/golden/`; re-pin one file at a time with `GOLDEN_UPDATE=1 node --test test/<file>.test.mjs`
and read the diff. Tests reach internals only through `test/fixtures/seams.mjs`.

## Sync

`make foundry-portals-check`, then `make foundry-portals-sync` and a reload. A `module.json` change
needs a Foundry restart.
