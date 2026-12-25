---
title: One test layout for every pentaryn module
status: proposal, nothing built
last_modified: 2026-12-25
tags: [foundry, module, testing, blueprint, plan]
---

# One test layout for every pentaryn module

**Read this when:** deciding or building where a module's tests and test tools live. **Not this file:** how the movement table works → `context/foundry/movement-table.md` on the branch `movement-core/main` · the gate as it is today → [`../foundry/addon-blueprint.md`](../foundry/addon-blueprint.md).

Joe, 2026-12-25: testing gets a standing standard that every addon follows, a rule and not an exception, and tests live beside the code.

## Stop first: a bought map is in the unpushed movement branch

`foundry/module/pentaryn-movement/test/fixtures/vault.json` (83 KB) holds all 966 walls of the Flooded Dwarven Vaults, with their ids and coordinates. That map comes from the bought Seafoot set (it is in the installed `pentaryn-seafoot-maps`). **The GitHub repo is public.** No remote branch known to this checkout has the file, so as far as I can see it has not been published yet.

- Deleting the file in a new commit is not enough. Commits 555cba86 and 5b20f1a8 hold it, and pushing the branch publishes its history. At least 20 local branches and the tags `movement-0.12-before-table` and `movement-0.12-old-engine` contain it too: push none of them.
- **Safest way out:** take the map out, then put the finished work on a new branch from `main` as one squashed commit, and push only that. Rewriting the old commits would change their hashes, and the table's old-bug replays name commits by hash (40 of them, 5 not on GitHub). With a squash, those 5 replays keep working on BOSS and are skipped in other clones.
- **What replaces it:** the table reads the vault from this machine's installed copy, as the real-map set already does for its maps. Where it is not installed, the vault cases are skipped and named. That touches 28 lines in `cases.mjs`, the vault case in the quick suite (V05), and `made.mjs`, `maps.mjs` and `way/time.mjs`. The capture differs from the bought original (bars removed, door states), so the reader must take Joe's scene, not the pack's.

The real-map set itself is fine in this respect: it stores scene ids, squares, door ids and measured lengths, and reads the walls when it runs.

## The standard

> **`test/` is the quick suite. Anything heavier is a rig: a folder `test/rigs/<name>/` with a `README.md` and a `run.mjs`. Bought maps and pictures are never in either. `test/` is never installed.**

```
test/
  run.mjs            the same file in every module
  *.test.mjs         the quick suite; subfolders allowed
  golden/ fixtures/ kit/ graph-allow.json      as today
  rigs/<name>/
    README.md        what it proves, how to run it, what it needs, how long it takes
    run.mjs          the one way in; exit 1 on a new failure
    *.test.mjs       short self-tests; these run with the quick suite
    ...              anything else, arranged as the rig likes
```

Rig output (pictures, reports, captures) goes to `.tmp/<module>/<rig>/`, which git already ignores. Run any rig with one make target: `make foundry-<module>-rig RIG=<name> ARGS="..."`.

## The kinds of testing

| Kind | Where | When it runs | Today |
|---|---|---|---|
| Unit, glue, golden | `test/` | every module check | all 24 modules; most take 0.2 to 5 s, stash 10 s, prompts 17 s |
| Simulator and scenarios | a rig | by hand, before a merge | movement `table`, with the answer key inside it |
| Stress and speed | a rig, or an option of one | by hand | movement `extreme`; `PERF` and `BIG` of the table; importer `bench.mjs` |
| Real data | a rig that reads installed data and skips what is missing | by hand, on BOSS | movement `realmaps` |
| Real browser | `automation/browser-test/<name>/` | by hand, live round | movement playground, party stash |

Four of the five need no new idea: they are the suite, or a rig. The browser suites stay where they are, because they need a running world and often several modules at once.

## What the gate enforces

| Rule | Today | Proposed |
|---|---|---|
| C13 | no `.md` except the module's README and CHANGELOG | also allows exactly `test/rigs/<name>/README.md` |
| C43 | `run.mjs` contains `"--test"`; scripts that call `process.exit` are listed in `LEGACY` | `run.mjs` is identical to the generator's, and `LEGACY` is gone. Outside `rigs/`, `kit/` and `fixtures/`, only `*.test.mjs` files may use `process.exit`, `process.exitCode` or `process.argv`. Every folder in `rigs/` has a `README.md` and a `run.mjs`, and no file lies loose in `rigs/` |
| C63 (new) | nothing | no picture files under `test/`, and no captured map: a file with 50 or more walls that carry a Foundry id and coordinates fails |
| node-test gate | pass or fail | also prints the seconds, and warns over 60 s. A warning only, since BOSS is often busy |

I tried the C63 count on every module in both checkouts: `vault.json` has 966 such walls, and no other file has more than 3. It catches a pasted map, not every form of bought content, so the manual check C42 (fixtures are synthetic) stays.

No exception rows are needed, and the `LEGACY` list, itself a standing exception, goes away.

## Do not install `test/` on the server

Leave the top-level `test/` out of the copy. Nothing in play uses it: rule C16 already forbids module code to import from it. It is 10.9 of the 18.6 MB in `foundry/module` on `main`, sits in the folder Foundry serves over HTTP, and adds 1,453 files to installs and backups.

