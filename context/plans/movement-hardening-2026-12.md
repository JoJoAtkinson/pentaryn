---
title: Hardening pentaryn-movement on the table (the in-memory simulator)
status: hardening running since 2026-12-22
last_modified: 2026-12-22
tags: [foundry, module, pentaryn-movement, testing, simulator, plan]
---

# Hardening movement on the table

**Read this when:** building or running the hardening of pentaryn-movement 0.12, or changing how the table's runs are organised. **Not this file:** what 0.12 does → [`movement-party-2026-12.md`](movement-party-2026-12.md) · the commands that come after → [`movement-commands-2026-12.md`](movement-commands-2026-12.md) · the table itself → `foundry/module/pentaryn-movement/test/table/README.md`.

Joe, 2026-12-22 [J]: stop chasing single bugs live. Run thousands of cases in memory, see which groups fail, fix the biggest cause first, and never accept a fix that breaks something else. The tests are written once, deterministic, committed, and cost no tokens to run.

## Categories and tiers [J]

Every case, named or generated, belongs to exactly one category: single drag, group drag, party command, doors, stopping, tight places and resting, large creatures, changes while a move is on its way, slow line, slow or hidden page, joining and leaving, fights, several maps or levels, unreachable. The list may be corrected once the cases are looked at.

| Tier | What runs | When | Aim |
|---|---|---|---|
| **Glance** | a few baseline cases of each category | every change | under 30 s |
| **Category** | everything in one or a few categories | working on that area | a minute or two |
| **Wide** | a fixed, balanced sample of all categories | the glance and the category pass | a few minutes |
| **Full** | 10,000 and more | before a merge, overnight, before a Foundry or dnd5e update | well under an hour |

- The default command climbs: glance, then wide, then full, and **stops at the first tier with a new failure**, naming the categories that failed and the one command that runs just those.
- A fixed category run goes back up the tiers: category, glance of all, wide, full.
- A baseline of expected results is kept: a change shows as newly failing, newly passing, or unchanged.
- The report is one page made by the script, without an agent: per category run / failed / share, then failures grouped by likely cause (same broken rule, same code path, same shape after shrinking), the smallest example of each, ranked by count and by what a player would notice.

## Speed

Measure first (start-up, planning, walking, judging). Expected gain: load once and play many cases in the same table; 14 at a time on BOSS (measured 2026-12-22 under load: 4 → 0.43, 8 → 0.67, 14 → 0.88 cases a second). A reused table must give the same result as a fresh one, checked by script on a sample in every wide run.

## The hardening loop

1. Merge the last fixes of 0.12 (tag `movement-0.12-before-table`) into the table's branch. Full run: the starting score per category.
2. Take the cause with the most cases and the worst effect. Find the rule that is missing, not a patch per example. Known on 2026-12-22 (FOUND 1 to 8): about half come from the world changing while a move is on its way.
3. Fix. Then category, glance, wide, full. Accept only when the target group is gone, nothing that passed fails, and unseen seeds pass as well.
4. Repeat until 10,000 unseen cases have no hard failure. Every cause leaves one small permanent case.
5. A short live round in the browser for feel, speed and what the table cannot see, then the PR.

## The sceptic's verdict, 2026-12-22 — binding for every wave, gate and review

**A red run can be trusted once its picture is checked. A green run cannot be trusted alone.** 42 one-line breakages were put into the module: the table noticed 12 as delivered and 23 after repairs; the unit tests 31; four are seen by the table only. So the table proves the paths its cases walk, not that a change is safe.

