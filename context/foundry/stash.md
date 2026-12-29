---
title: Pentaryn Stash
status: active
last_modified: 2026-12-29
tags: [foundry, module, pentaryn-stash, loot, inventory]
---

# The shared party stash (`pentaryn-stash`)

**Read this when:** a player cannot see or cannot take a shared item, loot was shared out in a way that looks wrong, a stash row is grey, somebody is over their weight, coins sit in the party purse, or an item doubled or vanished after a D&D Beyond sync since it was shared. **Not this file:** shops, Wish, To sell, buying together and Undo → [`market.md`](market.md) · corpses, locks, *Never loot this* and the lost-item ledger → [`pentaryn-dropbin`](../../foundry/module/pentaryn-dropbin/README.md) · pinning a character to a player → [`pins.md`](pins.md) · D&D Beyond corrections → [`importer.md`](importer.md) · code, flags and how a move is made safe → [the module README](../../foundry/module/pentaryn-stash/README.md) · why it is built this way → [`../plans/party-stash-2026-12.md`](../plans/party-stash-2026-12.md).

## At the table

The stash is a **view, not a box**. A shared item stays on whoever carries it, with its weight. The window lists every shared item the player's character knows of and says who has it, and anyone in reach can take it over without asking.

**Open it** with Alt+S, the button with two people tugging at a backpack on the token toolbar (its tooltip names your key), or the same picture in the title bar of a character sheet.

- **Share something:** right-click the item on the sheet → *Share with party*, or press the small icon on its row (a bag has it on its picture, above the rows). *Make private* takes it back; only the carrier (or you) can. Equipped or attuned things must come off first.
- **Take something:** *I'll carry it* on its row. A stack asks how many. It stays shared. Going over the carrying limit is allowed, with a warning.
- **A shared bag** is one row that opens. Taking one thing out of it moves only that thing. A Party Purse in it keeps a row of its own.
- **The strip at the top** shows how loaded everybody is: yourself, those in reach, the party together, then the rest of the party, as small grey faces. In the party is who has a tick on the **Party** tab ([`market.md`](market.md)); nobody else is there at all. The order is made when the window opens and stays while it is open.
- **Reach is line of sight, passed along:** whoever you see, whoever they see, and so on. Walls and closed doors break it. Distance and darkness do not, nor does the map a player happens to be looking at: only where the pinned tokens stand counts. Out of reach is grey with the reason, and rows never move.
- **You know about an item only if you were in reach when it was shared, or somebody told you.** A thing a character does not know is not in their window at all. A line at the top says when somebody in reach does not know some of yours; *Tell them* tells everyone in reach all you know.
- **In a fight** a player's claim is refused ("In a fight, ask the GM"). Only the people in that fight are held back.
- **Six groups:** Unidentified, Potions & scrolls, Weapons & armor, Magic items & wands, Tools & gear, Treasure. A wrong guess is fixed for good, for everyone, with right-click → *Move to…*.
- **New** shows for nine real days after the party got a thing. **History** keeps the last 200 events ("The GM moved …" when you did it), each only for those who knew the item then.

### Looting

Three buttons stand in the loot window where *Loot all* and *Split* were, and in each item's menu (*Take…*, or right-click):

| Button | Shared? | Goes to | Coins |
|---|---|---|---|
| **Share the load** | yes | everyone connected to the looter, by weight | into the looter's Party Purse |
| **I'll carry it** | yes | the looter | into the looter's Party Purse |
| **Keep it** | no | the looter | into the looter's own purse |

Dragging a row from the loot window onto a sheet or a bag does not take it: a toast points to *Take…*. (Before dropbin 0.5.0 such a drag copied the thing and left it in the pile as well.) You, the GM, can still copy that way.

*Share the load* gives heavy things (over 2 lb) to whoever has the most room, heaviest first. Light things (potions, scrolls, wands, gems) are drawn at random and lean toward whoever already carries that kind, up to 6 to 1. Potions and scrolls count one at a time, any other stack by its total weight: three 1 lb daggers are heavy. Nobody goes over their limit; what fits nobody stays in the pile and is named. It does not work while the looter, or anybody connected who would get a share, is in a fight; the other two buttons do. A single item brings no coins.

A chest whose lid is closed but not locked can be looted; a locked one cannot. An emptied pile that deletes itself stays standing while something is still in it, such as a *Never loot this* thing. *Keep it* works for any character of the player's, but not for an unlinked token (a selected bandit).

