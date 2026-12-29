# Changelog — pentaryn-creatures

## 0.5.2 — 2026-12-28

- [declared] **The strip shows from one token on** (KaVE2V): a player with only their hero has his portrait above the hotbar; a click selects him and brings the map back to him. Before: from two on.

## 0.5.1 — 2026-11-21 (playtest round 2: linked dormant tokens, Bloodied marker)

- **[declared] `dormant` works on a linked token.** Playtest 2026-11-21 (Assistant GM, linked copy
  *ZZ Bog A*): `dormant(tokenDoc)` threw `DataModelValidationError … delta: _id may not be undefined,
  system: …, items: …` from `TokenDocument5e#updateSource`, and nothing changed. Cause: the disguise
  always wrote `delta.name`/`delta.img`, and a linked token's source delta is null, so core built a
  new ActorDelta from just `{ name, img }` and refused it. New pure `hasOwnDelta(src)` (unlinked and a
  delta object): `disguiseUpdate` writes the delta only then, `lookOf` stores `delta: null` for a
  linked token, and `wakeUpdate` restores the delta only when the look stored one and the token still
  has its own (a token linked between arm and wake is left alone). A linked token's world actor is
  shared, so it is never renamed: its sheet and the Look window keep the real name and portrait.
  Unlinked tokens (the Hags Den Vessels) are unchanged and still round-trip exactly.
- **[declared] `dormant` and `wake` answer `{ ok: false, code, reason }` when the token update
  throws** (code `INTERNAL`, or the error's own code), never `ok: true` or an uncaught throw. A wake
  whose token update landed but whose combatant relabel failed is `ok: true` with `warnings`; the
  combat trigger logs either through the kit logger.
- **[declared] Bloodied gets its own marker row** (round-2 playtest M2, `cc88553b`): dnd5e keeps
  Bloodied in `CONFIG.DND5E.bloodied`, outside `CONFIG.statusEffects`, so the 0.5.0 table had no row
  for it and a Bloodied monster fell to "other effects" (GM only) and showed players no icon. New pure
  `markerStatusEffects()` adds it to the table and the *Token markers* menu.
- Tests: `test/dormant.test.mjs` (linked and unlinked disguise/wake, a Foundry-like token that throws
  on a linked delta write, the failure returns, relabel warnings), `test/markers.test.mjs`. Goldens:
  `surface.json` (`markerStatusEffects`, `hasOwnDelta`), `describe.json` (dormant/wake docs).

## 0.5.0 — 2026-11-21

- **[declared] Public and hidden token markers (triage unit N, follows C `jz6tqK`).** On a creature a
  player does not own or observe, a status marker shows only when its row in the new GM menu
  *Token markers* (Configure Settings) is Public. Defaults (Joe, 2026-11-21): Bloodied, Dead,
  Unconscious, Prone, Grappled, Restrained, Paralyzed, Petrified, Stunned, Incapacitated, Sleeping,
  Burning, Bleeding, Flying, Hovering, Burrowing, Dodging, Transformed and Invisible Public; every
  other status (Concentrating included) GM only; "other spell and item effects on enemies" GM only;
  "friendly tokens show every marker" on. A dormant token shows no marker at all until it wakes. GM,
  owners and observers are unchanged. Works through dnd5e's `ActiveEffect5e#isConcealed` (new feature
  `markers.mjs`, UI `markers-menu.mjs`; wrap through the kit's wrapMethod, libWrapper or direct, marker
  `__pentarynCreaturesConcealed`, adjustments row `creatures-dnd5e-effect-isconcealed`), so a hidden
  marker is missing from the token, the combat tracker, the sheet and the scrolling text.
- **[declared] Bloodied follows its row whatever `dnd5e.bloodied` says** while the switch is on (dnd5e's
  "player" rule is replaced, its other reasons kept). dnd5e still applies Bloodied to monsters only
  under `dnd5e.bloodied = "all"`: set that live. Switch off: dnd5e's own behaviour, pinned.
- New settings `markers` (world, on) and `markerTable` (store row, overrides only), the menu
  `markerMenu` (restricted); `status()` gains `markers`, `markerTable`, `markersPatched`. Hook manifest
  gains `setup` (the wrap) and `updateToken` (redraw markers on a dormant flag or disposition change),
  23 rows. Core gains `concealFor`, `markerTable`, `markerOverrides`, `finalConceal`, `statusIdsOf`,
  `markerMenuRows`, `markerTableFromForm`, `markersMayChange` and the `MARKER_*` constants. Tests:
  `test/markers.test.mjs` (golden `conceal.json`), `test/glue-markers.test.mjs`,
  `test/glue-markers-libwrapper.test.mjs`. module.json: description and the lib-wrapper reason
  (restart to pick up).

## 0.4.1 — 2026-11-05

