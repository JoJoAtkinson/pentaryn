# Pentaryn Stash (`pentaryn-stash`)

**Read this when:** a shared item does not show, shows to the wrong player or will not move, loot was shared out oddly, a D&D Beyond sync brought something back, or you are changing or calling `pentaryn-stash`. **Not this file:** using it at the table, settings, what to do when something looks wrong → [`context/foundry/stash.md`](../../../context/foundry/stash.md) · corpses, locks, the loot window's footer and the ledger → [`pentaryn-dropbin`](../pentaryn-dropbin/README.md) · D&D Beyond corrections → `context/foundry/importer.md` · why it is built this way → `context/plans/party-stash-2026-12.md` · how every addon is built → `context/foundry/addon-blueprint.md`

## What the player sees

The stash is a view, not a container: a shared item stays on whoever carries it, with its weight. The window gathers every shared item the player's character knows of, in six fixed groups, says who has each one, and lets anyone in reach take it over.

- **Reach** is connected line of sight between pinned tokens: whoever you see, whoever they see, and so on. Walls and closed doors break it; distance, darkness and which map you are looking at do not. Out of reach is grey, readable and not claimable, with the reason. A one-way wall connects two people when either sees the other.
- **You know about an item** only if you were in reach when it was shared or looted, or somebody told you since. What you do not know is not in your window, and a refused request does not hint at it.
- **Met** is once in reach of each other (a chain counts), or both knowing one shared item. It only decides whose face shows; what one knows, may claim or is told does not depend on it.
- **Share the load** splits coins evenly, gives heavy things to whoever has the most room, and lets light things lean toward whoever already carries their kind. Nobody goes over their limit; what fits nobody stays and is named.
- **New** shows for nine real days after the party got a thing, by the clock.
- **In a fight** a player's claim is refused, and *Share the load* when the looter or anybody it would go to is in the fight; the GM may move anything.
- **One whispered chat line** after a claim or a loot, to the players whose characters know the things and to the GMs; it says who is now over their limit. *Keep it* tells only the GMs.
- **Unpinning** somebody with shared things on them whispers the GMs what leaves the stash with them.

**Opening it:** the sack button on the token toolbar, the sack button in a character sheet's header (as that character), or Alt+S. A player sees it as their pinned character; a GM from the toolbar or the key sees all that the party that is playing shares, and from a sheet that character's stash.

**The party a GM sees** (`gmParty` in `core/met.mjs`) is worked out at every look, first rule that gives anybody: those logged in and whom they have met (two groups at once: the one with a token on the viewed scene); nobody logged in: those with a token on the viewed scene and whom they have met; else everybody. Faces, rows, search, party bar and History are about them only; who is away is grey, with their load. *Show everyone* in the window's three dots lifts it until the window closes (not in a window opened from a sheet). While a row is dragged nothing is redrawn, and while a question is open the party stays. It is display only: no write asks it.