1. **First, before the next fix is judged:** merge movement-sim/main up to 46f9a7c6 (ten commits: a hidden failure in named cases, the page clock, the simulated hand's Shift, new cases, vision). Expect small conflicts in client, clock, judge, play, README, the runner. Remove the FOUND 20 pattern in `known.mjs` that also hides lateness in the vault.
2. **The baseline compares causes.** A case known to fail counts as known only while it fails for the same cause; another cause is a new failure.
3. **Token vision on.** A fair share of generated scenarios and hard maps plays with token vision on (FOUND 22: with vision on a player is not told a door is shut, and the party walks up to it). Real games have it on; the live matrix turned it off. The live round plays at least V05, V07 and V09 with vision on.
4. **Every gate also runs the module's unit suite** (alone, or repeated alone when a time budget fails under load) and the pins suite. Green needs both.
5. **Every fix is tested by breaking it:** take the repair out again, or damage it in two or three plausible ways, and show that a case or unit test notices. A guard nobody notices losing gets a test. R4-4 no longer guards its repair: give it a case that does.
6. **The final review repeats the breakages** (at least 40, written down before running) over table and unit tests together, reports the share caught, and adds tests for the misses a player could feel. Known gaps: the GM's own checks of what a player sends (needs forged requests, since no honest page can trigger them), another user's stop of a token in a doorway, two screens cutting one walker, a spot half inside a wall, the wait for a relayed mate, walls a player has not seen, an old search that ends after a new drop.
7. **Order by what a player notices**, not by count alone. The sceptic's ranking: 22, 14, 3 with 1, 12, 5, 16, 2, 10, 17 with 18, 6, 9, 19, 11, 7, 13, 20, 21, 15, 8. Causes and the small change that cleared each in a scratch copy are in FOUND.md; they are proof of the cause, not finished fixes. Where the design's rule removes several of them, the rule comes first.
8. FOUND 9 (a group dragged by marked waypoints piles up at a wall) is a bug, not an exception: nobody rests on anybody.

## Big mazes are the proof [J, 2026-12-23] — must be done before the final review

Joe: finding the way through big, complex mazes and very long routes is how we know the pathfinding and everything round it comes together. So FOUND 20 and 21 are not "rare" leftovers.

- **Must hold:** if a way exists on a map up to 150 by 150 squares, packed with walls, it is found: for one token and for a party. A time limit may delay an answer, never turn into "No route there". If a search is cut off, it says it is still looking or that it gave up, not that there is no way. Everybody is under way within 4 s on an ordinary page and the page never stalls (no single step over 50 ms).
- **Cause to go after, not the limits:** the search itself is right and matches the independent answer key; its price is asking Foundry's walls again for every step, the group's whole-map field asks for every square (7.6 of 8.6 s on `party:h43`), `spotPool` `best` grows rings square by square in one piece, and `fitPath` does not yield. Raising the caps alone is not the fix.
- **The way to do it [J, 2026-12-23]:** a virtual copy of the map, solved outside the game engine; the game only carries out the finished path, where stops, doors and fights are still watched as today. So: work out once per map which neighbouring squares are connected (per body size, and per kind of wall and door as needed), in idle slices after the map loads, kept while the walls stand, and only the squares round a changed wall or door worked out again. Searches, fields and areas then read it. The review of 2026-12-21 dropped a compiled graph because it would copy Foundry's collision rules; filling the table by asking today's own step test keeps one rule and avoids that. Cheaper steps (a field that stops once all members are reached, a coarse-to-fine search) only if this copy alone does not meet the line above.
- **Tests:** hard maps at 100 and 150 squares, mazes with one way only, spirals, combs, several doors, for one token, 4, 8 and 24, vision on and off; against the answer key; at least 500 unseen ones clean. Speed judged on the real page in the live round with one 100 by 100 and one 150 by 150 maze on a ZZ scene.
- **The jail cell [J]:** Joe's worst case, a permanent test at 40, 100 and 150 squares: start and goal side by side with a wall between that can be seen through but not passed, and the only way runs away from the goal, round the whole map and back. So neither the straight distance nor "is it getting closer" may decide how long to search or when to give up. The bound is the number of squares. Its twins: the same with no way at all (the answer "no" must come at once), the same with a shut door as the only opening (say so), and the same with a gap in the wall just under and just over the width that counts as a way.
- **Searching from both ends** (Joe's idea) is worth measuring: it ends at once when the goal is shut in a small place, which a search from the start only learns after flooding the map. It does not shorten the jail cell. Knowing the connected areas beforehand gives the same quick "no", so keep whichever is simpler.
- **What the virtual map must get right:** (1) one rule: it is filled by today's own step test, and a test compares it with a direct question to Foundry on random squares after random wall and door changes; (2) what differs per mover stays outside it or is part of its key: body size, walls and doors a player has not seen or is not told about, one-way walls by direction; (3) creatures, party squares and hazards are laid over it live, never saved in it; (4) a wall or door change marks its squares stale at once, before the next plan reads them; (5) before it is full, a search asks for the squares it needs and saves the answers, so nobody waits for the map to finish loading; (6) nothing on the way is trusted from it once walking: the write and the walk are checked against the real walls as now; (7) memory and fill time are measured on the vault and on 150 by 150 with 11,000 walls, filled in slices that never cost a frame. The old per-search caches it replaces are deleted.
- **When the virtual map is made (decided with Joe, 2026-12-23):** on every page, in memory, in idle slices when a scene is drawn; kept current from the wall and door changes Foundry broadcasts; before each search a cheap check that no change is waiting. NOT made on request, NOT preprocessed at import, NOT saved or sent: a saved copy goes wrong when the GM moves a wall or Foundry changes a rule, and saves about a tenth of a second. Other body sizes on first use. Keep it this simple.
- **Measured 2026-12-23** (simulator, installed Foundry's own `checkCollision`, one Medium body, all 8 neighbours both ways, this machine, some load): vault 40 by 30 with 1,018 walls 122 ms; 100 by 100 maze with 4,926 walls 640 ms; 150 by 150 maze with 11,066 walls 1,366 ms; about 7 µs a question, 0.05 ms for one square and its neighbours. Corner, body and narrow-way tests come on top. Searching a filled map of 22,500 squares (the jail cell, four directions, no costs): 0.25 ms.

## Review with Joe, 2026-12-23: what makes it work, and what keeps it working

**This section and "Big mazes are the proof" outrank the design brief.** The brief lists the slow maze and FOUND 9 and 11 as not worth fixing; Joe decided otherwise for the maze, and nobody rests on anybody (9). 11 may stay open.

The virtual map answers "is there a way, and which". It does not by itself cure what goes wrong while walking: that is rules 1 to 3 (an order ends at the writer; a write to a walking token is a takeover; one chooser of the resting place). Both are needed.

Three pieces were missing and are part of the work, after the virtual map and before the final review:

1. **It repairs itself in play.** When the real wall test refuses a step that the virtual map allowed, or the other way round, those squares are asked again, the route is planned once more from where the token stands, and the event is counted in telemetry. After that one try: stop on a free square and say why. Never a loop, never through a wall, never silent.
2. **A bug in the real game becomes a test.** Today "That move was wrong" (Alt+W) files the last ten seconds as a report to read. It must hold enough to be played again: map walls and doors with their states, tokens with size, place, owner and visibility, the orders and clicks with their times, wall and door changes, line delay, module and Foundry versions. A script turns a report into a `CASE=<file.json>`; notes, names and other private text stay out. Also filed by itself, at most a few a session, when the judge's own hard rules break in play (a wall crossed, two resting on one square, an order that leaves somebody walking, "no way" where the areas are connected).
3. **It is asked before every change of the ground.** The updater runs glance and wide against a new Foundry or dnd5e before it installs it, and reports a new failure as a reason to hold the update; the module's own sync gate runs the glance. The old commits it replays must stay reachable after the merge (tags).

Also add the case the design asked for and nobody wrote: the GM reloads in the middle of an order (unknown order counts as ended; tokens stand still, nobody is stuck, the next order works).

**What may be promised:** on every map, a way that exists is found or the reason is said; nobody passes a wall, rests on another or ignores a stop, as far as these tests and those players' reports have shown. Not "never a bug": the measure is that each one found once stays gone.

## Speed and size are checked too, 2026-12-23

Joe asked whether speed and bloat need checks of their own. They do: the table proves behaviour, not tightness.

- **Speed in every gate.** Run `PERF=1` against the figures of the last ACCEPTED wave. A figure more than 25 % worse is fixed, or explained in the commit with its cause and why a player will not notice. `perf-baseline.json` is never re-recorded worse without that. Open now: "pillars 60, large" busyMs 175 -> 1311, "pillars 100, one" 800 -> 1469, "walls 100, one" 106 -> 216 (wave 4).
- **Size in every wave.** A wave that adds net module lines says what the lines buy and what they replaced.
- **One tidy pass at the end**, after the last behaviour fix and before Joe merges: dead code, two functions doing one job, workarounds whose cause is gone, exports and settings nobody uses, comments about old versions. No behaviour change. Proof: the same table results, unit suites and speed figures before and after. The live check runs on the tidied code.

## Doors, decided by Joe, 2026-12-23

- A door is shut for a walker when it is shut on the screen that navigates him. If he is through there, he is through for everybody; others may see him pass a shut door "like a ghost". No pull-back. This lag case is accepted, not a bug.
- Otherwise he walks up to the shut door and stops; the player asks for a new move.
- The fixing goes on as it is. Do not rebuild anything only for this; a trial of a smaller core runs apart (`movement-spike/core`), and Joe decides after it.
