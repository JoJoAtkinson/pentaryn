/**
 * A stand-in for ApplicationV2 + HandlebarsApplicationMixin: it renders the module's real templates
 * with the app's own Handlebars into the fake DOM, replaces parts the way Foundry does, and runs
 * data-action handlers. Install it on the stub BEFORE the entry is imported.
 */
import { readFileSync } from "node:fs";
import { El, appRequire, parseHTML } from "./dom.mjs";

const Handlebars = appRequire("handlebars");
const compiled = new Map();
function template(path) {
  if (!compiled.has(path)) {
    const source = readFileSync(new URL(`../../templates/${path.split("/").at(-1)}`, import.meta.url), "utf8");
    compiled.set(path, Handlebars.compile(source));
  }
  return compiled.get(path);
}

const RESERVED = ["close", "tab", "toggleControls"];

export class FakeApp {
  rendered = false;
  element = null;
  renders = [];
  menu = null;
  closes = 0;
  constructor() {
    this.options = this.constructor.DEFAULT_OPTIONS ?? {};
  }
  async render(options = {}) {
    if (!this.rendered && !options.force) return this;
    // as core: the parts first, then the context
    const parts = this._configureRenderParts(options);
    const context = await this._prepareContext(options);
    const first = !this.rendered;
    if (first) this.element = new El("div", { class: this.options.classes.join(" ") });
    const ids = options.parts ?? Object.keys(parts);
    for (const id of ids) {
      const box = parseHTML(template(parts[id].template)(context, { allowProtoPropertiesByDefault: true }));
      if (box.children.length !== 1) throw new Error(`part ${id} renders ${box.children.length} elements`);
      const part = box.children[0];
      part.dataset.applicationPart = id;
      const old = this.element.querySelector(`[data-application-part="${id}"]`);
      if (old) old.replaceWith(part);
      else this.element.append(part);
      this._attachPartListeners?.(id, part, options);
    }
    this.rendered = true;
    this.renders.push(ids);
    if (first) await this._onFirstRender?.(context, options);
    await this._onRender?.(context, options);
    return this;
  }
  async close() {
    this.rendered = false;
    this.closes += 1;
    this._onClose?.({});
    return this;
  }
  _configureRenderParts() {
    return structuredClone(this.constructor.PARTS);
  }
  _getHeaderControls() {
    return [];
  }
  _createContextMenu(handler, selector) {
    this.menu = { entries: handler.call(this), selector };
  }
  /** As ApplicationV2: the closest data-action of what was clicked; a disabled button never fires. */
  click(element) {
    if (element.hasAttribute("disabled")) return undefined;
    const target = element.closest("[data-action]");
    // core handles these itself and never looks at DEFAULT_OPTIONS.actions (application.mjs #onClickAction)
    if (RESERVED.includes(target.dataset.action)) throw new Error(`"${target.dataset.action}" is an ApplicationV2 action`);
    const handler = this.options.actions[target.dataset.action];
    if (!handler) throw new Error(`no action ${target.dataset.action}`);
    return handler.call(this, { target: element, preventDefault() {}, stopPropagation() {} }, target);
  }
  $(selector) { return this.element.querySelector(selector); }
  $$(selector) { return this.element.querySelectorAll(selector); }
}
