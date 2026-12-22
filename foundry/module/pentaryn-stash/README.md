# Pentaryn Stash (`pentaryn-stash`)

**Read this when:** a shared item does not show, shows to the wrong player or will not move, loot was shared out oddly, a D&D Beyond sync brought something back, or you are changing or calling `pentaryn-stash`. **Not this file:** corpses, locks, the loot window's footer and the ledger → [`pentaryn-dropbin`](../pentaryn-dropbin/README.md) · D&D Beyond corrections → `context/foundry/importer.md` · why it is built this way → `context/plans/party-stash-2026-12.md` · how every addon is built → `context/foundry/addon-blueprint.md`

**State: slice S2.** The rules, the contract, the party reading and every write on the GM are here. The window (S3) is not: `open()` answers `NOT_BUILT`.

## What the player sees

The stash is a view, not a container: a shared item stays on whoever carries it, with its weight. The window gathers every shared item the player's character knows of, in six fixed groups, says who has each one, and lets anyone in reach take it over.

- **Reach** is connected line of sight between pinned tokens: whoever you see, whoever they see, and so on. Walls and closed doors break it; distance, darkness and which map you are looking at do not. Out of reach is grey, readable and not claimable, with the reason. A one-way wall connects two people when either sees the other.
- **You know about an item** only if you were in reach when it was shared or looted, or somebody told you since. What you do not know is not in your window, and a refused request does not hint at it.
- **Share the load** splits coins evenly, gives heavy things to whoever has the most room, and lets light things lean toward whoever already carries their kind. Nobody goes over their limit; what fits nobody stays and is named.
- **New** shows for nine real days after the party got a thing, by the clock.
- **In a fight** a player's claim is refused; the GM may move anything.
- **One whispered chat line** after a claim or a loot, to the players whose characters know the things and to the GMs; it says who is now over their limit. *Keep it* tells only the GMs.
- **Unpinning** somebody with shared things on them whispers the GMs what leaves the stash with them.

## Settings

| Key | Scope | Default | What it does |
|---|---|---|---|
| `lightWeight` | world | `2` | Share the load: at or under this many pounds a thing is light. Read live. |
| `newDays` | world | `9` | Real days the New pill shows; 0 turns it off. Read live. |
| `history` | world, hidden | `[]` | The last 200 events (`core/history.mjs`), written by the active GM only. |

Key: **Alt+S** opens the stash (`open`, rebindable).

## API — game.pentaryn.stash

Canonical: `game.modules.get("pentaryn-stash").api`. The full contract, row by row, is `api-manifest.mjs`; live: `game.pentaryn.stash.describe()`; offline: `test/golden/describe.json`.

| Method | Does | Built |
|---|---|---|
| `view({ actor })` | everything the window shows, in its order | yes |
| `reach({ actor })` | who is connected, and why the rest are not | yes |
| `canLoot({ pile, actor })` | the three loot buttons, each with why it is grey | yes |
| `history({ actor, limit })` | the History tab for one reader | yes |
| `item(ref)` | one item's stash state, cheap enough for a sheet row | yes |
| `inspect(ref, { as })` | one actor's shared items and markers | yes |
| `markers.plan(ref, { ddbCharacter })` | which copies a D&D Beyond sync put back, which markers to drop | yes |
| `open({ actor, tab, toggle })` | the window | with S3 |
| `share` `unshare` `tell` `claim` `loot` `setGroup` `purse.put` `purse.take` | the writes, relayed to the active GM | yes |
| `resume({ dryRun })` | GM: finish or undo what a reload cut off | yes |
| `selftest()` | live checks | yes |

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
| Actor `flags.pentaryn-stash.markers` | D&D Beyond items that left this character, by D&D Beyond id |
| User `flags.pentaryn-stash.intents` | on GM users only: moves in progress and done in the last ten minutes (`core/settle.mjs`: an `Intent` with its flag rows, History lines, chat line and answer; names as players see them) |
| User `flags.pentaryn-stash.layout` | `{ by: "kind"\|"carrier" }`, the window's switch |
| Item `flags.ddbimporter.ignoreItemImport` | `true` from the moment an item is shared or given: a sync leaves it alone. Never taken off |
| Pile actor `flags.item-piles.sharing` | Item Piles' own share records, in its shape, when the pile shares items or coins |
| ChatMessage | the whispered lines; the id comes from the request, so none is posted twice |

Things inside a shared bag carry no flag of their own; the bag's counts for them. Put into one on a D&D Beyond character's sheet, they are frozen half a second later. Every create, update and delete of a move, the emptied pile's token included, carries the operation option `pentarynStash: "<request id>"`.

