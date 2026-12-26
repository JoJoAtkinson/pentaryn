/**
 * The page under Foundry: a DOM that holds elements, attributes, listeners and events, and shows nothing. Runs inside
 * a client's realm. Real in here: event dispatch (capture, target, bubble, preventDefault, stopPropagation) and the
 * element tree, because core's and the module's click handling lives on them. Everything else answers emptily: no
 * layout, no styles, no HTML parsing (innerHTML makes its first element, empty), no images, no media.
 */

/* ── events ────────────────────────────────────────────────────────────── */

export class Event {
  static NONE = 0; static CAPTURING_PHASE = 1; static AT_TARGET = 2; static BUBBLING_PHASE = 3;
  constructor(type, init = {}) {
    this.type = String(type);
    this.bubbles = !!init.bubbles; this.cancelable = !!init.cancelable; this.composed = !!init.composed;
    this.target = null; this.currentTarget = null; this.eventPhase = 0; this.defaultPrevented = false;
    this.timeStamp = performance.now(); this.isTrusted = true;
    this._stop = this._stopNow = false; this._path = [];
  }
  get srcElement() { return this.target; }
  get cancelBubble() { return this._stop; }
  set cancelBubble(v) { if (v) this._stop = true; }
  preventDefault() { if (this.cancelable) this.defaultPrevented = true; }
  stopPropagation() { this._stop = true; }
  stopImmediatePropagation() { this._stop = this._stopNow = true; }
  composedPath() { return [...this._path]; }
  initEvent(type, bubbles, cancelable) { Object.assign(this, { type, bubbles, cancelable }); }
}
const kind = (Base, defaults) => class extends Base {
  constructor(type, init = {}) { super(type, init); for (const k in defaults) this[k] = init[k] ?? defaults[k]; }
};
class CustomEvent extends kind(Event, { detail: null }) {}
class UIEvent extends kind(Event, { view: null, detail: 0 }) {}
class MouseEvent extends kind(UIEvent, { clientX: 0, clientY: 0, screenX: 0, screenY: 0, movementX: 0, movementY: 0, button: 0, buttons: 0,
  altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, relatedTarget: null }) {
  get x() { return this.clientX; } get y() { return this.clientY; }
  get pageX() { return this.clientX; } get pageY() { return this.clientY; }
  get offsetX() { return this.clientX; } get offsetY() { return this.clientY; }
  getModifierState(k) { return !!{ Shift: this.shiftKey, Control: this.ctrlKey, Alt: this.altKey, Meta: this.metaKey }[k]; }
}
class PointerEvent extends kind(MouseEvent, { pointerId: 1, pointerType: "mouse", isPrimary: true, pressure: 0, width: 1, height: 1,
  tangentialPressure: 0, tiltX: 0, tiltY: 0, twist: 0 }) {
  getCoalescedEvents() { return []; }
}
class DragEvent extends kind(MouseEvent, { dataTransfer: null }) {}
class WheelEvent extends kind(MouseEvent, { deltaX: 0, deltaY: 0, deltaZ: 0, deltaMode: 0 }) {}
class KeyboardEvent extends kind(UIEvent, { key: "", code: "", location: 0, repeat: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, isComposing: false }) {}
const plain = ["FocusEvent", "InputEvent", "SubmitEvent", "TouchEvent", "ClipboardEvent", "ToggleEvent", "MessageEvent", "ErrorEvent", "TransitionEvent",
  "AnimationEvent", "PopStateEvent", "StorageEvent", "BeforeUnloadEvent", "FormDataEvent", "HashChangeEvent", "ProgressEvent", "CloseEvent"];