The **Party Purse** is an ordinary container on one person. It appears with the first coins of *Share the load* or *I'll carry it*, or with the first *Put some in* on the Market tab. *Put in* is on its row; *Take out* only for you, the GM: players wish for gold instead.

## For the GM

- **Who is the party:** every character pinned to a player who owns it ([`pins.md`](pins.md)) and ticked on the Party tab. The ticks are filled once from the world's party sheet; anybody may change them. Without a tick somebody sees only the Party tab, and their things are in nobody's window. Unpin somebody and their rows leave every window (you get a whisper with what goes); pin them again and the rows are back. Their items never leave their sheet.
- **Move anything, any time:** open the stash from the toolbar or with Alt+S (you see everything the party shares) and drag a row onto a portrait at the top, or onto a name in *By carrier*. Walls, fights and equipped things do not stop you.
- **Your window shows one party:** that of the hero whose token you select, else the one you looked at last, else the first with somebody logged in. Opened from a character's sheet, the window is that character's.
- **Who has met whom** is recorded by itself, also by the headless GM, from the first time both players are logged in and their tokens connect. It only decides whom a player finds on the Party tab.
- **What you are told:** a whisper for every claim and loot. *Keep it* is whispered to you alone; the player only gets a warning on their own screen when it is too much to carry.
- **A GM must be connected** for anything to move; the headless GM "Claude" is enough, and it does the work whenever it is there, whoever else is logged in (setting *Always-on GM login*; your page only while Claude is away). Without any the window still reads and says "No GM connected."
- **D&D Beyond characters:** sharing or giving an item freezes it, so later edits to it on D&D Beyond do not arrive. That is the price of a sync not deleting or doubling it. Tell the players once. When a D&D Beyond stack is split in two on the sheet and one half is given away, the other half is frozen with it. Keep D&D Beyond's live sync off (`selftest()` checks), and pentaryn-importer's corrections on: they remove what a sync puts back (`selftest()` checks that too).
- **Never loot this** holds in any pile or chest: right-click the thing in the loot window. The buttons leave it there, and the emptied chest stays standing with it.
- **Unidentified things** show under the name players see. You see that name in the stash too.

## Settings that matter

Configure Settings → Pentaryn Stash. All apply at once, no reload. *Trade-in cut* and *Helpers in the party* there belong to [`market.md`](market.md).

| Setting | Default | What it does |
|---|---|---|
| Light loot, up to (lb) | 2 | the line between "to whoever has room" and "to whoever collects these" |
| Days an item stays New | 9 | 0 turns the pill off |

The key is in Configure Controls → Pentaryn Stash. The stash needs **Pinning** on (Pentaryn Pins). Whether coins weigh anything follows dnd5e's own currency-weight setting everywhere: in the load bars, the rows, the warnings and the split.

## When something looks wrong

Start with `game.pentaryn.stash.selftest()` in the GM's console: every line should be `ok`.

