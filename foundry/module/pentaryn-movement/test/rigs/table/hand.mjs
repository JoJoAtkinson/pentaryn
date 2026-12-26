import { drawn } from "./record.mjs";

/**
 * A player's hand on the mouse and keyboard: pointer and key events on the page, as the browser sends them, the pointer
 * at 60 a second. PIXI's own event system finds what is under the pointer and Foundry's own mouse handler decides what
 * it is (hover, click, long press, drag), so the module's listeners hear exactly what they hear in a browser.
 *
 * Every wait here is table time, and two hands (two players) may be at work at once.
 */
/** How long a button is held on a line of the menu (ms). */
const PRESS = 60;
const BUTTON = { left: 0, right: 2 }, HELD = { left: 1, right: 2 };

export class Hand {
  constructor(client) { this.client = client; this.at = { x: 0, y: 0 }; this.held = null; this.keys = {}; }
  get clock() { return this.client.table.clock; }
  wait(ms) { return this.clock.advance(ms); }

  /** Canvas coordinates (scene pixels) to the page's. */
  screen(p) { return this.client.g.canvas.clientCoordinatesFromCanvas(p); }

  /** Where to take hold of a token: its middle, or where no other token covers it (null: covered all over). */
  grip(token) {
    const c = drawn(token), others = this.client.g.canvas.tokens.placeables.filter(t => t !== token && t.visible).map(t => ({ x: t.position.x, y: t.position.y, w: t.w, h: t.h }));
    const free = p => !others.some(o => p.x > o.x - 4 && p.x < o.x + o.w + 4 && p.y > o.y - 4 && p.y < o.y + o.h + 4);
    // On its round body, as a hand would: the corners of its square are nobody's.
    for (const r of [0, 0.15, 0.3, 0.42]) for (let k = 0; k < (r ? 8 : 1); k++) { const p = { x: c.x + r * token.w * Math.cos((k * Math.PI) / 4), y: c.y + r * token.h * Math.sin((k * Math.PI) / 4) }; if (free(p)) return p; }
    return null;
  }

  /** Pan and zoom so that all of these points are well inside the window (at its edge a drag pans the map). */
  async view(...points) {
    const xs = points.map(p => p.x), ys = points.map(p => p.y), { canvas, innerWidth, innerHeight } = this.client.g;
    const span = (v, room) => room / (Math.max(...v) - Math.min(...v) + 400);
    const scale = Math.max(0.06, Math.min(0.5, 0.55 * Math.min(span(xs, innerWidth), span(ys, innerHeight))));
    canvas.pan({ x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, scale });
    await this.wait(100);
  }

