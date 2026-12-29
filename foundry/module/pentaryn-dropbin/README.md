# Pentaryn Drop Bin (`pentaryn-dropbin`)

**Read this when:** an item went missing from a sheet, a dead NPC is or is not lootable, the eye
on a body is wrong, a locked chest opened (or did not), or you are changing or calling
`pentaryn-dropbin`. **Not this file:** how every addon is built → `context/foundry/addon-blueprint.md` ·
the migration record → `context/plans/addon-blueprint-2026-10/migrate-pentaryn-dropbin.md`

Four jobs, one module: **the ledger** (every item that leaves a character, with its full source, so
it can be handed back), **lootable corpses** (with the GM's *Never loot this* on an item), the
**Loot all** button (or the party stash's three), and the **Item Piles patches** the world needs (attunement repair, container
locks, directory filters, the in-view rule, the dnd5e 6 rarity keys).

## What the player sees

**Lootable corpses.**
- **Only the dead can be looted.** An NPC at 0 HP, or carrying the Dead status, becomes a pile the players open with the usual double-click, from an adjacent square. Healing it above 0 turns it back into a creature; more damage to a body the GM marked Dead above 0 HP does not. A linked NPC's tokens on every scene convert, not only on the scene the GM is viewing (dropbin-EC-5).
- **To keep an NPC alive at 0 HP** (knocked out for questioning), tick **Important** on its sheet before it drops: it is dying, not dead, and no pile until it carries Dead (dnd5e's three failed death saves, or the GM's skull). The rule is `isDeadActor` in `dead-core.mjs`, twinned with pentaryn-movement's (0.4.0).
- **`flags.pentaryn-dropbin.noLoot = true` on a token or actor** means only that it never becomes a loot pile. It still counts as dead everywhere: the skull, its skipped turn, walked over. Set on a body, it changes nothing until that body is revived.
- **A summon is never a corpse.** Anything dnd5e's summoning placed (`flags.dnd5e.summon` on the actor: Summon Elemental's spirit, a familiar, a pentaryn-creatures library copy) is left alone at 0 HP: no pile, no eye. `pentaryn-riders` removes a fallen summon only when a concentration holds it, and only with its `concentrationSummons` setting on; any other stays on the map, not lootable, for the GM to delete (E3). `inspect` reports `summoned`.
- **Never loot this (GM).** A monster attack dressed as a weapon (the Unbound Ancient's *Dread Blade*: `weapon / martialM`, weight 0, price 0, a Monster Manual copy) slips past the natural-weapon filter. The GM **right-clicks the item's row in the loot window** and picks *Never loot this*: the row is gone from every open window at once, and the item stays on the actor. The same entry is in the item sheet's header controls (the ⋯ menu; not on a character's gear), to mark a creature's gear before it dies or a world item every copy inherits from. *Lootable again* is only there, or `noLoot(item, { on: false })`: a marked item has no row left to click, for the GM either (HUD → *Open character sheet (GM)* → the item). Players see no entry, no prompt and no toast.
  - How it hides: `flags.pentaryn-dropbin.noLoot = true` on the Item, and the pile's Item Piles `overrideItemFilters` carries the world's item filters plus a row on that flag, so Item Piles itself leaves the item out of the window, out of *Loot all* and out of "is the pile empty" (the eye). Every corpse is made with that row. A chest, another pile, or a corpse from before 0.3.0 gets it when one of its items is marked, or when an item marked earlier is put into it.
  - A pile that would go when it is empty stays on the map while a marked item lies in it. The GM's own Delete key still removes it.
- **The natural-weapon filter itself** is the world setting `item-piles.itemFilters`, which nothing
  migrates: a world made on dnd5e 2.x kept `system.weaponType`, a path dnd5e 6 does not have, and
  every Rend and Bite showed as loot (A1, fixed by hand 2026-11-07). The GM's client warns once at
  `ready` with the one line that resets it, and `selftest()` carries the same check with the fix in
  its detail. The module never writes that setting.
- **On the body:** the Dead skull as core's **full-body overlay**, and an **eye badge** in the
  token's top-right corner while the body still holds something (a stack of 0 is nothing). Every client draws the eye on the
  token itself; it is not a document. It disappears when the body is emptied or revived, and hides
  with the token (out of sight, under fog, GM-hidden). If the eye image fails to load, no eye shows
  and the console says `pentaryn-dropbin | eye texture …` once; it is tried again on the next scene
  load (canvasReady), not on every frame.
- **Under the living** (0.4.0, `fade.mjs`): while a visible, living token on the same level has its
  centre on a body, the body's Dead overlay (its effect icons) and eye fade to 20 % and come back
  when it steps off, on every client for what that client sees. Any dead token fades, ours or not.
