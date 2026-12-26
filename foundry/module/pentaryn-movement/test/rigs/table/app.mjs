/**
 * Where Foundry's and dnd5e's own files are on this machine, and whether the table can run here.
 * Nothing of theirs is copied into the repo (they are licensed): every file is read at run time by path.
 *
 *   FOUNDRY_APP_ROOT    the app's resources/app (as the kit's foundry-stub)
 *   FOUNDRY_DATA_ROOT   the user data's Data folder (systems/dnd5e)
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const first = paths => paths.find(p => p && existsSync(p)) ?? null;

export const APP = first(process.env.FOUNDRY_APP_ROOT ? [process.env.FOUNDRY_APP_ROOT] : [
  join(homedir(), "foundry/app/current/resources/app"),
  "/Applications/Foundry Virtual Tabletop.app/Contents/Resources/app",
]);
export const DATA = first(process.env.FOUNDRY_DATA_ROOT ? [process.env.FOUNDRY_DATA_ROOT] : [
  join(homedir(), "foundry/data/Data"),
  join(homedir(), "Library/Application Support/FoundryVTT/Data"),
]);
export const SYSTEM = DATA && existsSync(join(DATA, "systems/dnd5e/dnd5e.mjs")) ? join(DATA, "systems/dnd5e") : null;

const json = path => JSON.parse(readFileSync(path, "utf8"));

/** Why the table cannot run here, or null. A test passes it as `skip`. */
export function whyNot() {
  if (!APP || !existsSync(join(APP, "public/scripts/foundry.mjs"))) return "the Foundry app is not installed here (set FOUNDRY_APP_ROOT to its resources/app)";
  if (!SYSTEM) return "dnd5e is not installed here (set FOUNDRY_DATA_ROOT to the user data's Data folder)";
  const { generation } = json(join(APP, "package.json")).release;
  if (generation !== 14) return `the Foundry app here is generation ${generation}; the table is written for 14`;
  return null;
}

export const appRelease = () => {
  const { version, release } = json(join(APP, "package.json"));
  return { ...release, version, time: 0 };
};
export const systemManifest = () => json(join(SYSTEM, "system.json"));

/**
 * Other people's modules a case may have loaded beside ours (`with`), as they are installed here, each after what it
 * requires: wall-height brings lib-wrapper. { manifest, root }, or an error where one is not installed.
 */
export function installed(ids = []) {
  const out = [];
  const add = id => {
    if (out.some(m => m.manifest.id === id)) return;
    const root = join(DATA, "modules", id);
    if (!existsSync(join(root, "module.json"))) throw new Error(`the module ${id} is not installed here`);
    const manifest = json(join(root, "module.json"));
    for (const r of manifest.relationships?.requires ?? []) if (r.type !== "system") add(r.id);
    out.push({ manifest, root });
  };
  ids.forEach(add);
  return out;
}
