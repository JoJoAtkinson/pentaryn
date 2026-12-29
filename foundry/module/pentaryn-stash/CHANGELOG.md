# Changelog — Pentaryn Stash (`pentaryn-stash`)

## 0.4.0 — 2026-12-29 — the party market

Together with pentaryn-dropbin 0.7.0 and pentaryn-importer 1.6.0. Play-tested in headless Chrome on the live server: all cases have passed there, but not yet all in one run on the last code. `module.json` changed: restart Foundry once. How to use it: `context/foundry/market.md`.

**At the table**

- **The party buys together.** New tabs *To sell*, *Market* and *Party*. Wish for a shop's goods or for gold, sort the lists by dragging, put things in To sell, put own gold in, and **Buy all of this** in one press. Gold is spent first, then To sell from the top. Works alone, from any map, with everybody else offline.
- **It works the same whoever is logged in.** The always-on GM login ("Claude") does the work of the stash and the market whenever it is connected. Before, the Gamemaster's own page took over as soon as it was open, and while that laptop slept every press ended in "The GM's client did not answer".
- **Undo** takes the newest buy back, whole or not at all.
- **Gear value** bars, *Next big item*, and how much of this buy goes to whom.
- A double click no longer presses a second, different button: the first press moves the rows, and a double click on *Add* opened *Wish for gold*.
- **The Party tab says who is in:** a tick for each hero, for anybody to change, filled once from the world's party sheet. Two groups in one world no longer see or pay for each other. It takes the place of "whom you have met" at the top of the window, of the GM's window guessing which party is playing, and of *Show everyone*. Ticked again, a hero is back in the party they were unticked from.
- **Bags are bought one by one:** three of them are three things on the sheet. A shop's last one is marked *not for sale* there until Undo or a restock. Rows a shop hides cannot be wished for.
- ***Share the load* puts coins into the looter's Party Purse** instead of splitting them. *Take out* is for the GM; players wish for gold.
- After an Undo every open window drops the Undo line at once; on a slow page it could stay.
- *Put in To sell* refuses a copy D&D Beyond put back of a thing sold already, and says of a class feature that only things can go there.
- The party gold of somebody who is unticked is not lost when the GM's page or the server stops in that moment: the tick says what is on its way, and it is finished as a buy is.
- Foundry's white default faces and bags can be seen in the light theme.
- A helper is known by the first name: *Tobbin* in the setting is Tobbin Quick-Step.
- A second GM tab that was behind no longer writes coins or lists as they were before.

**For the GM and for code**

- Settings *Trade-in cut (%)* and *Helpers in the party*; *Shop prices…* for all shops on the map; a line with what the party could raise.
- Setting *Always-on GM login* (`writer`, "Claude"): one small function says who writes (`writer()`, README *Two sessions / who writes*). `resume()` answers `NOT_GM` on any other GM's page.
- A buy that is cut off is finished by itself from its receipt in the chat (README *The party buy*).
- API: `market`, `canWish`, `wish.add`, `wish.set`, `sell.set`, `buy`, `undo`, `party.set`, `settle`; `view()` answers `list` and `people` and takes `list`; `everyone` is gone from `view` and `history`. `changed` has the kind `market`. New refusals: `NOT_TICKED`, `MET_TWO` and those of the market.
- There is no 0.3.0.

## 0.2.1 — 2026-12-28

- **A helper pinned to a login nobody uses** (an NPC who travels along) is in reach while a player who also owns him is logged in; before, he was always "not here today". A GM does not count.

## 0.2.0 — 2026-12-26

From the loot review, together with pentaryn-dropbin. Nothing here was tried in a browser yet. `module.json` changed: restart Foundry once.

**At the table**