**The window:** the load strip (green, orange from 80 %, red over the limit, with "Marwen is 12 lb over"; the reader first, then those in reach, the party's bar, then the others they have met, as small grey faces without a load; somebody never met is not there), the "don't know about N of these · Tell them" line, the Stash and History tabs, one search box (name, code, carrier, group, what is in a bag), the By kind / By carrier switch (remembered per user), then the rows. A row: icon, name, quantity, weight, carrier, New pill, crossed-out eye, *I'll carry it* (asks how many for a stack; a second press brings the open question back instead of asking twice), and why it cannot be pressed. A bag opens in place. A click reads about the item in a small card, never the owner's sheet. Right-click: *Move to…*, and *Make private* for the carrier. The Party Purse row has *Put in* and *Take out*. The GM drags a row onto a portrait in the strip, or onto a carrier's header, to move it.

**On the character sheet** (owners, `character` actors): *Share with party* / *Make private* in an item's right-click menu, and a small icon on each inventory row and on each bag's picture above the rows (faint: private; lit: shared; a press changes it).

**Nothing moves when reach changes:** the order is fixed (the strip's is made when the window opens), and every row and every line under the strip has a fixed height.

## Settings

| Key | Scope | Default | What it does |
|---|---|---|---|
| `lightWeight` | world | `2` | Share the load: at or under this many pounds a thing is light. Read live. |
| `newDays` | world | `9` | Real days the New pill shows; 0 turns it off. Read live. |
| `history` | world, hidden | `[]` | The last 200 events (`core/history.mjs`), written by the active GM only. |

Key: **Alt+S** opens the stash (`open`, rebindable).

## API — game.pentaryn.stash

Canonical: `game.modules.get("pentaryn-stash").api`. The full contract, row by row, is `api-manifest.mjs`; live: `game.pentaryn.stash.describe()`; offline: `test/golden/describe.json`.

| Method | Does |
|---|---|
| `view({ actor, everyone })` | everything the window shows, in its order; for a GM without `actor` of the party that is playing, or `everyone` |
| `reach({ actor })` | who is connected, and why the rest are not |
| `canLoot({ pile, actor })` | the three loot buttons, each with why it is grey |
| `history({ actor, limit, everyone })` | the History tab for one reader |
| `item(ref)` | one item's stash state, cheap enough for a sheet row |
| `inspect(ref, { as })` | one actor's shared items and markers |
| `markers.plan(ref, { ddbCharacter })` | which copies a D&D Beyond sync put back, which markers to drop |
| `open({ actor, tab, toggle })` | the window; Alt+S passes `toggle` |
| `share` `unshare` `tell` `claim` `loot` `setGroup` `purse.put` `purse.take` | the writes, relayed to the active GM |
| `resume({ dryRun })` | GM: finish or undo what a reload cut off |
| `selftest()` | live checks |

Every write returns `{ ok: true, … }` or `{ ok: false, code, reason, data }` and never throws; `reason` is the sentence to show. Every write takes `dryRun`: the answer the move would give, with `dryRun: true`, and nothing written. `requestId` and `at` are filled in on the asking client; the same `requestId` gives the same answer and moves nothing twice. In `inspect`, `markers` is only there for an owner of the actor, and `shared` leaves out what the `as` user's characters do not know.

## Data written

| Where | What |
|---|---|
| Item `flags.pentaryn-stash.shared` | `true` while shared; absent or false: private |
| Item `flags.pentaryn-stash.since` | ms; looted or first shared, whichever is earlier. Never reset, kept when made private |
| Item `flags.pentaryn-stash.knownBy` | `{ "<root actor id>": true }`; removed when made private. The carrier always knows |
| Item `flags.pentaryn-stash.group` | the group *Move to…* chose; wins over the guess |
| Item `flags.pentaryn-stash.purse` | `true` on a Party Purse |
| Item and Actor `flags.pentaryn-stash.stamp` | the request id of the last move that wrote this quantity or these coins |
| Actor `flags.pentaryn-stash.markers` | D&D Beyond items that left this character, by D&D Beyond id: how many are `away`, and `part` when the rest of the stack stayed. Dropped when all of it is back |
| Actor `flags.pentaryn-stash.met` | `{ "<root actor id>": true }`, who this character has met; on both of the two. Never taken off |
| User `flags.pentaryn-stash.intents` | on GM users only: moves in progress and done in the last ten minutes (`core/settle.mjs`: an `Intent` with its flag rows, History lines, chat line and answer; names as players see them) |
| User `flags.pentaryn-stash.layout` | `{ by: "kind"\|"carrier" }`, the window's switch |
| Item `flags.ddbimporter.ignoreItemImport` | `true` from the moment an item is shared or given: a sync leaves it alone. Never taken off |
| Pile actor `flags.item-piles.sharing` | Item Piles' own share records, in its shape, when the pile shares items or coins |
| ChatMessage | the whispered lines; the id comes from the request, so none is posted twice |

Things inside a shared bag carry no flag of their own; the bag's counts for them. Put into one on a D&D Beyond character's sheet, they are frozen half a second later. Every create, update and delete of a move, the emptied pile's token included, carries the operation option `pentarynStash: "<request id>"`.

## Flags other modules read

| Reader | What | Shape |
|---|---|---|
| `pentaryn-importer` | Actor `flags.pentaryn-stash.markers`, through `markers.plan`; it deletes the keys that call names | `{ "<ddbId>": { id, definitionId, name, type, item, at, away, part? } }`, `ddbId` = `String(item.flags.ddbimporter.id)` |
| `pentaryn-dropbin` | the operation option `pentarynStash` on `deleteItem`: a move, not a loss, so not in the ledger | the request id, or `true` |

The marker rows both sides test against: `test/fixtures/markers.json`.

## Events

| Hook | Args | When |
|---|---|---|
| `pentaryn-stash.changed` | `({ kinds })`, any of `items` `load` `reach` `party` `combat` `history` | on every client, 80 ms after the first change of a burst that concerns the party (`partyFilter`: a pinned character's token, sheet or item, a wall on a map one of them stands on); re-read `view()` |
| `pentaryn-stash.ready` | `(api)` | the API is published |

Listens to the item, token, wall, user, combat, actor and setting hooks in `watch.mjs`; on the active GM to `userConnected` (a GM's tab that goes may leave a move open), `updateUser`/`deleteUser` (unpinned) and `deleteItem`/`updateItem` (used up or gone; put into a shared bag, with `createItem`) in `moves.mjs` and `notices.mjs`; `getSceneControlButtons` `canvasReady` and its own `changed` (`window.mjs`; `met.mjs`, on the active GM); `renderBaseActorSheet` and `dnd5e.getItemContextOptions` (`sheet.mjs`). Order pinned in `test/golden/hooks.json`.

## Patches and adjustments

Patches nothing. In `foundry/adjustments.yml`: `ddb-importer-stash-freeze` covers the freeze flag, the ids it reads and the inventory a finished sync hands over; `itempiles-stash-own-transfer` the pile reads, the share records and deleting an emptied pile; `dnd5e-stash-sheet-rows` the button on dnd5e's inventory rows and its item menu hook.

## Two sessions / who writes

Only the active GM writes. A query reaches every tab of that user, so nothing relies on one tab remembering: a move is an `Intent`, stored before its first write; `decideIntent` reads off the world what is still missing; new ids come from the request id; numbers are absolute and stamped.

That makes ONE move safe to repeat. It does not make two different moves safe to write at once: an absolute number sent late by a slow tab undoes what the next move wrote, and a stamp remembers only the last move. So every relayed write (the flag-only ones too: their answer and their History line need it) goes through these steps, all in `desk-adapter.mjs`:

1. One queue per tab. `resume` is the first thing in it; requests follow in the order they came, which is the same in every tab.
2. Look for the request in `flags.pentaryn-stash.intents` of every GM user. Done: answer its `result`. Open: another tab has it, wait until it is done.
3. Any other open record: wait for that too. One still open after 4 s has lost its tab: write your own `game.socket.id` into its `tab` and finish it with `decideIntent(intent, seen)`, which undoes a move of which nothing arrived. `resume` waits in the same way before it touches anything: the other tab may be in the middle of it.
4. Read the party, `check…`, `planMove`; a dry run stops here. Store the record with `tab: game.socket.id`, wait 250 ms, read it back: only the tab still named in it writes, the other goes to step 2.
   A stake can come in over that of another tab that was quicker and has begun to write: when anything of the record has arrived it is finished as it stands, never planned again (Share the load would split what is still in the pile a second time).
   Two different requests staked at the same moment in two tabs: the older record goes on, unless the other is being written already; the one that waits is withdrawn and starts again. Then the plan is made once more from the world as it is now, and refused or stored again when it changed.
5. `decideIntent(intent, seen, { start: true })`, write its creates, raises and "in" coins; ask again (without `start`), write the rest: markers, reduces, deletes, "out" coins. `foundry.documents.modifyBatch` sends each half as one round trip, and tries all of it before it writes any of it.
6. The server refuses a create whose id exists and a delete whose item is gone, the whole batch with it. That is not a failure: ask `decideIntent` again. When a write changed nothing at all, another module vetoes it: that receiver is passed over and its part stays with the giver, so an open record cannot block the desk. The second half runs with `noHook`: once the copy has arrived nobody may keep the original. A write that took longer than a stake stands means the page was held up (a scene drawing): it hears what has come in first, and stops if another tab has the record now.
7. History, then `state: "done"` with the `result`, all within the 10 s the asking client waits. Drop done records after ten minutes.

`create` rows are written with `copyData` (`purseData` when `source` is null) and `keepId`, `raise` rows and `reduce` rows with something left with `stackData`, coins with `coinData`. The property tests run two tabs over 5,000 random piles, cut off anywhere, and a third party meddling between the writes of 3,000 more.

`changed` is local to each client and writes nothing. The two notices (`notices.mjs`) run on the active GM; their ids are made from what happened, so a second tab adds nothing.

`met.mjs` writes without the desk: single keys that are only ever set to `true`, so writes that cross merge and a repeat changes nothing. It looks on `changed` (`reach`, `party`) and once at ready, reads a wall only where two who have not met stand on one map, keeps the pairs it saw, and writes them up to 300 ms later (another moment in each tab) without those on record by then.

## Extending

1. A rule → its file in `core/` with a fixture row; export it from `stash-core.mjs`.
2. A refusal → `REFUSALS` in `core/refusals.mjs` and its sentence in `lang/en.json`.
3. A move → a `plan(request, { sender, now })` in `moves.mjs`: read `partyCut()`, run its check, return `{ answer }` when there is nothing to write, else `{ record }` with `events`, `chat` and `answer`. No `await` in it: it runs again when the stake stands. Add it to `makeMoves`, to `MOVES` in `test/desk.test.mjs`, and a manifest row.
   - Give `planMove` the giving member's `id` in `from` (none for a pile): they go on knowing what they gave away.
   - A flag on an item that stays goes in as a flag row, never as an update of its own.
4. The window draws `view()` through `core/panel.mjs` (`listModel`, `loadModel`, `historyModel`) and only calls API writes. A new state goes into `core/panel.mjs` with a row in `test/panel.test.mjs`; its words into `lang/en.json`. It takes the api, the log, the questions and the card through `configureStashApp()`: a ui file imports no other ui file. The tests run the real templates against `test/fixtures/party.mjs` (`test/fixtures/window.mjs`).
5. History lines: `by: null` reads as "The GM" (a `taken` one as "The GM moved …"); `used` is a consumable's last one or a stack at 0, any other way off the sheet is `gone`; `fund` is put in when `from` is set, taken out when `to` is; `from` is a root actor id or a pile's own name.
6. A row → `api-manifest.mjs` + `api.mjs`, then `GOLDEN_UPDATE=1 node --test test/api.test.mjs` and read the diff.

## Pitfalls

- An unidentified item's real name is in its source data. Show only what `itemOf`/`cutOf` return, and never log an item document.
- `itemOf(…, { sig: true })` needs source data (`toObject()`); without a signature nothing merges.
- Taking a thing out of a shared bag on the sheet makes it private: it had no flag of its own.
- The search box stays through a change because a change re-renders the `load` and `list` parts only. Do not add `tools` to `refresh()`. A refresh that reads as it is drawn redraws nothing: a replaced button loses the press in progress.
- Templates get finished sentences from `stash-app.mjs`: keys built or read in a `.hbs` are invisible to the i18n gate. The only `{{{ }}}` is the card's cleaned, enriched description.
- Never pass `inventory` to `markers.plan` outside the sync's own hook: it would drop markers still needed.
- `core/sight.mjs` is a copy of pentaryn-prompts' ray test. Fix both.
- The active GM is usually the headless bot, on another scene or none: no `canvas`, no `token.object`, and never `token.actor` for a party member's token (it builds a synthetic actor); positions come from the token's source.
- Item Piles reads take the pile's own actor (`Scene.…Token.…Actor.…`), not the world actor behind it.
- A request on the GM is whatever the sender typed into their console: take a character, pile or item only as a string and look it up here. An object that says it is a Token brings its own items, place and uuid.
- A request id becomes a flag key and the seed of new item ids. `isRequestId` refuses names every object has, and the desk refuses an id nobody has a record of but whose copy or stamp is there already.
- Only the pin of a player who owns the character counts (`partyCut`): Foundry lets a player write their own User flags, the pin among them.
- What comes off a pile is known to those in reach now; an old `knownBy` on it (somebody dropped a shared thing) is not used. A row dragged onto a sheet is refused by `pentaryn-dropbin`; Item Piles' own drag onto a token copies the flags as they are.
- Joining two stacks keeps one of them: what only the other had is lost. Whatever makes a thing special goes into `signature` in `core/item.mjs` (effects, a find's code, light, an attunement bond).
- `modifyBatch` does not throw when the server refuses, it shows a toast: look at the world again, never at the return value.
- A page still loading when a pile is made holds that pile without its things until it is reloaded: core replays what it missed in one go, and an item whose token has not landed is dropped. `notSeen` in `moves.mjs` says so (`data.unseen`) instead of "already took that". It cannot be mended here.
- A redraw gets the context its `refresh()` has just built, and only that redraw: `buildContext()` voids it.
- The three loot buttons take a pile the GM hides (`token.hidden`) for no pile at all, for a player.
- `module.json` is read at Foundry startup: any change to it needs a restart, not a reload.

## Files

| File | Role |
|---|---|
| `stash.mjs` | entry: wiring, load order |
| `stash-core.mjs` | constants, HOOKS, the barrel of `core/` |
| `core/sight.mjs`, `core/reach.mjs` | line of sight over plain walls; who is in reach |
| `core/met.mjs`, `met.mjs` | who has met whom, whose stash a GM sees: the rules; the feature that records who has met |
| `core/item.mjs`, `core/groups.mjs` | an item as plain data, bags; the six groups, kinds |
| `core/known.mjs`, `core/history.mjs`, `core/view.mjs` | who knows, New, load; the event list; the window's rows and search |
| `core/claim.mjs`, `core/refusals.mjs` | may this go ahead; every no and its lang key |
| `core/split.mjs`, `core/ids.mjs`, `core/move.mjs` | Share the load; ids and seeded draws; exactly-once moves |
| `core/markers.mjs`, `core/pile.mjs` | D&D Beyond markers; range, emptiness and share records of a pile |
| `core/settle.mjs` | the whole record of a request, and what of it is still to be written |
| `api-manifest.mjs`, `api.mjs` | the contract; the routing |
| `settings.mjs`, `watch.mjs` | settings, key and the History store; the `changed` event |
| `moves.mjs`, `notices.mjs` | every write, as plans; unpinned, used up or gone, put into a shared bag |
| `desk-adapter.mjs`, `write-adapter.mjs` | one request at a time, once; what a move writes and reads back |
| `party-adapter.mjs`, `pile-adapter.mjs`, `text-adapter.mjs` | documents → plain data; Item Piles; codes and answers → sentences and chat lines |
| `core/panel.mjs` | what the window draws from a view |
| `window.mjs`, `sheet.mjs` | features: open, toolbar, refresh; sheet button, row icon, item menu |
| `stash-app.mjs`, `card-app.mjs`, `ask-dialog.mjs` | the window; the description card; the four questions |
| `templates/`, `styles/stash.css` | the window's parts and the card; theme-neutral styles |
| `card-adapter.mjs` | the card's description |
| `lib/`, `test/` | vendored kit; suites, goldens, fixtures |

## Tests

```
make foundry-stash-check              # every gate; or, from the module folder:
FOUNDRY_APP_ROOT=/home/joe/foundry/app/current/resources/app node test/run.mjs
./.venv/bin/python scripts/foundry/blueprint/conformance.py --module stash
```

`test/fixtures/table.mjs` is a small server with tabs that each have their own copy of the world, and a virtual clock: `desk.test.mjs` cuts every move off after each single write, runs two tabs with every latency, one of them held up in the middle, and counts every unit and coin at the end; `flow.test.mjs` opens each player's real window in its own tab and follows every flow from the press to the other players' screens. `test/fixtures/carried.mjs` is what the party really carried on 2026-12-21, names and types only.

## Sync

`make foundry-stash-sync`. First install: restart Foundry (module.json is read at startup), enable "Pentaryn Stash", reload. After that `.mjs`, `.css` and `lang/` need a reload only. Check: `game.pentaryn.stash.describe().version`, then `selftest()`.
