---
title: pentaryn-movement 0.13 — map commands and the third Follow mode
status: designed, starts when 0.12's live tests are done
last_modified: 2026-12-22
tags: [foundry, module, pentaryn-movement, pentaryn-pins, movement, plan]
---

# Map commands and the cat (movement 0.13, pins 0.7)

> **Partly superseded 2026-12-23** by [`movement-core-2026-12.md`](movement-core-2026-12.md): no GM checks the card, *Move here* works in a fight on your turn, and nothing here runs on 0.12's engine. Icons, modes and the card's look still hold.

**Read this when:** building the right-click party commands or the "ask me" Follow mode. **Not this file:** the group engine and the relay → [`movement-party-2026-12.md`](movement-party-2026-12.md).

Joe, 2026-12-22. [J] his decision, [P] proposed. Everything runs on 0.12's engine, relay and validator; no second way to move a token.

## The menu (right-click on the map)

| Entry | Who walks |
|---|---|
| **Follow me here** [J] | The requester leads, the party follows. This is 0.12's "Move party here", renamed. |
| **Go on ahead** [J] | Everyone goes there; the requester stays put. |
| **A row of portraits** [J] | One click sends that one character there alone ("Duggar, go first"). |

- Each entry has its own clear icon [J]: a leader with others behind for *Follow me here*, walkers going away from you for *Go on ahead*. The cat, sheep and wolf are one matching set of drawings. Font Awesome (shipped with Foundry) where it has a good one, else our own small SVG; look at them at real size in both themes. Portraits are the characters' own art, name on hover. The requester is not in the row.
- **The party here** is every pinned character with a token on this map and level [J].
- Each portrait carries a small badge of its Follow mode. A wolf's portrait is grey and cannot be clicked: "Bazgar is a lone wolf right now".
- *Go on ahead* has no leader in the party, so the engine takes the member nearest to the point as leader. Everyone rests round the point, the requester's own square never taken.
- Greyed with the reason in a fight, with the world setting off, or when nobody would go.
- The GM gets the same menu; "Move selected here" stays when tokens are selected.

## Follow has three modes (the toolbar button cycles)

| Mode | Animal | A command arrives |
|---|---|---|
| Follow [J] | sheep, orange (default) | goes at once |
| Ask me [J] | cat [P], teal | a card asks first |
| Lone wolf [J] | wolf, grey | stays; the requester is told |

- Hover texts: "Sheep: you go where the party is sent." / "Cat: you'll think about it. You're asked each time." / "Wolf: you stay put."
- Storage: `user.flags.pentaryn-movement.follow` becomes `"follow" | "ask" | "never"`; old true / absent reads as follow, false as never.
- The mode decides for all three commands, one person alone included [P].

## The card (cat)

- "**Marwen:** Follow me here" with the requester's portrait, **Go** and **Stay**, and a marker on the map at the spot that only this player sees. Small, near the bottom, never over the middle of the map, never takes the keyboard.
- The others do not wait. *Go* routes from where the character stands then, to a free spot by the group.
- Gone after 30 seconds, or when a newer command arrives (the newer card replaces it), a fight starts, or the player moves the character. No answer means stay.
- The requester sees one line at the end: "Duggar stayed." Nothing nags.
- A cat whose player is not logged in stays. A sheep whose player is not logged in still follows, as in 0.12.
- The answer is checked by the GM like any request: only the card's own player, only that command's point, once.

## Tests

Pure rules for modes, menu states and card life; the relay's validator with forged, late and doubled answers; the party simulator with cats answering at random times. Headless Chrome on the vault copy: each command with sheep, cat and wolf mixed; one character alone; the requester stays; Go, Stay, no answer, late answer, two commands in a row; a fight starting with a card open; logged-out cat and sheep; old flag values.