- `install()` in `scripts/foundry/ops/modules.py` skips `test/`. The importer's two install paths use the same function.
- `tree_digest()` must skip it on both sides. Otherwise the updater reports every module as "same version, different files". With it skipped, modules installed before the change do not show as drifted either; each loses its old `test/` at its next sync.
- A change to tests alone then no longer asks for a sync.
- Tests that expect a whole-tree copy change with it: several in `scripts/tests/test_module_install.py` and one in `test_foundry_ops.py`; look at `test_update_inventory.py` too.

## Shared or per module

- **Shared now:** only `run.mjs`. Apart from the `LEGACY` line, all 24 are already the same file.
- **Not yet: the table's engine** (Foundry clients and server in memory: `client`, `server`, `dom`, `net`, `clock` and so on). It is the one piece other modules could use, but only movement does today. Keep it in movement's rig and move it to `foundry/lib/` when a second module needs it. Until then, add no new movement knowledge to those files; `client.mjs` has one such line now.
- **Leave alone: the per-module `fixtures/dom.mjs` and `world.mjs`.** The 14 `dom.mjs` files all differ, each cut to its module. Merging them risks 14 suites and gains no coverage.

## Migration

### Step 1: the rule and the 23 other modules (low risk)

| What | Files |
|---|---|
| Gate, generator, its tests, `addon-blueprint.md`, make target | about 6 |
| `run.mjs` without `LEGACY` | 24, mechanical |
| Self-running suites renamed to `*.test.mjs` | 13 in 9 modules: ties 3, riders 3, and one each in combat, creatures, transform, portals, journal, dropbin, prompts |
| Mentions of the old names | a handful: a test in transform and one in creatures name the file; the rest are comments, mostly in riders |
| importer `test/bench.mjs` | 1. Delete it: `index.test.mjs` already pins the result. Or make it a rig |

The rename is enough; the suites need no rewriting. I renamed all 13 in a scratch copy and each passed under `node --test`. One I broke on purpose failed as it should. The only full-suite failure the renames caused was the transform test that names its file. Each renamed suite counts as one test however many checks it holds (ties `known` has 184), which is also how much it says today.

### Step 2: stop installing `test/` (low to medium risk)

About 2 source files and 2 or 3 test files. It is separate because it touches the install path of every module. Sync one small module first and look at the installed folder.

### Step 3: movement, on its own branch before it merges (medium risk)

| From | To | Files |
|---|---|---|
| `test/table/` without the two sets below | `test/rigs/table/` | 68 |
| `test/table/extreme/` | `test/rigs/extreme/` | 27, of which 6 pictures are dropped (1.2 MB of the 2.8 MB in `test/`; `draw.mjs` makes them again) |
| `test/table/realmaps/` | `test/rigs/realmaps/` | 19 |
| `scripts/foundry/movement_table.mjs` | `test/rigs/table/run.mjs` | 1 |
| `test/way/proof.mjs`, `time.mjs` | `test/rigs/table/` | 2 |
| `test/fixtures/vault.json` | out of the repo | 1 |

The other files in `test/` stay. The table needs a `README.md`: ten lines that point to `context/foundry/movement-table.md`. The two bespoke make targets become the one rig target, so the `movement-table` doc and skill, `movement.md`, the module README and `foundry/adjustments.yml` need their paths checked.

**Risks, worst first:**

1. The vault, as above. Cases that change map source need their recorded results checked again.
2. Paths. `table` moves one folder deeper, so its climbs to the repo root, to `way/`, to `fixtures/` and to pentaryn-pins change. `extreme` and `realmaps` keep their depth, but their imports of the table change. The unit tests in `way/` import table files in 13 places.
3. Other movement worktrees. Do the move when no other branch is editing these files, as one commit that only moves, so git follows the renames.
4. The quick suite is too slow: `extreme.test.mjs` alone took 78 s on a fairly busy BOSS. Keep the smallest mazes in the suite and put the rest behind `run.mjs --self`. Aim for 10 s a rig.

**Proof that nothing changed:** the wide tier and the self-tests of all three rigs give the same results before and after, apart from the vault cases.

### Order

Step 1, then step 3 on the movement branch, then step 2 at any time. Taking the map out of what gets pushed does not wait for any of them.

## What I would not do

- No fixed folder for each kind of test (`unit/`, `sim/`, `stress/`). Two places are enough, and 722 test files would move for nothing.
- No required shape inside a rig: no common judge, seed or report format. One module has rigs today.
- No demand that every module has a rig.
- No separate package or repo for test tools. Joe likes them beside the code, and leaving `test/` out of the install removes the reason.
- No rigs in `make check-all`. They take minutes to hours; only their short self-tests run there.
- No rewrite of the old self-running suites into many small tests.

## For Joe to decide

1. **The squash** for the movement branch, to keep the bought map out of the public repo. Recommended. The cost is that the step-by-step history stays on BOSS only.
2. **The pictures of the extreme mazes** leave the repo. Recommended: a rule of "no pictures" is simple and also guards bought map art. They are our own drawings, so keeping them would be allowed, but needs a softer rule.
