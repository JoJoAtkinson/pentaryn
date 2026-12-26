# Is a drag smooth?

Drags a Medium and a Large token across a map of 160 x 160 squares in a real browser, as a player who has explored part of it and with the whole map known as a GM has it, along open floor and to places shut off, and fails when a person would notice: the picture stands still, stutters, or the line to the goal is late. The other rigs know what a drag answers; only a browser knows what it costs there.

```
make foundry-movement-rig RIG=smooth [ARGS="..."]

--limit 50          ms our planning may hold the page in one piece
--late 5            % of the frames that may come late (more than 40 ms after the last)
--line 300          ms from the begin of the drag to the first line (with --first only where it is given)
--scene <id>        a map of this world in place of the drawn one (copied into the page's memory)
--rounds 3          each drag so often; the best round counts, so that a busy machine is not our fault (every round is printed: single ones run over)
--module <folder>   another version of the module (default: this checkout's)

--first <n>         in place of all that: the first drag after a page load, n loads of each kind (below)
--rest 5000,0       ms the page is left alone after the map is drawn, before the pointer comes
--holds 400         ms the pointer rests on the token before it presses (0,100,400: three kinds of loads)
--against <folder>  a second build, measured in turn with this one, load by load
--user <id>         who joins (default: ZZ Player8A)      --url <Foundry>      --browser <CDP address>
```

**Needs** Foundry running with a world of dnd5e where this module is on, a test user without a password (never a real player), `puppeteer-core` (from `automation/headless-gm`) and a Chrome with a real GPU over CDP: on BOSS `automation/browser-test/wingpu-start.sh` (`context/foundry/browser-testing.md`). Where one of them is missing it says so and is skipped. It takes about two minutes. Only a quiet machine tells the truth (`uptime`): at a load of 15 the same build that passes otherwise fails, with first lines of 1.5 to 5 s. The others at the table see the test user come and go, nothing else.

**It leaves nothing behind.** The map is drawn from a number (`rooms` of `../table/key/builds.mjs`, with stairs added), and scene, actors and tokens are only ever in the memory of the test's own page: from the moment they are there that page sends the server no word. The module comes from the folder, not from the server, so nothing has to be installed to measure it.

**What is measured:** Chrome's own profile of the page. A piece is unbroken time in which the planning (`way/` drag, plan, read, search, sheet, rest) is on the stack, Foundry's own answers to it included. Beside it: how many frames came late, and when Foundry first had a way to draw (the pointer rests on the token 0.4 s before it presses, as a quick hand does). Exit 1 when one of the three is over its limit: the piece and the frames in their best round, the line in the middle one (of two, the quicker).

**The first drag after a page has loaded** is measured apart, with `--first`: the code runs cold then. Since 0.13.1 the likely token's map is made ready while the page is idle, and its line comes with the next frame (figures below); on a busy machine it can still be later. Here it shows as the first number of the first line and, as one round, does not fail the rig.

## The first drag, and what the load costs (`--first`)

Each load is a new page that joins anew. The map is drawn as soon as the game is ready, with the Medium token selected; the page is left alone for `--rest` ms, the pointer comes to the token, rests there for `--holds` ms, presses and drags. Until the map is drawn the page hears of no pointer: a token of the scene the user comes in on, under it by chance, would have warmed our code. For player and GM:

- **first line**: median and worst ms from the begin of the drag to the first line, and the same from the press (a page held just then begins the drag late, which only the second shows). "really" is how long the pointer was on the token.
- **longest stretch the page is held**, **held in all**: Chrome's long tasks (50 ms and more, whoever's they are) in the `--rest` ms after the map is drawn. **frames late**: more than 40 ms after the last, in that time.
- **longest piece of our planning** in that time, and **heap in use** at its end with the rubbish collected: from two loads of their own for each, since the profile and the collecting would change the drag. The heap holds all of Foundry: only the difference between two builds says something, and 1 MB of it is noise.
- **from calling the page to game.ready**: that a change does not make the load itself longer. The module's files come through the rig and are never cached, so it is a little longer than a player's.

Two builds are compared in one run, taking turns load by load, so that a machine growing slower hits both. This one against another (the build before, in a worktree):

```
make foundry-movement-rig RIG=smooth ARGS="--first 5 --module <after> --against <before>"
```

About 12 minutes on a quiet BOSS (`--first 4`: 10), reckoned at 9 s from calling a page to game.ready; one build alone half of that. Each line gives the one, the other and the difference of the medians. It fails (exit 1) only with `--line`, where a median first line of the `--module` build is over it: `--line 300` is what preparing the token beforehand has to reach after 5 s left alone, and there the other figures should not grow.

**Measured** 2026-12-26 on a quiet BOSS, before (f1927814) and after (b5590997) in one run; 5 loads of each kind on the drawn map, 3 on the castle; the pointer 400 ms on the token. First line as median / worst.

| map, who | build | first line after 5 s, ms | after 0 s, ms | page held, longest ms | our longest piece ms | heap MB | game.ready ms |
|---|---|---|---|---|---|---|---|
| drawn, player | before | 67 / 533 | 50 / 83 | 0 | 0 | 152.9 | 8880 |
| | after | 17 / 17 | 17 / 17 | 0 | 8.4 | 154.1 | 8856 |
| drawn, GM | before | 33 / 33 | 33 / 67 | 0 | 0 | 159.3 | 8847 |
| | after | 17 / 33 | 17 / 33 | 0 | 7.0 | 160.5 | 8852 |
| castle, player | before | 33 / 50 | | 11 | 0 | 168.9 | 8852 |
| | after | 17 / 17 | | 11 | 9.6 | 169.7 | 8807 |
| castle, GM | before | 33 / 33 | | 55 | 0 | 175.2 | 8849 |
| | after | 17 / 17 | | 51 | 9.5 | 176.4 | 8842 |

17 ms is one frame: the least there is. The 1 to 4 s seen earlier came with other work on the machine and did not come back on a quiet one; what the change takes away is the odd slow one (533 ms once in 5) and the wait on a busy computer.

**Why these limits:** 50 ms is three frames, from where a hitch is seen (and what browsers call a long task). The planning works in slices of 4 ms with a rest between, but slices that follow each other between two frames look like one piece in the profile: a drag that misses no frame has pieces of up to 17 ms or so, and with the limit at one frame (16) the rig failed for that and said nothing. Measured on BOSS with nothing else running, on 2026-12-25: the build before the drags were sliced (176c04c7) has pieces of 161 to 1376 ms and 20 to 80 % of its frames late, this one 14 to 19 ms and 0.3 %.