- **Dead for the combatants dnd5e missed** (0.4.1, `deadmark.mjs`). dnd5e's Auto-Apply Downed gives a 0-HP NPC not ticked Important the Dead status only from the client that changed its HP, and only if that client views the combat. The active GM fills the gap 1 s later for an NPC that is a combatant in **any** combat, so core's *Skip Defeated* passes its turn. It covers noLoot NPCs, summons and Item Piles off, which never become corpses. Also when an NPC already at 0 HP is added to the tracker, and once at `ready` for every combat.
  - Every Dead dropbin writes, this one and a corpse's, is the one dnd5e writes (its static id, `flags.dnd5e.autoDowned`, the skull overlay), so dnd5e takes it off on a heal, also when no GM page is open.
  - Nothing when Auto-Apply Downed is `none` (then it only clears a leftover autoDowned Dead on a healed creature), for an Important NPC, a PC or an `hp.max 0` prop, or for an NPC in no combat. Not for an hp change the GM's own tab made while it views that NPC's combat: dnd5e writes Dead there itself, and a second create of the same id would be refused with a red error toast.
  - A world (sidebar) actor counts as fighting only through a linked combatant or one with no `tokenId`, never through its unlinked tokens' nor through a combatant whose token is gone: a Dead on it would ride into every later token.
  - Dead stays if the NPC leaves the combat, as dnd5e's. A Dead the GM removes by hand stays off until the next HP change. Never touches `combatant.defeated`.
- **GM token HUD on a corpse:** *Open character sheet (GM)* (Item Piles otherwise takes over the
  double-click) and *Revive (1 HP)*. A Revive that fails leaves the HUD open with one warning toast
  (details in the console as `pentaryn-dropbin | revive failed for <token>`).
