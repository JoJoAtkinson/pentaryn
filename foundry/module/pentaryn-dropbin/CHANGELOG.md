# Changelog — Pentaryn Drop Bin (`pentaryn-dropbin`)

## 0.7.0 — 2026-12-29 (shops for the party market)

With pentaryn-stash 0.4.0 active; without it a shop is as before. Play-tested in part in headless Chrome; not all cases have been run yet. `module.json` changed: restart Foundry once.

- **A player's shop has no Buy and no Sell [declared].** Every row has a **Wish** button instead, which puts the thing on the party's list; pressed again it takes it off. The top shows the party's buying power and opens the list. The tabs read *Goods* and *Services*.
- **What a shop cannot simply sell** (a service, another price than coins) says "Ask the GM for this one."
- **The GM's shop window is unchanged.**
- **A thing given with Item Piles' *Give to character*** is taken out of To sell first, so it cannot be sold while the other player decides.
- `selftest()` names an Item Piles hook the shop needs and does not find.

## 0.6.0 — 2026-12-26 (the loot review)

At the table:

- **A chest whose lid is closed but not locked keeps its loot buttons [declared]**, for players and for the GM.
- ***Never loot this* hides the row at once in every open loot window**, with or without the party stash. A thing marked beforehand (a world item, a monster's weapon) stays hidden when it is put into a chest or a pile later.
- ***Lootable again* is only in the item sheet's ⋯ menu [declared]** (and in the API): a marked item has no row left to click.
- **An emptied pile that still holds a *Never loot this* item stays on the map [declared];** Item Piles deleted it with the item. The GM's own Delete key still does.
- **An item's menu asks the party stash about that very item:** an entry the GM would refuse (an attack, a thing marked *Never loot this*, a stack of 0, something already taken) is grey with the stash's own reason.
- **Picking another character with *Change*** repaints the buttons and their tooltips.
- **A used-up stack (0 arrows) no longer keeps the eye on a body**, and *Loot all* greys out for it too.
- **A locked, unlinked chest is locked by every door when only its token says so.** Before, Ctrl-double-click and the sidebar still opened it. To unlock one by script, write both the token and its actor.
- **A magic item looted while unidentified keeps its need for attunement.**

The dead:

- **Healing a body marked `noLoot` makes it a creature again.** It stayed a loot pile with its sight off. `noLoot` only keeps a body from becoming a corpse.
- **Damage to a body the GM marked Dead above 0 HP no longer revives it;** only a rise in hit points does.
- **The hit points of a sidebar actor no longer take Dead off its unlinked corpses**, and healing a linked NPC with several corpse tokens removes its Dead once, without a red error.
- **The Dead on a corpse is now the same effect dnd5e writes [declared]**, so dnd5e takes it off on a heal even when no GM page is open. Corpses already lying there keep the old one.
- **A GM page that reloads in the middle of a death or a revival leaves nothing half done.** The pile and dropbin's marks are one write, the saved ownership stays until it is given back, and when the GM's page is up again it settles what was cut short. Before, a pile could stay for good without a Revive button, or one that players could not open.
- **A revival that Item Piles refuses leaves the corpse a corpse**, with one console warning, and is tried again at the next change. A living creature stayed lootable before.
- **A healed linked NPC gets its sight back and is no longer marked as a body.** Foundry 14.371 refused that last write, in 0.5.0 too. One left so earlier is settled when the GM's page comes up.
- **A linked NPC lying dead when the GM logs in keeps its prototype's sight**, so its later tokens are not blind; a body whose pile was switched off and made again gets its sight back too.

The ledger:

- **It records goods only [declared]:** a deleted spell, feat, class or background is no longer a row. Rows already there stay and can still be restored; the log is never trimmed.
- **`restore` refuses what is not lost [declared]:** still in its pile, still on the sheet, with another character, or restored from this row before ("X is already with Y"; `restoreResult`: reason `already-there`, `where`). `{ force: true }` creates it anyway.
- **An item given with Item Piles' *Give to character* and accepted by another user is no loss [declared];** a restore would have doubled it.
- **A restored item keeps its old id where that is free**, so a bag and its contents belong together again, and carries `flags.pentaryn-dropbin.restored`, the row's number.
- **`flags.pentaryn-dropbin.noLedger = true` on a test character's actor [declared]:** nothing it loses is recorded.
- **One writer, the active GM:** two connected GMs no longer overwrite each other's row or give two rows one number.
- **A connection lost in the middle of a ledger write no longer stops the ledger [declared].** The GM's page loads itself again when it is back (after a short gap Foundry does not), and the rows it still held are written then, each once. Before, that page recorded nothing more until somebody reloaded it, without a word.

Underneath: `corpses.mjs` and `dropbin-core.mjs` are split into files by subject (README *Files*); the loot window's rows and menu moved from `noloot.mjs` to `loot.mjs`; one writer of Dead; one console warning per page load when an Item Piles update has changed the loot window so that the buttons cannot be placed; README, API texts and comments brought up to the code. `module.json` changed, so this version needs a restart to show its number.

## 0.5.0 — 2026-12-21 (the party stash's loot buttons)

Only with `pentaryn-stash` active; without it nothing changes, on screen or in what is written.

- **Three buttons instead of Loot all, Split and Take [declared].** *Share the load*, *I'll carry it* and *Keep it* stand on a line of their own in the loot window's footer for the whole pile with its coins, and in each item's menu (right-click the row, or its new *Take…* button, for players too). Each is grey with the stash's own reason. A press is one request to the stash (`canLoot`, `loot`), which checks it again on the GM and moves the things itself; Item Piles' transfer is not used. Item Piles' Split, Take All, the rows' Take and their quantity boxes are hidden while ours show, and come back when they do not (a GM without a character, a GM at a locked chest, a stash that cannot answer).
- **A chest locked or closed while a player looks into it [declared]:** the buttons stay, grey, with "… is locked." Loot all hid itself there and left Item Piles' Take.
- **The ledger skips stash moves [declared].** A delete whose options carry `pentarynStash` is an item on its way to another sheet (or a copy a D&D Beyond sync put back), not a loss: restoring it would double it.
- Corpse, lock and range rules are unchanged: the stash reads the pile through Item Piles' own filters.
- **Fixed: *Never loot this* on a thing in a chest did nothing [declared].** The menu entry was there and set the item's flag, but only our corpses carry the filter that reads it, so the thing stayed in the window for anybody to take. Marking now writes that filter on any pile or container that lacks it, after the pile's own filter rows.
- **Fixed: a row dragged from a pile's window onto a character sheet or into a bag doubled the thing [declared].** Item Piles leaves such a drop to the sheet, and dnd5e copies what comes from another actor: the player had it and the pile still did. This is older than the stash and happened without it. A player's drop is now refused with a word on how to take it, for every Item Piles type (a shop's wares came free that way); the GM may still copy.
- *Take…* stands at the end of its item's line, not on a line of its own; a long name wraps. It has no tooltip: core showed it again over the menu the press opens.
- Hidden for a player while ours show: Item Piles' *Config Update*, which it shows everybody by mistake, and on a pile that is no chest *Add currency*.
- New: `stash-adapter.mjs`, `stash-ui.mjs`, `styles/dropbin.css`. `module.json` changed (a stylesheet, a recommendation), so this version needs a restart.

## 0.4.5 — 2026-12-13 (PR #9 review, fourth round)

Declared changes:

- **The corpse sync adds no Dead to a creature healed while it waited [declared].** `deadAsOverlay`
  waits up to 2 s for dnd5e's or deadmark's Dead, then its own 0–600 ms draw; it now re-reads the
  actor before its own create and adds none unless the body is still dead by the shared rule
  (`isDeadActor`). A creature healed or HUD-revived in that window used to keep dropbin's Dead: still a
  pile, its turn skipped. Now the hp change's queued sync reverts the corpse. At the table: hit an
  unimportant NPC in a fight to 0 and heal it within ~2 s; it stands up as a creature, no Dead.
- **deadmark re-checks the whole rule after its draw [declared].** After the 0–600 ms jitter it
  re-read the actor but checked only for someone else's Dead; it now re-runs `needsDeadMark` (hp ≤ 0,
  not Important, a combatant of some combat, Auto-Apply Downed on). An NPC healed during the draw no
  longer gets an autoDowned Dead that nothing clears.

## 0.4.4 — 2026-12-13 (PR #9 review, third round)

Declared changes:

- **The Web Locks tab election is gone [declared].** 0.4.3's `tabs-adapter.mjs` let only the lock
  holder run deadmark and the corpse sync, which broke more than it fixed: a second tab of the same GM
  user (the one waiting in line) never wrote Dead, a tab that died without closing held the lock for
  good, a handover lost the corpse conversion in flight, and a hot re-import re-queued. Every tab of
  the active GM account runs them again, as in 0.4.2.
- **Jitter, then re-read, before creating Dead [declared].** Instead, before deadmark creates Dead
  (and before the corpse sync adds its own) each tab waits its own random 0–600 ms (`deadJitter`,
  `DEAD_JITTER_MS` in the core) and re-reads the actor: a Dead another tab (or dnd5e) wrote meanwhile
  is skipped (deadmark) or promoted to the overlay (corpse sync). Residual: two tabs of the same GM
  account whose draws land within one round trip of each other can still both create, very rarely —
  core's red "already exists" toast on one, one Dead on the actor.
- **The corpse sync's wait for dnd5e's or deadmark's Dead is a 2 s wall-clock deadline [declared]**
  (`Date.now()`), not 20 polls: a background tab's throttled timers stretched 0.4.3's wait to ~20 s.
- **`inAnyCombat`: a combatant whose token is gone does not count [declared].** For a world actor only
  a combatant whose token is linked (`c.token?.actorLink === true`) or that has no `tokenId` at all
  counts; one with a `tokenId` whose token cannot be found (0.4.3 counted it) does not.

Kept from 0.4.3: the `none`-mode heal clear, `dnd5eWritesHere` only when Auto-Apply Downed is not
`none`, and the corpse sync waiting for dnd5e's or deadmark's Dead.

## 0.4.3 — 2026-12-13 (PR #9 review, second round)

Declared changes:

- **One tab of the GM account writes [declared].** `users.activeGM.isSelf` is true in every tab of that
  account, so two open GM tabs both ran deadmark (and the corpse sync), both created
  `dnd5edead0000000` after the 1 s wait, and the server refused one: a red "The _id … already exists"
  toast on that tab on every such kill. No create option avoids the toast (core's
  `SocketInterface#handleError` runs before the rejection). New adapter `tabs-adapter.mjs`: at `init`
  each tab asks the browser's Web Locks API for one lock per world and user; only the holder runs
  deadmark and the corpse sync, and when it closes the next tab takes over and re-runs deadmark's
  sweep. No document writes, no extra wait. Residual: the same GM account in two different browsers
  or machines (two locks), and an origin without Web Locks (plain http other than localhost), where
  every tab runs as before. To see it: two GM tabs on one combat in the same browser, kill a noLoot NPC
  from a player's client: one skull, no red toast in either tab.
- **Under Auto-Apply Downed `none`, the GM's own heal clears a leftover Dead again [declared].**
  0.4.2 skipped the GM tab's own hp change on an NPC in the combat it views as "dnd5e's", but dnd5e's
  `updateDowned` returns at once under `none`, so a leftover autoDowned Dead stayed on a healed
  creature. `dnd5eWritesHere` now takes the setting (new pure `dnd5eWritesDowned` in the core).
- **A sidebar actor is not "in combat" through its unlinked tokens [declared].** Core's
  `getCombatantsByActor` matches a world actor by `actorId`, also through combatants whose token is
  unlinked, so an hp change on the base actor put Dead on it and every later token inherited it.
  `inAnyCombat` counts a world actor only through a linked or tokenless combatant.
- **The corpse sync waits for dnd5e's or deadmark's Dead instead of racing it [declared].** On the
  GM's own kill while viewing the fight, the corpse sync (150 ms after the hp change) created Dead
  while dnd5e's own create was in flight: the same red toast. Now, for an unimportant 0-HP NPC in any
  combat with Auto-Apply Downed on (exactly where dnd5e or deadmark writes it), `deadAsOverlay` waits up
  to 2 s (`2 × DEADMARK_MS`) for that Dead, already the overlay, and adds its own only if none came.
  Out of combat, under `none`, or an Important NPC with Dead, it adds or promotes at once as before.
  The pile itself is not delayed. `DEADMARK_MS` moved to the core (deadmark re-exports it).

## 0.4.2 — 2026-12-13 (PR #9 review)

Declared changes:

- **deadmark no longer races dnd5e on the GM's own hit [declared].** `users.activeGM` is the GM with
  the highest role, so while Joe (Gamemaster) is connected deadmark runs on his tab. When he damaged an
  NPC in the combat he was viewing, dnd5e's `onUpdateHP` wrote Dead there after two round trips
  (`updateBloodied`, then the create) while deadmark's 400 ms timer ran from the same broadcast; over
  the tunnel both creates of `dnd5edead0000000` could go out, and the loser showed a red error toast.
  Now an hp change whose `userId` is this client's, on an actor that is `inCombat`, is skipped (dnd5e's
  own predicate on the writing client, so dnd5e is certain to write). New export `dnd5eWritesHere`.
