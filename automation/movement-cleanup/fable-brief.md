# Fable sign-off brief — pentaryn-movement cleanup 0.10.3 (2026-11-28)

The review covers branch movement-0.9, from 5debda95 (the pin fleet, 0.10.2 code) to HEAD. It covers slices S1–S3, S5 and S6. S4 was measured and dropped. Joe's rule was that behaviour stays identical (decisions.md, 2026-11-25 item 3). The world still runs 0.10.2: nothing has been deployed or pushed.

## What changed
- **S1 0c1a5682, dead code.** Deleted motion-core `firstConflict`, `minSeparation` and their helpers, pathfind-core `edgeKey`, and four `ctx.expose` keys. A repo-wide grep finds no reader left anywhere, browser checks included. One test went with the code, so node tests are 773 → 772.
- **S2 7ea6e53c, stop.mjs plumbing.** Repeated code is now shared helpers: `sizeOf`, `centreOf`, `discAt`, `routeOf`, `spotsFor`, `nameStayed`, `snapPx`, `carryTo`, `walkPoints`. I read every hunk against the old code. The predicates, guards, notice keys, waypoint fields, try/catch shape and timers all match.
- **S3 0e623d85, shared constants and helpers.** `GROUP_OPT` and `LEAD_OPT` moved to movement-core with the same strings. There is now one `segDist` with an `eps` argument (0 or 1e-12, as the two originals had). `launch` and `launchLater` now share `splitPlan`, `tellOutcome`, `waveOpts`, `ridersOfFn` and `groupTag`.
- **S5 43581d17, barrels.** narrow-core and file-core are now barrels over `core/`. Check done: with comments, imports and the `export` keyword removed, the sorted code lines are identical. The one exception is a second `const EPS = 1e-6` (same value) in core/lead.mjs. The barrel export lists are identical (15 and 11 names). module-sync copies the module tree recursively, so `core/` will deploy with it.
- **S6 d603248c, docs.** README rewritten in the blueprint order, version 0.10.3, CHANGELOG entry, plan §18.13.
- **This review's commit.** The CHANGELOG now records one additive API read (below). One README line is merged, because the C10 scorer counts `\n`+1 and reported 251/250.

## Lines, before → after
| File | Before | After |
|---|---|---|
| narrow-core.mjs | 1059 | 38 (barrel) |
| core/narrow-geom / -field / -walk | — | 48 / 496 / 507 |
| file-core.mjs | 800 | 19 (barrel) |
| core/stagger / lead | — | 232 / 576 |
| motion-core.mjs | 680 | 540 |
| drop.mjs | 1927 | 1932 |
| stop.mjs | 1384 | 1381 |
| group-adapter / pathfind / pathfind-core | 496 / 769 / 602 | 490 / 768 / 598 |
| file / ghost / movement-core | 897 / 591 / 404 | 896 / 590 / 408 |
| README.md | 421 | 249 |

Source .mjs outside test/ and lib/ went from 11,547 to 11,457 lines. C10 is still a warning for drop 1933/500, stop 1382/500, pathfind 769, file 897, ghost 591 and pathfind-adapter 550. Per decision P5, no features were split out of these.

## Gates (fresh, this review)
- **foundry-movement-check:** 772/772 passing, conformance 95.9 % (47/49) with C30 and C56 accepted. Same as the baseline.
- **make test:** 2461 passed, 9 skipped, 4 xfailed (unchanged).
- **foundry-module-index + check-context:** OK.
- **foundry-movement-sim SEEDS=10000:** exit 0, 0 failing runs.
- **sim-compare.sh:** summary IDENTICAL, per-seed digest IDENTICAL over 10,000 seeds.

## Perf
- **R9 stair routes, alone, 3 runs each, 5debda95 vs HEAD:** warm p50 13.9 / 13.9 ms, p95 23.0 / 23.1 ms, max 28.0–28.6 / 28.1–28.2 ms. Cold p50 26.4–27.2 / 26.8–27.1 ms. No change.
- **Simulator wall time:** 288 s now vs 339 s at baseline. That gap is host load, since the digest proves the plans are the same.
- **S4 (numeric keys in walkFrom):** −11 % of walkFrom's self time, wall time within noise. Below the keep threshold, so reverted.
- No perf change was intended.

## Behaviour risks I see (none blocking)
1. **The simulator does not run stop.mjs, drop.mjs or file.mjs.** For S2 and S3 the only judges are the pin and drop tests plus my hand review.
2. **One read moved earlier in S2.** `displace` now reads grid size and token size once, at the stop, not again when its walk-on runs (at most 3 s later). They differ only if the scene's grid or the token's size changes inside that window.
3. **`launch` now keeps `now0` as an array, not an object.** The order is the same, because Foundry ids are not integer-like. A duplicate member id would now give a duplicate update. Members come from per-token drag contexts, so ids are unique.
4. **Additive API change.** `game.pentaryn.movement.core` gained `GROUP_OPT` and `LEAD_OPT`. No golden lists `core`'s keys, and nothing is removed.
5. **Not tested live.** No browser suite has run on 0.10.3; the r6.1 standing is on 0.10.2. After deploying (module.json changed, so the world needs a relaunch), run `selftest()`, which checks that the `core/` imports load and the wraps are in. Then do one playground round before merging to main.
6. **Timing-gate flake (F6), unchanged.** Under the full suite, "R9 warm max under 50 ms" failed once at 50.04 ms. Two re-runs alone passed at 49.1 and 44.3 ms. The thin margin comes from parallel load, and the same test alone runs at 28 ms both before and after.

**Verdict.** I found no behaviour change and reverted no slice. I recommend Fable signs off, with a live smoke after deploy.
