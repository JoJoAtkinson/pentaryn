/**
 * Pentaryn Movement — bodies (pure, a plug-in): what a creature fits through is not the space it fights in. A body is
 * { room, width, height, throughWalls? }: `room` half the narrowest gap it fits through, `width` and `height` the space
 * it rests on, all in squares. A creature with a rule of its own gets it here; the engine knows only these figures.
 * (A new figure that decides where a body may go also belongs in sheet.mjs `kind`: bodies of one kind share what was worked out.)
 */

/** The narrowest gap (feet) by size. Small, Medium and Large are Joe's; the others follow them. */
const GAP = { tiny: 0.5, sm: 1, med: 1.5, lg: 4, huge: 9, grg: 14 };
const BY_WIDTH = [null, "med", "lg", "huge", "grg"];

/** A slime goes through nearly anything; as the ground is looked at in sixteenths of a square, that is 0.8 ft. */
const SLIME = 0.1;

/** `size`: dnd5e's; `width`, `height`: the token's, in squares; `shapeless`: a slime; `ghost`: no wall holds it. */
export function bodyFor({ size = "med", width = 1, height = width, shapeless = false, ghost = false } = {}, feet = 5) {
  // The token says how big a big one is (enlarged, a swarm on four squares); below that the creature does.
  const wide = Math.min(4, Math.floor(Math.max(width, height))), as = wide > 1 ? BY_WIDTH[wide] : ["tiny", "sm"].includes(size) ? size : "med";
  return { room: (shapeless ? SLIME : GAP[as]) / feet / 2, width, height, ...(ghost ? { throughWalls: true } : {}) };
}
