/**
 * Pentaryn Movement — what the features share of this page: a text in its language, what only this screen sees on the map (the way of "Move here", the spot of the cat's card), the toolbar drawn anew, a button on a token's controls.
 */

import { htmlRoot } from "./lib/api.mjs";

export const say = (key, data = {}) => game.i18n.format(key, data);

/** A drawing over the map, or null where there is no canvas to draw on. `ways`: [[{x, y}]]; `spot`: {x, y}. */
export function mark({ ways = [], spot = null }) {
  const layer = globalThis.canvas?.interface, Graphics = globalThis.PIXI?.Graphics;
  if (!layer?.addChild || !Graphics) return null;
  const g = new Graphics(), size = canvas.grid?.size ?? 100, colour = Number(game.user?.color ?? 0xff8c1a);
  g.eventMode = "none";
  // A dark line under a coloured one reads on a light map and on a dark one.
  for (const [width, ink] of [[size * 0.09, 0x111111], [size * 0.045, colour]]) {
    g.lineStyle({ width, color: ink, alpha: 0.9, cap: "round", join: "round" });
    for (const way of ways) {
      if (!way?.length) continue;
      g.moveTo(way[0].x, way[0].y);
      for (const p of way.slice(1)) g.lineTo(p.x, p.y);
      g.drawCircle(way.at(-1).x, way.at(-1).y, size * 0.12);
    }
    if (spot) { g.drawCircle(spot.x, spot.y, size * 0.42); g.drawCircle(spot.x, spot.y, size * 0.12); }
  }
  return layer.addChild(g);
}

export function unmark(g) {
  if (g && !g.destroyed) g.destroy();
}

/** Draw the toolbar anew. The button under the pointer is replaced, and would leave its tooltip on the screen: that closes first. */
export function redrawControls() {
  game.tooltip?.deactivate?.();
  if (ui.controls?.rendered) ui.controls.render({ reset: true });
}

/** One more button on a token's own controls (the HUD), once. `click` returns a promise, after which the HUD is rendered anew (`app` {}: it is not), or nothing. Returns the button, or nothing where it is there already or the HUD has no right column. */
export function hudButton(app, element, { css, icon, tip, active, click }) {
  const root = htmlRoot(element), col = root?.querySelector(".col.right") ?? root?.querySelector(".right");
  if (!col || col.querySelector(`.${css}`)) return;
  const btn = col.ownerDocument.createElement("button");
  btn.type = "button";
  btn.className = `control-icon ${css}${active ? " active" : ""}`;
  btn.dataset.tooltipText = tip;   // plain text, never data-tooltip (Foundry parses that as HTML)
  btn.setAttribute("aria-label", tip);
  btn.innerHTML = `<i class="${icon}"></i>`;   // constant markup, nothing interpolated
  btn.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); void click()?.finally(() => app.render?.()); });
  col.append(btn);
  return btn;
}