| What you see | Why, and what to do |
|---|---|
| "Pinning is switched off" / "Only a character pinned to a player is in the party" | Turn Pinning on, or pin the character. |
| "Tick yourself on the Party tab first." | The character has no tick: **Party** tab, press the box. |
| Everybody is grey for one player | Their own token is the problem, and the line under the load bars says which: no token, or more than one. Delete the extra. |
| One person is grey but stands right there | A wall or closed door between the tokens, another floor, or their player is not logged in. The row says which. `game.pentaryn.stash.reach({ actor: "Marwen" })` lists everyone with the reason. |
| "He shared it and I don't see it" | They were not in reach at that moment. Bring them together, then the other player presses *Tell them*. |
| Somebody, or their things, is missing in a window | They have no tick, or are in the other party: **Party** tab. In your own window, select a token of the party you want to see. |
| Somebody is not on a player's Party tab | The two characters have never been in reach of each other. You see everybody there and can set the tick. |
| "Marwen is using it" | It is equipped or attuned. She takes it off, or you drag the row. |
| *Share the load* gave one person nearly everything | Heavy loot goes to the most free pounds. The load bars show who has room. |
| Something stayed in the chest | It fits nobody under their limit, or another module refused it on that character. It is named in the toast; somebody can still press *I'll carry it*. |
| "Somebody else is moving that right now" | Two requests met. Press again. If it stays for the same character, a move of theirs could not be finished; everybody else can go on. Run `await game.pentaryn.stash.resume()` on the headless GM's page (`eval-js`; on your own page it answers `NOT_GM` while Claude is connected). If `selftest()` still names a move left half done after that, reload the GM's page (the headless GM: `make foundry-headless-restart`). |
| "The GM's client did not answer" | It may still have gone through: look first. Then check the headless GM ([`headless-gm.md`](headless-gm.md)). |
| An item she gave away is back after a D&D Beyond sync | The importer removes such copies after every sync and at GM login. By hand: `game.pentaryn.importer.ddbCorrections.apply("Marwen")` ([`importer.md`](importer.md)). |
| "D&D Beyond put back a copy of something already given away" | A sync has just put it back; the importer removes it in a moment, then press again. If it stays, `selftest()` says whether the importer's corrections are off; by hand as in the row above. It counts for you too: sharing or taking such a copy would double the thing for good. |
| Her stack does not come back after a sync, though D&D Beyond lists it | She gave part of it away and used up the rest: the stack D&D Beyond still counts is partly with somebody else. Take it off on D&D Beyond, or add new ones there as a new row. |
| A changed item on D&D Beyond does not update | It is frozen since it was shared. Edit it in Foundry. |
| The loot window still has *Loot all* and *Split* | The stash is not active, or `pentaryn-dropbin` is older than 0.5.0. |
| "Dragging does not take it" | On purpose: such a drag used to double the thing. Press *Take…* on its row. A thing dropped straight onto a character's token on the map is still given by Item Piles, skips the stash and is private unless it was shared before. |
| "The GM's side doesn't see that in the pile", and the thing is still in the window | The GM's client that answered was loading when the pile was made: it has the pile without its things, until it is reloaded (the headless GM: `make foundry-headless-restart`). When the thing is gone from the window too, somebody took it in another way. |
| No share icon on a sheet | The character is not pinned to a player who owns it, pinning is off, or it is the sheet of a wild-shaped form. The icons come back by themselves. |
| The same potion stands there twice for one person | Two stacks that different people know of. They stay two rows after *Tell them* as well; the numbers are right. |

## API quick calls

```js
const stash = game.pentaryn.stash;
stash.selftest();                                   // all ok?
stash.reach({ actor: "Marwen" });                   // who is connected, and why the rest are not
stash.view({ actor: "Marwen" }).rows;               // what her window lists
stash.inspect("Marwen");                            // shared items, D&D Beyond markers, frozen count
await stash.claim({ item: "Actor.….Item.…", actor: "Duggar", dryRun: true });   // what would happen
await stash.resume({ dryRun: true });               // moves a reload left open
```

Every write takes `dryRun`, and answers `{ ok: false, code, reason }` with a sentence when it refuses. The whole contract: `stash.describe()`.

## Known gaps

- Only pinned characters carry shared things. A hired NPC: a login of his own that nobody uses, pinned to him, and a player who owns him too; he is there while that player is. No mules or wagons yet.
- Somebody whose player is absent is out of reach, their share of the loot too. You can drag it to somebody else.
- No button makes an empty Party Purse: it comes with the first looted coins, with *Put some in* on the Market tab, or from `stash.purse.put({ coins: { gp: 1 }, actor: "Marwen" })`.
- Taking a thing out of a shared bag on the sheet makes it private.
- Where containers in the world set no Item Piles distance, they can be looted from anywhere on their floor, as before.
- **Two stacks of the same thing** on one person stay two rows when different people knew of them, also after *Tell them* has made that equal.
- **A stack used in the very moment it is claimed:** the numbers are written as they were a blink before, so a potion drunk within about a quarter of a second of somebody taking part of the stack can come back (seen at 1 of 12 timings between 200 and 450 ms, by script). Correct the number on the sheet.
- **Item Piles' own ways to hand things over** (*Give to character* in a sheet's item menu, a drop onto a token on the map) skip the stash. A D&D Beyond item given that way leaves no marker, so a sync could bring it back (from the code, not tried). A gift the other player accepts is not entered in dropbin's lost-item ledger; other hand-overs are, and `restore` refuses while it finds the thing with somebody.
- **dnd5e's metric weights:** with them on, limits are read in kilograms and items in pounds, so the split and the warnings are wrong. None of our worlds uses it.
- **Every other dialog in the light theme** still has near-black words on a black bar; that comes from the MCP bridge's CSS (`.form-footer` in its two style files) and only the stash's own questions work around it.