- **[declared] A dormant token wakes at its own size, upright.** The stored look now keeps the art
  scale (`texture.scaleX/Y`) and `lockRotation`, and the wake restores them, so a statue shrunk to fit
  its square or turned by hand no longer hands its scale and rotation to the creature. Looks stored by
  0.4.0 have neither field and wake as before. To give the woken creature another size, set
  `flags.pentaryn-creatures.dormant.look.texture.scaleX/Y` on the armed token.

## 0.4.0 — 2026-11-05

- **[declared] Dormant until combat.** New API rows `dormant(ref, opts)` and `wake(ref, opts)` and the
  token flag `flags.pentaryn-creatures.dormant = { look, disguise }`: an armed token looks like a prop
  (default "Statue", a stone statue, ring off, no nameplate/bars, SECRET disposition, the same name and
  portrait on its unlinked actor) and the active GM puts its stored look back when a combat it is in
  starts or it joins a running one. New feature `dormant.mjs`; hook manifest gains `updateCombat` and
  `createCombatant` (21 rows); core gains `lookOf`, `readDormant`, `disguiseUpdate`, `wakeUpdate`,
  `combatantRelabels` and their constants. Tests: `test/dormant.test.mjs`.

## 0.3.0 — 2026-10-19 (code review of 0.2.0)

- **[declared] The library fills up again for Trusted players.** Every player at this table may
  create actors, so dnd5e imported their summons itself and 0.2.0's relay never ran: copies landed
  in "Player Characters" or the root, owned by the caster alone, unflagged. A new `dnd5e.postSummon`
  listener (the summoning client) files such a copy right after the summon — library folder, the
  `library` flag, the character's other owners added, a linked copy's summon origin — through the
  active GM (relay query `pentaryn-creatures.fileLibrary`) or directly on a GM client. New API row
  `fileLibrary({ actor?, item?, summoner?, dryRun? })`; with no arguments, as the GM, it sweeps
  every loose copy (one batch, idempotent, `unresolved` for copies it cannot attribute). Hook
  manifest gains `dnd5e.postSummon` (19 rows).
- **[declared] Security: the relay no longer trusts the player's item.** `summonActor` refuses a
  `character` source and any source the sender cannot already see in full (a world actor below
  Observer, an actor in a compendium they may not observe), and judges what the item may summon by
  its compendium original when it has one — an edited profile uuid or a Find Familiar CR raised to
  30 no longer counts. A refused source is named by uuid, not name.
- **[declared] Two GM tabs:** the server refuses a `keepId` create of an existing id (0.2.0's
  comment said it replaced it). The refused tab now finds the other tab's actor or folder by its
  deterministic id and answers with it, instead of failing the summon or leaving the copy in the root.
- **[declared] Linked sources** (a steed) carry `flags.dnd5e.summon.origin` = the summoning item, so
  dnd5e reuses the copy instead of asking the GM on every summon; an existing 0.2.0 copy gains it on
  its next relay.
- **[declared] Only dnd5e's Create New Actors refusal is relayed;** any other `fetchExisting` error
  (an unknown uuid, …) reaches the player as dnd5e threw it, not as "Could not summon: …".
- **[declared] Second review: filing never takes another character's copy.** dnd5e's
  `fetchExisting` reuses any auto-imported copy of the source its user owns, and the GM owns them
  all, so a GM casting from one character's sheet could be handed another's copy, which filing then
  moved, re-flagged and gave to the wrong owners. A copy filed to a different character is never
  re-filed (after a summon, or by `fileLibrary({ actor, item })`); a loose copy is claimed only when
  it shares a player owner with the summoner, the sender owns it as a player, or no player owns it.
  The GM's `{ actor, summoner }` remains the override. Core `filingRefusal`.
- **[declared] A clone of a linked world actor** that was itself compendium-imported is matched on
  `_stats.duplicateSource` (what dnd5e fetched) as well as `compendiumSource`, and is not treated as
  a compendium pick. The sweep's summon-origin path files only to a `character` with player owners.
- `core` adds `filingRefusal`, `summonSourceRefusal`, `summonAllowedFrom`, `isSummonCopy`, `libraryFiling`,
  `pickSummoner`; `shouldRelaySummon` takes `refused`. Setting hint and adjustments row
  `creatures-summon-library` updated. README trimmed.

## 0.2.0 — 2026-10-19 (feedback Swrl5M, UQSJ0v, dkt5PG)

- **Summon library.** A player whose role may not create actors (the Player role; Trusted may) can
  summon from a compendium again. dnd5e 6.0.6's `Actor5e.fetchExisting` refused them with "You must
  have 'Create New Actors' permission in order to summon directly from a compendium" (Marwen's Mage
  Hand and Find Familiar, 2026-10-19; Marrith, Trusted, was never affected). The wrap lets dnd5e try
  first; on that refusal the active GM makes the copy through the relay query
  `pentaryn-creatures.summonActor`: owned by the player and the character's owners, in
  `PC Summons & Forms/<First name> — summons & forms`, flagged so dnd5e reuses it on every later
  summon. The GM copies only what the item's summon activities can summon (a profile, or a
  compendium NPC within a CR summon's CR and types) and only for the character's owner.
  Deterministic ids keep two GM tabs from making two copies.
