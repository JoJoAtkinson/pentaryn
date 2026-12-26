/**
 * Pentaryn Movement — asking for a move (pure): the three Follow modes, the lines of the right-click menu and what
 * each says. context/plans/movement-core-2026-12.md "Rules at the table", movement-commands-2026-12.md.
 */

export const MODES = Object.freeze(["follow", "ask", "never"]);
/** A user's stored flag: absent or true (0.12's sheep) follows, false (0.12's wolf) never. */
export const modeOf = flag => (flag === "ask" ? "ask" : flag === "never" || flag === false ? "never" : "follow");
export const nextMode = mode => MODES[(MODES.indexOf(mode) + 1) % MODES.length];

/** The cat's card is gone after this long (ms). */
export const CARD_MS = 30000;

export const MODE_KEYS = Object.freeze({
  follow: "PENTARYN_MOVEMENT.ask.mode.follow",
  ask: "PENTARYN_MOVEMENT.ask.mode.ask",
  never: "PENTARYN_MOVEMENT.ask.mode.never"
});
export const MODE_ICONS = Object.freeze({ follow: "pm-icon pm-sheep", ask: "pm-icon pm-cat", never: "pm-icon pm-wolf" });

export const HOW_KEYS = Object.freeze({
  here: "PENTARYN_MOVEMENT.ask.here",
  follow: "PENTARYN_MOVEMENT.ask.follow",
  converge: "PENTARYN_MOVEMENT.ask.converge",
  convergeOn: "PENTARYN_MOVEMENT.ask.convergeOn",
  ahead: "PENTARYN_MOVEMENT.ask.ahead",
  one: "PENTARYN_MOVEMENT.ask.one"
});

export const TEXT_KEYS = Object.freeze({
  hereTitle: "PENTARYN_MOVEMENT.ask.hereTitle",
  followTitle: "PENTARYN_MOVEMENT.ask.followTitle",
  aheadTitle: "PENTARYN_MOVEMENT.ask.aheadTitle",
  others: "PENTARYN_MOVEMENT.ask.others",
  send: "PENTARYN_MOVEMENT.ask.send",
  asksFirst: "PENTARYN_MOVEMENT.ask.asksFirst",
  loneWolf: "PENTARYN_MOVEMENT.ask.loneWolf",
  noHero: "PENTARYN_MOVEMENT.ask.noHero",
  convergeTitle: "PENTARYN_MOVEMENT.ask.convergeTitle",
  tokenHud: "PENTARYN_MOVEMENT.ask.tokenHud",
  farNames: "PENTARYN_MOVEMENT.way.why.far",
  paused: "PENTARYN_MOVEMENT.ask.paused",
  distance: "PENTARYN_MOVEMENT.ask.distance",
  toDoor: "PENTARYN_MOVEMENT.ask.toDoor",
  left: "PENTARYN_MOVEMENT.ask.left",
  go: "PENTARYN_MOVEMENT.ask.go",
  stay: "PENTARYN_MOVEMENT.ask.stay",
  card: "PENTARYN_MOVEMENT.ask.card"
});

/**
 * What "Move here" or "Converge" says and whether it can be clicked. `plan`: the answer of plan(), null while it is being
 * made. A walker: { name, length, left?, lead?, why? } in the map's units, `left` what is left of his movement in a fight
 * (below 0: too far, which only warns), `why` "door": he only gets to a shut one, "dark": to the
 * edge of what he knows (the menu shows the distance alone, and the click tells it). Who has others along (`lead`) reads of
 * his own way. The click goes even where nobody can, so that the reason is told as for any order.
 * → { enabled, note: [key, data?] | string | null, more?: why somebody stays }
 */
export function hereState({ plan = null, paused = false, units = "ft" }) {
  if (paused) return { enabled: false, note: [TEXT_KEYS.paused] };
  if (!plan) return { enabled: true, note: null };
  const lead = plan.walkers?.find(w => w.lead), walker = lead ?? plan.walkers?.[0], more = plan.stays?.[0]?.reason ?? null;
  if (!plan.ok || !walker) return { enabled: true, note: plan.reason ?? more };
  const far = plan.walkers.filter(w => w.left < 0).map(w => w.name);
  if (far.length) return { enabled: true, note: [TEXT_KEYS.farNames, { names: far.join(", ") }] };
  if (!lead && (plan.walkers.length > 1 || more)) return { enabled: true, note: more };
  const data = { n: Math.round(walker.length), units };
  if (Number.isFinite(walker.left)) return { enabled: true, note: [TEXT_KEYS.left, { ...data, left: Math.round(walker.left) }] };
  return { enabled: true, note: [walker.why === "door" ? TEXT_KEYS.toDoor : TEXT_KEYS.distance, data], more };
}

/**
 * Which lines this person gets. `mine`: his hero is on this map; `selected`: how many tokens a GM has selected;
 * `others`: the heroes he may send; `party`: the world lets him send others (setting "partyMoves"). In a fight players
 * drag, and only the GM's converge is left.
 */
export function linesFor({ isGM = false, mine = false, selected = 0, others = [], fight = false, party = true }) {
  if (fight && !isGM) return [];
  const lines = !isGM ? [{ how: "here" }] : selected ? [{ how: "converge" }] : [];
  if (fight || !party) return lines;
  if (!isGM || selected < 2) lines.push({ how: "follow", missing: !isGM && !mine });
  if (others.length) lines.push({ how: "ahead" }, { how: "one", others });
  return lines;
}
