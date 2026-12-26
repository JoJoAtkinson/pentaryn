/**
 * Pentaryn Movement — "that move was wrong" (Alt+W). FEATURE. Keeps what this page heard of the last moves (the module's
 * messages, and every token move Foundry tells of) and files the last ten seconds as a bug through pentaryn-feedback.
 */
import { MODULE } from "./movement-core.mjs";
import { onKey } from "./settings.mjs";
import { say } from "./screen-adapter.mjs";
import { now } from "./way/clock.mjs";

const KEEP_MS = 10000, MOST = 300, TEXT_MAX = 3600;
let log = null, heard = [], listener = null;

const place = p => `${Math.round(p.x)},${Math.round(p.y)}`;
const nameOf = id => canvas.scene?.tokens.get(id)?.name ?? id;
function note(line) { heard.push({ at: Date.now(), line }); if (heard.length > MOST) heard.shift(); }

/** One of the module's messages as a line. */
function lineOf({ kind, how, start, heroes = [], ask = [], why, id, order, token }, by) {
  const who = game.users.get(by)?.name ?? by;
  if (kind === "go") return `${who} sends (${how}, order ${order}, starts ${Math.round(start - now())} ms): ${heroes.map(h => `${nameOf(h.token)} ${place(h.way[0])} > ${place(h.way.at(-1))}${h.ghost ? " ghost" : ""}`).join("; ")}${ask.length ? `; asks ${ask.map(nameOf).join(", ")}` : ""}`;
  if (kind === "end") return `${who} ends${why ? ` (${why})` : ""}: ${heroes.map(h => `${nameOf(h.token)} at ${Math.round(h.u)} ms`).join("; ")}`;
  return kind === "answer" ? `${who} answers for ${nameOf(token)}: ${why} (order ${id})` : null;
}

/** File the last ten seconds; of too many lines the newest. Resolves to what pentaryn-feedback answers. */
async function fileWrongMove() {
  const { submit } = game.pentaryn?.feedback ?? {}, at = Date.now();
  if (typeof submit !== "function") { ui.notifications.warn(say("PENTARYN_MOVEMENT.telemetry.noFeedback")); return { ok: false, code: "NO_FEEDBACK", reason: "pentaryn-feedback is not active" }; }
  const lines = heard.filter(h => at - h.at <= KEEP_MS).map(h => `-${((at - h.at) / 1000).toFixed(1)}s ${h.line}`), mine = canvas.tokens?.controlled.map(t => `${t.document.name} drawn ${place(t.position)}, saved ${place(t.document._source)}`) ?? [];
  const head = [say("PENTARYN_MOVEMENT.telemetry.text"), ...mine].join("\n").slice(0, TEXT_MAX / 2), all = lines.length;
  while (lines.length > 1 && lines.join("\n").length > TEXT_MAX - head.length - 40) lines.shift();
  return submit({ category: "bug", text: [head, ...(lines.length < all ? ["(older lines left out)"] : []), ...(all ? lines : ["(nothing recorded)"])].join("\n").slice(0, TEXT_MAX) });
}

export function install(reg, ctx) {
  log = ctx.log;
  onKey("wrongMove", () => { void fileWrongMove().catch(err => log?.warn("could not file that move", err)); return true; });
  const listen = () => game.socket.on(`module.${MODULE}`, listener = (msg, by) => { const line = msg && lineOf(msg, by); if (line) note(line); });
  if (ctx.late) listen(); else reg.once("ready", listen, { label: "ready: the last moves are noted for a report" });
  reg.on("moveToken", (doc, { method, origin, destination }, _options, user) => note(`${doc.name} moved by ${user.name} (${method}): ${place(origin)} > ${place(destination)}`), { label: "moveToken: noted for a report" });
  ctx.expose({ fileWrongMove });
}
export function uninstall() { game.socket?.off?.(`module.${MODULE}`, listener); onKey("wrongMove", null); heard = []; log = null; }
