# Cases a rule of the new core changes

**Read this when:** a case behaves differently for `--engine core` than for the old engine, or to check what was changed for 0.13. Written by `node foundry/module/pentaryn-movement/test/rigs/table/convert.mjs` from convert.mjs, which is what is played; do not edit it. The rules are those of `context/plans/movement-core-2026-12.md`. The old cases are not touched: the old engine is still scored on them.

## What people do

The expectation stays, only the hand changes.

| Old step | Rule | New step | Named cases |
|---|---|---|---|
| the GM drags several | One dragged token gets our way; several by the right-click request | Move selected here, to the same place; in a fight the grabbed one alone, for several are Foundry's own there | V05, MOUTH, OVERTOOK, LARGE, MAZE, WARREN, D-1, R4-1, H3-01, H3-05, H4-01, HX1-01, AR1-05, AR1-08, AR2-02, AR2-08, AR3-01, D8 |
| a player drags his hero and others he owns | The grabbed one is dragged, the others follow | the same: the others are his hero's summons, and follow it | TUNNEL, S06.a, S05.j3, S05.p, S05.q, S05.i |
| Move party here, by the menu or the API | the menu's new names | Follow me here | V03, V04, GM, V05, V06, V11, V15, V17, V19, V22, V23, V24, V26, DOUBLE, ABSENT, RESTART, HUGE, RESENT, VEIL, AGAIN, OVERTAKEN, HELD, LOST, VALVE, ONEWAY, RELAY, SLICE, JAIL, JAILED, WARDEN, WARREN |
| the Follow button off; `follow: false` | Follow has three modes | lone wolf (`never`) | V14, and generated ones |

## What a named case expects

