/** fork.c, compiled for this machine into the temporary folder, once per version of it: the path of the add-on, or null where that cannot be done. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE = fileURLToPath(new URL("fork.c", import.meta.url));
export const HOME = join(tmpdir(), "pentaryn-movement-table");
let addon;

/** `TABLE_FORK=0`: as if it could not be. Tried on Linux only: a Mac plays every case at a table of its own, as before. */
export function forkAddon() {
  if (addon !== undefined) return addon;
  if (process.env.TABLE_FORK === "0" || process.platform !== "linux") return addon = null;
  const key = createHash("sha256").update(readFileSync(SOURCE)).update(process.version + process.arch).digest("hex").slice(0, 16), to = join(HOME, `fork-${key}.node`);
  try {
    if (!existsSync(to)) {
      mkdirSync(HOME, { recursive: true });
      const mine = `${to}.${process.pid}`;
      execFileSync(process.env.CC ?? "cc", ["-O2", "-shared", "-fPIC", "-o", mine, SOURCE], { stdio: "ignore" });
      renameSync(mine, to);
    }
    return addon = to;
  } catch { return addon = null; }
}
