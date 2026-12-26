/**
 * Pentaryn Movement — the three Follow modes and the players' toolbar button. FEATURE.
 *
 * Sheep (follows, the default), cat (asks first), wolf (never): the user flag `follow`. A GM has one button for it on
 * the token of each player's hero: it writes that player's flag, and the player's own button writes it back.
 */
import { MODULE } from "./movement-core.mjs";
import { MODES, MODE_ICONS, MODE_KEYS, nextMode } from "./core/asking.mjs";
import { hudButton, redrawControls, say } from "./screen-adapter.mjs";
import { codedError } from "./lib/errors.mjs";
import { resolveRef } from "./lib/resolve.mjs";
import { heroOf, modeOfUser } from "./way/who.mjs";

const mine = () => modeOfUser(game.user);

/** Write a Follow mode: this user's, or (a GM) that of `user`: a User, id or name. Resolves to the mode now stored. */
export async function setMode(mode, user = null) {
  if (!MODES.includes(mode)) throw codedError("BAD_ARGS", `mode: ${MODES.join(" | ")}`);
  if (user !== null && !game.user.isGM) throw codedError("NOT_GM", "only a GM sets another's mode");
  await (user === null ? game.user : resolveRef(user, "user")).setFlag(MODULE, "follow", mode);
  return mode;
}

function tool(log) {
  if (game.user.isGM) return null;
  const mode = mine();
  return { name: "pentarynFollow", order: 4.55, title: say(MODE_KEYS[mode]), icon: MODE_ICONS[mode], button: true,
    onChange: () => { setMode(nextMode(mine())).catch(err => log?.warn("follow mode not saved", err)); } };
}

/** The GM's button shows this player's animal. */
function paint(btn, user) {
  const mode = modeOfUser(user), tip = say("PENTARYN_MOVEMENT.ask.modeOf", { name: user.name, mode: say(MODE_KEYS[mode]) });
  btn.dataset.tooltipText = tip;
  btn.setAttribute("aria-label", tip);
  btn.querySelector("i").className = MODE_ICONS[mode];
}

/** On the token of a player's hero, for a GM. */
function gmButton(app, element, log) {
  const doc = app.object?.document;
  if (!game.user.isGM || !doc) return;
  // Of two players with one hero, the one an order goes by (way/who.mjs heroes).
  const user = [...game.users].find(u => heroOf(u, doc.parent) === doc);
  if (!user) return;
  // No app to render anew: the keyboard stays on the button, and updateUser paints it.
  const btn = hudButton({}, element, { css: "pm-mode-hud", icon: MODE_ICONS[modeOfUser(user)], tip: "",
    click: () => setMode(nextMode(modeOfUser(user)), user).catch(err => log?.warn("follow mode not saved", err)) });
  if (!btn) return;
  btn.dataset.user = user.id;
  paint(btn, user);
}

export function install(reg, ctx) {
  ctx.expose({ followTool: () => tool(ctx.log), setMode });
  reg.on("renderTokenHUD", (app, element) => gmButton(app, element, ctx.log), { label: "renderTokenHUD: the GM's sheep / cat / wolf on a player's hero" });
  reg.on("updateUser", (user, changes) => {
    if (changes?.flags?.[MODULE] === undefined) return;
    if (user?.id === game.user?.id) redrawControls();
    const btn = globalThis.canvas?.hud?.token?.element?.querySelector(".pm-mode-hud");
    if (btn?.dataset.user === user?.id) paint(btn, user);
  }, { label: "updateUser: the Follow buttons show the stored mode" });
}

export function uninstall() {}
