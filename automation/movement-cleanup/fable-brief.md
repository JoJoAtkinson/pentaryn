# Fable sign-off brief — pentaryn-movement cleanup 0.10.3 (2026-11-28)

This review covers branch movement-0.9, from 5debda95 (the pin fleet, on 0.10.2 code) to HEAD. Joe's rule for the pass: behaviour stays identical. Nothing is deployed (the world runs 0.10.2) and nothing is pushed.

## What changed
- **S1 0c1a5682.** Dead code out: motion-core `firstConflict`, `minSeparation` and their helpers, pathfind-core `edgeKey`, and four unread `ctx.expose` keys. No reader is left anywhere in the repo. One test was deleted with them, so the test count is 773 → 772.
- **S2 7ea6e53c.** Nine shared helpers in stop.mjs. I compared every hunk with the old code: the predicates, guards, notice keys, waypoint fields, try/catch blocks and timers all match.
- **S3 0e623d85.** `GROUP_OPT` and `LEAD_OPT` (same strings) moved to movement-core. There is one `segDist` with an `eps` of 0 or 1e-12, as the two originals had. `launch` and `launchLater` share five helpers.
- **S5 43581d17.** narrow-core and file-core are now barrels over `core/`. The sorted code lines are verbatim apart from one duplicate `EPS = 1e-6`. The export lists are identical. module-sync copies the tree recursively, so `core/` deploys with the module.
- **S6 d603248c.** README in the blueprint order, version 0.10.3, CHANGELOG entry, plan §18.13.
- **Review commit 777d7e6f.** The CHANGELOG now names one additive API read. The README is 249 lines, under the C10 cap (the scorer had counted 251).
- **S4 (numeric keys in walkFrom).** Dropped: −11 % of the function's self time, no wall-clock gain.

## Lines, before → after
| File | Before → after |
|---|---|
| narrow-core | 1059 → 38, plus core/narrow-geom 48, narrow-field 496, narrow-walk 507 |
| file-core | 800 → 19, plus core/stagger 232, lead 576 |
| motion-core | 680 → 540 |
| drop / stop | 1927 → 1932 / 1384 → 1381 |
| group-adapter / pathfind / pathfind-core | 496 → 490 / 769 → 768 / 602 → 598 |
| README | 421 → 249 |

Source code outside tests went from 11,547 to 11,457 lines. The C10 size warning remains for drop 1933, stop 1382, file 897, pathfind 769, ghost 591 and pathfind-adapter 550. No features were split out (decision P5).

## Gates (all fresh)
- **Module check:** 772/772 passing. Conformance 95.9 % (47/49), C30 and C56 accepted, unchanged.
- **make test:** 2461 passed, 9 skipped, 4 xfailed, unchanged.
- **Module index and check-context:** OK.
- **Simulator, 10,000 seeds:** 0 failing runs.
- **sim-compare.sh:** the summary and the per-seed digest are both identical over 10,000 seeds.

## Perf
- **Stair routes (R9), 3 runs each side:** before → after, warm p50 13.9 → 13.9 ms, p95 23.0 → 23.1 ms, max about 28 → 28 ms. Cold p50 about 27 ms both.
- **Simulator wall time:** 288 s, against 339 s at baseline. That is host load; the digest proves the plans are the same.

## Behaviour risks (none blocking)
1. **The simulator does not run stop, drop or file.** For S2 and S3 the only judges are the pin and drop tests, plus my reading.
2. **S2 reads token and grid size once, at the stop.** Before, they were read again when the walk-on ran, up to 3 s later. This matters only if they change inside that window.
3. **`launch`'s `now0` is now an array.** The order is the same (Foundry ids are not integer-like). A duplicate member id would now send two updates, but each member comes from its own drag context, so ids are unique.
4. **`game.pentaryn.movement.core` gained `GROUP_OPT` and `LEAD_OPT`.** This is additive, and no golden lists `core`.
5. **0.10.3 has not been tested live** (the r6.1 standing is for 0.10.2). After the deploy and world relaunch, run `selftest()` and one playground round before main.
6. **Known timing flake F6, unchanged.** Under the full suite, the R9 "warm max under 50 ms" check failed once at 50.04 ms. It passed on two re-runs (49.1 and 44.3 ms), and run alone it is 28 ms both before and after.

**Verdict:** no behaviour change found and no slice reverted. Recommend sign-off, with a live smoke test after deploy.
