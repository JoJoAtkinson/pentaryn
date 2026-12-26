/**
 * The wire between the clients and the server: socket.io's behaviour as Foundry uses it, in memory. Kept as the real
 * thing has it: a connection is a WebSocket, so what one side sends arrives in the order it was sent; an emit may carry
 * an acknowledgement; everything crosses as JSON (undefined goes, operators serialise); while a client is offline its
 * own emits wait and are sent at the reconnect, and what the server sent meanwhile is lost to it. A page that closes has
 * its last words delivered.
 *
 * Settable for the table: `latency` and `jitter` (ms, one way); `lines`: { name: { latency, jitter } } for one person's
 * line, both ways; `timeOff`: { name: ms }, how wrong that page's first asking for the server's time comes out; and `delay(event, args, way)` to hold one kind
 * of message back (everything behind it on that link waits too, as on a WebSocket).
 */
export class Net {
  latency = 20;
  jitter = 0;
  /** (event, args, { from, to }) => extra ms, or 0. */
  delay = null;
  /** name -> { latency, jitter }: that one's line, where it is not the table's. A reloaded page ("a#2") has its owner's. */
  lines = {};
  /**
   * name -> ms: how far off (ahead, or behind when negative) core's idea of the server's time is after a page's first
   * "time" question. Core halves the round trip (Cristian), so it is wrong by half of what one way takes longer than the
   * other: that is what happens here, to that one question (and to what waits behind it on the line). Whoever asks again
   * gets an honest answer; core itself averages over its last four, 30 s apart.
   */
  timeOff = {};
  /** Every message, when set: ({ at, from, to, event, args }). */
  tap = null;
  sent = 0;

  constructor(clock, random) { this.clock = clock; this.random = random; }

  /** The two ends of one client's connection. `client`, `server`: the realms the messages are delivered in. */
  connect(name, client, server) {
    const c = new Socket(this, `${name}`, client), s = new Socket(this, `server:${name}`, server);
    c.peer = s; s.peer = c;
    c.owner = s.owner = name.split("#")[0];
    return { client: c, server: s };
  }
}

class Socket {
  connected = true;
  #on = new Map();
  #any = [];
  #free = 0;
  #waiting = [];
  #ack = 0;
  #acks = new Map();
  /** What this end has sent travels on it; cut, it is lost. */
  wire = { cut: false };

  constructor(net, id, realm) {
    this.net = net; this.id = id; this.realm = realm;
    /** The socket.io Manager's reconnect events (Game.connect listens). */
    this.io = { on: (event, fn) => this.on(`io:${event}`, fn) };
  }

