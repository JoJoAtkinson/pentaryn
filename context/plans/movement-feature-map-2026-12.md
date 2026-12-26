---
title: pentaryn-movement 0.13 — feature and use-case map
status: for review, before stage three is started
last_modified: 2026-12-24
tags: [foundry, module, pentaryn-movement, plan, review]
---

# Feature and use-case map

One page of everything the module is meant to do, as Joe has it on 2026-12-24. Detail and history are in [`movement-core-2026-12.md`](movement-core-2026-12.md); where its later sections differ from earlier ones, the later ones win. Status: **built** = in the new engine on `movement-core/main`, passing at the table or being fixed; **next** = agreed, not built; **0.12** = exists only in the old add-on; **open** = not decided.

## The idea in three lines

- The module adds one thing to moving: a right-click request, path-found round walls.
- Dragging and selecting stay Foundry's own, except that one dragged token gets the path.
- Each player's page moves its own hero; the GM is not needed for players.

## 1. Right-click moves

| # | Who | Feature | Use cases | Fight | Status |
|---|---|---|---|---|---|
| 1.1 | Player | Move here (own hero) | cross the map; click beyond a shut door; click into rock; sealed room; selected pet instead of hero | not offered | built |
| 1.2 | Player | Follow me here | party pinned and in sheep mode; some offline; some on another level | not offered | built |
| 1.3 | Player | Go on ahead | scout stays, party goes | not offered | built |
| 1.4 | Player | Portrait: send one person | ask a single hero to a spot | not offered | built |
| 1.5 | Player | Sheep / cat / wolf | goes; is asked with a card (answers late, never, when walking); stays | n/a | built |
| 1.6 | GM | Converge here (N) | 20 mobs, scattered, mixed sizes, one door, room too small | yes, feet counted, warns only | next |
| 1.7 | GM | Converge on a creature (N) | surround a hero | yes | next |
| 1.8 | GM | Right-click on an unselected token keeps the selection; a line opens the usual token buttons | the one override of Foundry's selection | yes | next |
| 1.9 | All | Preview before the click: route, feet, who cannot go | door opens or shuts while the menu is open | GM only | built |

## 2. Dragging

| # | Feature | Use cases | Status |
|---|---|---|---|
| 2.1 | One dragged token finds its way round walls (player and GM) | spiral stair, doors, large creature, waypoints, secret door | next (0.12 has it) |
| 2.2 | Several dragged tokens: plain Foundry, untouched | GM places a group | next (removal) |
| 2.3 | Setting Everyone / GM only / Off for 2.1 | | next |
| 2.4 | Ghost button: a player drags or moves through walls while exploring; incorporeal creatures always | | 0.12, keep |

## 3. Followers

| # | Feature | Use cases | Status |
|---|---|---|---|
| 3.1 | Right-click a token you control: Follow me / Stop following | pet, familiar, buddy; GM: select followers, right-click the leader | next |
| 3.2 | Summons and familiars follow from the start; others off | | next |
| 3.3 | Dragging the leader brings followers along its path | follower of another size; follower cannot fit or a door shuts | next |
| 3.4 | Both selected and dragged: the grabbed one leads, the other follows | | next |
| 3.5 | Dragging only the follower ends the follow | scouting familiar | next |
| 3.6 | In a fight following pauses; after it the follower returns by itself | | next |
| 3.7 | A party call brings each hero's followers | | next |

## 4. While walking

| # | Feature | Use cases | Status |
|---|---|---|---|
| 4.1 | Click to stop (giver stops all, others their own, GM all) | early stop in a tunnel | built |
| 4.2 | A shut door or new wall stops the walker at it, on the mover's screen | slow line | built, fixing |
| 4.3 | Overlap on the way, own square at rest | two on one square | built, fixing |
| 4.4 | A fight starting stops everyone | | built |
| 4.5 | Traps, teleports, level changes cut a walk correctly | | built |
| 4.6 | Player drops out or reloads mid-walk; no GM connected | | built |
| 4.7 | A newer order or an arrow key replaces the walk; a native drag does too | | built / next (drag) |
| 4.8 | One Ctrl+Z undoes a walk; a GM converge undoes as one | | built / next |
| 4.9 | Reasons told when somebody does not go | | built |

## 5. Path rules

| # | Feature | Status |
|---|---|---|
| 5.1 | Tiny squares, rebuilt at each request; body width separate from combat space; narrow gaps and spiral stairs | built |
| 5.2 | Foes block, allies and the dead do not; difficult ground costs double | built |
| 5.3 | Secret doors never used or hinted; unseen foes and hidden tokens do not show | built |
| 5.4 | Levels, wall heights, one-way walls | built |
| 5.5 | Riders go with their mount | next |

## 6. Around the module

| # | Feature | Status |
|---|---|---|
| 6.1 | Table simulator, real maps, extreme mazes, limit finding | built, to be joined |
| 6.2 | Alt+W "that move was wrong" saves a replayable case | open (asked for earlier, not built) |
| 6.3 | The weekly updater runs the simulator before updating Foundry or dnd5e | open (same) |
| 6.4 | Map check: find walls that keep an open door blocked (found by hand in the vault) | candidate, not asked for |
| 6.5 | Pictures and a recording of the extreme mazes for friends | next |

## What the 0.12 add-on does that needs a decision or a check

The old module's README ([`../../foundry/module/pentaryn-movement/README.md`](../../foundry/module/pentaryn-movement/README.md)) and [`../foundry/movement.md`](../foundry/movement.md) are the full list: group march and swarm, staggered movement in fights, owned tokens drawn on top, walking over the dead, click-to-stop on any moving token, spent movement after a stop, settings, ghost policy.

## Joe's answers to the review, 2026-12-24
- [J] After a fight a follower still linked walks back by itself. A scout is one that was unlinked.
- [J] Summons that walk or fly follow from the start; placed spell effects do not.
- [J] In a fight followers move as they please (a drag in a fight does not unlink); when it ends they follow again.
- [J] Teleporting a character (portals, pins) takes its linked followers: both must read the link.
- [J] Dragging leader and follower together must use the path, not Foundry's straight same-offset move. Proposed [C]: where the selection is only a leader and its followers, drag just the grabbed one; the others follow.
- Still unanswered: review questions 1 (dragged hero obeys walk rules), 2 (unexplored ground; asked what it means), 3 (arrows and Move here bring pets), 7 (right-click override from two selected), 8 (pause), 9 (old extras).
- [J] Question 2: a route uses only what the player has explored or can see. GM unlimited. Toward the unexplored: walk as far as known ground goes [C].
- [J] 2026-12-24: "take all recommendations". Questions 1, 3, 7, 8, 9 are decided as picked: a dragged hero follows the walk rules outside fights (the finished drag becomes a walk of ours, which changes "drag is Foundry's own" for the release only); pets come with arrows and Move here; the right-click override starts at two selected; pause stops everyone; keep own tokens on top, bodies underneath, ghost, one GM off switch, the wrong-move report; drop the rest. Linked selection drags the grabbed one only.
- [J] Ghost stays as his fallback when pathing fails him: with it on, moves go straight through walls. He hopes to keep it off.
- Also to fix, from the review: routes over unexplored ground, pause, converge-on-a-creature surrounds, party calls name those left out.