- New setting `summonLibrary` (world, on). New API rows `summonActor` (relay, write, `dryRun`) and
  `library(ref)`; `status()` adds `summonLibrary` and `summonPatched`. New adjustments row
  `creatures-summon-library`. `core` exports the pure rules (`summonAllowed`, `shouldRelaySummon`,
  `libraryActorId`, `libraryOwnership`, `libraryFolderName`, `stableId`, …).

## Unreleased (addon-blueprint migration, wave 3)

Code layout follows the blueprint (entry, core, settings, tokens adapter, the `light`,
`creature-strip` and `owner-sees` features, the strip UI, API manifest); the kit is vendored. What
a player or GM can notice:

- **[declared] C-D1** — console only: a libWrapper registration failure prints
  `libWrapper registration failed, wrapping by hand` (was `…, patching directly`); an
  owner-override failure warns once per session (`owner override failed`) instead of vanishing.
- **[declared] C-D2** — `game.pentaryn.creatures` is a frozen, kit-built API published at `ready`
  (not one tick later), also as `game.modules.get("pentaryn-creatures").api`, with `describe()`,
  `version`, `contract`, `settings()`, `trace()`, `uninstall()`; it fires
  `pentaryn-creatures.ready` and `pentaryn.ready`. Existing methods keep their signatures.
- **[declared] C-D3** — `syncScene(scene, ids)` takes an array, one id or token documents (an array
  used to throw); `ownerSees(tokenDocument)` answers for its placeable; new `status()` and
  `inspect(ref, { as })`.
- **[declared] C-D4** — the strip's CSS is scoped on `#pentaryn-creatures.pcr-strip`; it should
  look the same.
- **[declared] C-D5** — a summon's light appears at most 200 ms after the first change, even
  under heavy token traffic (the queue was a debounce that traffic could postpone).
- **[declared] C-D6** — dragging tokens no longer re-runs the strip.
- **[declared] C-D7** — no second, no-op light pass after our own write.
- **[declared] C-D8** — the strip's Combat HUD poll runs only with Argon enabled and
  `floatOverHud` on, and writes styles only when the dock changes; turning `floatOverHud` off or on
  applies at once.
- **[declared] creatures-edge-1** — `uninstall()` also drops the settings' change handlers: after
  a hot-patch uninstall, toggling `showStrip` no longer redraws the strip (or its dock poll) and a
  `lightRadius` change no longer rewrites every light; re-importing the entry wires them again.
- **[declared] creatures-rob-1** — `list(user, scene)` accepts a user and scene by id, uuid or
  exact name (what the bridge sends): `list("<userId>", scene)` now answers as that player, not at
  the actor's default ownership. An unknown user or scene throws `NOT_FOUND`.
- **[declared] creatures-rob-2** — `list(null, scene)` and `list(user, null)` treat `null` as
  omitted (this client's user, the viewed scene) instead of throwing a `TypeError` / answering `[]`.
- **[declared] creatures-rob-3** — `syncAll` (run at `ready` and on a `lightRadius` change) no
  longer stops at the first scene whose write fails: that scene is one console warning naming it
  (`light sync failed on <scene>`, was a scene-less `light sync failed`) and every later scene still
  gets its lights; the returned count covers the scenes that succeeded.
- **[declared] creatures-edge-3** — the "Your creatures" strip redraws at most 60 ms after the
  first change, even under steady token flag traffic in combat (the redraw was a debounce that
  traffic could postpone indefinitely); a quick burst still draws once.
- **[declared] creatures-rob-4** — `syncScene(scene, ids)` accepts the scene by id, uuid or exact
  name (what the bridge sends); a missing or unknown scene rejects with a coded `BAD_ARGS` /
  `NOT_FOUND` on every client (was a raw `TypeError` on the active GM and a silent `0` elsewhere).
  A player client with a valid scene still resolves `0`.
- **[declared] creatures-rob-5** — `isCreature(token)` reads a Token placeable through its
  document, so a placeable answers like its document (it used to miss token-level flags and call an
  Item Piles chest or a pentaryn-aoe area handle a creature); `isCreature(null)` answers `false`
  instead of throwing a `TypeError`.
- **[declared] creatures-M8** — docs only: the entry's file list is headed "Files (core first,
  then the features, then the API):" (it claimed "in load order", which the imports do not follow).
- **[declared] creatures-ext-9** — tests only: a guard fails the suite when a `SETTINGS` row is
  missing from `status()` or from its manifest row's `returns` (status() hard-codes its settings).

## 0.1.1 — 2026-10-10

- dnd5e 6.0 declared (verified 6.0.6); nothing the module reads moved.
- 2026-10-11, same version: the strip floats above Argon's Combat HUD while it is open (usability
  re-run U-6-12; setting `floatOverHud`).

## 0.1.0 — 2026-10-10

- First version (table feedback item C3): the creature light, owners always see their own tokens,
  the "Your creatures" strip.
