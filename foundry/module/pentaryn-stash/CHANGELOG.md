# Changelog — Pentaryn Stash (`pentaryn-stash`)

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
- **Faces only of those one has met (2026-12-22):** the load strip showed every pinned character in the world, another group on another map too. Now it shows oneself, those in reach, and those one has been in reach of before (grey). The active GM records it on both characters (`flags.pentaryn-stash.met`); knowing the same shared item counts too. `view().carriers` rows have `met`.
- **The GM's window is the party that is playing (2026-12-22):** it showed every pinned character and all their things. Now, without choosing: those logged in and whom they have met; with nobody logged in, those on the map the GM looks at; else everybody. Who is away is grey. *Show everyone* in the window's three dots, off again when it closes. `view()` and `history()` take `everyone` and `party`. A GM who opens it from a character's sheet sees the faces that character has met.