export class EventTarget {
  #on = new Map();
  addEventListener(type, fn, opts = false) {
    if (!fn) return;
    const o = typeof opts === "object" && opts ? opts : { capture: !!opts };
    const list = this.#on.get(type) ?? this.#on.set(type, []).get(type);
    if (list.some(l => l.fn === fn && l.capture === !!o.capture)) return;
    const l = { fn, capture: !!o.capture, once: !!o.once };
    list.push(l);
    o.signal?.addEventListener?.("abort", () => this.removeEventListener(type, fn, l.capture), { once: true });
  }
  removeEventListener(type, fn, opts = false) {
    const capture = typeof opts === "object" && opts ? !!opts.capture : !!opts;
    const list = this.#on.get(type);
    if (list) this.#on.set(type, list.filter(l => !(l.fn === fn && l.capture === capture)));
  }
  dispatchEvent(event) {
    const path = [];
    for (let n = this; n; n = n.parentNode ?? (n.isDocument ? globalThis : null)) path.push(n);
    event.target = this;
    event._path = path;
    for (let i = path.length - 1; i > 0 && !event._stop; i--) this.#call(path[i], event, true, 1);
    if (!event._stop) { this.#call(this, event, true, 2); if (!event._stopNow) this.#call(this, event, false, 2); }
    if (event.bubbles) for (let i = 1; i < path.length && !event._stop; i++) this.#call(path[i], event, false, 3);
    event.currentTarget = null; event.eventPhase = 0;
    return !event.defaultPrevented;
  }
  #call(node, event, capture, phase) {
    const src = node === globalThis ? windowTarget : node;
    event.currentTarget = node; event.eventPhase = phase;
    for (const l of [...(#on in src ? src.#on.get(event.type) ?? [] : [])]) {
      if (l.capture !== capture) continue;
      if (l.once) src.removeEventListener(event.type, l.fn, l.capture);
      try { typeof l.fn === "function" ? l.fn.call(node, event) : l.fn.handleEvent(event); } catch (err) { reportError(err); }
      if (event._stopNow) return;
    }
    if (!capture && typeof node[`on${event.type}`] === "function") node[`on${event.type}`](event);
  }
}
const windowTarget = new EventTarget();

/* ── nodes ─────────────────────────────────────────────────────────────── */

const style = () => new Proxy({ setProperty(k, v) { this[k] = v; }, getPropertyValue(k) { return this[k] ?? ""; }, removeProperty(k) { delete this[k]; } },
  { get: (t, k) => (k in t ? t[k] : typeof k === "string" ? "" : undefined) });

class ClassList {
  constructor(el) { this.el = el; }
  get list() { return (this.el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean); }
  set list(v) { this.el.setAttribute("class", [...new Set(v)].join(" ")); }
  add(...c) { this.list = [...this.list, ...c]; }
  remove(...c) { this.list = this.list.filter(x => !c.includes(x)); }
  contains(c) { return this.list.includes(c); }
  toggle(c, on = !this.contains(c)) { on ? this.add(c) : this.remove(c); return on; }
  replace(a, b) { this.remove(a); this.add(b); }
  get length() { return this.list.length; }
  get value() { return this.list.join(" "); }
  [Symbol.iterator]() { return this.list[Symbol.iterator](); }
}

const camel = s => s.replace(/-(\w)/g, (_, c) => c.toUpperCase());
const kebab = s => s.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);
const RECT = { x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };

export class Node extends EventTarget {
  static ELEMENT_NODE = 1; static TEXT_NODE = 3; static DOCUMENT_NODE = 9; static DOCUMENT_FRAGMENT_NODE = 11;
  childNodes = []; parentNode = null; nodeType = 1;
  get parentElement() { return this.parentNode instanceof Element ? this.parentNode : null; }
  get ownerDocument() { return document; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return !!n.isDocument; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes.at(-1) ?? null; }
  get children() { return this.childNodes.filter(n => n instanceof Element); }
  get childElementCount() { return this.children.length; }
  get firstElementChild() { return this.children[0] ?? null; }
  get lastElementChild() { return this.children.at(-1) ?? null; }
  get nextSibling() { const l = this.parentNode?.childNodes; return l?.[l.indexOf(this) + 1] ?? null; }
  get nextElementSibling() { const l = this.parentNode?.children; return l?.[l.indexOf(this) + 1] ?? null; }
  get previousElementSibling() { const l = this.parentNode?.children; return l?.[l.indexOf(this) - 1] ?? null; }
  get textContent() { return this.childNodes.map(n => n.textContent).join(""); }
  set textContent(v) { this.replaceChildren(...(v ? [String(v)] : [])); }
  getRootNode() { let n = this; while (n.parentNode) n = n.parentNode; return n; }
  contains(n) { for (; n; n = n.parentNode) if (n === this) return true; return false; }
  hasChildNodes() { return !!this.childNodes.length; }
  #put(nodes, at) {
    const flat = nodes.flatMap(n => (n instanceof DocumentFragment ? [...n.childNodes] : [n instanceof Node ? n : new Text(n)]));
    for (const n of flat) { n.remove?.(); n.parentNode = this; }
    this.childNodes.splice(at, 0, ...flat);
  }
  append(...n) { this.#put(n, this.childNodes.length); }
  prepend(...n) { this.#put(n, 0); }
  appendChild(n) { this.append(n); return n; }
  insertBefore(n, ref) { this.#put([n], ref ? this.childNodes.indexOf(ref) : this.childNodes.length); return n; }
  removeChild(n) { this.childNodes = this.childNodes.filter(c => c !== n); n.parentNode = null; return n; }
  replaceChild(n, old) { this.insertBefore(n, old); return this.removeChild(old); }
  replaceChildren(...n) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this.append(...n); }
  remove() { this.parentNode?.removeChild(this); }
  replaceWith(...n) { const p = this.parentNode; if (!p) return; for (const x of n) p.insertBefore(x, this); this.remove(); }
  after(...n) { const p = this.parentNode, at = this.nextSibling; for (const x of n) p?.insertBefore(x, at); }
  before(...n) { for (const x of n) this.parentNode?.insertBefore(x, this); }
  querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
  querySelectorAll(s) { const out = []; const walk = n => { for (const c of n.children) { if (c.matches(s)) out.push(c); walk(c); } }; walk(this); return out; }
  getElementsByClassName(c) { return this.querySelectorAll(`.${c}`); }
  getElementsByTagName(t) { return this.querySelectorAll(t); }
}
class Text extends Node {
  nodeType = 3;
  constructor(data = "") { super(); this.data = String(data); }
  get textContent() { return this.data; }
  set textContent(v) { this.data = String(v); }
}
class Comment extends Text { nodeType = 8; }
export class DocumentFragment extends Node { nodeType = 11; }

export class Element extends Node {
  #attrs = new Map();
  constructor(tag) {
    super();
    this.localName = (tag ?? customElements._nameOf(new.target) ?? "div").toLowerCase();
    this.style = style();
    this.scrollTop = this.scrollLeft = this.scrollHeight = this.scrollWidth = 0;
    this.dataset = new Proxy(this, {
      get: (el, k) => (typeof k === "string" ? el.getAttribute(`data-${kebab(k)}`) ?? undefined : undefined),
      set: (el, k, v) => { el.setAttribute(`data-${kebab(k)}`, v); return true; },
      has: (el, k) => typeof k === "string" && el.hasAttribute(`data-${kebab(k)}`),
      deleteProperty: (el, k) => { el.removeAttribute(`data-${kebab(k)}`); return true; },
      ownKeys: el => [...el.#attrs.keys()].filter(k => k.startsWith("data-")).map(k => camel(k.slice(5))),
      getOwnPropertyDescriptor: (el, k) => ({ value: el.getAttribute(`data-${kebab(k)}`), enumerable: true, configurable: true }),
    });
  }
  get tagName() { return this.localName.toUpperCase(); }
  get nodeName() { return this.tagName; }
  get classList() { return new ClassList(this); }
  get className() { return this.getAttribute("class") ?? ""; }
  set className(v) { this.setAttribute("class", v); }
  get id() { return this.getAttribute("id") ?? ""; }
  set id(v) { this.setAttribute("id", v); }
  get attributes() { return [...this.#attrs].map(([name, value]) => ({ name, value })); }
  getAttribute(k) { return this.#attrs.get(k) ?? null; }
  setAttribute(k, v) { this.#attrs.set(k, String(v)); }
  hasAttribute(k) { return this.#attrs.has(k); }
  removeAttribute(k) { this.#attrs.delete(k); }
  toggleAttribute(k, on = !this.hasAttribute(k)) { on ? this.setAttribute(k, "") : this.removeAttribute(k); return on; }
  getAttributeNames() { return [...this.#attrs.keys()]; }
  get innerHTML() { return this._html ?? ""; }
  set innerHTML(v) { this._html = String(v); const tag = this._html.match(/<([a-z][\w-]*)/i)?.[1]; this.replaceChildren(...(tag ? [document.createElement(tag)] : [])); }
  get outerHTML() { return `<${this.localName}>${this.innerHTML}</${this.localName}>`; }
  get innerText() { return this.textContent; }
  set innerText(v) { this.textContent = v; }
  insertAdjacentElement(where, n) { ({ beforebegin: () => this.before(n), afterbegin: () => this.prepend(n), beforeend: () => this.append(n), afterend: () => this.after(n) })[where]?.(); return n; }
  insertAdjacentHTML() {}
  /** A list of compound selectors without combinators; the last compound of a longer one. */
  matches(sel) {
    return String(sel).split(",").some(s => {
      const parts = s.trim().split(/\s*[>+~\s]\s*(?![^[]*\])/).filter(Boolean);
      if (parts.length > 1) return false;
      return [...(parts[0] ?? "").matchAll(/([#.]?)([\w-]+)|\[([\w-]+)(?:[~|^$*]?=["']?([^"'\]]*)["']?)?\]|:[\w-]+(\([^)]*\))?|\*/g)].every(([all, mark, word, attr, val]) =>
        attr ? (val === undefined ? this.hasAttribute(attr) : this.getAttribute(attr) === val)
          : mark === "#" ? this.id === word : mark === "." ? this.classList.contains(word) : word ? this.localName === word.toLowerCase() : all === "*");
    });
  }
  closest(sel) { for (let n = this; n instanceof Element; n = n.parentNode) if (n.matches(sel)) return n; return null; }
  getBoundingClientRect() { return this._rect ? { ...RECT, ...this._rect } : { ...RECT }; }
  getClientRects() { return [this.getBoundingClientRect()]; }
  get clientWidth() { return this.getBoundingClientRect().width; }
  get clientHeight() { return this.getBoundingClientRect().height; }
  get offsetWidth() { return this.clientWidth; }
  get offsetHeight() { return this.clientHeight; }
  attachShadow() { const r = new ShadowRoot(); r.host = this; this.shadowRoot = r; return r; }
  attachInternals() { return { states: new Set(), setFormValue() {}, setValidity() {} }; }
  animate() { return { finished: Promise.resolve(), cancel() {}, onfinish: null, addEventListener() {} }; }
  getAnimations() { return []; }
  setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false; }
  scrollIntoView() {} scrollTo() {} scroll() {}
  cloneNode(deep) { const c = document.createElement(this.localName); for (const [k, v] of this.#attrs) c.setAttribute(k, v); if (deep) for (const n of this.childNodes) c.append(n.cloneNode?.(true) ?? n.textContent); return c; }
}
class ShadowRoot extends DocumentFragment { adoptedStyleSheets = []; }
export class HTMLElement extends Element {
  hidden = false; tabIndex = -1; title = ""; draggable = false;
  focus() { document.activeElement = this; } blur() { document.activeElement = document.body; }
  click() { this.dispatchEvent(new PointerEvent("click", { bubbles: true, cancelable: true })); }
  showPopover() {} hidePopover() {} togglePopover() {}
}
class SVGElement extends Element {}
const HTML = {};
for (const t of ["Div", "Span", "Input", "Select", "Option", "OptGroup", "Button", "Form", "TextArea", "Anchor", "Image", "Label", "Template", "Style", "Script", "Link", "Media",
  "Canvas", "Iframe", "IFrame", "Heading", "Paragraph", "UList", "OList", "LI", "Table", "TableRow", "TableCell", "TableSection", "FieldSet", "Legend", "Dialog", "Details", "Progress", "Picture", "Source", "Body", "Html", "Head", "Slot", "Menu", "DataList", "Output", "Meta", "Unknown", "HR", "BR", "Pre", "Embed", "Object"]) {
  HTML[`HTML${t}Element`] = ({ [`HTML${t}Element`]: class extends HTMLElement {} })[`HTML${t}Element`];
}
HTML.HTMLVideoElement = class HTMLVideoElement extends HTML.HTMLMediaElement {};
HTML.HTMLAudioElement = class HTMLAudioElement extends HTML.HTMLMediaElement {};
Object.assign(HTML.HTMLMediaElement.prototype, { play: async () => {}, pause() {}, load() {}, canPlayType: () => "" });
Object.assign(HTML.HTMLFormElement.prototype, { submit() {}, requestSubmit() {}, reset() {}, elements: [] });
Object.defineProperty(HTML.HTMLTemplateElement.prototype, "content", { get() { return this._content ??= new DocumentFragment(); } });
Object.defineProperty(HTML.HTMLImageElement.prototype, "src", { get() { return this._src ?? ""; },
  set(v) { this._src = v; this.naturalWidth = this.naturalHeight = this.width = this.height = 100; this.complete = true; setTimeout(() => this.dispatchEvent(new Event("load")), 0); } });
Object.assign(HTML.HTMLImageElement.prototype, { decode: async () => {} });
const TAGS = { a: "Anchor", img: "Image", ul: "UList", ol: "OList", li: "LI", textarea: "TextArea", iframe: "IFrame", p: "Paragraph", h1: "Heading", h2: "Heading", h3: "Heading", h4: "Heading",
  tr: "TableRow", td: "TableCell", th: "TableCell", tbody: "TableSection", fieldset: "FieldSet", optgroup: "OptGroup", datalist: "DataList", hr: "HR", br: "BR" };

/** The measuring 2D context PIXI.Text asks for; draws nothing. */
class Context2D {
  constructor(canvas) { this.canvas = canvas; this.font = "10px sans"; }
  measureText(s) { const n = String(s).length * 6; return { width: n, actualBoundingBoxLeft: 0, actualBoundingBoxRight: n, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, fontBoundingBoxAscent: 8, fontBoundingBoxDescent: 2 }; }
  getImageData(x, y, w = 1, h = 1) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }
  createImageData(w, h) { return this.getImageData(0, 0, w, h); }
  createLinearGradient() { return { addColorStop() {} }; }
  createRadialGradient() { return { addColorStop() {} }; }
  createPattern() { return {}; }
  isPointInPath() { return false; }
}
for (const m of ["save", "restore", "scale", "rotate", "translate", "transform", "setTransform", "resetTransform", "clearRect", "fillRect", "strokeRect", "fillText", "strokeText", "beginPath", "closePath",
  "moveTo", "lineTo", "arc", "arcTo", "rect", "ellipse", "quadraticCurveTo", "bezierCurveTo", "fill", "stroke", "clip", "drawImage", "putImageData", "setLineDash"]) Context2D.prototype[m] = () => {};
Object.assign(HTML.HTMLCanvasElement.prototype, {
  width: 300, height: 150,
  getContext(type, opts) {
    if (type === "2d") return this._2d ??= new Context2D(this);
    if (type === "webgl2" || type === "webgl") return this._gl ??= globalThis.__makeGL(this, opts);
    return null;
  },
  getBoundingClientRect() { return { ...RECT, width: this.width, height: this.height, right: this.width, bottom: this.height }; },
  toDataURL: () => "data:image/png;base64,", toBlob(cb) { cb(new Blob([])); },
});

/* ── the window ────────────────────────────────────────────────────────── */

class CustomElementRegistry {
  #by = new Map(); #names = new Map();
  define(name, cls) { this.#by.set(name, cls); this.#names.set(cls, name); }
  get(name) { return this.#by.get(name); }
  getName(cls) { return this.#names.get(cls) ?? null; }
  _nameOf(cls) { return this.#names.get(cls); }
  whenDefined(name) { return Promise.resolve(this.#by.get(name)); }
  upgrade() {}
}
class Storage {
  #m = new Map();
  get length() { return this.#m.size; }
  key(i) { return [...this.#m.keys()][i] ?? null; }
  getItem(k) { return this.#m.get(String(k)) ?? null; }
  setItem(k, v) { this.#m.set(String(k), String(v)); }
  removeItem(k) { this.#m.delete(String(k)); }
  clear() { this.#m.clear(); }
}
class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
class Document extends Node {
  nodeType = 9; isDocument = true; readyState = "complete"; visibilityState = "visible"; hidden = false; cookie = ""; title = "";
  fonts = { ready: Promise.resolve(), load: async () => [], add() {}, check: () => true, [Symbol.iterator]: () => [][Symbol.iterator](), addEventListener() {} };
  adoptedStyleSheets = []; styleSheets = [];
  createElement(tag) {
    const t = String(tag).toLowerCase(), Custom = customElements.get(t);
    if (Custom) return new Custom();
    const name = TAGS[t] ?? (t[0].toUpperCase() + t.slice(1));
    return new (HTML[`HTML${name}Element`] ?? HTML.HTMLUnknownElement)(t);
  }
  createElementNS(ns, tag) { return ns?.includes("svg") ? new SVGElement(tag) : this.createElement(tag); }
  createDocumentFragment() { return new DocumentFragment(); }
  createTextNode(s) { return new Text(s); }
  createComment(s) { return new Comment(s); }
  createEvent() { return new Event(""); }
  createRange() { return { setStart() {}, setEnd() {}, selectNodeContents() {}, createContextualFragment: () => new DocumentFragment(), getBoundingClientRect: () => ({ ...RECT }), getClientRects: () => [] }; }
  createTreeWalker() { return { nextNode: () => null }; }
  getElementById(id) { return this.querySelector(`#${id}`); }
  elementFromPoint() { return this._under ?? this.getElementById("board"); }
  elementsFromPoint() { return [this.elementFromPoint()]; }
  implementation = { createHTMLDocument: () => { const d = new Document(); d.documentElement = d.createElement("html"); d.head = d.createElement("head"); d.body = d.createElement("body"); d.append(d.documentElement); d.documentElement.append(d.head, d.body); return d; }, hasFeature: () => true };
  importNode(n) { return n; }
  adoptNode(n) { return n; }
  hasFocus() { return true; }
  getSelection() { return { toString: () => "" }; }
  execCommand() { return false; }
}

/** Put the page's globals on globalThis. `opts`: the window's size and the user agent. */
export function installDom({ width = 1600, height = 900 } = {}) {
  const def = props => { for (const [k, value] of Object.entries(props)) Object.defineProperty(globalThis, k, { value, writable: true, configurable: true }); };
  for (const p of plain) def({ [p]: ({ [p]: class extends UIEvent { constructor(t, i = {}) { super(t, i); for (const k in i) if (!(k in this)) this[k] = i[k]; } } })[p] });
  def({ Event, CustomEvent, UIEvent, MouseEvent, PointerEvent, DragEvent, WheelEvent, KeyboardEvent, EventTarget, Node, Text, Comment, Element, HTMLElement, SVGElement, SVGSVGElement: class extends SVGElement {},
    DocumentFragment, ShadowRoot, Document, HTMLDocument: Document, ...HTML, Image: class extends HTML.HTMLImageElement { constructor() { super("img"); } }, Audio: class extends HTML.HTMLAudioElement {},
    Option: HTML.HTMLOptionElement, NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 }, NodeList: Array, HTMLCollection: Array, FileList: Array, Range: class {}, Selection: class {}, Storage,
    MutationObserver: Observer, ResizeObserver: Observer, IntersectionObserver: Observer, PerformanceObserver: Observer,
    CSSStyleSheet: class { replaceSync() {} async replace() {} insertRule() {} }, CSSStyleDeclaration: class {}, CSS: { supports: () => false, escape: s => String(s) },
    DOMParser: class { parseFromString() { return new Document(); } }, XMLSerializer: class { serializeToString() { return ""; } }, DOMRect: class { constructor(x = 0, y = 0, width = 0, height = 0) { Object.assign(this, { x, y, width, height }); } },
    DOMPoint: class {}, DOMMatrix: class {}, FontFace: class { async load() { return this; } }, ImageData: class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } },
    ImageBitmap: class { constructor(w = 100, h = 100) { this.width = w; this.height = h; } close() {} }, OffscreenCanvas: class extends HTML.HTMLCanvasElement { constructor(w, h) { super("canvas"); this.width = w; this.height = h; } },
    WebGLRenderingContext: class {}, WebGL2RenderingContext: class {}, FileReader: class extends EventTarget {}, File: class {}, FormData: class { append() {} get() { return null; } entries() { return []; } },
    Worker: class extends EventTarget { postMessage() {} terminate() {} }, Notification: class { static permission = "denied"; },
    RTCPeerConnection: undefined });
  def({ customElements: new CustomElementRegistry(), localStorage: new Storage(), sessionStorage: new Storage() });
  const doc = new Document();
  def({ document: doc, innerWidth: width, innerHeight: height, outerWidth: width, outerHeight: height, devicePixelRatio: 1, screenX: 0, screenY: 0, scrollX: 0, scrollY: 0, parent: globalThis, top: globalThis, name: "", opener: null,
    screen: { width, height, availWidth: width, availHeight: height, orientation: { type: "landscape-primary", addEventListener() {} } },
    location: { href: "http://table.local/game", origin: "http://table.local", protocol: "http:", host: "table.local", hostname: "table.local", pathname: "/game", search: "", hash: "", reload() {}, assign() {}, replace() {} },
    history: { pushState() {}, replaceState() {}, state: null },
    navigator: { userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36", appVersion: "5.0 (X11)", vendor: "Google Inc.", platform: "Linux x86_64", language: "en-US", languages: ["en-US"],
      maxTouchPoints: 0, hardwareConcurrency: 4, onLine: true, getGamepads: () => [], clipboard: { writeText: async () => {}, readText: async () => "" }, userActivation: { hasBeenActive: true, isActive: true },
      permissions: { query: async () => ({ state: "granted", addEventListener() {} }) }, mediaDevices: { enumerateDevices: async () => [], addEventListener() {} } },
    getComputedStyle: () => style(), matchMedia: q => ({ media: q, matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} }),
    getSelection: () => ({ toString: () => "" }), scrollTo() {}, focus() {}, blur() {}, open: () => null, close() {}, alert() {}, confirm: () => true, print() {}, postMessage() {},
    addEventListener: windowTarget.addEventListener.bind(windowTarget), removeEventListener: windowTarget.removeEventListener.bind(windowTarget),
    dispatchEvent: e => windowTarget.dispatchEvent(e),
    createImageBitmap: async () => new ImageBitmap() });
  doc.documentElement = new HTML.HTMLHtmlElement("html");
  doc.head = new HTML.HTMLHeadElement("head");
  doc.body = new HTML.HTMLBodyElement("body");
  doc.documentElement._rect = doc.body._rect = { width, height, right: width, bottom: height };
  doc.append(doc.documentElement);
  doc.documentElement.append(doc.head, doc.body);
  doc.defaultView = globalThis; doc.activeElement = doc.body; doc.scrollingElement = doc.documentElement; doc.location = globalThis.location;
  for (const id of ["interface", "ui-left", "ui-left-column-1", "ui-left-column-2", "ui-middle", "ui-top", "ui-bottom", "ui-right", "ui-right-column-1", "loading", "hud", "board", "pause", "tooltip", "notifications", "sidebar", "scene-controls", "players", "scene-navigation", "hotbar", "camera-views"]) {
    const el = doc.createElement(id === "board" ? "template" : "div");
    el.id = id;
    doc.body.append(el);
  }
  return doc;
}