- **`DEADMARK_MS` 400 → 1000 ms**, so a remote writer's two round trips land before deadmark reads.
- **Docs corrected:** a refused create is not quiet. Core's `SocketInterface#handleError` runs
  `console.error` and `ui.notifications.error` on the creating client before the promise rejects, so a
  lost race (deadmark's or the corpse sync's `deadAsOverlay`) shows a red toast on that tab; the catch
  only prevents the warning and the unhandled rejection. The 0.4.1 entry below said "one debug line".

## 0.4.1 — 2026-12-13 (dead creatures residual gap; plan `context/plans/dead-creatures-2026-12.md` §3.1, §6)

Declared changes:

- **A 0-HP NPC combatant dnd5e missed gets Dead, so its turn is skipped [declared].** New feature
  `deadmark.mjs`. dnd5e's Auto-Apply Downed writes Dead only on the client that changed the HP and only
  when that client views the combat (`Actor#inCombat` reads `game.combat`); dropbin's corpse sync adds
  Dead only when it makes a pile. So a noLoot NPC, a summon, or any NPC with Item Piles off, killed from
  a GM tab on another scene, by the headless GM or by a player not viewing the fight, kept its turn. Now
  the active GM, 400 ms after the change (after dnd5e's write and the corpse sync's 150 ms), adds Dead
  exactly as dnd5e builds it (static id `dnd5edead0000000`, `flags.dnd5e.autoDowned`,
  `flags.core.overlay`, `keepId`) to an NPC not ticked Important at 0 HP or below (`hp.max > 0`) that is
  a combatant in **any** combat, while Auto-Apply Downed is not `none`. Also on `createCombatant` (an
  NPC killed out of a fight, added later at 0 HP) and a `ready` sweep of every combat. dnd5e removes the
  effect itself on a heal; dropbin's revive already leaves an autoDowned Dead to dnd5e. Under `none`
  nothing new is marked, and only a healed creature's leftover autoDowned Dead is removed (dnd5e no
  longer does). Never writes `combatant.defeated`. Documents only, so the headless GM runs it; with no
  active GM connected nothing happens. To see it: Auto-Apply Downed `npcs`, Skip Defeated on, a noLoot
  NPC combatant in a combat the GM tab is not viewing, damage it to 0: the skull appears within about
  half a second and Next Turn skips it.
