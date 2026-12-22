---
title: pentaryn-stash 0.1 — the shared party stash
status: built and live-tested on party-stash/S6, not merged
last_modified: 2026-12-22
tags: [foundry, module, pentaryn-stash, pentaryn-dropbin, pentaryn-importer, loot, inventory, plan]
---

# The shared party stash (`pentaryn-stash` 0.1)

**Read this when:** building or reviewing `pentaryn-stash`, or the loot-window buttons that feed it. **Not this file:** corpses, locks and the ledger → [`pentaryn-dropbin`](../../foundry/module/pentaryn-dropbin/README.md) · D&D Beyond corrections → [`../foundry/importer.md`](../foundry/importer.md).

From Bazgar's feedback report `8mscHgcIDvmlKzuL` and Joe's design conversation of 2026-12-21. Tags: **[J]** Joe decided, **[C]** read in code or the live world, **[P]** proposed here.

## 1. The idea

The stash is a **view, not a container** [J]. A shared item stays on whoever carries it, with its weight. The window gathers every shared item in the party, says who has each one, and lets anyone in reach take it over.

## 2. Rules

### 2.1 Reach: connected line of sight [J]

- Start from your own token, add everyone you have line of sight to, then everyone they do, until nobody new turns up. Each character is visited once, so there are no loops. Distance does not count.
- Sight-blocking walls and closed doors break the line. Darkness, fog and vision range do not.
- **Line of sight means line of sight** [J]: no special cases for bars, windows, water or gaps. Anything that makes no sense in the story is the GM's call at the table.
- **In reach:** full colour, claimable. **Out of reach** (no line, another map or level, not logged in): greyed, still readable, not claimable, with the reason: "Duggar is out of sight" / "on another map" / "not here today". Rows never move when reach changes.
- Only logged-in players' characters pass the line along [P].
- Reach is measured between the characters' **pinned tokens**, whatever map each player is looking at. A party standing together stays together while the table looks at a splash or town picture, so no GM override is needed.

### 2.2 Sharing and claiming

