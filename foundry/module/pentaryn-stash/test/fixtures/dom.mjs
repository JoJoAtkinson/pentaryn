/**
 * Just enough DOM for the window and sheet tests: elements, a selector subset (tag, .class, #id,
 * [attr], [attr='v'], descendant, comma), closest, dataset, classList and events. Rendered template
 * HTML is parsed with the app's own htmlparser2.
 */
import { createRequire } from "node:module";

const appRoot = process.env.FOUNDRY_APP_ROOT ?? "/Applications/Foundry Virtual Tabletop.app/Contents/Resources/app";
export const appRequire = createRequire(`${appRoot}/package.json`);

const camel = s => s.replace(/-([a-z])/g, (_m, c) => c.toUpperCase());
const kebab = s => s.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);

function parseCompound(text) {
  const tests = [];
  const re = /([.#]?)([\w-]+)|\[([\w-]+)(?:=["']?([^\]"']*)["']?)?\]/g;
  let m;
  while ((m = re.exec(text))) {
    const [, mark, name, attr, value] = m;
    if (attr) tests.push(el => el.hasAttribute(attr) && (value === undefined || el.getAttribute(attr) === value));
    else if (mark === ".") tests.push(el => el.classList.contains(name));
    else if (mark === "#") tests.push(el => el.getAttribute("id") === name);
    else tests.push(el => el.tag === name);
  }
  return el => tests.every(t => t(el));
}

function matcher(selector) {
  const groups = selector.split(",").map(g => g.trim().split(/\s+/).map(parseCompound));
  return el => groups.some(parts => {
    if (!parts.at(-1)(el)) return false;
    let node = el.parent;
    for (let i = parts.length - 2; i >= 0; i--) {
      while (node && !parts[i](node)) node = node.parent;
      if (!node) return false;
      node = node.parent;
    }
    return true;
  });
}

export class El {
  constructor(tag, attrs = {}) {
    this.tag = tag;
    this.attrs = { ...attrs };
    this.nodes = [];
    this.parent = null;
    this.listeners = {};
    const self = this;
    this.dataset = new Proxy({}, {
      get: (_t, key) => self.attrs[`data-${kebab(String(key))}`],
      set: (_t, key, value) => { self.attrs[`data-${kebab(String(key))}`] = String(value); return true; },
      ownKeys: () => Object.keys(self.attrs).filter(k => k.startsWith("data-")).map(k => camel(k.slice(5))),
    });
    const names = () => (self.attrs.class ?? "").split(/\s+/).filter(Boolean);
    const write = list => { self.attrs.class = list.join(" "); };
    this.classList = {
      contains: c => names().includes(c),
      add: (...c) => write([...new Set([...names(), ...c])]),
      remove: (...c) => write(names().filter(n => !c.includes(n))),
      toggle: (c, force = !names().includes(c)) => (force ? this.classList.add(c) : this.classList.remove(c), force),
    };
  }
  get className() { return this.attrs.class ?? ""; }
  set className(v) { this.attrs.class = v; }
  get type() { return this.attrs.type; }
  set type(v) { this.attrs.type = v; }
  get value() { return this.attrs.value ?? ""; }
  set value(v) { this.attrs.value = String(v); }
  getAttribute(n) { return this.attrs[n] ?? null; }
  setAttribute(n, v) { this.attrs[n] = String(v); }
  hasAttribute(n) { return n in this.attrs; }
  get children() { return this.nodes.filter(n => n instanceof El); }
  get textContent() { return this.nodes.map(n => (n instanceof El ? n.textContent : n)).join(""); }
  get text() { return this.textContent.replace(/\s+/g, " ").trim(); }
  append(...nodes) {
    for (const n of nodes) {
      if (n instanceof El) { n.remove(); n.parent = this; }
      this.nodes.push(n);
    }
  }
  prepend(node) { this.append(node); this.nodes.unshift(this.nodes.pop()); }
  before(node) {
    node.remove();
    node.parent = this.parent;
    this.parent.nodes.splice(this.parent.nodes.indexOf(this), 0, node);
  }
  remove() {
    if (!this.parent) return;
    this.parent.nodes.splice(this.parent.nodes.indexOf(this), 1);
    this.parent = null;
  }
  replaceWith(node) { this.before(node); this.remove(); }
  *walk() {
    for (const c of this.children) { yield c; yield* c.walk(); }
  }
  matches(selector) { return matcher(selector)(this); }
  contains(node) { for (let n = node; n; n = n.parent) if (n === this) return true; return false; }
  closest(selector) {
    const test = matcher(selector);
    for (let n = this; n; n = n.parent) if (test(n)) return n;
    return null;
  }
  querySelectorAll(selector) {
    const test = matcher(selector);
    return [...this.walk()].filter(test);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  select() { this.selected = true; }
  /** Every element is 40 high and starts at 0: `clientY` over 20 is its lower half. */
  getBoundingClientRect() { return { top: 0, height: 40 }; }
  focus() { this.focused = (this.focused ?? 0) + 1; }
  addEventListener(type, fn, { capture = false } = {}) { (this.listeners[type] ??= []).push(Object.assign(event => fn(event), { capture })); }
  /** Dispatch: down through the capturing listeners, then bubbling up; returns the event. */
  fire(type, over = {}) {
    let stopped = false;
    const event = { type, target: this, prevented: false, preventDefault() { this.prevented = true; }, stopPropagation() { stopped = true; }, ...over };
    const up = [];
    for (let n = this; n; n = n.parent) up.push(n);
    for (const [path, capture] of [[[...up].reverse(), true], [up, false]]) {
      for (const n of path) for (const fn of stopped ? [] : n.listeners[type] ?? []) if (fn.capture === capture) fn(event);
    }
    return event;
  }
}

/** HTML → a detached container element. */
export function parseHTML(html) {
  const { parseDocument } = appRequire("htmlparser2");
  const convert = node => {
    if (node.type === "text") return node.data;
    if (node.type !== "tag") return null;
    const el = new El(node.name, node.attribs);
    for (const c of node.children) {
      const child = convert(c);
      if (child !== null) el.append(child);
    }
    return el;
  };
  const root = new El("div");
  for (const c of parseDocument(html).children) {
    const child = convert(c);
    if (child !== null) root.append(child);
  }
  return root;
}