- **A Dead that lands first no longer fails the corpse.** The corpse's own Dead and dnd5e's (or
  deadmark's) share one static id: when theirs is created while dropbin's add is in flight, dropbin's
  is refused with `already exists`; `deadAsOverlay` now promotes the Dead that is there to the overlay
  (one debug line) instead of a `corpse sync failed` warning. (Correction, 0.4.2: core has already
  shown a red error toast and a console.error on that client for the refused create; only the warning
  is gone.)
- Pure exports of `dropbin-core.mjs`: `needsDeadMark`, `inAnyCombat`, `needsDeadClear`,
  `autoDownedDeadIds`; `settings.mjs` gains `autoApplyDowned()` (a read of dnd5e's setting, never
  written). No API, setting or flag added.
- Hooks golden: three load-time registrations (deadmark: `updateActor`, `createCombatant`, `ready`)
  between corpses and fade, 49 → 52; the describe golden's `hooks` list follows.

## 0.4.0 — 2026-12-13 (dead creatures, feedback `DyTSYC` / `UsK0VE`; plan `context/plans/dead-creatures-2026-12.md` PR-1)

Declared changes:

- **The shared definition of dead (plan §3.1).** `isDeadActor` in `dropbin-core.mjs`: the Dead status
  (core's `CONFIG.specialStatusEffects.DEFEATED`), or an NPC **not ticked Important** at 0 HP or below
  with `hp.max > 0`. `corpses.isDead` (and so the corpse sync and `inspect`'s `dead`) uses it. An
  Important NPC at 0 HP is dying, not dead: dnd5e's Auto-Apply Downed (`npcs`) makes it Unconscious and
  rolls death saves, and dropbin no longer turns it into a pile with Dead 150 ms later. It becomes a
  corpse once it carries Dead. A PC is dead only with the status (`inspect` used to report a 0-HP PC as
  `dead: true`; corpses never touched PCs). pentaryn-movement carries the twin predicate with the same
  case table (no module reads the other's code or flags, plan §3.4). Signature unchanged; the
  describe doc of `corpses.isDead` says the new rule.
- **Unticking Important syncs at once (review, PR 6).** The corpse sync's `updateActor` listener also
  queues on a `system.traits.important` change, not only on hp: unticking Important on a 0-HP NPC turns
  it into a pile with Dead within the 150 ms debounce, as fade already does, instead of waiting for the
  next hp or ActiveEffect change. To see it: an Important NPC at 0 HP, untick Important on its sheet.
- **Healing a creature dnd5e marked Dead no longer throws (GPU play-test).** With Auto-Apply Downed on,
  dnd5e removes its own Dead (`flags.dnd5e.autoDowned`) when the creature is healed; the revive path
  deleted the same effect first, and dnd5e's delete failed with `ActiveEffect "dnd5edead0000000" does
  not exist!` on the healing GM's screen. Revive now clears only a Dead that dnd5e did not apply. To
  see it: in combat, drop a Bloodied goblin to 0, then heal it — no error, Dead gone, pile reverted.
- **The skull and the eye fade under the living (plan §3.3.6, D5).** New feature `fade.mjs`. A body's
  Dead overlay and loot eye live in its own Token placeable, which paints above every token mesh, so they
  covered a living creature standing on the body. While the drawn centre of a visible, living token on
  the same level is inside a body's footprint, the body's `effects` container and its eye are drawn at
  20 % alpha; when it steps off they are full again. Client-only, no document writes. "Living" excludes
  Item Piles piles (a chest, a dropped pile), drag previews and tokens without an actor; "body" is any
  dead token, ours or not. The whole effects container fades (the overlay and any corner status icons),
  not the overlay sprite alone: core never sets that container's alpha and keeps it across an effects
  redraw, where the overlay sprite is recreated at 0.8.
- **Perf.** `refreshToken` (every animation frame) walks only a cached list of the viewed scene's bodies
  with their footprints and repaints only a body the moving token entered or left; no Item Piles query,
  no world iteration, no allocation unless membership changes. The list is rebuilt 50 ms after a token is
  drawn, created, updated or deleted on the viewed scene, an actor with a token there changes hp or
  Important, or an ActiveEffect on one comes, changes or goes; at once on `canvasReady`; dropped on
  `canvasTearDown`. A body's own move reschedules the rebuild.
- Hooks golden: twelve load-time registrations (fade) between corpses and loot, 37 → 49.
- `EYE_KEY`, `FADE_ALPHA`, `footprintHolds`, `fadeAlpha` and `isDeadActor` are pure exports of
  `dropbin-core.mjs`.

## 0.3.0 — 2026-11-07 (feedback triage A1, A2, E3)

- **Never loot this (A2, reports `iXWG4o`, `S7Bc3j`).** The GM marks an item that must never be
  loot: right-click its row in a loot window → *Never loot this* (the primary surface), or the same
  control in the item sheet's header ⋯ menu (never on a character's gear), or
  `game.pentaryn.dropbin.noLoot(item, { on })`. Written as `flags.pentaryn-dropbin.noLoot = true` on
  the Item (deleted on *Lootable again*). Every corpse pile now carries the world's item filters plus
  a row on that flag as its Item Piles `overrideItemFilters`, so the item stays on the actor and Item
  Piles itself keeps it out of the window, out of *Loot all* and out of "empty" (the eye). A corpse
  made before 0.3.0 gets the row written by the first toggle on one of its items. Players see no menu,
  prompt or toast. New feature file `noloot.mjs`; `piles.mjs` gains `itemFilters()` and
  `SELECTORS.itemRow`; new lang keys `noLoot.never` / `noLoot.again`.
- **A summon is never a corpse (E3, review finding 3, report `TwPCoB`).** An actor dnd5e's summoning
  stamped (`flags.dnd5e.summon`: spirits, familiars, pentaryn-creatures' library copies) is skipped by
  the corpse sync at 0 HP — no pile, no Dead overlay — and left for `pentaryn-riders` to remove.
  `inspect` reports `summoned`; `flags.dnd5e.summon` is a declared foreign read.
- **Stale natural-weapon filter check (A1).** Nothing migrates the world setting
  `item-piles.itemFilters`, and this world still held dnd5e 2.x's `system.weaponType` path, so every
  Rend showed as loot. The GM's client now warns once at `ready` when the `natural` row is not on
  `system.type.value`, with the one-line `game.settings.set(...)` that resets it to itempilesdnd5e's
  dnd5e ≥ 5 preset, and `selftest()` carries the same check (`detail.path`, `detail.fix`). The module
  never writes the setting.
- Pure rules in `dropbin-core.mjs`: `isNoLootItem`, `NO_LOOT_FILTER`, `hasNoLootFilter`,
  `corpseItemFilters`, `isSummoned`, `naturalFilterCheck`, `DND5E_ITEM_FILTERS`. Hooks golden grows by
  four load-time registrations (the filter check at ready; the row stamp, loot-window menu and item
  sheet control). Manifest: row `noLoot`; flags writes add `flags.pentaryn-dropbin.noLoot` and
  `flags.item-piles.data.overrideItemFilters`.

## Unreleased — 2026-10-13 (defect wave 3)

Declared changes:

- A drop onto an **existing** pile is one ledger row. Item Piles' `_transferItems` gives the item a
  new `_id` on the pile, so the FIX-3 match by `_id` left a `delete` row and a `drop` row. The ledger
  now listens to Item Piles' `item-piles-preTransferItems` (registered at ready, before the drop
  capture) and remembers what that transfer took off the character; the drop's item is matched within
  that one transfer — by `_id`, else name, type and quantity (`movedSourceId`) — and takes the delete
  row's place. A hand delete is never in a transfer, so a same-named hand delete keeps its row
  (dropbin-EC-2). Transfers are kept per transfer for 2 s (`rememberTransfer`), so another actor's
  transfer in between (a player looting a corpse) does not lose the match; a matched item is taken
  out (`takeMoved`), so it never matches a later drop; and the tail delete may match either that id
  or the drop item's own, so a same-named drop onto empty ground right after stays one row.
- A linked corpse whose last token (or scene) is deleted no longer leaves its base actor a dead
  pile. Item Piles writes its pile flag on a linked token's actor too; the release that gives back
  the ownership map now also writes `flags.item-piles.data.enabled: false` (as Item Piles' own
  revert) and removes Dead when dropbin added it (new actor flag `flags.pentaryn-dropbin.dead`,
  saved at the first death). A Dead the GM set before the death stays. Dead is removed before the
  flags are cleared, so a failed removal leaves the actor our corpse and the next release (at the
  latest the next `ready`) retries it. A corpse made before this change has no `dead` flag: its Dead
  is treated as the GM's and stays (the pile still goes off).

## Unreleased — 2026-10-13 (defect wave 2 live check, FIX-3)

Declared changes (DB-AC-1 live):

- A drop onto empty ground records the new pile's scene and uuid again. Item Piles 3.3.4 hands its
  drop hook the new pile as `{tokenUuid, actorUuid}` (`_createItemPile`'s return), an object its
  `callHook` does not resolve; the capture read only strings and documents, so the row had no scene
  and no pile. `resolvePile` (ledger-core) takes all three shapes.
- One drop is one ledger row. Item Piles removes the item from the character on the active GM's
  client before firing the drop hook, so the sheet-delete capture wrote a `delete` row first. A drop
  whose item `_id` and actor match the tail `delete` row within 2 s now takes that row's place and
  number (`dropReplacesTail`). A hand delete, or a drop of another item, still keeps its own row.
  A drop onto an existing pile is still two rows (Item Piles' transfer gives the item a new `_id`
  on the pile, so the match by `_id` cannot pair them; matching by name would merge a real
  same-named hand delete — dropbin-EC-2).

## 0.2.3 — 2026-10-11 (wave 2 live check, PT3-1 again)

- A revived corpse clears its OBSERVER map with a `ForcedDeletion` (then writes a saved per-token
  map on top), never a plain `null`. Foundry 14.369 can drop a delta write on the server after
  broadcasting it, so the server may already hold `null` while every client shows the corpse's
  `{default: OBSERVER}`; a plain `null` was then no change, nothing went out, and players kept the
  revived NPC's sheet until they reloaded (about 4 trials in 7). The corpse flags go by
  `ForcedDeletion` too (the `-=` keys are deprecated in 14).

## Unreleased — 2026-10-11 (migrated to the addon blueprint, wave 2)

Structure (no behaviour change): the 520-line `dropbin.mjs` becomes a wiring-only entry; pure
`ledger-core.mjs` and the `dropbin-core.mjs` barrel; `settings.mjs`; the `piles.mjs` and
`socketlib-adapter.mjs` adapters; the `ledger` and `itempiles` features beside `corpses`, `loot`
and the i18n shim, each with `install`/`uninstall`; the API through `api-manifest.mjs` and the
vendored kit (1.0.2, full tier); user-facing strings in `lang/en.json`; `node:test` suites.

Declared changes:

- journal-EXT-9: the pinned-journal rule that hides eye readables from the players' sidebar is the
  kit's null-safe one (`lib/pins.mjs`, kit 1.2.0, shared with journal); a scene without notes no
  longer breaks the player's Journal sidebar render.
- Hook handlers report through the kit guard: a throwing handler is logged as
  `pentaryn-dropbin | <label>`, a rejected async one too (was Foundry's report / an anonymous
  unhandled rejection).
- D-D1: the API is published at `ready` (was a tick later), frozen, also on `module.api`; adds
  `describe`, `version`, `contract`, `settings`, `trace`, `uninstall`.
- D-D2: ledger appends on one client are serialised; concurrent drops are numbered consecutively
  (could share a number or lose a row) — items-journal-18.
- An entry that cannot be recorded (no GM online, a failed write) is one console warning, and a
  revived corpse's Dead toggle failure warns — items-journal-21.
- Item Piles' pile data is read as plain flags; with Item Piles inactive the sidebar filter, the
  lock hooks and the GM backfills no longer throw — items-journal-23.
- The ready backfills run on the active GM user only (every tab on that account; a second GM user
  no longer backfills), actors written in one batch — items-journal-25.
- The corpse eye redraws its disc only when its size changes; players' clients queue no corpse
  sync timers — items-journal-30.
- Ledger writes during a burst are coalesced; the JSON mirror is written ~2 s after the burst
  (`export()` at once); the GM's ready line adds the ledger size — items-journal-19.
- `clear()` empties the log in the same queue as appends: an append in flight cannot write the
  old log back over the clear, and an append asked for after the clear lands after it (§5.9).

- DB-AC-1: a drop onto the canvas is recorded by the active GM user only (Item Piles fires its drop
  hook on every client, so a multi-item drop was recorded once per extra client), and the entry's
  scene is the pile token's scene, not the recording client's view. The entry's user is that GM.
- DB-AC-2: an entry relayed to a GM tab before that tab is `ready` is held and recorded at `ready`,
  in arrival order, and the relay resolves with its ledger number (it called `settings.set` before
  ready and was lost).
- dropbin-EC-4: HUD Revive cancels the debounced sync its own writes queued, and a second sync for
  a token already converting waits for it and then re-checks dead/alive, so a corpse is never
  reverted twice at once (the second revert erased the restored ownership map).
- dropbin-R3: `restore`/`restoreResult` with a target that does not resolve (a typo, an unknown
  UUID) is refused as `no-actor` with the "cannot find an actor" toast; it restored onto the actor
  the item left and reported success. A target may now also be a TokenDocument (its actor) or an
  Actor/Token UUID; only no target falls back to the actor the item left.
- dropbin-R4: with no target, an item that left an unlinked token is restored onto that token's
  own (synthetic) actor while the token still exists; it went to the base actor in the sidebar.
  Once the token is gone it falls back to the base actor.
- dropbin-R5: `restoreResult` never rejects. A create that throws (a server or validation error)
  or an entry with no item source is `{ok: false, reason: "not-created"}`, the throw logged once as
  `pentaryn-dropbin | restore #n failed`; it rejected with the raw error, and `restore()` showed no
  toast. `restore()` now shows the "was not restored" error toast for both.
- dropbin-EC-2: the tail dedupe also matches the lost item's source `_id` and the entry's
  `pileUuid`, so a second, distinct same-named item lost from the same actor within 2 s is its own
  entry (it was dropped as a duplicate); one event seen on two clients is still one entry. Stored
  entries are unchanged — only the matching rule.
- dropbin-EXT-3: the Item Piles loot-window selectors Loot all uses (footer, Close Lid / Leave
  icons, the native Take All icon) are one frozen `SELECTORS` table exported by `piles.mjs`;
  `loot.mjs` reads them from there. Loot all finds and places its button exactly as before.
- dropbin-perf-1: the corpse eye's "show it?" answer (an Item Piles pile/empty query) is cached
  on the Token as `_pdWantsEye` and recomputed only on drawToken, updateToken, the updateActor and
  item hooks, canvasReady and a direct `corpses.paintEye`; `refreshToken` (every animation frame)
  only places and sizes the eye from the cached answer.
- dropbin-R9: the 'Locked' float goes on the chest the player tried: the hook's own token, else a
  synthetic actor's token, else the first token holding that same actor object. It matched by actor
  id, so with two unlinked chests of one base actor it could float over the other chest; no match is
  no float (the toast still shows).
- dropbin-M6: the two lock vetoes (`item-piles-preRenderInterface`, `item-piles-preRenderActorSheet`)
  are one `refuseIfLocked(target)`, registered twice with the same labels in the same order; a player
  is refused a locked container exactly as before.
- dropbin-R6: `corpses.toCorpse`/`fromCorpse`/`sync` return early with one console warning
  (`pentaryn-dropbin | corpses.<fn>: …; nothing done`) when Item Piles is not active or the argument
  is not a TokenDocument (`sync`: an Actor); they threw raw TypeErrors. A failed corpse-flag write in
  `toCorpse` reverts the pile it just made and rejects, instead of leaving a pile no revival undoes.
  Without Item Piles the hp/effect hooks no longer queue a sync at all.
- dropbin-EC-3 (Joe, 2026-10-12: "Just loot, they can't open the char sheet"): a dead **linked**
  NPC is now lootable. Its token ignores `delta.ownership`, so players never got the OBSERVER Item
  Piles needs and the pile would not open; its base actor now gets `ownership.default: OBSERVER`
  while it is a corpse, the pre-death map saved in the actor's `corpse`/`ownership` flags at the
  first death and written back on revival. No player opens any corpse's actor sheet by any route
  (Ctrl-double-click bypass, sidebar, links, `bypassItemPiles`): `item-piles-preRenderActorSheet`
  vetoes it and a forced open shows the loot window instead; unlinked corpses' sheets were reachable
  through the Ctrl bypass too. One more load-time hook (30).
- dropbin-EC-3 repair: the corpse sheet veto opens nothing itself and always vetoes. It called Item
  Piles' `renderItemPileInterface` before `return false`; that API throws synchronously on a body
  whose pile was reverted, the hook runner swallowed the throw and the full sheet opened. On a live
  pile it skipped Item Piles' `distance: 1` check, so a Ctrl-double-click looted a body across the
  map. A linked corpse's base actor gets its saved map back (and loses our flags) once its last
  corpse token, or that token's scene, is deleted, and at every `ready` for any such actor left
  over; before, clearing a body off the map left players OBSERVER on the NPC. Three more load-time
  registrations (`deleteToken`, `deleteScene`, a `ready`; 33).
- dropbin-R7: a failed HUD *Revive* is one console warning
  (`pentaryn-dropbin | revive failed for <token>`) and one warn toast ("Could not revive <token>. See
  the console."), and the HUD stays open; it was an unhandled, unprefixed rejection with nothing on
  screen.
- dropbin-R8: a failed eye-texture load (missing file or a rejected load) is remembered; no eye
  shows and the console warns once per attempt, and the load is tried again only on the next
  `canvasReady`. It was retried, and warned, on every eye paint (every animation frame).
- dropbin-R10: a malformed relayed ledger entry (not an object, a reason other than `drop`/`delete`,
  a non-string `itemName`, a non-numeric `t` or `quantity`, an `item` that is neither null nor an
  object) is one console warning (`pentaryn-dropbin | malformed ledger entry ignored`) and resolves
  null; it is never appended. One entry that fails to append rejects only its own caller, and the
  rest of its coalesced batch is still written; it rejected the whole batch before.
- DB-AC-3: a relayed ledger entry whose `userId` is not an existing user, or names a player who
  does not own the actor it left (when that actor still exists), is refused: one console warning
  (`pentaryn-dropbin | ledger entry refused: …`), resolves null, never appended. Any client could
  append an entry in another user's name before. socketlib gives the relay no sender, so this is a
  plausibility check; forging past it needs the console.
- DB-AC-4: `corpses.sync` converts all of an actor's eligible tokens in one batch: one
  `turnTokensIntoItemPiles` (or `revertTokensFromItemPiles`) call for all of them, then each token's
  flag writes, then Dead as the overlay once per distinct actor (a linked NPC's base actor's map is
  put back once). It made one Item Piles call and one Dead toggle per token before. A failed token
  is still one `corpse sync failed for <name>` warning and the others go on; single-token syncs
  are unchanged.
- dropbin-EC-5: `corpses.sync` finds an actor's tokens on every scene (`getDependentTokens`), so a
  linked NPC killed while the GM views another scene becomes a corpse there too (and revives
  there); it saw only the viewed scene's tokens before. Only tokens a scene really holds
  (`concreteOnly`, as `getActiveTokens` and dnd5e): an unpersisted clone such as a Token Config
  preview is skipped, so it can no longer fail the whole Item Piles batch with the real token.
- dropbin-EC-6: `corpses.toCorpse` (and `sync`) on a token that is already our corpse pile re-writes
  its OBSERVER map (`delta.ownership.default`, an unlinked token) and `sight.enabled: false` when
  either was lost; it returned at the pile check before, so a lost write left players without the
  loot window. The saved flags and everything else are untouched.
- dropbin-EC-9 (kept, now documented): `inspect('<name>')` when several tokens share that name
  throws `AMBIGUOUS` (the bridge relies on the code); by name a token wins, so pass the token
  uuid/id, an `opts.sceneId`, or the actor. The inspect row now declares its optional
  `opts { sceneId? }` param (M8); describe.json regenerated.
- dropbin-EXT-5: Loot all's last fallback recipient (a player's first owned character) is an actor
  of Item Piles' character type (`ACTOR_CLASS_TYPE`), as the ledger's delete capture uses; it
  hard-coded `character` before, so in a system with another character type it found none.
  `character` is used only when Item Piles is absent.
- dropbin-EXT-8: the corpse eye loads `modules/pentaryn-dropbin/assets/icon-eye.webp`, shipped in
  the module; it loaded `assets/tokens/custom/props/icon-eye.webp` from one world's Data folder, so
  any other world showed no eye on a lootable corpse.
- dropbin-M13: the manifest's row helper is `legacyRow` (was `corpseRow`; it builds the `loot.*`
  rows too). Rename only — `describe()` and every row are unchanged.
- dropbin-M12: `socketlib-adapter.mjs` is the only file that touches `socketlib`; the ledger's
  hot-reimport branch asks the adapter's `socketlibPresent()` (was a direct `globalThis.socketlib`
  probe). No behaviour change.
- dropbin-EXT-7: `i18n-shim.mjs` exports `LITERAL`, and a test asserts it names exactly the keys of
  `LEGACY_KEYS` (a legacy key with no literal word would have filled `undefined`). No behaviour change.
- dropbin-R1: `list(0)` (and `listLast(log, 0)`) is `[]`; it returned the whole ledger
  (`slice(-0)` is `slice(0)`). Only `0` changes: every other `n` gives the same answer as before.
- dropbin-M5: `corpses.isDead` always returns a boolean, as the manifest says: a missing actor (or
  one with no `statuses`) is `false`; it returned `undefined`. The live golden reads `isDead(null)`
  under `golden.declared.isDeadNull` now (`"false"`; was `"undefined"` in `golden.shared.isDead`).
- dropbin-R2: `list(n, null)` is `list(n)`; it threw a destructuring TypeError. Only `null` opts
  changes: `undefined`, `{}` and `{ brief }` give the same answer as before.

Added: `list(n, { brief })`, `restoreResult`, `inspect`, `selftest` (items-journal-28).
- A restore another module refuses (a `preCreateItem` veto) is `{ ok: false, reason: "not-created" }`
  from `restoreResult` and an error toast from `restore()`, which threw a TypeError before.
Performance: the Journal sidebar filter walks the scenes' notes once per render (items-journal-24).

## 0.2.2 — 2026-10-11 (play-test fix)

- PT3-1: a revived corpse gives back its delta ownership (the update was recursive, so every
  player kept OBSERVER on the revived creature's sheet); a re-piled corpse keeps the map saved at
  its first death.

## 0.2.1 — 2026-10-10

- dnd5e 6: the Item Piles i18n shim (`DND5E.ItemRarity*`, `DND5E.Unknown`).

## 0.2.0 — 2026-10-10

- Lootable corpses with the drawn eye and the GM HUD (`corpses.mjs`); the Loot all button
  (`loot.mjs`, `loot-core.mjs`); the in-view rule (piles never see, readable pins not global).

## 0.1.0 — 2026-08-21

- The ledger: Item Piles drops and sheet deletes, restore, the JSON mirror; the Item Piles
  attunement repair, container lock enforcement and lock sounds, directory filters.
