/**
 * Pentaryn Movement — notices: everything somebody is told about an order, in one place. Whoever does not go is named
 * with the reason, one line for all of them.
 */
/** Lines about the whole order; `door` and `dark` of a walker are among them. */
const WORDS = {
  nobody: "PENTARYN_MOVEMENT.way.nobody", fight: "PENTARYN_MOVEMENT.way.fight", paused: "PENTARYN_MOVEMENT.way.paused", line: "PENTARYN_MOVEMENT.way.line", off: "PENTARYN_MOVEMENT.way.off", route: "PENTARYN_MOVEMENT.way.route", door: "PENTARYN_MOVEMENT.way.door", dark: "PENTARYN_MOVEMENT.way.dark", changed: "PENTARYN_MOVEMENT.way.changed" };
/** Reasons of one person: why he does not go, or stands where he stands. (A walker's `door` or `dark` is `shut` or `route` here.) */
const WHY = {
  wolf: "PENTARYN_MOVEMENT.way.why.wolf", away: "PENTARYN_MOVEMENT.way.why.away", stay: "PENTARYN_MOVEMENT.way.why.stay",
  silent: "PENTARYN_MOVEMENT.way.why.silent", held: "PENTARYN_MOVEMENT.way.why.held", dead: "PENTARYN_MOVEMENT.way.why.dead",
  locked: "PENTARYN_MOVEMENT.way.why.locked", route: "PENTARYN_MOVEMENT.way.why.route", grid: "PENTARYN_MOVEMENT.way.why.grid",
  lost: "PENTARYN_MOVEMENT.way.why.lost",
  shut: "PENTARYN_MOVEMENT.way.why.shut", region: "PENTARYN_MOVEMENT.way.why.region", paused: "PENTARYN_MOVEMENT.way.why.paused",
  level: "PENTARYN_MOVEMENT.way.why.level", map: "PENTARYN_MOVEMENT.way.why.map", room: "PENTARYN_MOVEMENT.way.why.room",
  far: "PENTARYN_MOVEMENT.way.why.far" };

export const text = key => game.i18n.localize(WORDS[key]);
const list = names => new Intl.ListFormat(game.i18n.lang, { type: "conjunction" }).format(names);

/** One line: `about`: [{ doc or name, why }]; the same reason is said once for all it holds of. */
export function reasons(about) {
  const by = new Map();
  for (const { doc, name = doc?.name, why } of about) if (WHY[why] && name) by.set(why, [...(by.get(why) ?? []), name]);
  return [...by].map(([why, names]) => game.i18n.format(WHY[why], { names: list([...new Set(names)]) })).join(" ");
}
export function tell(line, level = "info") { if (line) ui.notifications[level](line); }