| Case | Rule | Old expectation | New expectation |
|---|---|---|---|
| V07 | A click beyond a shut door he can see: walk up to it, not "No route" | nobody moves while the door is shut; told "No route there: a door is shut" | they walk up to the door at once, nobody is told "No route"; opened, the second order brings all in |
| V08 | A click beyond a shut door he can see: walk up to it, not "No route" | nobody moves; told "No route there" | they walk up to the locked door and stop before it (a locked door is a shut one he can see); no locked door is crossed (judge: wall) |
| V10 | A click beyond a shut door he can see: walk up to it, not "No route" | ends within 3 squares of the drop, or stays and is told | the same; or he stands before a shut door, where only that was in the way; staying is told by Foundry's ruler, which marks the drop as out of reach ('Players and GM drag natively') |
| V12 | Body and combat space are two sizes: a Large fits through 4 ft | a Large follower stays outside a 5 ft door, named | he comes in too, or is named |
| V14 | Nobody stays behind without a reason told | a lone wolf stays, and is no news | he stays, and the giver is told so |
| V16 | Each player's page moves its own hero; the GM is not needed, his page moves only heroes with no player online | the player's own tokens go; told "No GM connected" | the same go, since nobody else's player is there; the three heroes without a player are named |
| V18 | The newest order wins | the newer wins, and the older giver is told "took over" | the newer wins; the design asks for no notice to the older giver |
| V09 | A door shuts or a click stops: everyone stops first; then whoever overlaps is pushed apart, one round, short moves | whoever had not passed the door rests outside, on a whole square | the same, by his middle: he stands before the door, on no square |
| V20 | A fight starts: all stop, each on a square of his own | who walks finishes, who has not set off stays and is named | all stop, on squares of their own (judge: fightOn, offSquare, share) |
| V21 | Each player's page moves its own hero; the GM is not needed, his page moves only heroes with no player online | what the GM walks finishes when the giver reloads; the rest may stay | everybody finishes: each walk is one write, made at the click |
| DOOR | A click beyond a shut door he can see: walk up to it, not "No route" | told "a door is shut", nobody moves; opened, they come in; Hero 3 is clicked 2 squares on | they walk up to the door; opened, the second order brings them in; the click on Hero 3, 4.3 squares on (by the first order he comes 4 squares far), stops him alone, as before |
| LOOK | A click beyond a shut door he can see: walk up to it, not "No route" | told "a door is shut", nobody walks up to it | they walk up to it |
| TWICE | Heroes spread loosely round the spot | the second order leads to (4, 1), and nobody comes back to his start | to (2, 4): round (4, 1) Hero 3 has his place nearest, which is where he started |
| DARK | Foes this asker cannot see do not bend or block the way | goes round the foe he cannot see; in a fight stops before him, told "in the way" | the unseen foe neither bends nor stops the way; in a fight, where a drag is Foundry's own, he is stopped before him and nothing is said |
| RIDER | Riders go with their mount: a later stage | the rider keeps his place on the mount | he follows, and rests beside it |
| ANEW | The newest order wins | turns where he is drawn, in the same write (a jump to where he is, then the way) | the newer order ends the older walk where he is, then he goes there straight |
| BACK | The newest order wins | turns where he is drawn, in the same write | the newer order ends the older walk where he is, then he goes there straight |
| ASTRAY | Each player's page moves its own hero; the GM is not needed, his page moves only heroes with no player online | the move goes out as the line comes back, across the door that shut, and is stopped | whoever has not set off when the door shuts does not cross it (judge: wall) |
| AWAY | A door shuts or a click stops: everyone stops first; then whoever overlaps is pushed apart, one round, short moves | all stop, exactly on their ways | all stop where they are, then step out of each other |
| UNSEEN | Anybody else's click stops his own hero only; the giver's or the GM's stops all | the giver's click stops all, his own hidden hero too | the same; the hidden hero counts on no page, so he may not have gone at all |
| RACE | Anybody else's click stops his own hero only; the giver's or the GM's stops all | the follower rests where the click that reached the server first saw him: his owner's | the giver's click ends all, the owner's finds him stopped or ends him where he is: he rests short of his goal, the same on all pages |
| BREAKS | A fight starts: all stop, each on a square of his own | who waits for his turn stays and is named; who walks finishes | all stop on squares of their own |
| TURN | In a fight a drag is Foundry's own; the walk of ours there is Move here | after Next Turn no more than two more squares are written | after Next Turn he goes no further than two squares |
| R7-2 | In a fight a drag is Foundry's own; the walk of ours there is Move here | after Next Turn nobody is written more than two squares | after Next Turn nobody goes further than two squares |
| CROWD | A door shuts or a click stops: everyone stops first; then whoever overlaps is pushed apart, one round, short moves | stops at the first free spot ahead (column 8) | stops where he is, in one write, and steps out of his friend, forward or back (judge: share, pushed) |
| GONE | A dropped connection ends the walk; nothing goes on with it | a click by the owner of all stops all, the giver gone | a converge is written by the GM who gave it: he leaves and all stop there; the click finds nobody walking |
| ALLY | Floor or rock beyond a wall is "No route there" for whoever sees it | the leader comes as near as he can | nobody goes, the GM is told |
| SLIT | Body and combat space are two sizes: a Large fits through 4 ft | a slit of 0.28 squares is too narrow | one a hand narrower than a Medium needs (0.23) |
| S02.d | Heroes come to rest, or are stopped, loosely: on no square | 12 touching the Large | 10: they rest loosely round it, not one to a square |
| R5-1 | In a fight a drag is Foundry's own; the walk of ours there is Move here | the GM's drag of six | Move here, as far as he may |
| HX1-04 | In a fight a drag is Foundry's own; the walk of ours there is Move here | the GM's drag | Move here |
| AR1-01 | In a fight a drag is Foundry's own; the walk of ours there is Move here | the GM's drag | Move here |
| R2-5 | A door shuts or a click stops: everyone stops first; then whoever overlaps is pushed apart, one round, short moves | nobody rests across the door's line | each stops where he is, on his way, by his middle before the door or past it (judge: wall) |
| S1R1-07 | Heroes come to rest, or are stopped, loosely: on no square | the Large rests on a square | where there is room for it |
| H3-13 | Players and GM drag natively | a flick lands where the pointer came up | it lands where Foundry's own drag was by then, with the module off too |
| R2-1 | Several by the right-click request, which has no marked points | a block dragged by one marked point | Move selected here, without it |
| H1-04 | Body and combat space are two sizes: a Large fits through 4 ft | a Large does not pass a door one square wide | he does |
| R4-5 | A door shuts or a click stops: everyone stops first; then whoever overlaps is pushed apart, one round, short moves | rests on a square, not in the wall beside the corridor | stands where he was stopped, on his way, with room for his body beside him (judge: wall) |
| R7-3 | Dropped with the old engine: a door that will not shut beside a walker | a press on a door's icon beside a walker leaves the door open | the door shuts; he stops before it or is past it (judge: wall) |
| R3-1 | Everybody starts at once | not asked since 0.9.0: members not yet sent stay when the GM reloads | nobody waits, so nobody is left when the GM reloads |
| R5-2 | Everybody starts at once | not asked since 0.9.0, as R3-1 | nobody waits, so nobody is left when the GM reloads |

