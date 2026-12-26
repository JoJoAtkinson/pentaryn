# Module bugs the table found

**Read this when:** a run of the movement table names a FOUND number, or you mend one of these.

One entry each. Its run is a named case marked `found` in [`cases.mjs`](../../../foundry/module/pentaryn-movement/test/rigs/table/cases.mjs) (expected to fail), and [`known.mjs`](../../../foundry/module/pentaryn-movement/test/rigs/table/known.mjs) says what it looks like, so that generated runs count it apart. A fixed one leaves both; its case stays, unmarked, as the regression.

All seen on 0.12.0 (movement-party/S6 at 973f2c0c), 2026-12-22. Since the last fixes of 0.12 (9f05a78d) members set off at other moments: FOUND 4 is gone, the others were seen there again. FOUND 9 and 11 are old bugs that are back: the live rounds found them, a version repaired them, a later rebuild let them go again. FOUND 14 to 21 came from the maps with a known answer (`KEY=`, [`key/`](../../../foundry/module/pentaryn-movement/test/rigs/table/key)), FOUND 22 from playing the named cases again with token vision on, FOUND 23 to 27 from tracing what failed in the first full run, FOUND 29 to 33 from the unseen seeds of hardening waves 2 to 5.

## Which are one cause

Traced on 0.12.0 with its last fixes, 2026-12-22. "Proven": a copy of the module with only that rule changed passes the cases (`--module <folder>`).

- **Gone with hardening wave 1** (an order that is over stays over: `core/orders.mjs`): 1, 3, 5, 7, 8, 10, 12, 13, 16, 23, 24, 25, and 2 beside it. Their cases stay, unmarked: V09.3, V19.2, V19.3, V20.2, AGAIN, HELD, HX1-04, TURN, OVERTAKEN, RELAY, UNSEEN, LOST, BREAKS (a GM's own drag as a fight starts, once told under 5), OUTSIDE (a walk written before the fight); 24 and 2 are held by `test/pin-stop.test.mjs`.
- **Gone with hardening wave 2** (one chooser of where a drop ends, `pathfind.mjs` `placeSteps`; a move that is made knows the creatures its player cannot see): 6, 14, 17, 18, 19, 22, 27, and a group's leader resting on an ally. Their cases stay, unmarked: MOUTH, HUSH, SNAP, LARGE, OFFGRID, LOOK, FITS, ALLY, DARK (a foe out of sight), VEIL (foes the GM has hidden). FOUND 22's first guess, the joints of the wall pieces, was right for the shut door only (11 cases); 31 of its 46 were the unseen foe: the page planned without him, the write met him.
- **Gone with hardening wave 3** (a new order takes a walking token over where it is drawn, `takeover.mjs`; one chooser of where a stop rests it, `stop.mjs` `stopSpot`; one test of a way against the walls): 15, 26, 28. Their cases stay, unmarked: ONEWAY, CROWD, DOUBLE; and the judge's rule `oldEnd` fails every party order whose walkers first go on to the end of the order before (37 of the 219 cases of `changes` did). Beside them OVERTOOK, an undo that overtook a stop on a slow line (one page drew the token where the stop had held it, for good; never numbered).
- **Gone with hardening wave 4** (the virtual map, `core/ground.mjs`: which neighbouring squares are connected is asked of Foundry once and kept while the walls stand; a search ends when it has seen every square, not after a time): 20, 21. Their cases stay, unmarked: MAZE, SLICE, `party:h43`; and JAIL, JAILED, WARDEN, WARREN, big maps full of walls of 40 to 150 squares (`--big 100`: as many unseen ones as you like). Found on the way and gone with it, never numbered: a follower whose way had more than 256 corners was refused by the GM (WARREN); a fight that began as the leader set off named him among those who stay (V20.3).
- **Gone with hardening wave 5** (a page that does not draw a walker knows where he is by the clock, `core/walks.mjs`; whoever has not been here all the while leaves the door's cut to the GM): 30, 31. Their cases stay, unmarked: ABSENT, BACK; and ASTRAY, a move that goes out as the line comes back. Found on the way and gone with it, never numbered: a GM whose page had loaded since knew nothing of the walkers he had written, and neither a door nor a click stopped them (RESTART).
- Alone: 9, 11, 29, 32, 33.

## FOUND 9: a group dragged by marked waypoints (Ctrl, F) rests on one square at a wall

`make foundry-movement-rig RIG=table ARGS="--case R2-1"`. Six tokens are dragged together with a waypoint marked beyond a wall: three rest on one square, three on another, and nobody is told. Such a drag is core's own move by design (`drop.mjs`, movement.md item 7), and core stacks them so with the drag help off too. But it is the bug of the live rounds D-1 and R2-1 (two members on one spot), repaired in 0.4.1 and 0.4.2 by cutting core's paths before each other's rest, and gone with the old planner in 0.9.0 (c9ad9060); the use-doc's one rule still says that two tokens never overlap at rest. Either the cut comes back, or the rule names the exception.

## FOUND 11: a swarm round a Large leaves one of the touching squares empty

`make foundry-movement-rig RIG=table ARGS="--case S02.d"` (station S02, ten monsters and four heroes dropped on the Large target): 11 of the 12 squares that touch it are taken, the corner at (3, 1) stays free, and two members stand in the second ring. The playground suite's hard check S02.d asks for 12. 0.10.0's second live round repaired it (10 of 12), 0.11.0 still fills all 12; since the group engine (23e07d1f: 9, acc61f12: 11) it does not. Traced: three heroes in turn are offered the last free touching square, the field reaches it, and the route to it fails without a reason; the group mixes monsters and heroes. Not looked into further (first guess: dnd5e lets the hostile mates block it where they still stand).

## FOUND 29: a big follower who cannot come nearer stays without a word

`make foundry-movement-rig RIG=table ARGS="--case HUGE"` (vault, a Huge among four; also `--seed large:362411`, `large:362425`). The field for a body as big as his goes to the nearest place such a body may stand by the leader (`core/group-plan.mjs` `anchorsFor`), here five squares off; his own square is the best spot of that field, so the plan has him "in place" (`atStart`) and nobody is told. The use-doc says that a Large who cannot follow stays, named. The same before hardening wave 2 (dc88b9d4).

## FOUND 32: a big token before a shut door is told "No route there", not that a door is shut

`make foundry-movement-rig RIG=table ARGS="--case BULK"` (also `--seed large:h286429`). A Large is dropped where only a shut door bars the way: it stays, and the notice says "No route there." A Medium one is told "No route there: a door is shut." Not traced: the reason is worked out in `pathfind.mjs` (`noneSteps`, a refused leg's reason) on the narrow ways' field; first guess, that field does not serve a body of two squares. The same before hardening wave 4 (5cca3e56).

## FOUND 33: a party sent anew just after its sender's line was back sets off in two halves, 9 s apart

`make foundry-movement-rig RIG=table ARGS="--case RESENT"` (also `--seed line:617511`). The line drops for 1.7 s while the party is on its way, on a slow line, and the sender sends it anew as the line is back. The GM walks his members at once, but the sender names them as "Stayed behind (refused:TIMEOUT)" 10.8 s after the order, and one of his own sets off only then: it waits for a mate the GM writes, as long as a member waits at all (`group-engine.mjs` `HOLD_MS`, 9 s). Not traced; first guess: a request asked while the line was down gets no answer, and the new order waits for it. The same before hardening wave 4 (5cca3e56).
