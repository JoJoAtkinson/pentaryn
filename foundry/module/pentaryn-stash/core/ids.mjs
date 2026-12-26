/**
 * pentaryn-stash core — deterministic ids and the seeded random source. PURE.
 *
 * A relay query reaches every tab of the active GM, so both tabs must ask for the SAME new item id
 * and draw the SAME split: both come from the request id, never from a clock or Math.random.
 */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** One 32-bit FNV-1a lane finished with murmur3's fmix32 (pentaryn-importer's idForSlug, one lane). */
function lane(text, seed) {
  let h = (0x811c9dc5 ^ Math.imul(seed + 1, 0x9e3779b1)) >>> 0;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A 16-character Foundry id, a pure function of its parts. */
export function hashId(...parts) {
  const text = parts.map(p => String(p ?? "")).join("|");
  let id = "";
  for (let i = 0; i < 16; i++) id += ALPHABET[lane(text, i) % 62];
  return id;
}

/** The id of the copy that request `requestId` makes of `sourceId` for the receiver `to`. */
export function newItemId(requestId, sourceId, to) {
  return hashId("item", requestId, sourceId, to);
}

/**
 * Is this usable as a request id? (Foundry's randomID shape: letters and digits, 8 to 32.) It becomes a
 * flag key, so never a name every object has ("toString"): Foundry's setProperty would write into the
 * inherited function, and the record could not be closed.
 */
export function isRequestId(id) {
  return typeof id === "string" && /^[A-Za-z0-9]{8,32}$/.test(id) && !(id in Object.prototype);
}

/** A `() => [0, 1)` source seeded with a string (mulberry32): the same seed gives the same draws. */
export function seededRandom(seed) {
  let a = lane(String(seed), 0);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * How many ms ago a request was sent, by the server's clock: `at` is the sender's stamp, `serverNow` the GM's
 * reading. 0 without either: a missing stamp, or one from the future, refuses nobody.
 */
export function requestAge(at, serverNow) {
  return Number.isFinite(at) && Number.isFinite(serverNow) ? Math.max(0, serverNow - at) : 0;
}
