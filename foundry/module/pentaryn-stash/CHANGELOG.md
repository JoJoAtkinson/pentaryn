# Changelog — Pentaryn Stash (`pentaryn-stash`)

## 0.1.0 — 2026-12-21

- Slice S1: the rules as pure code (reach by connected line of sight, Share the load, the six groups, who knows about an item, the New clock, the load strip, every refusal, moving things exactly once, D&D Beyond markers, the History list, the window's rows), each with fixtures.
- The whole API contract (`api-manifest.mjs`): reads, relayed writes, flags, settings, one event. `inspect`, `item` and `markers.plan` work; the rest answers `NOT_BUILT` until its slice exposes it.
- Slice S2: everything that writes, on the active GM. Share, Make private, Tell them, Move to…, I'll carry it (whole, part of a stack, a bag with its contents), the GM's drag, the three loot buttons with our own pile transfer (coins, share records, deleting an emptied pile), the Party Purse, History, the whispered lines, D&D Beyond freeze and markers. One request at a time, exactly once with two GM tabs or a reload in the middle; what was left open is finished or undone at login.
- The GMs are told what leaves when somebody with shared things is unpinned, and History notes a shared thing that is used up.
- A stack taken off a monster joins the same stack of a character (dnd5e's "gear" mark no longer keeps them apart).
- Generated from the Pentaryn addon blueprint (tier `full`, kit vendored in `lib/`).
- Window (slice S3): the stash window (load strip, Tell them, six groups, search, by kind / by carrier, bags, New, crossed-out eye, I'll carry it, description card, Move to… and Make private, Party Purse buttons, History, GM drag onto a carrier), openers (token toolbar, sheet header button, Alt+S toggles), Share with party in the item menu and on the inventory row.