- **No item doubled or lost when something goes wrong half-way.** When the GM's connection drops for a moment in the middle of a move, the GM's page reloads itself and finishes it; before, every later request timed out. It does so too when only a History line (a shared thing used up) or a first meeting was being written. A potion drunk before a cut-off move is finished is not given again. A part another module refused stays with the giver. A GM's page that stood still for a while looks again before it writes, so it no longer sets coins or stacks back.
- **A move that cannot be finished holds up only the characters in it.** Everybody else goes on sharing and looting.
- **D&D Beyond:** a copy a sync put back of something already given away can no longer be shared, claimed or frozen in a shared bag before it is removed, and the thing cannot come home while that copy lies there: "D&D Beyond put back a copy of something already given away. That copy will be removed in a moment." When one of two stacks of the same D&D Beyond row is given away, the other is frozen and is not deleted as a copy, and a sync no longer doubles the pieces. A move cut off half-way always leaves its marker.
- **A chest whose lid is closed but not locked can be looted** with all three buttons. A locked one still cannot, also when the lock was set by a GM who was looking at another scene.
- **An emptied chest or body stays on the map** while something is still in it: a *Never loot this* thing, one an Item Piles filter hides, one the GM's page has not heard of, or one put in at the last moment (coins too).
- *Keep it* is refused for an unlinked token's own actor (a selected bandit): the thing landed on the world actor, and so on every such token. A character who is a loot pile himself no longer gets lit buttons on his own body.
- When a receiver or a Party Purse is lost in the middle of a loot, the answer and History name only what really arrived.
- **Two stacks no longer join** when only one is marked *Never loot this*, carries a GM's mark or is a pact weapon.
- **Coins weigh what dnd5e's currency-weight setting says** in the rows and in the warning of *I'll carry it* too.
- **A Party Purse in a shared bag has its own row,** also for somebody who knows only the bag. *Put in* and *Take out* are grey exactly when the GM's side would refuse.
- *Tell them* tells exactly what the line at the top counts. The card of a thing in a bag names its own group.
- **By carrier:** a header tells the load only of yourself and those in reach, as the strip does; a GM sees everybody's.
- **History** has a line when something in a shared bag is used up or gone, and one more when a restored thing is lost again. The line of a move is no longer lost when another GM takes over in that moment.
- A statue or double of a character in a fight no longer puts the character in the fight.
- An effect on a character or an item (Enlarge, a Strength potion) moves the load strip at once. The window and the sheet's icons are no longer drawn again after every pan or zoom of anybody; a press, selected text and the place in a card are not lost to a change that shows nothing new.
- A request held up for more than 9 s is refused instead of being carried out after the player pressed again.
- The whisper after unpinning somebody reads right for one thing too, and the *Light loot* setting says that a stack counts by its total weight.
- Screen readers: the bag button, the crossed-out eye, the load bars, the tabs and the sort switch have names or say what is pressed.

**For the GM and for code**

- `selftest()` has a new row, "pentaryn-importer removes what a sync puts back"; `module.json` recommends pentaryn-importer.
- `canLoot()` takes `items`; `view()` rows have `purse.ok`, and things in a bag have `group`. New refusal `SYNC_COPY`; `PILE_CLOSED` is gone.
- `changed` also follows active effects and deleted users; of a User only the pin and the role count.
- `moves.mjs` and `core/move.mjs` were split into files of one job each (`plan-flags.mjs`, `plan-hands.mjs`, `plan-parts.mjs`, `pile-cut.mjs`, `core/decide.mjs`, `core/move-data.mjs`). README, comments and the manifest were brought in line with the code.

## 0.1.1 — 2026-12-22

