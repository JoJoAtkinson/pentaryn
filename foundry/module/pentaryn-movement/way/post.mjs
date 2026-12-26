/**
 * Pentaryn Movement — post: the messages, and which page answers for which token. Sent over the module's own socket to
 * everybody, the sender too: the server adds who sent it and keeps one order for all. Nobody needs a GM for it.
 *
 *   go     the whole order: { id, order, scene, since, start, speed, heroes: [{ token, way: [{ x, y }], times, ghost, round }], ask: [token], to, how, boss, fight, own } (`since`: when it was asked for;
 *          `id`: this message; `order`: the giver's order, which a cat's Go and a bring share; `boss`: the giver behind a cat's Go, who may end it too; `own`: the sender's page writes them; `round`: the shut doors a way goes round, if any)
 *   end    walks end where they are: { heroes: [{ token, walk, u }], clicked, why } (`clicked`: the token somebody clicked, who keeps his place; `why`: what the giver is told)
 *   answer a page says why its hero stays: { id (the order's), token, why }
 *   line   how long this page's round trip to the server is: { trip }
 * report.mjs reads go, end and answer too (lineOf).
 */
import { MODULE } from "../movement-core.mjs";

const CHANNEL = `module.${MODULE}`;
let hear = null, listener = null, again = null;
const trips = new Map();

/** `back`: this page's line was gone a moment and is there again. */
export function open({ back, ...handlers }) {
  hear = { ...handlers, line: ({ trip }, user) => { if (Number.isFinite(trip)) trips.set(user.id, trip); } };
  game.socket.on(CHANNEL, listener = (msg, sender) => { const user = game.users.get(sender); if (user) hear?.[msg?.kind]?.(msg, user); });
  game.socket.io?.on("reconnect", again = back);
}
export function close() { game.socket?.off?.(CHANNEL, listener); game.socket?.io?.off?.("reconnect", again); hear = null; trips.clear(); }
export const send = (kind, msg) => { game.socket.emit(CHANNEL, { kind, ...msg }, { recipients: [...game.users].map(u => u.id) }); };

/** How long from a click to the start (ms): the slowest player's page hears of it and its write is back, within reason. */
export const lead = () => Math.min(500, Math.max(250, slowest() * 1.25));
/** The longest round trip among those who are there (ms). */
export const slowest = () => Math.max(0, ...[...trips].filter(([id]) => game.users.get(id)?.active).map(([, ms]) => ms));

/** The players who own a token, whose hero it is first; the ones online only. */
export const playersOf = doc => [...game.users].filter(u => !u.isGM && u.active && doc.testUserPermission(u, "OWNER")).sort((a, b) => (b.character?.id === doc.actorId) - (a.character?.id === doc.actorId) || (a.id < b.id ? -1 : 1));
/** The one user whose page writes this token: his player's, else the active GM's; null: nobody can. (Unless his walk has a writer of its own: walk.mjs writerOf.) */
export const answererOf = doc => playersOf(doc)[0] ?? game.users.activeGM ?? null;