## What the generators and the judge expect

| Where | Rule | Old expectation | New expectation |
|---|---|---|---|
| gen.mjs, kinds.mjs: `gmDrag` | One dragged token gets our way; several by the right-click request | a GM's drag of several | Move selected here |
| gen.mjs: `party`, `api`, `again` | the menu's new names | Move party here | Follow me here |
| judge `late` → `together` | Everybody starts at once | the last of a group sets off within 4 s | every member within 1 s and four times the line |
| judge `lost` → `silent` | Nobody stays behind without a reason told | a member who stays is named, unless something cut into the order or he is a lone wolf | always, except when a click ended the order at its start or he stands there already; wolves and cats who stay are named too |
| judge `wall` | A door is shut for a walker when it is shut on the page that moves him | a page that has known the door shut for four times the line draws nobody through it | judged by the page that moves him, a few frames after it heard; elsewhere he may pass like a ghost (soft) |
| judge `restOverlap` → `share` | Token circles (smaller than the square) judge overlap; no room means they stay overlapped | excused: a race between two people, a giver who left, an undo | circles of 70 % of a token: a fault only where one of the two had room beside him, in sight; not after an undo, nor with somebody the giver could not see or who can be written by nobody; in a fight whole squares |
| judge `wentOn`, new `heldBack` | Anybody else's click stops his own hero only; the giver's or the GM's stops all | whoever owns or sent all of a group stops all of it | the giver and a GM stop all; anybody else his own hero, and the others must go on |
| judge `wentOn`, how far | A door shuts or a click stops: everyone stops first; then whoever overlaps is pushed apart, one round, short moves | nobody rests more than 3 squares from where he was at the click | the same, the step aside included; not asked of a second click on one who was ended already |
| judge, new `pushed` | A door shuts or a click stops: everyone stops first; then whoever overlaps is pushed apart, one round, short moves | — | nobody steps aside further than 2 squares, or a second time |
| key-grid | No precise squares out of combat | rests on whole squares | asked in a fight only (judge: offSquare) |
| key-snap, key-none | A click into rock ends beside it within 2.5 squares, else "No route there" | within 3 squares | within 2.5 |
| judge `overspent` | Dragging in a fight is Foundry's own | a member of a group's drag does not pass its speed | asked of Move here; how far a drag may go is the ruler's to show |
| judge, new `fightOn` | A fight starts: all stop, each on a square of his own | whoever was sent before the fight finishes | nobody goes on |
| key-door | A click beyond a shut door he can see: walk up to it, not "No route" | nobody moves; told "a door is shut" | the leader stands at a shut door; nobody is told "No route" |
| key-refuse, key-none for a Large | Body and combat space are two sizes: a Large fits through 4 ft | goes only where two squares are free side by side | goes wherever a square is, and rests there |
| key, foes | Foes this asker cannot see do not bend or block the way | every foe blocks | only one the giver's page shows |

Not asked of either engine, and why, stands in history.mjs (`now`): R4-3, HX1-02, S1R1-04, AR1-07, AR3-03, S6-V04, S6-V17.
