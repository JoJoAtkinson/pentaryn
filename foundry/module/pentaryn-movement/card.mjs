/**
 * Pentaryn Movement — the cat's card. FEATURE.
 *
 * The core asks `askCard` (ctx.exposed) for a hero who is a cat on this page; the promise resolves to "go" (the core
 * sends him), "stay", "newer" (another card took its place) or "gone" (ran out, a fight, the player moved him, an order
 * that does not ask him, his map is not in view). A small card at the foot of the window that never takes the keyboard.
 */
import { CARD_MS, HOW_KEYS, TEXT_KEYS } from "./core/asking.mjs";
import { mark, say, unmark } from "./screen-adapter.mjs";
import { fightOn } from "./way/who.mjs";

let card = null;

const el = (tag, className, text = null) => {
  const n = document.createElement(tag);
  n.className = className;
  if (text !== null) n.textContent = text;
  return n;
};

/** Take the card away; `answer`: what the one who waits for it hears. */
function end(answer) {
  const c = card;
  if (!c) return false;
  card = null;
  clearTimeout(c.timer);
  c.node.remove();
  unmark(c.drawing);
  c.resolve(answer);
  return true;
}

/** `by`: the giver's user id; `how`, `x`, `y`: his order; `token`: the hero asked (id). Takes the place of an open card. */
export function askCard({ by, how, token, x, y }) {
  const giver = game.users.get(by), scene = canvas.scene;
  // An order for a map not in view: its spot and Go belong to that map. (A card open for this one stays.)
  if (!scene?.tokens?.get(token)) return Promise.resolve("gone");
  end("newer");
  const art = scene?.tokens?.find(t => t.actorId && t.actorId === giver?.character?.id)?.actor?.img ?? giver?.avatar;
  const title = say(TEXT_KEYS.card, { name: giver?.character?.name ?? giver?.name ?? "?", what: say(HOW_KEYS[how], { name: scene?.tokens?.get(token)?.name ?? "" }) });
  const node = el("section", "pentaryn-movement pm-card");
  node.setAttribute("role", "region");
  node.setAttribute("aria-label", title);
  const img = el("img", "pm-card-face");
  img.setAttribute("src", art ?? "icons/svg/mystery-man.svg");
  img.setAttribute("alt", "");
  const text = el("p", "pm-card-text", title);
  text.setAttribute("aria-live", "polite");
  const bar = el("div", "pm-card-time");
  bar.style.animationDuration = `${CARD_MS}ms`;
  node.append(img, text);
  return new Promise(resolve => {
    for (const [go, key] of [[true, TEXT_KEYS.go], [false, TEXT_KEYS.stay]]) {
      const button = el("button", go ? "pm-card-go" : "pm-card-stay", say(key));
      button.setAttribute("type", "button");
      button.addEventListener("click", () => answer(go));
      node.append(button);
    }
    node.append(bar);
    document.body.append(node);
    card = { node, token, resolve, drawing: mark({ spot: { x, y } }), timer: setTimeout(() => end("gone"), CARD_MS) };
  });
}

/** Go (true) or Stay, as the card's buttons do. Returns whether there was a card. */
export function answer(go) {
  return end(go ? "go" : "stay");
}

/** A newer order for this hero that does not ask him: his card goes. */
export function dropCard(token) {
  return card?.token === token && end("gone");
}

export function install(reg, ctx) {
  const fight = () => { if (card && fightOn(canvas.scene)) end("gone"); };
  reg.on("updateCombat", fight, { label: "updateCombat: the card goes in a fight" });
  reg.on("updateToken", (doc, changes, _options, userId) => {
    if (doc.id === card?.token && userId === game.user.id && ("x" in changes || "y" in changes)) end("gone");
  }, { label: "updateToken: the player moved him, the card goes" });
  reg.on("canvasTearDown", () => { end("gone"); }, { label: "canvasTearDown: the card goes" });
  ctx.expose({ askCard, dropCard, answer });
}

export function uninstall() {
  end("gone");
}
