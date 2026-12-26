# The table

**What it proves:** what people do with this module works on real Foundry 14 and dnd5e code: a server, a GM and several players in memory, on a virtual clock, judged by what every page saw and what the server holds.

**How to run it:** `make foundry-movement-rig RIG=table ARGS="--tier wide"` from the repo; every option is at the top of [`run.mjs`](run.mjs). How it works, how to read its page and how to add a case: [`context/foundry/movement-table.md`](../../../../../../context/foundry/movement-table.md).

**What it needs:** the installed Foundry app and dnd5e (without them it says so and stops), a C compiler to be quick, and for about a third of the glance the bought map *Flooded Dwarven Vaults* in the world `pentaryn` ([`vault.mjs`](vault.mjs)): it is read there and is not in this repo. Without it those cases are not run, and named.

**How long:** a glance 20 s, `wide` 5 to 10 minutes, everything about an hour. With the module's suite: four cases and the self-tests, some 5 s.

**What it writes:** `report.md`, the last causes and scenarios of failures, in `.tmp/pentaryn-movement/table/`.