  #send(type, extra = {}, Kind = this.client.g.PointerEvent) {
    const { g } = this.client, s = this.sent = this.screen(this.at);
    const e = new Kind(type, { bubbles: true, cancelable: true, composed: true, clientX: s.x, clientY: s.y, button: type === "pointermove" ? -1 : BUTTON[this.held] ?? 0, buttons: HELD[this.held] ?? 0, ...this.keys, ...extra });
    const { blocks, now } = this.clock, began = blocks && performance.now();
    g.canvas.app.view.dispatchEvent(e);
    blocks?.push({ at: now, realm: this.client.realm.name, ms: performance.now() - began });
    return e;
  }

  /** Be at a point of the scene. */
  to(p) { this.at = { x: p.x, y: p.y }; this.#send("pointermove"); }
  down(button = "left") { this.held = button; this.#send("pointerdown"); }
  up() {
    const button = BUTTON[this.held], { MouseEvent, PointerEvent } = this.client.g;
    this.held = null;
    // Windows' order for the right button: the release, then the context menu.
    this.#send("pointerup", { button });
    this.#send(button ? "contextmenu" : "click", { button }, button ? MouseEvent : PointerEvent);
    if (this.shifted) { this.shifted = false; this.key("ShiftLeft", false); }           // a drag's, held until the button is up: the drop reads it
  }

  /** Move there in a straight line over `ms`, one event a frame. */
  async glide(p, ms = 300) {
    const from = this.at, frame = 1000 / 60, n = Math.max(1, Math.round(ms / frame));
    for (let i = 1; i <= n; i++) {
      this.to({ x: from.x + ((p.x - from.x) * i) / n, y: from.y + ((p.y - from.y) * i) / n });
      await this.wait(frame);
    }
  }

  async click(p, { hold = 60, button = "left" } = {}) {
    this.to(p);
    await this.wait(50);
    this.down(button);
    const s = this.screen(this.at);
    await this.wait(hold);
    // (The hand rests on the glass, not on the map: that may pan under it by itself.)
    this.at = this.client.g.canvas.canvasCoordinatesFromClient(s);
    this.up();
    await this.wait(20);
  }

  /** Click a token where this page draws it now, following it while the button goes down. Resolves to { clear: nothing lay over it, walking: it was still on its way as the button went down, seen: this page showed it }. */
  async clickToken(token) {
    const at = () => this.grip(token) ?? drawn(token);
    await this.view(drawn(token));
    this.to(at());
    await this.wait(20);
    const clear = !!this.grip(token);
    this.to(at());
    const walking = token.animationContexts.size > 0, seen = token.visible;
    this.down();
    await this.wait(40);
    this.up();
    await this.wait(20);
    return { clear, walking, seen };
  }

  /** Select these tokens as a player does: click one, Shift and click the rest. A hand that did not get them all is no player's: it throws. */
  async select(...tokens) {
    const { tokens: layer } = this.client.g.canvas;
    // What is selected already stays so under a click, and Shift and a click would let it go: Escape first, or nothing to do.
    if (layer.controlled.length === tokens.length && tokens.every(t => t.controlled)) return;
    if (layer.controlled.length) { this.press("Escape"); await this.wait(100); }
    await this.view(...tokens.map(drawn));
    for (const [i, t] of tokens.entries()) {
      const hold = t.visible && this.grip(t);
      if (!hold) { t.control({ releaseOthers: !i }); continue; }              // covered all over, a rider on his mount, or out of sight of the first (token vision): with a box drawn round them
      if (i) this.key("ShiftLeft", true);
      await this.click(hold);
      if (i) this.key("ShiftLeft", false);
      await this.wait(250);                              // else two clicks are a double click
    }
    const got = layer.controlled.map(t => t.document.name).toSorted(), want = tokens.map(t => t.document.name).toSorted();
    if (got.join() !== want.join()) throw new Error(`${this.client.name}'s hand selected ${got.join(", ") || "nobody"}, not ${want.join(", ")}`);
  }

  /**
   * Press on `from`, drag through `via` to `to`, rest there `settle` ms, let go. Before the rest, two small moves in
   * the same spot: core drops a move that comes within a frame of the last one, and a real hand is never quite still.
   * `via` points only lead the pointer; `waypoints` are marked on the way (F). `flick`: let go as the pointer gets there.
   */
  async drag(from, to, { via = [], waypoints = [], ms = 300, settle = 400, drop = true, shift = false, flick = false } = {}) {
    this.to(from);
    await this.wait(100);
    this.down();
    await this.wait(80);
    if (shift) { this.key("ShiftLeft", true); this.shifted = true; }
    for (const p of [...via, ...waypoints, to]) {
      await this.glide(p, ms);
      if (waypoints.includes(p)) { await this.#still(p); this.press("KeyF"); await this.wait(50); }
    }
    if (!flick) { await this.#still(to); await this.wait(settle); }
    // (At the screen's edge core pans the map on under a drag: the hand goes after its place before it lets go.)
    for (let n = 0; !flick && n < 20 && this.#slid(); n++) { await this.#still(to); await this.wait(250); }
    if (drop) { this.up(); await this.wait(20); }
  }
  #slid() { const s = this.screen(this.at); return Math.hypot(s.x - this.sent.x, s.y - this.sent.y) > 1; }
  async #still(p) { for (const d of [3, 0]) { await this.wait(60); this.to({ x: p.x + d, y: p.y + d }); } }

  /** Right-click empty floor and pick the entry whose label matches from pentaryn-pins' menu, `linger` ms after it opened: { open, label, enabled }. */
  async menu(p, label, { linger = 200 } = {}) {
    await this.view(p);
    await this.click(p, { button: "right" });
    const find = () => this.client.g.document.querySelector("nav")?.querySelectorAll("a").find(a => label.test(a.textContent));
    if (!find()) return { open: !!this.client.g.document.querySelector("nav"), label: null, enabled: false };
    await this.wait(Math.max(0, linger - PRESS));        // reading it
    const row = find(), enabled = !!row && row.getAttribute("aria-disabled") !== "true";
    if (!row) return { open: false, label: null, enabled: false };
    // (A browser makes a click only of a press and a release on one element: if that has gone meanwhile, there is none.)
    if (enabled) { await this.wait(PRESS); if (row.isConnected) row.click(); } else this.press("Escape");
    return { open: true, label: row.textContent, enabled };
  }

  /** One key down or up; Shift, Ctrl and Alt also ride on the pointer events meanwhile. */
  key(code, down) {
    const { g } = this.client, mod = { ShiftLeft: "shiftKey", ControlLeft: "ctrlKey", AltLeft: "altKey" }[code];
    if (mod) this.keys = { ...this.keys, [mod]: down };
    const key = { ShiftLeft: "Shift", ControlLeft: "Control", AltLeft: "Alt" }[code] ?? code.replace(/^Key/, "").toLowerCase();
    g.document.body.dispatchEvent(new g.KeyboardEvent(down ? "keydown" : "keyup", { code, key, bubbles: true, cancelable: true, ...this.keys }));
  }
  press(code) { this.key(code, true); this.key(code, false); }
  async undo() { this.key("ControlLeft", true); this.press("KeyZ"); this.key("ControlLeft", false); await this.wait(20); }

  /** The middle of a door's icon. */
  doorIcon(wall) { const p = wall.object.doorControl; return { x: p.position.x + p.hitArea.x + p.hitArea.width / 2, y: p.position.y + p.hitArea.y + p.hitArea.height / 2 }; }
  /** Click a door's icon. */
  async door(wall) {
    const at = this.doorIcon(wall);
    await this.view(at);
    await this.click(at);
  }

  /** Press a button of the token toolbar (the scene controls hold no HTML here: the tool's own handler is called). */
  tool(name, active) {
    const tool = this.client.g.ui.controls.controls.tokens.tools[name];
    if (!tool) throw new Error(`${this.client.name} has no "${name}" button`);
    tool.active = active;
    tool.onChange(null, active);
  }
}
