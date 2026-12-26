/**
 * The one place where the table touches what the new core (0.13) publishes: the right-click menu, the cat's card, the
 * Follow mode. The steps are defined in play.mjs and the cases are written; whoever builds the menu binds it HERE, and
 * nowhere else in the table.
 *
 * A step whose binding is not there in the module being played makes its case WAIT: it is counted as not run, never as
 * passed (play.mjs `Waiting`). `built(client)` says whether it is there, `act` does it as a person would.
 *
 * The names on the API below are a proposal of the table's, not the design's: the design names the entries, no code.
 */
const has = name => client => typeof client.api?.[name] === "function";

/** The entries of the right-click menu, by their label (movement-commands-2026-12.md, movement-core-2026-12.md "Rules at the table"). A portrait: the character's name. */
export const LABELS = { here: () => /^Move here/, follow: () => /^Follow me here/, converge: () => /^Converge /, ahead: () => /^Go on ahead/, one: name => new RegExp(`^${name}(?![\\w])`) };

/** Is this order the GM's Converge, by what he has selected? */
export const converges = (client, how) => how === "converge" || (client.game.user.isGM && (how === "here" || (how === "follow" && client.g.canvas.tokens.controlled.length > 1)));

export const BIND = {
  /** An order: `how` here | follow | ahead | one, to the point `p`; `token`: whom a portrait is of.
   *  A GM's selected converge: that is what his `here`, and with several of them his `follow`, asks for. Resolves to { menu } or { answer }. `linger`: how long the menu stays open before the click (ms). */
  go: {
    built: has("command"),
    async act({ hand, client }, { how, token, api, linger }, p) {
      // (TABLE_API: while the menu is on its builder's branch only, the same order without the hand.)
      // On a token of his own at rest core opens its HUD and nobody has a menu: he would click beside it. What the engine makes of such a goal is asked all the same.
      const { user } = client.game, hud = client.g.canvas.tokens?.placeables.some(t => t.isOwner && t.visible && !t.animationContexts.size && t.bounds.contains(p.x, p.y) && !client.api.keepsSelection?.(t));
      // (Nor a GM on a door's icon, which locks it.)
      const icon = user.isGM && client.g.canvas.walls?.doors.some(w => w.doorControl?.visible && w.doorControl.getBounds().contains(...Object.values(client.g.canvas.clientCoordinatesFromCanvas(p))));
      const what = converges(client, how) ? "converge" : how;
      if (!api && !hud && !icon && hand && !process.env.TABLE_API) return { menu: await hand.menu(p, LABELS[what](token), { linger }) };
      return { answer: client.api.command(client.data({ how: what, x: p.x, y: p.y, ...(token && what === how ? { token: client.game.scenes.active.tokens.getName(token).id } : {}) })) };
    },
  },
  /** The cat's card: Go or Stay. Resolves to whether there was a card. */
  answer: {
    built: has("answer"),
    async act({ client }, { go }) { return client.api.answer(go); },
  },
  /** The Follow button until it shows this: "follow" (sheep), "ask" (cat), "never" (wolf). */
  mode: {
    built: has("setMode"),
    async act({ client }, { to }) { await client.api.setMode(to); },
  },
};

/**
 * Is this write an end of a walk? The new core writes one with core's `isUndo`, which makes its method "undo": the very
 * same as Ctrl+Z. So it has to say what it is, in the options every page gets: `{ "pentaryn-movement": { end: true } }`.
 * (0.12 says `pentarynMovementStop`.)
 */
export const isEnd = options => !!(options?.pentarynMovementStop || options?.["pentaryn-movement"]?.end);

/** What the module on this page cannot do yet of what a case of the new core needs: these steps, and before all the new core itself. */
// (TABLE_WAIT=Gf: the GM's drag and fights are the next stage's; put aside, what else is wrong is seen.)
const later = steps => [["GM's drag", s => s.do === "drag"], ["fights", s => ["fight", "turn"].includes(s.do)]].filter(([what, is]) => process.env.TABLE_WAIT?.includes(what.at(0)) && steps.some(is)).map(([what]) => what);
export const missing = (client, steps) => (!BIND.go.built(client) ? ["new core"] : later(steps).length ? later(steps) : [...new Set(steps.filter(s => BIND[s.do] && !BIND[s.do].built(client)).map(s => (s.do === "go" ? `go ${s.how}` : s.do)))]);