- **Share with party / Make private** on the item's right-click menu and a small icon on its sheet row. Only the carrier can make an item private.
- **I'll carry it** on a stash row moves the item to your character; it stays shared. For a stack it asks how many.
- No permission asked: shared means anyone in reach may take it [J].
- An equipped or attuned item cannot be shared until it is taken off [J]. If its carrier puts a shared item to use later, it stays listed but cannot be claimed: "Marwen is using it". Natural weapons, spells and features never qualify.
- Sharing a container shares it with its contents, as one row that opens. Claiming an item out of a container moves only that item.
- **In a fight** (the claimant or the carrier is in a started combat; another group's fight does not count) the stash is readable and a player's claim is refused: "In a fight, ask the GM". The GM can move anything at any time by dragging a row onto a carrier. *Keep it* and *I'll carry it* on a pile still work in a fight; *Share the load* does not.
- A claim that puts you over your carrying limit is allowed, with a warning.

### 2.3 Looting: three buttons [J]

They replace *Loot all* and *Split* in the loot window's footer, and appear in the menu of a single item.

| Button | Shared? | Goes to |
|---|---|---|
| **Share the load** | yes | spread by weight over everyone connected to the looter |
| **I'll carry it** | yes | the looter |
| **Keep it** | no | the looter |

**Coins:** *Share the load* splits them evenly into each purse [J], odd coins to the looter. *I'll carry it* puts them in a Party Purse on the looter (2.6). *Keep it* puts them in the looter's own purse.

**Share the load, exactly** [P]: coins first. Then heavy and light things go by different rules [J]:

- **Heavy** (over 2 lb): heaviest first, each to whoever has the most pounds free, so the strong carry the armor. A stack is divided when it does not fit one person.
- **Light** (2 lb or less: potions, scrolls, wands, gems, daggers): **loot goes where its kind already is.** Each piece is drawn at random, and a player's chance is 1 + how many of that kind they already carry, counting at most 5. With 3 scrolls against 1 the odds are 4 to 2. Someone with none always has a chance, and nobody's class is looked at.
  - Kind is the item's type and subtype (scroll, potion, wand, ring, gem, light weapon), else its stash group. Private items count too. The count is taken once, before the split, so one pile cannot run away to one person.
  - Potions and scrolls are drawn one at a time out of their stack. Any other stack (arrows, ball bearings) stays together and counts as light or heavy by its total weight.
  - Claiming is the steering: take the scrolls once, and the next ones lean your way.
- The line is a world setting, `lightWeight`, default 2 lb.

In both cases nobody goes over their limit because of an item; what does not fit stays in the pile and is named. One chat line, whispered to the players who now know the items and the GM, says who got what. The split is planned and applied on the GM's client from the pile as it is at that moment.

### 2.4 The window

- **Six groups, fixed order, alphabetical inside** [J]: Unidentified · Potions & scrolls · Weapons & armor · Magic items & wands · Tools & gear (keys, letters, maps, food, containers) · Treasure (gems, art, trade goods, the party fund).
- An unidentified item always sits in Unidentified, under its unidentified name and its two-character code. A magic weapon stays with weapons.
- **Grouping:** type and subtype first, then words in the name, else Tools & gear. 60 of the party's 208 items are plain `loot` with no subtype [C], so the guess will miss; right-click → *Move to…* fixes it for good (a flag on the item).
- **One search box** (name, code, carrier, group) and **one switch** (by kind / by carrier). No filter panels, no tags.
- **Load strip**, always at the top: each party member's portrait with a small bar (carried of limit), and one for the party. Orange from 80 %, red over the limit; hover gives the pounds. Red also names the fix: "Marwen is 12 lb over". People out of reach are greyed and left out of the party bar. Since the visual review: yourself first, then those in reach, the party's bar, then the others they have met as small faces without a load (Joe, 2026-12-22: never met, no face; met is once in reach, recorded on both characters by the active GM); the order is made when the window opens and kept. Display only: it changes nobody's speed, since this world runs dnd5e's encumbrance rule off.
- After a loot or a claim that leaves someone over their limit, the chat line says so.
- By carrier, each header shows the load: "Bazgar · 141 of 270 lb". That is the carrier's total only; private items are never listed.
- Row: icon, name, quantity, weight, carrier portrait, **New** pill, *I'll carry it*. Clicking a row opens a read-only description card, never the owner's item sheet.
- Opened from the token toolbar, a button on the character sheet and a rebindable key.
- **History** tab: the last 200 events (shared, taken, made private, used up, told), only for items the reader knows, always under the name players see.

### 2.5 The New pill [J]

- An item is new for **9 real days** after it enters the party (looted) or is first shared, whichever is earlier. With a game every two weeks the pill covers game day and the look-through the week after, and is gone by the next game. World setting `newDays`, default 9.
- Changing hands, splitting and re-sharing keep the original date. It expires by the clock on each client; nothing is written.

### 2.6 The party fund [P]

A **Party Purse**: an ordinary dnd5e container item, shared, carried by one person. dnd5e containers have their own coins [C], so the fund has a carrier and weight without a second money system. *Put in* and *Take out* buttons on its row. A carried container's coins do count toward the load (checked in dnd5e 6.1.1), except inside a weightless bag.

## 3. Who is "the party" [J]

**Pinned, and in connected line of sight. Nothing to set up.** The world has seven pinned characters with one token each [C]: Bazgar, Duggar, Marwen and Sabriel in the vault; Marrith, Caven and Talo on another map. The two groups never meet, so they never share.

- Items start private. Someone who shares nothing simply adds nothing.
- Joe takes someone out by unpinning them: their rows leave everyone's window. Their items stay on their sheet, and pinning them again brings the rows back. Unpinning someone who carries shared items whispers the GM what leaves with them.
- An unconscious or dead carrier who is still pinned stays claimable by those in reach.
- Membership from `game.pentaryn.pins.pins()`, positions from `pinnedTokens()`. A pinned character with no token, or more than one, is out of reach on every client. With pinning switched off the window says so instead of showing an empty stash.
- Unpinned NPCs, mules and wagons cannot be carriers in 0.1.

### 3.1 Who knows about an item [J]

One rule for newcomers and for people who were away: **you know about a shared item only if you were in reach when it was shared, or somebody told you since.**

- Each shared item carries the list of characters who know it (`knownBy`). Sharing, or looting with *Share the load* / *I'll carry it*, writes everyone in reach at that moment.
- An item you do not know is not in your window at all, and nothing hints at it. An item you know stays listed, greyed while its carrier is out of reach.
- So a scout's finds stay the scout's news until they tell the others, and the party's finds are news to the scout.
- **Those who know are told who does not.** When a party member in reach does not know some of the items you know, a bar at the top says so: "Marwen and Duggar don't know about 5 of these · **Tell them**". Those rows carry a small crossed-out eye naming them. Only people in reach now are counted, so characters from another group never appear.
- **Tell them** adds everyone in reach to every item the presser knows. Anyone who knows may press it; it asks once. It never tells someone out of reach.
- Changing hands keeps the list. A divided stack copies it. Two stacks merge only when item and list are the same. Making an item private clears it.

## 4. D&D Beyond

Three of the four are ddb-importer characters. Read in 7.5.9 [C]: a sync deletes every item of the selected types that is neither matched, frozen (`flags.ddbimporter.ignoreItemImport`) nor kept as non-D&D Beyond (only with the importer's own keep option on), then recreates what D&D Beyond lists. So without care:

- found loot carried by Marwen can be **deleted** by her sync;
- an item she gave Bazgar comes back on her sheet: a **duplicate**;
- a stack she handed part of is **refilled**.

The design:

1. **An item is frozen the moment it is shared,** and when a loot button or a claim gives it to someone; the contents of a shared bag, the part of a stack left behind and the Party Purse too. Without the freeze a sync also strips our flags and silently un-shares an item that never moved. Making it private does not unfreeze it.
2. **When a D&D Beyond item leaves its character whole,** a marker stays on that character: D&D Beyond id, definition id, name, type; one per item for a bag. After a sync the importer's correction pass deletes the copy whose D&D Beyond id matches, never a frozen item.
3. **A marker is cleared only in the sync's own hook,** by looking the id up in the D&D Beyond inventory it hands over (`ddbCharacter`), or when the item comes back. The other correction runs (GM login, a new importer version, by hand) have no such list and must not clear any.
4. The item keeps its D&D Beyond ids, so if it returns to its first owner the sync matches it instead of adding another.
5. **D&D Beyond dynamic sync must stay off** (it is, on all three): the freeze does not stop it pushing. `selftest()` checks it.

Cost, to tell the players: once an item has been shared, later edits to it on D&D Beyond do not arrive.

## 5. How it is built

- **New module `pentaryn-stash`**, full tier, on the addon blueprint. The loot buttons stay in `pentaryn-dropbin` and call the stash through its API; without the stash, dropbin shows today's *Loot all*.
- **Flags on the item:** `flags.pentaryn-stash = { shared, since, knownBy: { <root actorId>: true }, group? }` (`since` drives the New pill, `knownBy` who sees it).
- **Every write (share, private, tell, claim, loot) runs on the active GM** through a `relay: true` manifest row (`CONFIG.queries`), like movement 0.12: no `socket` in the manifest. The GM re-checks everything: the sender owns the receiving character, the item is still shared, still there and not in use, quantity, reach, combat. For a pile: enabled, lootable, not locked or closed, same scene, in range. A wild-shaped receiver means its real character.
- **Exactly once, also with two GM tabs or a reload.** A query reaches every tab of the active GM, so a queue in memory is not enough. New item ids are derived from the request id and source id and created with `keepId`; "already exists" counts as done; quantities are written as absolute numbers. A small intent record is stored before the first write, and the active GM finishes or undoes open ones at login. Two players claiming one item: the second reads "Marwen already took it".
- **The stash does its own pile transfer.** Item Piles 3.3.4 gives to one person at a time, removes from the pile before it creates on the receiver, and merges stacks by name and type, which would mix shared and private potions. So: read the pile through `getActorItems` (its filters and *Never loot this* hold), plan, create on the receivers, then reduce the pile. We therefore also handle its share records, the chat line, and deleting an emptied pile (Item Piles never does that on the headless bot), and hide its own take and Split buttons while ours show.
- **On every create:** equipped, attuned and prepared off; container links remapped; never copy dnd5e's cached Cast spells, it rebuilds them. A bag and its contents are deleted in one call.
- **The dropbin ledger skips stash moves** (an option on the delete), or every claim would look like a lost item that can be "restored" into a duplicate.
- **Reach is computed without a canvas** from the scene's wall documents, because the GM applying it is usually the headless bot on another scene. Pure core: segment tests between token centres and inset corners; any clear pair connects two tokens. Start from the tested `rayPasses` in `pentaryn-prompts/core/sight.mjs` with its fixtures (doors, limited and proximity walls, one-way); run it both ways, and filter walls by level. The player's window uses the same function, so what is grey and what is refused always agree.
- **Private items:** Foundry gives every client the actor data, so hiding is by our window and by sheet permissions, as today; the stash adds no new exposure and must never print an unidentified item's real name.
- **No GM connected:** the window reads; claims say "No GM connected."

### Borrowed ideas, no code

- **Party Inventory** (teroparvinen; v13 fork by The Code Smithy): the same "flag the item, it stays on the carrier" model, which confirms it works on dnd5e sheets. It has no reach rule and no split by weight in its description.
- **Quartermaster**: a clear history of every change. Its vault is a separate place, not items on carriers.

### Our addon patterns, not new ones [J]

The rules are [`../foundry/addon-blueprint.md`](../foundry/addon-blueprint.md); a slice is not done until its conformance score is 100 %.

- Generated with `scripts/foundry/blueprint/new_module.py stash --tier full`, checked in scratch first, the example feature fully replaced (§3).
- Pure `core` files with a fixture row per rule; Foundry behind adapters; hooks only through `reg.on` with labels; settings, API rows, relay queries and flags through the kit; no hand-written `CONFIG.queries`, no `socket`.
- Reads throw coded errors, writes return `ok()/fail()` and take `dryRun`; relayed writes carry a request id (§5.9).
- Goldens regenerated one file at a time, each diff read. All text in `lang/en.json`.
- README, CHANGELOG, `describe()`, `selftest()`, the ModuleSpec row, routing row, skill stub and module index in the same change.

## 6. Tests

- **Pure:** reach (chain, loop, door open/shut, terrain, one-way, level, no token, offline); split (never over the limit, total conserved, stacks, coins even, heavy to the strong, light draws match the odds over 10,000 seeded draws, nobody at zero chance, the cap of 5 holds); grouping (the party's 208 real names as a fixture); the New clock; D&D Beyond markers.
- **Property:** 5,000 random piles and parties: every unit ends in exactly one place.
- **D&D Beyond:** the importer's own functions against saved character data, never a real sync of a character in play.

### Live, headless Chrome [J]

Per [`../foundry/browser-testing.md`](../foundry/browser-testing.md): one browser context per player, its own logins (ZZ Stash A to D, player role), own pinned heroes, own copied scene. None shared with the movement tests; all removed afterwards. Never a real character, never the real vault.

| # | Setup | Expect |
|---|---|---|
| L1 | Four in a winding corridor, only neighbours see each other | One stash, all claimable |
| L2 | The middle player steps away | The far side greys within a second; rows do not move |
| L3 | A door shuts with the window open, then a claim | Grey; refused if the click got in first |
| L4 | Two players claim one item in the same instant, 50 runs | One gets it, the other is told who; never two, never none |
| L5 | Two players each take 3 of a stack of 5 | 3 and 2, or 3 and a clear refusal |
| L6 | Player logs out / is on another map / has no token | Grey with the right reason |
| L7 | Tokens together, players viewing another map | All claimable |
| L7a | A fifth pinned hero walks in; someone shares; then *Tell them* | Sees nothing old, no hint of it; sees the new item; then sees all |
| L7d | One scouts ahead and shares a find, the others share one too, they regroup, each side presses *Tell them* | Each side knows only its own until told; bar and eyes right on both screens |
| L7b | Two pinned groups on two maps, then brought together | Never listed before; after, only what is newly shared or told, both ways |
| L7c | A hero is unpinned, then pinned again | Rows go, then return |
| L8 | Share the load: uneven Strength, one player full, a pile too heavy for all | Nobody over the limit; the rest stays and is named |
| L9 | Coins that do not divide evenly | Even; the odd coins to the looter |
| L10 | Two players press loot buttons on one pile together | Every item in one place |
| L11 | GM bot on another scene; no GM | Works; "No GM connected" |
| L12 | Equipped, attuned, unidentified, in a bag, a whole bag | Per 2.2; no real name shown to players |
| L13 | Combat starts with the window open; another group's combat runs elsewhere | Claims refused only for those in the fight |
| L13a | Two tabs of the same GM account; the GM reloads between create and delete | One item |
| L13b | A locked chest, a far pile and a *Never loot this* item asked for by a crafted request | Refused |
| L13c | A scout's chat and History after the others loot | No mention |
| L13d | A shared item is equipped, then claimed | "In use", refused |
| L13e | Looting shared potions onto someone with private ones | Two rows, neither lost |
| L13f | An emptied ground pile with only the bot as GM | The pile goes |
| L14 | A player's sheet access before and after | Unchanged: no other sheet opens |
| L15 | New pill with `since` set 8 and 10 days back | Shown, then gone; unchanged by a claim |
| L16 | 300 ms latency; 200 shared items | Correct; the window opens within 300 ms |

## 7. Build order

| Slice | What | After |
|---|---|---|
| S1 | Pure cores: reach, split, grouping, New, markers, with tests | — |
| S2 | The module: flags, GM moves, history, party purse, API | S1 |
| S3 | The window, sheet buttons, toolbar, New pill | S1 |
| S4 | dropbin: the three loot buttons, the ledger exception | S2 |
| S5 | importer: markers after a sync | S1 |
| S6 | Integrate, docs and skill stub, install, live tests | all |

### Not disturbing other work [J]

- **Code:** each slice in its own worktree, `/home/joe/code/pentaryn-wt/stash-S<n>`, branches `party-stash/S<n>` from `main`. One PR; Joe merges. Nothing here edits `pentaryn-movement` or `pentaryn-pins`. S1 to S5 can therefore run while movement 0.12 is being built.
- **Shared files** both PRs touch (`scripts/foundry/ops/config.py`, `context/foundry/README.md`, the module index) are edited only in S6, after rebasing on whatever is merged; the index is regenerated, not merged by hand.
- **One live server, shared** [J]: the two jobs do not wait for each other. Each syncs only its own modules, restarts when it needs to through `.tmp/foundry-share.sh`, and repeats any run the other one interrupted (`.tmp/foundry-share.md`). Only timing runs take turns.

## 8. Later

"I'd like this" marks · a sell pile with a total · wagons, mules and hired NPCs as carriers · supplies that count down.

## 9. Open for Joe

1. **Keep it** tells only the GM. Proposed; the table reviewer agrees.
2. **Claims in a fight** go through the GM (2.2). Proposed.

## 10. Reviews, 2026-12-21

- **Table (Fable):** build with changes. Taken: chat and history leaks, items in use, combat scope, coins per button, unpin notice, eyes only for people in reach. Not taken: letting others claim from an absent player's character, because Joe decided an absent carrier is not there. Consequence, put to him the same day: that player's share of the loot waits unless the GM moves it.
- **Code (Opus):** no decision of Joe's is unworkable. Taken: freeze on share, when markers clear, exactly-once writes, our own pile transfer, pile access checks, ledger exception, `knownBy` as a map, reuse of the sight code. Confirmed: no code collision with movement 0.12.
- **Consequences to know:** *Share the load* gives heavy things to the strongest first; light ones lean toward whoever already carries that kind, more so over time until the cap.

## 11. Live testing, 2026-12-22

- **On the final code:** two full runs of the Chrome suite in a row, 32 of 32 cases each (L4 with 50 true same-instant claims; the window with 200 items opened in 34 to 76 ms under 300 ms latency), 788 offline tests over the three modules, conformance 100 % each.
- **Not tested on the final code:** the real moment without any GM (L11). Another job's GM page was online all night, so only the simulated part ran; the real one passed earlier that day on the build before these fixes. Never tested: a real D&D Beyond sync, on purpose.

- **Found by the first runs and fixed:** no share icon on bags, the first opening waited for its templates, strangers in the red line, a strip that scrolled the party's bar away, *Never loot this* without effect in a chest.
- **Found by a player tester and a visual review and fixed:** a double press did the thing twice; a row dragged from the loot window onto a sheet doubled the item (older than the stash, also without it); prompts unreadable in the light theme (the bridge's unscoped CSS); a wrong number closed the question without a word; *Take…* on a line of its own; tooltips over open menus; cut-off reasons, counts and codes; the strip's order and the red of people nobody can help; a narrow window; share icons where a press could only be refused; sentences that did not fit. Each has an offline test or a suite case (L17 to L22), most have both.
- **Left as it is, with the reason:** see *Known gaps* in [`../foundry/stash.md`](../foundry/stash.md).
- **Decided by Joe, 2026-12-22:** the strip showed every pinned character, the other group as small grey faces. Now only those the character has met (`core/met.mjs`, suite case L23). The same day: his own window shows only the party that is playing, without choosing it (`gmParty`, suite case L24). Full suite after both and after the two pre-merge reviews: 34 of 34; offline 823.
