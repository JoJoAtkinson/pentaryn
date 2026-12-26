/**
 * Pentaryn Movement — stand. FEATURE: who steps aside where walkers have come to rest, and where to: those of an order that was
 * stopped (`onStand`), and for apart.mjs and grid.mjs whomever they name (`stepAside`). The rule itself is rest.mjs `aside`.
 */
import { setting } from "../settings.mjs";
import { playersSee } from "./eyes.mjs";
import { minds, near, share } from "./plan.mjs";
import { wallsOf, bodyOf } from "./read.mjs";
import { REACH, aside } from "./rest.mjs";
import { dead, fightOn, living } from "./who.mjs";
import { astray, step, walkOf, writerOf } from "./walk.mjs";

let ctx = null;

/**
 * What `aside` has to know of somebody at p (pixels): his middle, his body and the walls about him (the edge of the map is one), in squares. He keeps to
 * the regions he is in: pushed out of the one that has just ended his walk, it would end the next one too, each time. (`leave`: he may leave them, and only enters no other: in a fight, or put there by a teleport, whose region is a square wide.)
 */
function figure(doc, p, leave) {
  const G = doc.parent.grid.size, c = doc.getCenterPoint({ x: 0, y: 0 }), { width, height, room } = bodyOf(doc), x = (p.x + c.x) / G, y = (p.y + c.y) / G, far = c_ => Math.max(Math.min(c_[0], c_[2]) - x, x - Math.max(c_[0], c_[2]), Math.min(c_[1], c_[3]) - y, y - Math.max(c_[1], c_[3]));
  const { x: l, y: t, right: r, bottom: b } = doc.parent.dimensions.sceneRect, walls = [...wallsOf(doc), [l, t, r, t], [r, t, r, b], [r, b, l, b], [l, b, l, t]];
  const regions = at => [...doc.parent.regions].map(r => doc.testInsideRegion(r, { x: Math.round(at.x), y: Math.round(at.y) })), here = regions(p);
  return { id: doc.id, x, y, width, height, room, keeps: q => regions({ x: q.x * G - c.x, y: q.y * G - c.y }).every((is, i) => is === here[i] || leave && !is), walls: walls.map(w => w.slice(0, 4).map(v => v / G)).filter(w => far(w) < REACH) };
}
/**
 * Whoever has to steps aside: `list` [{ doc, x, y, leave, group }], where they stand, who keeps his place first (all on one scene and level, and at one height unless `whole` or `moved`); `mine(doc)`: whom this page moves; `free(doc)`: walk.mjs step.
 * `moved`: this page moved them (apart.mjs), each looks at the others by his own rule, and those of one `group` step as one. Returns id → his step.
 */
function stepAside(list, { whole = false, moved = false, free = () => false, mine = () => true } = {}) {
  if (!list.length) return new Map();
  const [{ doc: { parent: scene, _source: { level } } }] = list, G = scene.grid.size, docs = list.map(m => m.doc), see = moved ? playersSee(scene, level) : null, of = id => scene.tokens.get(id);
  // (A thing that is carried along, or one who is hidden, is in nobody's way, nor is anybody in his.)
  const own = doc => (living(doc) ? { near: near(doc, docs, { see }), minds: id => minds(doc, of(id), { see }) } : { near: [], minds: () => false });
  const steps = aside(list.map(m => ({ ...figure(m.doc, m, whole || m.leave), group: m.group, ...(moved ? own(m.doc) : {}) })), moved ? [] : near(docs[0], docs, { whole }), { share: share(), whole, moved });
  return new Map(steps.map(({ id, x, y, straight }) => {
    const doc = scene.tokens.get(id), c = doc.getCenterPoint({ x: 0, y: 0 }), w = walkOf(doc);
    if (w) w.aside = { x: x * G - c.x, y: y * G - c.y };
    // (A free square may lie round a corner: he is put there, and so is who walks: the document is at the end of his way.)
    return [id, mine(doc) ? step(doc, { x: x * G - c.x, y: y * G - c.y }, { free: free(doc), ...(straight && !astray(doc) ? {} : { action: "displace" }) }) : null];
  }));
}

/**
 * All of an order who were stopped stand, and the server has them there. From those places every page works out by one
 * rule who overlaps whom and where he goes, and moves its own, once; in a fight each to a whole square. Who was clicked keeps
 * his place. (Who was cut by a region was never `clicked`.)
 */
function onStand(all) {
  const scene = game.scenes.get(all[0].scene), begun = fightOn(scene) && setting("assist") && game.users.activeGM;
  // (Who was sent before the fight began is the GM's page's (grid.mjs), for two hands would put two on one square: the fighters go onto squares, all at once, the others stay where they stopped.)
  const before = begun ? all.filter(w => !w.fight) : [];
  ctx.exposed.ontoSquares(before.map(w => scene.tokens.get(w.token)));
  all = all.filter(w => !before.includes(w));
  if (!all.length) return;
  const whole = !!fightOn(scene), list = all.map(w => ({ w, doc: scene.tokens.get(w.token), ...w.way.at(-1) })).filter(({ doc }) => (whole ? !dead(doc) : living(doc))).sort((a, b) => !!b.w.clicked - !!a.w.clicked || (a.doc.id < b.doc.id ? -1 : 1));
  for (const some of Map.groupBy(list, m => whole || m.doc._source.elevation).values()) stepAside(some, { whole, mine: doc => writerOf(walkOf(doc))?.isSelf });
}

export function install(reg, context) { ctx = context; ctx.expose({ allStand: onStand, stepAside }); }
export function uninstall() { ctx = null; }