- **An icon of its own** (`icons/tug.svg`, Joe's idea): two people tugging at one backpack, on the token toolbar, the character sheet's button and the window's title. The toolbar's tooltip names the key: "Party stash (Alt+S)", or whatever the player has bound.

## 0.1.0 — 2026-12-21

First version. Generated from the Pentaryn addon blueprint (tier `full`, kit vendored in `lib/`).

- **The rules as pure code:** reach by connected line of sight, Share the load, the six groups, who knows about an item, the New clock, the load strip, every refusal, moving things exactly once, D&D Beyond markers, the History list, the window's rows; each with fixtures.
- **The contract** (`api-manifest.mjs`): reads, writes relayed to the active GM, flags, settings, one event.
- **Everything that writes, on the active GM:** Share, Make private, Tell them, Move to…, I'll carry it (whole, part of a stack, a bag with its contents), the GM's drag, the three loot buttons with our own pile transfer (coins, share records, deleting an emptied pile), the Party Purse, History, the whispered lines, D&D Beyond freeze and markers. One request at a time, exactly once with two GM tabs or a reload in the middle; what was left open is finished or undone at login, or when another GM's tab goes.
- **Notices:** the GMs are told what leaves when somebody with shared things is unpinned; History notes a shared thing that is used up, or gone from its carrier in some other way; a thing put into a shared bag on a D&D Beyond character is frozen like the rest of the bag.
- **The window:** load strip, Tell them, six groups, search, by kind / by carrier, bags that open, New, crossed-out eye, I'll carry it with the same check for a thing inside a bag as for a row, description card, Move to… and Make private, Party Purse buttons, History, the GM's drag onto a carrier. Opened from the token toolbar, the character sheet's header and Alt+S.
- **On the character sheet:** Share with party / Make private in the item menu, on the inventory row and on a bag's picture.
- **From the first runs in Chrome:** the window's templates are fetched at load, so the first opening waits for no server; the load strip shows everybody and the party's bar without scrolling; its red line leaves out who is out of reach, like the bar; *Never loot this* holds in a chest too, not only on a corpse.
- A stack taken off a monster joins the same stack of a character (dnd5e's "gear" mark does not keep them apart).
- **From a player tester and a visual review (2026-12-22):**
  - A double press asked twice and did the thing twice (*I'll carry it* on a stack, *Put in*, *Take out*, *Tell them*). A question is open once per thing; a second press brings it to the front, with the keyboard in it. The sheet's share icon takes one press at a time and does not undo itself on a double click, nor claim that nobody is in reach.
  - The number in a question is marked, so typing replaces it. OK over a number that cannot be keeps the question open and says why, where it used to close as if nothing had been asked.
  - The prompts' buttons can be read in the light theme: foundry-mcp-bridge paints every dialog's footer black with an unscoped rule, which ours take off again.
  - The load strip shows the reader, those in reach, the party, then the rest as small faces without a load; the order is made when the window opens and kept. Red words are lighter on the dark theme.
  - A long name gives way to its code and its number; a reason that names the carrier says the name once; your own fight is said once at the top. One line less above the tabs, none on History. The purse's two buttons no longer push its portrait out of line. The window is at least 480 px wide.
  - "There is only 1 left", "There is none left", "Somebody already took that" (new code `ALREADY_LOOTED`), "Told Sol about 2 things".
  - No share icon or menu entry on an unpinned character's sheet or a wild-shaped form's, where a press could only be refused; they come and go on an open sheet.
  - Our whispered chat lines no longer list everybody they went to.
- **Faces only of those one has met (2026-12-22):** the load strip showed every pinned character in the world, another group on another map too. Now it shows oneself, those in reach, and those one has been in reach of before (grey). The active GM records it on both characters (`flags.pentaryn-stash.met`); knowing the same shared item counts too.
- **The GM's window is the party that is playing (2026-12-22):** it showed every pinned character and all their things. Now, without choosing: those logged in and whom they have met; with nobody logged in, those on the map the GM looks at; else everybody. Who is away is grey. *Show everyone* in the window's three dots, off again when it closes. `view()` and `history()` take `everyone` and `party`. A GM who opens it from a character's sheet sees the faces that character has met.
- **From two reviews before the merge (2026-12-22):**
  - *Tell them* and *Move to…* are for the character they were asked for, also when the window shows another one by the time of the answer.
  - A redraw under way when the GM's drag began took the row out of the hand and froze the window. A redraw that failed before a request left its button dead. A closed window no longer keeps its party for the next opening.
  - "Somebody already took that" and "is empty" are only said when a loot is on record. Else "The GM's side doesn't see that in the pile. If it is still there, ask the GM to reload.": a GM's page that was loading when a pile was made holds it without its things (Foundry replays what it missed in one go and drops what comes before its parent).
  - *Show everyone* is not offered in a window opened from a character's sheet, where it added faces without rows. `view().carriers[].met` is gone again.
  - A pressed share icon shows at once that it is on its way.
  - Reach looks only at the walls round the two tokens; a changed window reads its state once instead of twice; one collator for the row order.
