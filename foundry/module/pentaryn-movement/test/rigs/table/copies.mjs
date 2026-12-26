/**
 * Runs at copies of a ready table: a mother process (mother.mjs) for each version of the module and what is
 * loaded and set beside it (`job.kit`, tiers.mjs kitOf), which copies itself for each case. It is started when its first job comes and let go by `dismiss`.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { deserialize } from "node:v8";
import { forkAddon, HOME } from "./fork.mjs";

const MOTHER = fileURLToPath(new URL("mother.mjs", import.meta.url));
/** Pages with a canvas a mother has when it begins, and in the end (nearly every scenario has at most four people and one who comes back). */
const FIRST = 2, MOST = 5;
/** So many mothers at a time, half a gigabyte each: beyond that the one that has been idle longest goes. */
const MOTHERS = 3;
/**
 * One thread (fork.c). Every function is compiled as it is loaded and stays so: a copy would have to do it again each
 * time. And a copy is gone before it would pay to clear up: room for what is new, and the rest is left lying.
 */
const FLAGS = ["--single-threaded", "--no-lazy", "--no-flush-bytecode", "--min-semi-space-size=32", "--max-semi-space-size=32", "--initial-old-space-size=3000", "--no-memory-reducer", "--no-incremental-marking"];
const mothers = new Map();
let box = null, last = 0;

/** Jobs with the same can be played at copies of one table. */
export const tableOf = ({ moduleRoot = "", kit }) => JSON.stringify([moduleRoot, kit]);

export const canCopy = () => !!forkAddon();

class Mother {
  #jobs = new Map(); #byPid = new Map();

  constructor({ moduleRoot, kit }) {
    this.child = spawn(process.execPath, [...FLAGS, "--experimental-vm-modules", "--no-warnings", MOTHER, JSON.stringify({ moduleRoot, kit, first: FIRST, most: MOST, addon: forkAddon() })], { stdio: ["pipe", "pipe", "inherit"] });
    this.child.on("exit", () => { this.gone = true; for (const j of this.#jobs.values()) j.end(null, "the process the tables are copied from died"); });
    this.child.stdin.on("error", () => {});
    createInterface({ input: this.child.stdout }).on("line", line => this.#hear(JSON.parse(line)));
  }

  get idle() { return !this.#jobs.size; }

  /** Resolves to { result } or { died: how }. */
  play(job, hung) {
    const id = ++last, to = join(box ??= mkdtempSync(join(HOME, "runs-")), String(id));
    return new Promise(resolve => {
      const j = { to, end: (result, died) => { clearTimeout(j.timer); this.#jobs.delete(id); this.#byPid.delete(j.pid); rmSync(to, { force: true }); resolve({ result, died }); },
        // The clock runs from when a copy is at it, not while the mother still loads.
        begin: pid => { j.pid = pid; this.#byPid.set(pid, j); j.timer = setTimeout(() => { j.hung = hung; process.kill(pid, "SIGKILL"); }, hung); } };
      this.#jobs.set(id, j);
      if (this.gone) return j.end(null, "the process the tables are copied from died");
      this.child.stdin.write(`${JSON.stringify({ id, job, to }).replace(/[^\0-\x7f]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`)}\n`);
    });
  }

  #hear({ id, pid, status }) {
    if (id) return this.#jobs.get(id)?.begin(pid);
    const j = this.#byPid.get(pid);
    if (!j) return;
    if (j.hung) return j.end(null, `still not done after ${j.hung / 1000} s: something loops without end`);
    if (status) return j.end(null, `the process died (${status & 0x7f ? `signal ${status & 0x7f}` : status >> 8})`);
    j.end(deserialize(readFileSync(j.to)));
  }
}

/** Play one job (worker.mjs) at a copy: { result } or { died }. `hung`: how long it may take (ms). */
export function playCopy(job, hung) {
  const key = tableOf(job);
  let mother = mothers.get(key);
  if (!mother || mother.gone) mother = new Mother(job);
  mothers.delete(key);
  for (const [k, m] of mothers) if (mothers.size >= MOTHERS && m.idle) { m.child.kill("SIGKILL"); mothers.delete(k); }
  mothers.set(key, mother);
  return mother.play(job, hung);
}

/** Let the mothers go. */
export function dismiss() {
  for (const m of mothers.values()) m.child.kill("SIGKILL");
  mothers.clear();
  if (box) { rmSync(box, { recursive: true, force: true }); box = null; }
}
process.on("exit", dismiss);
