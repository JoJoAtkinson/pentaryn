/**
 * pentaryn-stash core — who is in reach (plan 2.1): connected line of sight. PURE.
 *
 * Start from one character's pinned token, add everyone it has a line of sight to, then everyone
 * they do, until nobody new turns up. Only their own party counts (core/party.mjs). Distance, light, fog and vision range do not. The
 * player's window and the GM's re-check both call this, so what is grey and what is refused agree.
 */

import { partyOf } from "./party.mjs";
import { asSegment, rayPasses, wallSegmentsOf } from "./sight.mjs";

/** Why somebody is out of reach. */
export const REACH = Object.freeze({
  NOT_PINNED: "NOT_PINNED",     // not in the party (pinning)
  OFFLINE: "OFFLINE",           // no player of theirs is logged in
  NO_TOKEN: "NO_TOKEN",         // pinned, but no token on any scene
  MANY_TOKENS: "MANY_TOKENS",   // pinned, but more than one token: nobody can say where they are
  OTHER_MAP: "OTHER_MAP",       // on another scene
  OTHER_LEVEL: "OTHER_LEVEL",   // on another level of the same scene
  NO_SIGHT: "NO_SIGHT",         // same place, but no line of sight reaches them
});

/**
 * The points sight is tested between: the centre, then the four corners inset by a quarter of a
 * square (or of the token's short side, when that is smaller). A corner the centre itself cannot
 * see — a token drawn over a wall — is dropped, so nobody looks through a wall they overlap.
 * @param {{x: number, y: number, w: number, h: number}} rect  top-left pixels
 */
export function sightPoints(rect, walls, gridSize = 100) {
  const c = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
  const inset = Math.min(rect.w, rect.h, gridSize) / 4;
  const corners = [
    { x: rect.x + inset, y: rect.y + inset },
    { x: rect.x + rect.w - inset, y: rect.y + inset },
    { x: rect.x + inset, y: rect.y + rect.h - inset },
    { x: rect.x + rect.w - inset, y: rect.y + rect.h - inset },
  ];
  return [c, ...corners.filter(p => rayPasses(c, p, walls).clear && rayPasses(p, c, walls).clear)];
}

/**
 * The walls that touch the box round both tokens, a pixel wider. Every ray tested runs inside that box, and
 * `rayPasses` lets no wall count that the ray does not cross, whatever its kind, door or threshold: the
 * others cannot change an answer.
 */
function wallsRound(a, b, walls) {
  const x0 = Math.min(a.x, b.x) - 1, x1 = Math.max(a.x + a.w, b.x + b.w) + 1;
  const y0 = Math.min(a.y, b.y) - 1, y1 = Math.max(a.y + a.h, b.y + b.h) + 1;
  const out = [];
  for (const raw of walls ?? []) {
    const w = asSegment(raw);
    if (Math.max(w.a.x, w.b.x) >= x0 && Math.min(w.a.x, w.b.x) <= x1 && Math.max(w.a.y, w.b.y) >= y0 && Math.min(w.a.y, w.b.y) <= y1) out.push(w);
  }
  return out;
}

/** Do two tokens see each other? Any clear pair of points, in either direction, connects them. */
export function connected(a, b, all, gridSize = 100) {
  const walls = wallsRound(a, b, all);
  const pa = sightPoints(a, walls, gridSize), pb = sightPoints(b, walls, gridSize);
  for (const p of pa) for (const q of pb) {
    if (rayPasses(p, q, walls).clear || rayPasses(q, p, walls).clear) return true;
  }
  return false;
}

/** The same key: the same scene and level. */
export const placeKey = token => `${token.sceneId} ${token.level ?? ""}`;

/** A member's own problem, before any line of sight: a REACH code or null. */
export function placeProblem(member) {
  if (!member) return REACH.NOT_PINNED;
  if (!member.online) return REACH.OFFLINE;
  const n = member.tokens?.length ?? 0;
  if (n === 0) return REACH.NO_TOKEN;
  if (n > 1) return REACH.MANY_TOKENS;
  return null;
}

/**
 * @param {string} from  a root actor id
 * @param {{ members: {id: string, online: boolean, tokens: {sceneId: string, level: string|null,
 *   x: number, y: number, w: number, h: number}[]}[],
 *   scenes: Record<string, { grid?: {size, distance}, dimensions?: object, walls: Iterable<object> }> }} cut
 *   members: every pinned character (without a `list`: whoever they are, core/met.mjs newPairs); scenes: by id, the SceneDocument or its plain data.
 * @returns {{ from: string, code: string|null, inReach: string[], out: Record<string, string>, via: Record<string, string> }}
 *   code: why `from` itself has no reach (then inReach is only `from`, or empty when not in the
 *   party); inReach: ids in member order, `from` included; out: id → REACH code for the rest; via:
 *   id → who passed the line on.
 */
export function reachOf(from, { members: all = [], scenes = {} } = {}) {
  const me = all.find(m => m.id === from), members = me ? partyOf(all, me) : all;
  const code = placeProblem(me);
  const via = {};
  const reached = new Set(me ? [from] : []);
  const at = me?.tokens?.[0];

  const samePlace = m => placeKey(m.tokens[0]) === placeKey(at);
  if (!code) {
    const scene = scenes[at.sceneId] ?? {};
    const walls = wallSegmentsOf(scene, { levelId: at.level ?? null });
    const open = members.filter(m => m.id !== from && !placeProblem(m) && samePlace(m));
    const queue = [me];
    while (queue.length) {
      const cur = queue.shift();
      for (const m of open) {
        if (reached.has(m.id) || !connected(cur.tokens[0], m.tokens[0], walls, scene.grid?.size)) continue;
        reached.add(m.id);
        via[m.id] = cur.id;
        queue.push(m);
      }
    }
  }

  const reasonFor = m => {
    const own = placeProblem(m);
    if (own) return own;
    if (at && m.tokens[0].sceneId !== at.sceneId) return REACH.OTHER_MAP;
    if (at && !samePlace(m)) return REACH.OTHER_LEVEL;
    return REACH.NO_SIGHT;
  };
  const out = Object.fromEntries(members.filter(m => !reached.has(m.id)).map(m => [m.id, reasonFor(m)]));
  return { from, code, inReach: members.filter(m => reached.has(m.id)).map(m => m.id), out, via };
}