  on(event, fn) { (this.#on.get(event) ?? this.#on.set(event, []).get(event)).push({ fn }); return this; }
  once(event, fn) { (this.#on.get(event) ?? this.#on.set(event, []).get(event)).push({ fn, once: true }); return this; }
  off(event, fn) { this.#on.set(event, (this.#on.get(event) ?? []).filter(l => fn && l.fn !== fn)); return this; }
  hears(event) { return !!this.#on.get(event)?.length; }
  removeListener(event, fn) { return this.off(event, fn); }
  prependAny(fn) { this.#any.unshift(fn); return this; }
  onAny(fn) { this.#any.push(fn); return this; }
  offAny(fn) { this.#any = fn ? this.#any.filter(f => f !== fn) : []; return this; }

  /** Local delivery, also Foundry's own replay of the events it buffered before ready. */
  emitEvent([event, ...args]) {
    for (const fn of [...this.#any]) fn(event, ...args);
    for (const l of [...(this.#on.get(event) ?? [])]) {
      if (l.once) this.#on.set(event, this.#on.get(event).filter(x => x !== l));
      try { const r = l.fn(...args); if (typeof r?.catch === "function") r.catch(err => this.realm.onError(err)); } catch (err) { this.realm.onError(err); }
    }
  }

  /** socket.volatile: may be lost; here it is dropped only while the line is cut. */
  get volatile() { return { emit: (event, ...args) => { if (this.connected) this.#send(event, args, null); return this; } }; }
  emit(event, ...args) { this.#send(event, args, null); return this; }

  /** socket.timeout(ms).emit(event, ..., (err, answer)). */
  timeout(ms) { return { emit: (event, ...args) => { this.#send(event, args, ms); return this; } }; }

  #send(event, args, timeout) {
    let ack = null;
    if (typeof args.at(-1) === "function") {
      const fn = args.pop();
      ack = ++this.#ack;
      const timer = timeout === null ? null : this.net.clock.at(timeout, () => { if (this.#acks.delete(ack)) fn(new Error("operation has timed out")); }, this.realm);
      this.#acks.set(ack, (...answer) => { timer?.cancel(); timeout === null ? fn(...answer) : fn(null, ...answer); });
    }
    this.#post({ event, text: JSON.stringify(args), ack });
  }

  #post(msg) {
    if (!this.connected) { if (!this.id.startsWith("server:")) this.#waiting.push(msg); return; }
    const { net, peer } = this;
    net.sent++;
    const extra = net.delay && msg.event ? net.delay(msg.event, JSON.parse(msg.text), { from: this.id, to: peer.id }) || 0 : 0;
    const { latency = net.latency, jitter = net.jitter } = net.lines[this.owner] ?? {}, off = this.#timeOff(msg);
    const due = Math.max(this.#free, net.clock.of(this.realm) + latency + jitter * net.random() + extra + off);
    this.#free = due;
    const { wire } = this;
    net.clock.at(due - net.clock.now, () => { if (!wire.cut) peer.#receive(msg); }, peer.realm);
  }

  #asked = null;
  /** What the way of the first "time" question, or of its answer, takes longer (Net#timeOff). */
  #timeOff({ event, ack, answer }) {
    const { peer } = this, off = this.net.timeOff[this.owner];
    if (!off) return 0;
    if (event === "time" && ack && this.#asked === null) { this.#asked = ack; return off > 0 ? 2 * off : 0; }
    return answer && answer === peer.#asked && off < 0 ? -2 * off : 0;
  }

  /** While set, hears what the server sends instead of the page's own listeners (ready.mjs: a page past its greeting is greeted again). */
  instead = null;

  #receive({ event, text, ack, answer }) {
    const args = this.realm.import(JSON.parse(text)) ?? [];
    this.net.tap?.({ at: this.net.clock.now, from: this.peer.id, to: this.id, event: event ?? "(ack)", args });
    if (answer) { const fn = this.#acks.get(answer); this.#acks.delete(answer); try { fn?.(...args); } catch (err) { this.realm.onError(err); } return; }
    if (this.instead) { this.instead(event, ...args); return; }
    if (ack) args.push((...reply) => this.#post({ answer: ack, text: JSON.stringify(reply) }));
    this.emitEvent([event, ...args]);
  }

  /** Cut the line (both ends); what is under way in either direction is lost. */
  cut() {
    for (const s of [this, this.peer]) { if (!s.connected) continue; s.connected = false; s.wire.cut = true; s.emitEvent(["disconnect", "transport close"]); }
  }
  /** The page closes: what it has sent still arrives, and then the server hears that it is gone. */
  leave() {
    const { net, peer } = this;
    if (!this.connected) return;
    this.connected = false; peer.wire.cut = true;
    net.clock.at(Math.max(this.#free, net.clock.now + (net.lines[this.owner]?.latency ?? net.latency)) - net.clock.now, () => { peer.connected = false; peer.emitEvent(["disconnect", "transport close"]); }, peer.realm);
  }
  /** The line is back: the client's waiting emits go out. */
  mend() {
    for (const s of [this, this.peer]) { s.connected = true; s.wire = { cut: false }; }
    this.peer.emitEvent(["io:reconnect"]);
    this.emitEvent(["io:reconnect"]);
    const all = this.#waiting; this.#waiting = [];
    for (const m of all) this.#post(m);
  }
  disconnect() { this.cut(); return this; }
}
