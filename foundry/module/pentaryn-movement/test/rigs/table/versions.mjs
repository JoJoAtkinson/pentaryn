/** The module as it was at a commit, taken from git into a temporary folder: what lets a test show an old bug. */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, renameSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../../../../../..", import.meta.url));
const PATH = "foundry/module/pentaryn-movement";
const git = (...args) => execFileSync("git", ["-C", REPO, ...args], { stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28 });

/** The folder of the module at `rev`, or null where this checkout does not have that commit (a shallow clone). */
export function moduleAt(rev) {
  let sha;
  try { sha = git("rev-parse", `${rev}^{commit}`).toString().trim(); } catch { return null; }
  const home = join(tmpdir(), "pentaryn-movement-versions"), to = join(home, sha);
  if (!existsSync(to)) {
    mkdirSync(home, { recursive: true });
    const tmp = mkdtempSync(join(home, "new-"));
    execFileSync("tar", ["-x", "-C", tmp], { input: git("archive", sha, PATH, `:(exclude)${PATH}/test`) });
    try { renameSync(join(tmp, PATH), to); } catch (err) { if (!existsSync(to)) throw err; }     // another test file was first
    rmSync(tmp, { recursive: true, force: true });
  }
  return to;
}
