/**
 * Warms the pages of a ready table (ready.mjs) before any is handed out. V8 runs new code slowly and compiles what it
 * sees often, for every page anew, and a case is over before that pays. So each page builds the documents of a big map
 * a few times beforehand, and throws them away: it leaves nothing behind but compiled code. Its random numbers and
 * clock reads do not count (realm.uncounted). A tenth of the work of a case.
 */
import { noVault } from "./vault.mjs";
import { worldOf } from "./worlds.mjs";

const TIMES = 2;
/** (Without the vault, the station with the most people: fewer walls, so the first cases are a little slower.) */
const big = () => worldOf(noVault() ? "S04" : "vault:open").world;
const DOCS = ["User", "Actor", "Scene"];

export async function warmServer({ realm, db }) {
  const w = big();
  await realm.uncounted(() => { for (let i = 0; i < TIMES; i++) for (const name of DOCS) for (const data of w[name]) db[name].fromSource(realm.import(data), { strict: true }); });
}

export async function warmPage(client) {
  const { realm, g, game } = client, w = big(), { actors } = game;
  game.actors = new g.Collection();                      // a token looks for its actor; core has them by then
  await realm.uncounted(() => { for (let i = 0; i < TIMES; i++) for (const name of DOCS) for (const data of w[name]) new g.CONFIG[name].documentClass(client.data(data)); });
  game.actors = actors;
  const bad = realm.said.find(s => s.level === "error")?.text ?? client.errors[0]?.stack;
  if (bad) throw new Error(`a page complained while it was warmed: ${bad.slice(0, 2000)}`);
}
