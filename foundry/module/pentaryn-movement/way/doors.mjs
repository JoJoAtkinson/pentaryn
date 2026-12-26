/**
 * Pentaryn Movement — doors. FEATURE, a plug-in: a wall or door that now stands across the way still ahead of a hero ends
 * his walk in front of it. The page that moves him says so, as soon as it hears of it; who is through by then is through.
 */
import { crossing, lasts } from "./order.mjs";
import { wallsOf } from "./read.mjs";
import { seen, walks, writerOf } from "./walk.mjs";

/** He stops with his middle so far (squares) from the wall, at the pace of open ground; nearer on hard ground. */
const BEFORE = 0.5;

export function install(reg, ctx) {
  /** Of these walks those this page moves: from where on his way is a wall looked for (`from`, ms)? */
  const look = (list, from, why) => ctx.exposed.endWalks(list.flatMap(w => {
    const doc = game.scenes.get(w.scene)?.tokens.get(w.token), u = from(w);
    if (!doc || w.ghost || u >= lasts(w) || !writerOf(w)?.isSelf) return [];
    const { x, y } = doc.getCenterPoint({ x: 0, y: 0 }), at = crossing(w, u, wallsOf(doc), p => ({ x: p.x + x, y: p.y + y }));
    return at === null ? [] : [{ w, u: Math.max(u, at - (BEFORE * 1000) / w.speed) }];
  }), { why });
  const shut = wall => look(walks().filter(w => w.scene === wall.parent?.id), seen);
  reg.on("createWall", shut, { label: "createWall: who walks across it stops before it" });
  reg.on("updateWall", shut, { label: "updateWall: a shut door ends the walks across it" });
  // An order whose giver had not heard yet of a wall or a shut door ends there too, and he is told.
  ctx.expose({ walksTaken: list => look(list, w => w.began ?? w.times[0], "shut") });
}
export function uninstall() {}