- **Loot, never the sheet** (Joe, 2026-10-12: "Just loot, they can't open the char sheet. They're
  dead, so they can't see their stats or bio"). A player opens a corpse only through the loot
  window. Every other way to its actor sheet (Item Piles' Ctrl-double-click bypass, the Actors
  sidebar, a link, the combat tracker, any `bypassItemPiles` render) is refused and opens nothing,
  also on a body whose pile Item Piles reverted. The loot window is only Item Piles' own plain
  double-click, which keeps the `distance: 1` check. The GM is exempt (HUD: *Open character sheet
  (GM)*). The guard is Item Piles' `item-piles-preRenderActorSheet` hook, so it needs Item Piles
  active; a sheet a player already had open when the creature died stays open until they close it.
- **Ownership:** Item Piles needs players to observe a pile. An unlinked corpse gives them OBSERVER
  on the token's own actor delta, and a revival gives back the delta map saved at death (none
  saved: the base actor's again). A **linked** NPC's token ignores its delta, so its corpse gives
  players OBSERVER (`ownership.default`) on the base actor itself, saved at the first death in the
  actor's own `corpse`/`ownership` flags and written back on revival (dropbin-EC-3), or by the
  active GM once the actor's last corpse token (or its scene) is deleted, checked again at every
  `ready`. Its Actors
  sidebar row stays hidden from players (it is a pile actor). That release also turns off the pile
  Item Piles wrote on the base actor and takes away the Dead dropbin added (a Dead the GM set before
  the death stays), so the actor's next token is not born a dead pile dropbin does not manage. `inspect`'s `saved.ownership` is the
  token's delta map; a linked corpse's lives on the actor. Sight is off on a corpse and restored on
  revival, also after its pile was switched off and made again.
  A body that is already our corpse pile but lost its OBSERVER map (an unlinked token) or its
  sight-off write gets just those two fields written again on the next sync (dropbin-EC-6).
- **A GM page that goes in the middle** loses nothing. The pile and dropbin's marks are one write, and the saved ownership stays until it is written back. When the active GM's page is up again (`item-piles-ready`), corpses left half done are settled: a body healed meanwhile is a creature again, a cut conversion or revival is finished. Only bodies that carry dropbin's mark: an NPC prepared at 0 HP is not made lootable, nor a dead body whose pile the GM switched off. A revival that Item Piles refuses leaves the corpse as it is, with one console warning, and is tried again at the next change to the creature.
- **Old corpses** (before October 2026) carried a "Lootable" effect and Dead as a corner icon; the
  active GM's client fixes them at every `ready` (`corpses.migrateLegacyEyes()`, safe to re-run).

**Loot all.** A button in the footer of every Item Piles loot window (piles, containers, corpses, eye hotspots), next to *Split*. It calls Item Piles' `transferEverything(pile, character)`, which runs on the GM's client with Item Piles' own filters and chat card, and takes other players' unclaimed shares too. Item Piles then deletes an emptied pile only when that GM's client is drawing the pile's scene; with the stash active the stash deletes it. It loots into the window's *inspecting as* actor, else the user's assigned character, else their first owned character; *Change* repaints the buttons and their tooltips. Greyed out with the reason as a tooltip (empty, or no character of their own). Not shown on merchants, vaults or locked containers, for a GM with no character, or when Item Piles' native *Take All* is already there. A chest whose lid is closed but not locked has it. **Needs a GM online.**

**With `pentaryn-stash` active, three buttons instead** (0.5.0): *Share the load*, *I'll carry it* and *Keep it*, for the character Loot all would have used. What each does is the stash's business → [its README](../pentaryn-stash/README.md).
- In the footer they take everything, coins too. For one item (its whole stack, no coins): right-click its row, or press the row's *Take…*. A GM finds *Never loot this* in the same menu.
- Grey ones say why, in the stash's words: in a fight, too far away, locked, not pinned, empty. An item's menu asks about that very item, so an entry the GM would refuse is grey there too. A press that is refused after all, and anything left behind, is a toast, and so is *Keep it* putting them over their carrying limit; who got what is the stash's whisper.
- Item Piles' Split, Take All, Take and quantity boxes are hidden while ours show. So are its *Config Update* (which 3.3.4 shows everybody by mistake) and, on a pile that is no chest, *Add currency*. Coins alone, or part of a stack, therefore have no button.
- Not shown, with Item Piles' own controls back: merchants, vaults, a GM with no character, a GM at a locked chest, and a stash that cannot answer (one console warning).

**A row dragged onto a sheet is refused** (0.5.0, with and without the stash): Item Piles puts the item's uuid on the drag and leaves the drop to the sheet, and dnd5e copies whatever comes from another actor, so the player had the thing and the pile still did. `loot.mjs` vetoes `dropActorSheetData` and `dnd5e.dropItemSheetData` for a player when the item's actor is any kind of pile, and a toast says how to take it. The GM may copy. A drag onto the canvas or onto a token is Item Piles' own transfer and stays.

**Locked containers** stay shut from every door: canvas, Actors sidebar, API and Ctrl-click. A player hears the lock and reads "<name> is locked." and a floating *Locked* over the chest they tried (no float when that chest is not on the canvas). The GM is exempt. An unlinked chest is locked when its token **or** its actor says so: a script that unlocks one writes both.

**Sidebar:** players do not see pile actors in their Actors sidebar, or journals pinned to a scene
Note in their Journal sidebar (a readable is found by looking at it). Handouts stay.

**Only what is in view:** an eye, a pile or a chest is seen, and so used, only when it is in a player's view. For that the active GM's client, at every `ready`, turns sight off on every pile (prototype and placed tokens; not a dead linked NPC's prototype) and the *Global* tick off on every journal pin, on every scene. There is no opt-out: a pin ticked Global by hand loses it at the next GM login.

**Shops** (`shop.mjs`, with `pentaryn-stash` active): a player sees an Item Piles merchant's goods and prices with **Wish** in place of Buy and Sell, the party's buying power on top, and tabs that read *Goods* and *Services*. Nothing here asks how far away anybody is. The GM's window is unchanged. How the party buys → [`context/foundry/market.md`](../../../context/foundry/market.md).

**Unidentified items and the merchant Rarity column** read words, not raw `DND5E.*` keys (dnd5e 6).

The **ledger** is invisible at the table; it is a GM tool (API below). What it records, and what not:
- **Goods only** (0.6.0): what has a quantity. A deleted spell, feat, class or background is no row; such rows from before stay, and can be restored.
- **It is never trimmed:** no cap, no archive, no clean-up. Only `clear()` empties it.
- **A container's contents are rows of their own**, restored one by one, in any order: each keeps its old id where that is free, so they lie in their bag again.
- **Given with Item Piles' *Give to character*** and accepted by another user: no row, since the other has it. When one user is on both sides the row stays. Nor is a move of the party stash a row.
- **A test character** with `flags.pentaryn-dropbin.noLedger = true` on its actor leaves no rows, by drop or by delete, also as an unlinked token or a transformed form.
- **`restore` looks first** and refuses when the thing is still in its pile, still on the sheet, with another character, or was restored from this row before ("X is already with Y"). `restore(n, target, { force: true })` creates it anyway.

## Settings

| Key | Scope | Default | What it does |
|---|---|---|---|
| `log` | world, hidden | `[]` | The ledger: every entry, oldest first, each with the item's complete source. Never trimmed. |
| `counter` | world, hidden | `0` | The last ledger number handed out. `clear()` keeps it: numbers are never reused. |

Neither is in the settings menu. `assets/drop-bin/drop-log.json` mirrors the ledger for reading
outside Foundry; the world setting is the source of truth.

## API — game.pentaryn.dropbin

Canonical: `game.modules.get("pentaryn-dropbin").api`; `game.pentaryn.dropbin` is the same object,
published at `ready`. Ask it: `game.pentaryn.dropbin.describe()` (offline: `test/golden/describe.json`).

| Method | GM | Writes | Returns |
|---|---|---|---|
| `list(n = 20, { brief })` | — | — | last n entries, newest first (`list(0)` is `[]`); `brief: true` → `{n, iso, reason, itemName, itemType, quantity, fromActorName, sceneName, pileUuid}` (no item source — use it from the bridge) |
| `all()` / `get(n)` / `search(text)` | — | — | the whole ledger / one entry or null / entries whose item name contains text |
| `restore(n, target?, { force })` | yes | Item on the actor | the created Item, or the warn/error Notification it showed |
| `restoreResult(n, target?, { force })` | yes | Item on the actor | `{ ok: true, item, actor }` or `{ ok: false, reason: "not-gm" \| "no-entry" \| "no-actor" \| "not-created" }` or `{ ok: false, reason: "already-there", where: { actor, item } }`, no toasts |
| `export()` | yes | the mirror | `true`, or `false` for a player or a failed upload |
| `clear()` | yes | `log`, the mirror | `false` unless confirmed; **keeps the counter** |
| `inspect(ref, { sceneId })` | — | — | a token's (or an actor's tokens') corpse state: `dead, summoned, corpse, noLoot, pile, saved {sight, ownership}` |
| `noLoot(ref, { on })` | yes | item `noLoot` flag; the filters of a pile without that row (a chest, a pre-0.3.0 corpse) | `{ ok: true, uuid, noLoot, filterWritten }` or `{ ok: false, code: "NOT_GM" \| "BAD_ARGS" \| "NOT_FOUND" \| "AMBIGUOUS", reason }`; `ref` is an Item, its uuid (`Actor.<id>.Item.<id>`), or a world item's id or exact name; no `on` flips |
| `corpses.sync(actor)` / `corpses.toCorpse(tokenDoc)` / `corpses.fromCorpse(tokenDoc)` | yes | see Data written | legacy; without Item Piles, or given the wrong document, one console warning and nothing done. Only `sync` runs on the active GM alone, asks for dead, noLoot and a summon, and keeps two conversions of one token apart |
| `corpses.revive(tokenDoc)` | yes | Dead, hp, then as `sync` | legacy; does not check its argument; clears Dead and sets 1 HP without Item Piles too |
| `corpses.migrateLegacyEyes()` | yes | see Data written | legacy; the active GM, by itself at every `ready` |
| `corpses.isDead/paintEye/paintAllEyes` | — | — | legacy |
| `loot.install(app)` / `loot.refreshAll()` / `loot.recipientFor(app)` | — | — | legacy |
| `selftest()` | — | — | `{ ok, checks }`; one check is the world's natural-weapon filter path (A1), its `detail.fix` the one-line reset |

`target` is an Actor (a synthetic token actor too), a TokenDocument (its actor), an actor id or
exact name, or an Actor/Token UUID; with no target, the actor the item left — an unlinked token's
own actor while that token still exists, otherwise the base actor. A target given that
does not resolve is refused (`no-actor`, the "cannot find an actor" toast), never the original
actor. `inspect`'s `ref` is a token (uuid, id or exact name — never a substring) or an Actor. By name,
a token wins; several tokens of that name throw `AMBIGUOUS`, so pass the token uuid/id, a `sceneId`, or
the actor. An entry is
`{n, t, iso, reason: "drop" | "delete", userId, userName, fromActorId, fromActorName, fromActorUuid,
itemName, itemType, quantity, sceneId, sceneName, x, y, pileUuid, item}`.

## Data written

| Where | What | Who |
|---|---|---|
| world settings `log`, `counter` | the ledger | the active GM; everybody else hands him the entry through socketlib (another GM writes it himself only when that fails) |
| `Data/assets/drop-bin/drop-log.json` | the mirror, ~2 s after a burst; `export()` at once | the GM who wrote the row |
| token `flags.pentaryn-dropbin.corpse`, `.sight`, `.ownership` | our corpse, its sight and pre-death delta ownership | active GM |
| token `delta.ownership`, `sight.enabled`; Item Piles pile flags (`overrideItemFilters`: the world's rows + the `noLoot` row) | while a corpse | active GM |
| Item `flags.pentaryn-dropbin.noLoot` (true, or deleted) | the GM's *Never loot this* / *Lootable again* | the GM who clicked (any GM tab) |
| a restored Item's `flags.pentaryn-dropbin.restored` | the number of the ledger row it came from | the GM who restored it |
| `flags.item-piles.data.overrideItemFilters` of a chest, another pile or a pre-0.3.0 corpse | its own copy of the filters plus the `noLoot` row, once, when it first holds a marked item | the GM who marked the item; for one marked earlier and put there later, the active GM |
| linked NPC actor `flags.pentaryn-dropbin.corpse`, `.ownership`, `.dead`; `ownership.default` | a linked corpse: its pre-death map, players OBSERVER, whether its Dead is ours | active GM |
| linked NPC actor `flags.item-piles.data.enabled` (false), its Dead removed | when its last corpse token (or that scene) goes: the pile Item Piles wrote on the actor turned off, and Dead only if dropbin added it | active GM |
| actor/token `flags.item-piles.data.lockedSound`; pile `sight.enabled`; Note `global` | ready backfills | active GM |
| ActiveEffect Dead `dnd5edead0000000` (`flags.dnd5e.autoDowned`, `flags.core.overlay`) | a corpse's overlay, and a 0-HP unimportant NPC combatant dnd5e missed (deadmark). Removed on a heal by dnd5e, by dropbin under Auto-Apply Downed `none` | active GM |
| another writer's Dead: `flags.core.overlay` | a corpse's corner icon made the overlay | active GM |
| `system.attunement` on items Item Piles creates | the repair (`preCreateItem`, in memory before the create) | the creating client |

## Flags other modules read

- **Item `flags.pentaryn-dropbin.noLoot`**, boolean `true` only: `pentaryn-stash` never takes such an item (`pile-adapter.mjs`) and joins no stack that differs in it (`core/item.mjs`).
- **Actor `flags.pentaryn-dropbin.noLedger`**, boolean `true` only: read here and nowhere else. For test characters: `actor.setFlag("pentaryn-dropbin", "noLedger", true)`, or in the `Actor.create`.

The other way: the operation option `pentarynStash`, which pentaryn-stash and pentaryn-importer put on their deletes, is read here, and such a delete is not entered in the ledger. This module also reads `flags.item-piles.data` (Item Piles' own), `flags.dnd5e.summon` (dnd5e's summoning stamp, also written by pentaryn-creatures on its library copies) and `flags.dnd5e.autoDowned` (`api-manifest.mjs` `flags.reads`).

## Events

n/a — emits none of its own beyond the kit's `pentaryn-dropbin.ready` (api) and `pentaryn.ready`.
Listens to the load-time and post-ready hooks pinned in `test/golden/hooks.json` and
`test/golden/hooks-after-ready.json`, `pentaryn-stash.changed` among them (repaints the stash's buttons). The loot window's own `change` event (Item Piles' *Change* picker, which fires no hook) repaints the buttons too.

## Patches and adjustments

**Item Piles touch points** (all through `piles.mjs`, except the hook names):
- drop capture: Item Piles' `ITEM.DROP` hook, with `ITEM.PRE_TRANSFER` for the item's old id; delete capture asks `isValidItemPile` and `ACTOR_CLASS_TYPE`; `ITEM.GIVE` for an accepted gift
- attunement NaN repair (`itempiles.mjs`, `ATTUNEMENT_PACKS` / `repairAttunement`): `itempilesdnd5e` (Item Piles' dnd5e module), not Item Piles itself, writes NaN into `system.attunement`, and dnd5e stores "NaN"; the true value is looked up by the item's real name in the equipment packs. A homebrew item in none of them comes out with no attunement: the GM sets it by hand. Delete when itempilesdnd5e ships a fix. **Order:** pentaryn-attunement registers `preCreateItem` at load; this registers inside an async `ready` after the pack indexes load, so attunement's runs first.
- shops: `item-piles-openInterface` builds a player's merchant window without a buyer, and Item Piles 3.3.4 then draws no Buy and no Sell; a hero dropped on it is stopped, since that would bring both back; `item-piles-renderMerchantItem` and `renderMerchantApp` place the Wish buttons and the bar and reword the tabs; `item-piles-preGiveItem` takes a gift out of To sell. `selftest()` names a missing hook
- container locks: `item-piles-preRenderInterface`, `item-piles-preRenderActorSheet` (vetoes) and
  `item-piles-preRattleItemPile` (words only)
- corpse sheets: `item-piles-preRenderActorSheet` (veto for players)
- directory hiding: `renderActorDirectory`, `renderJournalDirectory`
- Loot all reads Item Piles' private Svelte state (`app.svelte.appShell.$$.ctx`) to follow *Change*
- Loot all finds the loot window's footer, its Close Lid / Leave buttons and the native Take All
  icon through `piles.mjs`'s frozen `SELECTORS` table; re-check it after an Item Piles update
- The stash's buttons hide Split, Take All, a row's Take and its quantity box by CSS under a class on
  the window (`styles/dropbin.css`); Svelte owns those nodes, so they are never removed
- corpse piles: `turnTokensIntoItemPiles` / `revertTokensFromItemPiles`, with `overrideItemFilters`
  built from `ITEM_FILTERS` (the world setting as Item Piles reads it); `item-piles-ready` settles what a
  reload cut short
- Never loot this: Item Piles' `item-piles-renderPileItem` hook `(element, item)` hides a marked item's row by a class and stamps the rows with their item (`data-pd-item-uuid`; the GM's, with the stash everybody's); a core `ContextMenu` on the loot window's `SELECTORS.itemRow` rows (`loot.mjs`); `item-piles-preDeleteItemPile` (veto) keeps a pile that still holds a marked item; dnd5e's `getHeaderControlsItemSheet5e` for the sheet control
- `i18n-shim.mjs`: `DND5E.ItemRarity*` / `DND5E.Unknown` added at `i18nInit` when missing

Rows in `foundry/adjustments.yml`: every row whose `modules` include `pentaryn-dropbin`.

## Two sessions / who writes

- **Ledger:** a drop onto the canvas (Item Piles' hook, which fires on every client) is recorded
  by the active GM user only, on the pile token's scene, with that GM as the entry's user (the hook
  does not say who dropped; `fromActorName` does) — DB-AC-1. The pile is whatever Item Piles names:
  an existing pile's uuid, or, onto empty ground, the new pile's `{tokenUuid, actorUuid}` (the token's
  scene and uuid are recorded). One drop is one row: Item Piles takes the item off the sheet first,
  which the delete capture records, and the drop row then takes that delete row's place and number
  (same actor and item `_id`, within 2 s) — DB-AC-1 live. Part of a stack is an update, not a delete,
  so it was only ever the drop row. A drop onto an *existing* pile is one row too: Item Piles gives
  the moved item a new `_id` on the pile, so the ledger listens to its `item-piles-preTransferItems`
  and keeps, per transfer, the items it took off the character (each kept 2 s). The drop's item is
  matched within that actor's own transfers — by `_id`, else name, type and quantity — and the match
  is used once; the tail `delete` row may match either that id or the drop item's own. A hand delete
  is never in a transfer, so it keeps its own row. A delete off a sheet is captured by
  the deleting client and written by the active GM alone (two writers of the whole log lose a row): players
  relay it through socketlib (`executeAsGM`), another GM hands it to him by user id (`executeAsUser`) and
  writes it himself only when that fails. A relay that reaches a GM tab still loading (before `ready`) is held and recorded at
  `ready`, in arrival order; the player's relay resolves with its number then — DB-AC-2. Appends on one client are serialised and coalesced (one counter + log write per burst). A malformed relayed entry (bad reason, itemName, t, quantity or item) is one
  console warning and resolves null, and one entry that fails to append rejects only its own relay; the
  rest of its burst is still written — dropbin-R10. A relayed entry whose `userId` is not an
  existing GM, or a player who owns the actor it left (when that actor still exists), is refused
  the same way — DB-AC-3 (socketlib names no sender, so this is a plausibility check).
  Two tabs of one GM account both record a drop and both receive a relay; they compute the same
  row, and the tail dedupe (same item name and source `_id`, actor, quantity and pile within 2 s) catches the
  sequential case; a second, distinct same-named item lost within 2 s is its own entry (dropbin-EC-2).
  A connection lost during a write: socket.io forgets the reply, so the queue would wait for ever. The page
  loads itself again when it is back (`reloadWhenCut` in `ledger.mjs`; pentaryn-stash has the same rule, and
  both at once are one reload). A GM's page that goes, for whatever reason, keeps the rows not answered yet in
  the browser tab's `sessionStorage` (`pentaryn-dropbin.unwritten.<world id>`); the next page writes those the
  log does not hold, or warns in the console with their names when they could not be kept.
- **Corpses:** conversion, revival and the legacy migration run where `activeGM.isSelf` — every
  tab of the active GM account (see the wave-2 report, W2-D1). (0.4.3's Web Locks tab election is
  gone in 0.4.4: a tab waiting in line never wrote Dead, a tab that died held the lock, a handover
  lost a conversion.)
- **Dead marks (deadmark):** the active GM user only, from document hooks (no canvas, no
  `game.combat`), so the headless GM does it. The active GM is the one with the highest role, so while
  Joe (Gamemaster) is connected it runs on his tab, not the headless Claude's. Its own hp writes on a
  combat it views are left to dnd5e (0.4.2). A race with dnd5e's write on another client is not quiet:
  whichever create loses, core shows a red `ui.notifications.error` ("The _id [dnd5edead0000000] already
  exists…") and a `console.error` on the losing client before the promise rejects; the catch only stops
  a warning or an unhandled rejection. The 1 s wait and the re-read before the create make that rare,
  not impossible (a remote writer more than about 1 s late). The corpse sync's own Dead
  (`deadAsOverlay`) no longer races either (0.4.3): for an unimportant 0-HP NPC in any combat with
  Auto-Apply Downed on, where dnd5e or deadmark is about to write it, the sync waits up to 2 s of
  wall clock (0.4.4: a deadline, not a poll count, so a throttled background tab does not wait 20 s)
  for theirs (already the overlay) and adds its own only if none came; elsewhere it adds it at once.
  **Two tabs of one GM account** (0.4.4): both run deadmark and the corpse sync, so before its own
  create each tab waits its own random 0–600 ms (`deadJitter`) and re-reads the actor; the later one
  finds the first one's Dead and skips (or promotes it). Residual: two tabs whose draws land within one
  round trip of each other can still both create — one red toast, one Dead. **Don't keep two tabs open
  as the same GM account on a fight:** the GPU play-test (2026-12-13) showed dnd5e itself then adds Dead
  and Bloodied from both tabs on every kill (`onUpdateHP` runs on every tab of the user whose write it
  was), so a red "already exists" toast on each kill. That write is dnd5e's; dropbin cannot stop it.
  After the wait and the draw both re-check that the creature is still dead (0.4.5): one healed or
  revived meanwhile gets no Dead, and the corpse sync reverts it.
  No active GM connected, no mark.
- **Ready backfills** (lock sounds, in-view rule): the active GM user — every tab on that account
  (W2-D1); the writes are idempotent.
- **Locks, directory filters, the eye and its fade, Loot all:** each client, for itself.
- **The stash's buttons:** each client greys its own; the move runs once on the active GM, in
  pentaryn-stash. A window sends one request at a time.
- **Never loot this:** the GM who clicks writes the item flag (and, on a pile without that filter row, the
  pile's filters) from their own tab; an open loot window hides the row by a class on each client, a new one by Item Piles' filter.
  A marked item that arrives in a pile without that row: the active GM, the headless one included.

## Extending

1. A pure rule → the core file of its subject (`pile-`, `dead-`, `filter-`, `corpse-`, `ledger-` or `loot-core.mjs`), then its import and export by name in `dropbin-core.mjs`, which is only the barrel; a table in `test/core.test.mjs` or a new test file.
2. Another Item Piles patch → `itempiles.mjs` (or a new feature file in the entry's list), every
   `game.itempiles` touch through `piles.mjs`, and its own `adjustments.yml` row.
3. An API method → a row in `api-manifest.mjs` + an impl in `api.mjs` over `ctx.exposed`, then
   `GOLDEN_UPDATE=1 node --test test/api.test.mjs` and review the golden diff.

## Pitfalls

- `lib/` and `test/kit/` are vendored copies: edit `foundry/lib/`, then `vendor.py sync`.
- `module.json` is read at Foundry startup: any change to it needs a restart, not a reload.
- Never run `GOLDEN_UPDATE=1 node test/run.mjs` mid-refactor — a refactor must not move a golden.
- The entry installs features synchronously in a fixed order; moving one reorders listeners
  against other modules (`golden/hooks.json`).
- `restore()` returns a Notification on refusal; scripts want `restoreResult()`.
- `restore` can miss a thing that is still there: unlinked tokens' own actors are not searched, and an item that got a new id on the way (the stash's buttons, a sheet drag) is found only by its `restored` mark or when it was made within 10 s of the loss (`HANDED_MS`, the same rule as in `pentaryn-stash/notices.mjs`). Look at the sheets first.
- `restore` can refuse wrongly: two alike items lost and restored within 10 s of each other, or two rows for parts of one stack. `{ force: true }` gets past it.
- A ledger row is still lost when the GM's tab is closed or crashes in the middle of its write (`sessionStorage` goes with the tab), or when a player's or another GM's message reaches nobody because the active GM's connection has just dropped and the server has not noticed yet.
- After an accepted gift of part of a stack, the giver's own delete of the rest within 2 s leaves no ledger row.
- A corpse made before 0.6.0 keeps a Dead without `autoDowned`: healed while no GM page is open, it stays dead until the GM revives it.
- `list()`/`all()` carry every item's full source: use `list(n, { brief: true })` from the bridge.
- The corpse eye is the module's own asset, `assets/icon-eye.webp` (loaded as
  `modules/pentaryn-dropbin/assets/icon-eye.webp`): never point it at a world's `assets/` folder,
  the module runs in any dnd5e world (dropbin-EXT-8).
- A pile's `overrideItemFilters` REPLACES Item Piles' world list (that is how the per-pile override works), so the world's rows are copied in. Every corpse, and any pile or container that ever held a marked item, therefore keeps its own copy from then on: a later change of the world setting does not reach it, and unmarking does not remove it.
- The item `noLoot` flag must be boolean `true`: Item Piles' filter compares `=== true` after reading
  `"true"` from its row. Unmarking deletes the key rather than writing `false`.
- Never tick Important on an NPC with a dropbin older than 0.4.0: it corpsed any 0-HP NPC.
- deadmark reads dnd5e's `autoApplyDowned` through `settings.mjs` (`dnd5e.settings` first): an
  unreadable value counts as `none` and nothing is marked.
- `selftest().ok` is false while the world's natural-weapon filter path is stale (A1); the check's
  `detail.fix` is the line to run in the GM console. The module never writes that setting.

- The stash's buttons ask `canLoot` at every repaint (at most one per 50 ms) and again at the press:
  never keep its answer. `stash-adapter.mjs` is the only file that may touch the stash.
- Item Piles greys a row whose *share* the character has had; the stash knows no shares, so
  `styles/dropbin.css` undoes that grey for a row whose item is still there.

## Files

| File | Role |
|---|---|
| `dropbin.mjs` | entry (esmodules[0]): wiring, load order, publish |
| `dropbin-core.mjs` | pure barrel: constants, and every pure rule below by name |
| `pile-core.mjs`, `dead-core.mjs`, `filter-core.mjs`, `corpse-core.mjs` | pure rules: pile flags, locks, backfill planners; who is dead and the Dead mark; the item filters; a corpse's flags, fade and eye |
| `ledger-core.mjs`, `loot-core.mjs` | pure ledger rules; pure loot button / eye rules (`MODULE` lives here) |
| `settings.mjs` | SETTINGS store rows, readLog, the serialised appendLedger |
| `piles.mjs`, `socketlib-adapter.mjs`, `stash-adapter.mjs` | adapters: Item Piles, socketlib, the party stash's API |
| `stash-ui.mjs`, `styles/dropbin.css` | the party stash's three buttons: footer, item menu, what they hide |
| `shop.mjs` | feature: a player's shop, Wish instead of Buy |
| `corpse-actor-adapter.mjs`, `dead-overlay.mjs`, `corpse-eye-overlay.mjs` | `corpses.mjs`' helpers: a corpse's actor (ownership, the sheet veto); the one writer of dropbin's Dead (also deadmark's), old corpses' clean-up; the drawn eye |
| `ledger.mjs`, `itempiles.mjs`, `corpses.mjs`, `deadmark.mjs`, `fade.mjs`, `loot.mjs`, `noloot.mjs`, `i18n-shim.mjs` | features (`loot.mjs`: the loot window: Loot all, its rows and their one menu, the refused drag; `noloot.mjs`: the *Never loot this* flag, the GM's menu entry and sheet control, the pile's filter row, the pile it keeps; `fade.mjs`: a body's skull and eye under a living token; `deadmark.mjs`: dnd5e's Dead on a combatant dnd5e missed) |
| `api-manifest.mjs`, `api.mjs` | API rows; implementations, inspect, selftest |
| `assets/icon-eye.webp` | the corpse eye badge's texture, shipped with the module |
| `lang/en.json`, `lib/` | strings; vendored kit |
| `test/` | node:test suites, goldens, fixtures, vendored test kit, the legacy suite |

## Tests

```
node test/run.mjs                                  # from the module folder
./.venv/bin/python scripts/foundry/blueprint/vendor.py check dropbin
./.venv/bin/python scripts/foundry/blueprint/conformance.py --module dropbin
```

## Sync

`.mjs` and `lang/` changes need a reload; `module.json` needs a restart. Check what is live with
`game.pentaryn.dropbin.describe().version` and `game.pentaryn.dropbin.selftest()`.