## Flags other modules read

| Reader | What | Shape |
|---|---|---|
| `pentaryn-importer` | Actor `flags.pentaryn-stash.markers`, through `markers.plan`; it deletes the keys that call names | `{ "<ddbId>": { id, definitionId, name, type, item, at } }`, `ddbId` = `String(item.flags.ddbimporter.id)` |
| `pentaryn-dropbin` | the operation option `pentarynStash` on `deleteItem`: a move, not a loss, so not in the ledger | the request id, or `true` |

The marker rows both sides test against: `test/fixtures/markers.json`.

## Events

| Hook | Args | When |
|---|---|---|
| `pentaryn-stash.changed` | `({ kinds })`, any of `items` `load` `reach` `party` `combat` `history` | on every client, 80 ms after the first change of a burst; re-read `view()` |
| `pentaryn-stash.ready` | `(api)` | the API is published |

Listens to the item, token, wall, user, combat, actor and setting hooks in `watch.mjs`, and on the active GM to `userConnected` (a GM's tab that goes may leave a move open), `updateUser`/`deleteUser` (unpinned) and `deleteItem`/`updateItem` (used up; put into a shared bag, with `createItem`) (pinned in `test/golden/hooks.json`).

## Patches and adjustments

Patches nothing. `ddb-importer-stash-freeze` in `foundry/adjustments.yml` covers the freeze flag, the ids it reads and the inventory a finished sync hands over; `itempiles-stash-own-transfer` the pile reads, the share records and deleting an emptied pile.

## Two sessions / who writes

Only the active GM writes. A query reaches every tab of that user, so nothing relies on one tab remembering: a move is an `Intent`, stored before its first write; `decideIntent` reads off the world what is still missing; new ids come from the request id; numbers are absolute and stamped.

That makes ONE move safe to repeat. It does not make two different moves safe to write at once: an absolute number sent late by a slow tab undoes what the next move wrote, and a stamp remembers only the last move. So every relayed write (the flag-only ones too: their answer and their History line need it) goes through these steps, all in `desk-adapter.mjs`:

1. One queue per tab. `resume` is the first thing in it; requests follow in the order they came, which is the same in every tab.
2. Look for the request in `flags.pentaryn-stash.intents` of every GM user. Done: answer its `result`. Open: another tab has it, wait until it is done.
3. Any other open record: wait for that too. One still open after 4 s has lost its tab: write your own `game.socket.id` into its `tab` and finish it with `decideIntent(intent, seen)`, which undoes a move of which nothing arrived. `resume` waits in the same way before it touches anything: the other tab may be in the middle of it.
4. Read the party, `check…`, `planMove`; a dry run stops here. Store the record with `tab: game.socket.id`, wait 250 ms, read it back: only the tab still named in it writes, the other goes to step 2.
   Two different requests staked at the same moment in two tabs: the older record goes on, the other is withdrawn and starts again. Then the plan is made once more from the world as it is now, and refused or stored again when it changed.
5. `decideIntent(intent, seen, { start: true })`, write its creates, raises and "in" coins; ask again (without `start`), write the rest: markers, reduces, deletes, "out" coins. `foundry.documents.modifyBatch` sends each half as one round trip, and tries all of it before it writes any of it.
6. The server refuses a create whose id exists and a delete whose item is gone, the whole batch with it. That is not a failure: ask `decideIntent` again. When a write changed nothing at all, another module vetoes it: that receiver is passed over and its part stays with the giver, so an open record cannot block the desk. The second half runs with `noHook`: once the copy has arrived nobody may keep the original.
7. History, then `state: "done"` with the `result`, all within the 10 s the asking client waits. Drop done records after ten minutes.

`create` rows are written with `copyData` (`purseData` when `source` is null) and `keepId`, `raise` rows and `reduce` rows with something left with `stackData`, coins with `coinData`. The property tests run two tabs over 5,000 random piles, cut off anywhere, and a third party meddling between the writes of 3,000 more.

`changed` is local to each client and writes nothing. The two notices (`notices.mjs`) run on the active GM; their ids are made from what happened, so a second tab adds nothing.

## Extending

1. A rule → its file in `core/` with a fixture row; export it from `stash-core.mjs`.
2. A refusal → `REFUSALS` in `core/refusals.mjs` and its sentence in `lang/en.json`.
3. A move → a `plan(request, { sender, now })` in `moves.mjs`: read `partyCut()`, run its check, return `{ answer }` when there is nothing to write, else `{ record }` with `events`, `chat` and `answer`. No `await` in it: it runs again when the stake stands. Add it to `makeMoves`, to `MOVES` in `test/desk.test.mjs`, and a manifest row.
   - Give `planMove` the giving member's `id` in `from` (none for a pile): they go on knowing what they gave away.
   - A flag on an item that stays goes in as a flag row, never as an update of its own.
4. **S3** exposes `window: { open(opts) }`. For a test without documents, expose `partyCut: () => party()` from `test/fixtures/party.mjs`.
5. A row → `api-manifest.mjs` + `api.mjs`, then `GOLDEN_UPDATE=1 node --test test/api.test.mjs` and read the diff.

## Pitfalls

- An unidentified item's real name is in its source data. Show only what `itemOf`/`cutOf` return, and never log an item document.
- `itemOf(…, { sig: true })` needs source data (`toObject()`); without a signature nothing merges.
- Taking a thing out of a shared bag on the sheet makes it private: it had no flag of its own.
- Never pass `inventory` to `markers.plan` outside the sync's own hook: it would drop markers still needed.
- `core/sight.mjs` is a copy of pentaryn-prompts' ray test. Fix both.
- The active GM is usually the headless bot, on another scene or none: no `canvas`, no `token.object`, and never `token.actor` for a party member's token (it builds a synthetic actor); positions come from the token's source.
- Item Piles reads take the pile's own actor (`Scene.…Token.…Actor.…`), not the world actor behind it.
- A request on the GM is whatever the sender typed into their console: take a character, pile or item only as a string and look it up here. An object that says it is a Token brings its own items, place and uuid.
- A request id becomes a flag key and the seed of new item ids. `isRequestId` refuses names every object has, and the desk refuses an id nobody has a record of but whose copy or stamp is there already.
- Joining two stacks keeps one of them: what only the other had is lost. Whatever makes a thing special goes into `signature` in `core/item.mjs` (effects, a find's code, light, an attunement bond).
- `modifyBatch` does not throw when the server refuses, it shows a toast: look at the world again, never at the return value.
- The three loot buttons take a pile the GM hides (`token.hidden`) for no pile at all, for a player.
- `module.json` is read at Foundry startup: any change to it needs a restart, not a reload.

## Files

| File | Role |
|---|---|
| `stash.mjs` | entry: wiring, load order |
| `stash-core.mjs` | constants, HOOKS, the barrel of `core/` |
| `core/sight.mjs`, `core/reach.mjs` | line of sight over plain walls; who is in reach |
| `core/item.mjs`, `core/groups.mjs` | an item as plain data, bags; the six groups, kinds |
| `core/known.mjs`, `core/history.mjs`, `core/view.mjs` | who knows, New, load; the event list; the window's rows and search |
| `core/claim.mjs`, `core/refusals.mjs` | may this go ahead; every no and its lang key |
| `core/split.mjs`, `core/ids.mjs`, `core/move.mjs` | Share the load; ids and seeded draws; exactly-once moves |
| `core/markers.mjs`, `core/pile.mjs` | D&D Beyond markers; range, emptiness and share records of a pile |
| `core/settle.mjs` | the whole record of a request, and what of it is still to be written |
| `api-manifest.mjs`, `api.mjs` | the contract; the routing |
| `settings.mjs`, `watch.mjs` | settings, key and the History store; the `changed` event |
| `moves.mjs`, `notices.mjs` | every write, as plans; unpinned, used up, put into a shared bag |
| `desk-adapter.mjs`, `write-adapter.mjs` | one request at a time, once; what a move writes and reads back |
| `party-adapter.mjs`, `pile-adapter.mjs`, `text-adapter.mjs` | documents → plain data; Item Piles; codes and answers → sentences and chat lines |
| `lib/`, `test/` | vendored kit; suites, goldens, fixtures |

## Tests

```
make foundry-stash-check        # once it is in config.py; until then, from the module folder:
FOUNDRY_APP_ROOT=/home/joe/foundry/app/current/resources/app node test/run.mjs
./.venv/bin/python scripts/foundry/blueprint/conformance.py --module stash
```

`test/fixtures/table.mjs` is a small server with tabs that each have their own copy of the world, and a virtual clock: `desk.test.mjs` cuts every move off after each single write, runs two tabs with every latency, and counts every unit and coin at the end. `test/fixtures/carried.mjs` is what the party really carried on 2026-12-21, names and types only.

## Sync

First install: restart Foundry (module.json is read at startup), enable "Pentaryn Stash", reload. After that `.mjs`, `.css` and `lang/` need a reload only. Check: `game.pentaryn.stash.describe().version`, then `selftest()`.
