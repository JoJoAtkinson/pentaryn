/**
 * A process that loads a table's pages once (ready.mjs) and then copies itself (fork.c) for every case: the copy finds
 * them loaded, plays, writes what came of it and ends. Nothing has to be put back between two cases, because no case is
 * ever played in the original. While it has nothing else to do it makes more pages ready, up to `most` with a canvas: a
 * case with more people than that, or an early one, loads the rest itself. copies.mjs starts it and talks to it, a line
 * of JSON at a time:
 *
 *   in    { id, job, to }        play this job (worker.mjs) and write the result, serialised, to the file `to`
 *   out   { up: true } · { id, pid } a copy is at it · { pid, status } it has ended (0: well)
 */
import { createRequire } from "node:module";
import { readSync, writeFileSync, writeSync } from "node:fs";
import { serialize } from "node:v8";
import { Ready } from "./ready.mjs";
import { noVault } from "./vault.mjs";
import { playJob } from "./worker.mjs";

const { addon, first, most, moduleRoot, kit } = JSON.parse(process.argv[2]), { fork, heard, ended, status, quit } = createRequire(import.meta.url)(addon);
/** How long to listen before looking whether a copy has ended (ms). */
const LOOK = 5;
const say = line => writeSync(1, `${JSON.stringify(line)}\n`);

// (Read once here, not by each copy: it takes a process of its own.)
noVault();
const ready = await Ready.make({ moduleRoot, ...kit, canvases: first }), chunk = Buffer.alloc(1 << 16);
say({ up: true });
let text = "", running = 0, pages = first;
for (;;) {
  for (let pid; (pid = ended());) { running--; say({ pid, status: status() }); }
  if (!heard(pages < most ? 0 : running ? LOOK : -1)) {
    if (pages < most) { await ready.add(); pages++; }
    continue;
  }
  const n = readSync(0, chunk);
  if (!n) quit();                                        // nobody is there any more
  text += chunk.toString("latin1", 0, n);
  const lines = text.split("\n");
  text = lines.pop();
  for (const line of lines) {
    const { id, job, to } = JSON.parse(line), pid = fork();
    if (!pid) { writeFileSync(to, serialize(await playJob(job, { ready }))); quit(); }
    running++;
    say({ id, pid });
  }
}
