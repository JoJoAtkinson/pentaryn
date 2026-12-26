#!/usr/bin/env node
/** Drags a Medium and a Large token on a big map in a real browser and measures how long our planning holds the page in one piece; with --first, the first drag after a page load and what the load costs: README.md. */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { seeded } from "../table/globals.mjs";
import { BUILDS } from "../table/key/builds.mjs";

const { values: o } = parseArgs({ options: { limit: { type: "string", default: "50" }, late: { type: "string", default: "5" }, line: { type: "string" }, rounds: { type: "string", default: "3" }, module: { type: "string", default: fileURLToPath(new URL("../../..", import.meta.url)) }, scene: { type: "string" }, first: { type: "string" }, holds: { type: "string", default: "400" }, rest: { type: "string", default: "5000,0" }, against: { type: "string" }, user: { type: "string", default: "zzPlayer0000008A" }, url: { type: "string", default: "http://127.0.0.1:30000" }, browser: { type: "string" } } });
const skip = why => { console.log(`Skipped: ${why}`); process.exit(0); }, sleep = ms => new Promise(ok => setTimeout(ok, ms));
const ID = "pentaryn-movement", OURS = new RegExp(`/${ID}/way/(drag|plan|read|search|sheet|rest)\\.mjs`), LIMIT = +o.limit, LINE = +(o.line ?? 300), SIDE = 160, G = 50, root = resolve(o.module);

/** Rooms with doors, some of them shut, and twenty stairs along the walls. */
function mapOf() {
  const { grid } = BUILDS.rooms(seeded(3), SIDE, SIDE), { walls } = grid.table(G), rand = seeded(5), stairs = [];
  while (stairs.length < 20) { const { c } = walls[Math.floor(rand() * walls.length)]; stairs.push([c[0], c[1], (1 + Math.floor(rand() * 2)) * G, (1 + Math.floor(rand() * 2)) * G]); }
  return { side: SIDE * G, G, walls: walls.map(({ _id, ...w }) => w), stairs };
}

/** In the page: the map and its two tokens, in its memory alone. */
async function lay({ side, G, walls, stairs, copy, first }) {
  // From here on the server is only asked, never told: a write, or where this user is looking, would be its and everybody's.
  const send = game.socket.emit;
  game.socket.emit = function (event, ...args) { return event === "time" || event === "modifyDocument" && args[0]?.action === "get" ? send.call(this, event, ...args) : this; };
  // (A map of this world: its size, walls and regions, on one floor.)
  const from = copy && game.scenes.get(copy)?.toObject(), regions = from?.regions.map(r => ({ ...r, levels: [] }));
  if (from) [side, G, walls] = [Math.min(from.width, from.height), from.grid.size, from.walls.map(({ _id, levels, ...w }) => w)];
  const id = foundry.utils.randomID, level = "defaultLevel0000", owner = { default: 3 };
  for (const [name, wide] of [["Medium", 1], ["Large", 2]]) game.actors.set(name.padEnd(16, "0"), new Actor.implementation({ _id: name.padEnd(16, "0"), name, type: "character", ownership: owner, system: { traits: { size: wide > 1 ? "lg" : "med" } } }));
  const free = (n, from) => { for (let k = from; ; k++) { const x = (k % 100) * G + 20 * G, y = Math.floor(k / 100) * G + 60 * G; if (!walls.some(({ c }) => Math.max(c[0], c[2]) > x - G && Math.min(c[0], c[2]) < x + (n + 1) * G && Math.max(c[1], c[3]) > y - G && Math.min(c[1], c[3]) < y + (n + 1) * G)) return { x, y }; } };
  const scene = new Scene.implementation({ _id: id(), name: "ZZ smooth", width: side, height: side, padding: 0, grid: { type: 1, size: G, distance: 5, units: "ft" }, fog: { mode: 0 }, levels: [{ _id: level, name: "Floor", elevation: { bottom: 0, top: 20 } }], initialLevel: level, tokenVision: true, ownership: owner, walls: walls.map(w => ({ _id: id(), ...w })),
    regions: regions ?? stairs.map(([x, y, width, height], i) => ({ _id: id(), name: `stairs ${i}`, levels: [], shapes: [{ type: "rectangle", x, y, width, height }], behaviors: [{ _id: id(), type: "teleportToken", system: { destinations: [] } }] })),
    tokens: [["Medium", 1, 30], ["Large", 2, 2540]].map(([name, wide, from]) => ({ _id: name.padEnd(16, "0"), name, level, actorId: name.padEnd(16, "0"), actorLink: true, width: wide, height: wide, ...free(wide, from), sight: { enabled: true, range: 0 }, disposition: 1 })) });
  game.scenes.set(scene.id, scene);
  // (When the map stood there: before any module has heard of it, so that what one does then counts.)
  Hooks.once("canvasReady", () => { window.drawn = performance.now(); });
  Hooks.events.canvasReady.unshift(Hooks.events.canvasReady.pop());
  await scene.view();
  if (canvas.scene !== scene) throw new Error("the map was not drawn");
  // As if he had been in the west half.
  canvas.fog.isPointExplored = p => p.x < side / 2;
  // (Core's dragging asks no tool of a player's that a GM alone has.)
  ui.controls.controls.tokens.tools.unconstrainedMovement ??= { active: false };
  if (!first) return;
  const t = canvas.tokens.get("Medium".padEnd(16, "0"));
  t.control({ releaseOthers: true }); canvas.pan({ ...t.center, scale: 0.45 });
}

/** The longest unbroken piece of our work in a profile, from so many ms after its begin: { ms, on: the functions it spent most of it in }. */
function longest({ nodes, samples, timeDeltas }, from = 0) {
  const by = new Map(nodes.map(n => [n.id, n])), up = new Map(nodes.flatMap(n => (n.children ?? []).map(c => [c, n.id]))), known = new Map();
  const ours = id => { if (!id) return false; if (!known.has(id)) known.set(id, OURS.test(by.get(id).callFrame.url) || ours(up.get(id))); return known.get(id); };
  let best = { ms: 0 }, run = null, at = 0;
  // (The collector's own turn within a piece is part of it: it has no stack.)
  samples.forEach((s, i) => {
    if ((at += timeDeltas[i] / 1000) < from) return;
    const ms = timeDeltas[i + 1] / 1000 || 0, { functionName, url, lineNumber } = by.get(s).callFrame;
    if (!ours(s) && !(run && functionName === "(garbage collector)")) { run = null; return; }
    run ??= { ms: 0, on: new Map() };
    const name = `${functionName || "?"} ${url.split("/").at(-1)}:${lineNumber + 1}`;
    run.ms += ms; run.on.set(name, (run.on.get(name) ?? 0) + ms);
    if (run.ms > best.ms) best = run;
  });
  return { ms: best.ms, on: [...(best.on ?? [])].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([name, ms]) => `${name} ${ms.toFixed(1)}`).join(", ") };
}

async function main() {
  const repo = fileURLToPath(new URL("../../../../../..", import.meta.url)), from = [repo, "/home/joe/code/pentaryn/"].map(r => join(r, "automation/headless-gm/package.json")).find(f => existsSync(join(f, "../node_modules/puppeteer-core")));
  if (!from) skip("no puppeteer-core (automation/headless-gm: npm ci).");
  if (!(await fetch(`${o.url}/join`).catch(() => null))?.ok) skip(`no world is open at ${o.url}.`);
  let browser, address = o.browser ?? process.env.CDP_URL;
  try { address ??= `http://${execSync("ip route").toString().match(/default via (\S+)/)[1]}:9334`; browser = await createRequire(from)("puppeteer-core").connect({ browserURL: address, protocolTimeout: 180_000, defaultViewport: null }); } catch { skip(`no Chrome at ${address} (automation/browser-test/wingpu-start.sh).`); }
  for (const end of ["SIGINT", "SIGTERM"]) process.once(end, () => void Promise.all([...open].map(own => own.close())).finally(() => process.exit(1)));
  try { await (o.first ? first : smooth)(browser); } finally { browser.disconnect(); }
}

const open = new Set(), close = async own => { open.delete(own); await own.close(); };
/** A new page with the module of this folder in it, joined and ready: { own (its context, to be closed), page, ready: ms from the call of the page until the game was }. */
async function joined(browser, root, watched) {
  const own = await browser.createBrowserContext(), page = await own.newPage();
  open.add(own);
  const none = async why => { await close(own); skip(why); };
  try {
    await page.setViewport({ width: 1600, height: 1000 });
    if (watched) await page.evaluateOnNewDocument(watch);
    const TYPES = { mjs: "text/javascript", json: "application/json", css: "text/css", svg: "image/svg+xml" }, net = await page.createCDPSession();
    // (Nothing but the module's own files goes by way of here: every other request would be slower for it, and the load with it.)
    net.on("Fetch.requestPaused", ({ requestId, request }) => {
      const { pathname } = new URL(request.url), file = resolve(root, decodeURIComponent(pathname.slice(ID.length + 10)));
      const answer = !file.startsWith(root + sep) || !existsSync(file) ? net.send("Fetch.continueRequest", { requestId }) : net.send("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: TYPES[file.split(".").pop()] ?? "application/octet-stream" }, { name: "Cache-Control", value: "no-store" }], body: readFileSync(file).toString("base64") });
      answer.catch(() => {});
    });
    await net.send("Fetch.enable", { patterns: [{ urlPattern: `*/modules/${ID}/*` }] });
    await page.goto(`${o.url}/join`, { waitUntil: "domcontentloaded" });
    const inside = await page.evaluate(async userId => { localStorage.setItem("core.noCanvas", "false"); return (await fetch("/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "join", userId, password: "" }) })).ok; }, o.user);
    if (!inside) await none(`${o.user} cannot join.`);
    await page.goto(`${o.url}/game`, { waitUntil: "domcontentloaded" });
    const ready = await (await page.waitForFunction("globalThis.game?.ready === true && performance.now()", { timeout: 120_000, polling: 20 })).jsonValue();
    if (!await page.evaluate(m => !!game.modules.get(m)?.active, ID)) await none(`${ID} is not on in this world.`);
    return { own, page, ready };
  } catch (err) { await close(own); throw err; }
}
/** (On this page alone: whether the module takes him to know the whole map. The server still knows a player.) */
const role = (page, as) => page.evaluate(gm => { delete game.user.isGM; if (gm) Object.defineProperty(game.user, "isGM", { value: true, configurable: true }); }, as === "GM");
const profiler = async page => { const cdp = await page.createCDPSession(); await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 250 }); return cdp; };

/** Every drag again and again on one page: is it smooth? */
async function smooth(browser) {
  const { own, page } = await joined(browser, root);
  let bad = 0;
  try {
    await sleep(2000);
    await page.evaluate(lay, { ...mapOf(), copy: o.scene });
    await sleep(3000);
    const cdp = await profiler(page);
    let again = true;
    for (const as of ["player", "GM"]) for (const name of ["Medium", "Large"]) {
      await role(page, as);
      const rounds = [];
      for (let n = 0; n < +o.rounds; n++) {
        const path = await page.evaluate(async id => {
          const t = canvas.tokens.get(id), { x, y } = t.center;
          t.control({ releaseOthers: true }); canvas.pan({ x, y, scale: 0.45 }); await new Promise(ok => setTimeout(ok, 600));
          return [[0, 0], [300, 0], [900, -500], [-900, -500], [-900, 500], [700, 600]].map(([a, b]) => { const p = canvas.clientCoordinatesFromCanvas({ x: x + a, y: y + b }); return [p.x, p.y]; });
        }, name.padEnd(16, "0"));
        let [x, y] = path[0], moves = 0;
        // (Onto him in small steps, as a hand comes, until Foundry has noticed: a press before that drags nothing.)
        for (let k = 0; k < 20 && !await page.evaluate(id => canvas.tokens.hover?.id === id, name.padEnd(16, "0")); k++) { await page.mouse.move(x + 4 - (k % 5), y); await sleep(100); }
        // (A hand rests on what it is about to drag for some time before it presses: 0.4 s is quick.)
        await page.mouse.move(x, y); await sleep(400); await page.mouse.down();
        await page.evaluate(() => { let was = performance.now(), on = true; window.late = 0; window.frames = 0; let held = null, line = null; const f = now => { if (!on) return; frames++; const t = canvas.tokens._draggedToken; if (t) held ??= now; if (t && line === null && t._plannedMovement[game.user.id]?.foundPath.length > 1) line = now - held; if (now - was > 40) late++; was = now; requestAnimationFrame(f); }; requestAnimationFrame(f); window.enough = () => { on = false; return { late, frames, line, dragged: !!canvas.tokens._draggedToken }; }; });
        await cdp.send("Profiler.start");
        for (const [a, b] of path.slice(1)) { const [p, q] = [x, y], steps = Math.ceil(Math.hypot(a - p, b - q) / 9); for (let i = 1; i <= steps; i++) { x = p + ((a - p) * i) / steps; y = q + ((b - q) * i) / steps; page.mouse.move(x, y).catch(() => {}); moves++; await sleep(16); } }
        await sleep(1000);
        const { profile } = await cdp.send("Profiler.stop"), got = await page.evaluate(async () => { const out = enough(); canvas.tokens._draggedToken?._triggerDragLeftCancel(); return out; });
        await page.mouse.up(); await page.waitForFunction("!canvas.tokens._draggedToken", { timeout: 60_000 }); await sleep(500);
        const piece = longest(profile);
        // (Of the page's very first press this browser may keep the moves to itself, whatever module is on: that round is played again, once.)
        if (!got.dragged && again) { again = false; n--; continue; }
        if (!got.dragged || !piece.ms) throw new Error(`${as}, ${name}: the token was not dragged, or not by this module (Drag pathfinding on?)`);
        rounds.push({ ...piece, ...got, moves });
      }
      const best = rounds.reduce((a, b) => (b.ms < a.ms ? b : a)), late = Math.min(...rounds.map(r => (100 * r.late) / r.frames)), line = rounds.map(r => r.line ?? Infinity).sort((a, b) => a - b)[(rounds.length - 1) >> 1];
      const wrong = [best.ms > LIMIT && `a piece of ${best.ms.toFixed(0)} ms (at most ${LIMIT})`, late > +o.late && `${late.toFixed(0)} % of the frames late (at most ${o.late})`, line > LINE && `the first line after ${line} ms (at most ${LINE})`].filter(Boolean), ok = !wrong.length;
      if (!ok) bad++;
      console.log(`${ok ? "ok  " : "SLOW"} ${as.padEnd(6)} ${name.padEnd(6)} longest piece ${best.ms.toFixed(1)} ms (rounds: ${rounds.map(r => r.ms.toFixed(1)).join(", ")}); ${best.late} of ${best.frames} frames late, ${best.moves} moves of the pointer; first line after ${rounds.map(r => r.line === null ? "never" : Math.round(r.line)).join(", ")} ms${ok ? "" : `\n       ${wrong.join("; ")}; in: ${best.on}`}`);
    }
  } finally { await close(own); }
  console.log(bad ? `${bad} of 4 would be noticed.` : "All 4 are smooth.");
  if (bad) process.exitCode = 1;
}

/** In a new page, before anything of Foundry's: the stretches it is held for (Chrome's long tasks: 50 ms and more), and, once the map is drawn, its late frames. */
function watch() {
  window.held = [];
  new PerformanceObserver(l => { for (const { startTime, duration } of l.getEntries()) held.push([startTime, duration]); }).observe({ type: "longtask", buffered: true });
  addEventListener("pointerdown", e => { window.pressed ??= e.timeStamp; }, true);
  // (Until our map is there the page hears of no pointer: a token of the scene this user comes in on, under it by chance, would have our code run before it is measured.)
  for (const type of ["pointermove", "pointerover", "pointerenter", "mousemove", "mouseover"]) addEventListener(type, e => { if (!window.drawn) e.stopImmediatePropagation(); }, true);
  let was = 0; window.frames = window.late = 0; window.line = null;
  const f = now => {
    if (window.drawn && was > drawn) { frames++; if (now - was > 40) late++; }
    was = now;
    const t = window.canvas?.tokens?._draggedToken, over = window.canvas?.tokens?.hover;
    if (over && window.drawn && over.controlled) window.came ??= now; else if (over) window.stray = true;
    if (t && line === null) { window.begun ??= now; if (t._plannedMovement[game.user.id]?.foundPath.length > 1) line = now; }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}

/** The page left alone until so many ms after the map was drawn, and what it did meanwhile: { longest, held (ms: the longest long task and all together), late (% of the frames) }. */
async function left(page, ms) {
  await page.waitForFunction(ms => performance.now() > drawn + ms, { timeout: 60_000 }, ms);
  return page.evaluate(ms => {
    const parts = held.map(([at, d]) => Math.min(at + d, drawn + ms) - Math.max(at, drawn)).filter(d => d > 0);
    return { longest: Math.max(0, ...parts), held: parts.reduce((a, b) => a + b, 0), late: (100 * late) / (frames || 1) };
  }, ms);
}

/** One load, left alone and never dragged on: { ours (ms: the longest piece of our planning), heap (MB in use at the end, rubbish collected) }. (Loads of their own: the profile and the collecting would change a drag after them.) */
async function cost(browser, folder, as, ms) {
  const { own, page } = await joined(browser, folder, true);
  try {
    await role(page, as);
    const cdp = await profiler(page);
    await cdp.send("Profiler.start");
    const begun = await page.evaluate("performance.now()");
    await page.evaluate(lay, { ...mapOf(), copy: o.scene, first: true });
    await left(page, ms);
    const from = await page.evaluate("drawn"), { profile } = await cdp.send("Profiler.stop");
    await cdp.send("HeapProfiler.collectGarbage");
    return { ours: longest(profile, from - begun).ms, heap: (await cdp.send("Runtime.getHeapUsage")).usedSize / 2 ** 20 };
  } finally { await close(own); }
}

/** One load and its first drag, so many ms after the pointer came to the token: { rest (what it really was), line (ms from the begin of the drag), press (ms from the press), ready, and what left() says }, or null where it does not count: our code had met a token before, or the browser kept the press to itself. */
async function firstDrag(browser, folder, as, hold, rest) {
  const { own, page, ready } = await joined(browser, folder, true);
  try {
    await role(page, as);
    await page.evaluate(lay, { ...mapOf(), copy: o.scene, first: true });
    const alone = await left(page, rest);
    let [x, y] = await page.evaluate(() => { const p = canvas.clientCoordinatesFromCanvas(canvas.tokens.controlled[0].center); return [p.x, p.y]; });
    for (let k = 0; k < 200 && !await page.evaluate("!!canvas.tokens.hover"); k++) { await page.mouse.move(x + 4 - (k % 5), y); await sleep(16); }
    if (hold) await sleep(hold);
    await page.mouse.down();
    let seen = false;
    const wait = page.waitForFunction("line !== null", { timeout: 15_000, polling: 50 }).catch(() => {}).then(() => { seen = true; });
    for (const [a, b] of [[135, 0], [405, -225], [-405, -225], [-405, 225], [315, 270]]) { const [p, q] = [x, y], [to, down] = [800 + a, 500 + b], steps = Math.ceil(Math.hypot(to - p, down - q) / 9); for (let i = 1; i <= steps && !seen; i++) { x = p + ((to - p) * i) / steps; y = q + ((down - q) * i) / steps; page.mouse.move(x, y).catch(() => {}); await sleep(16); } }
    if (await page.evaluate("window.begun === undefined || !!window.stray")) return null;
    await wait;
    const got = await page.evaluate(() => { const at = line ?? Infinity; return { rest: pressed - came, line: at - begun, press: at - pressed }; });
    // (Infinity does not come through as JSON.)
    return { ready, ...alone, rest: got.rest, line: got.line ?? Infinity, press: got.press ?? Infinity };
  } finally { await close(own); }
}

/** The first drag after a page load, and what the load costs; of two builds load by load in turn, so that a machine growing slower hits both. */
async function first(browser) {
  const folders = [["", root], ...(o.against ? [["against", resolve(o.against)]] : [])], holds = o.holds.split(",").map(Number), rests = o.rest.split(",").map(Number), longestRest = Math.max(...rests), drags = rests.flatMap(rest => holds.map(hold => ({ rest, hold }))), kinds = [...drags, ...(longestRest ? ["load"] : [])], all = new Map(), lost = [0, 0];
  for (const [, folder] of folders) if (!existsSync(join(folder, "module.json"))) throw new Error(`no module in ${folder}`);
  const of = (...key) => { const k = key.join(); return all.get(k) ?? all.set(k, []).get(k); }, name = kind => (typeof kind === "string" ? kind : `${kind.rest}/${kind.hold}`);
  for (let n = 0; n < +o.first; n++) for (const as of ["player", "GM"]) for (const kind of kinds) if (kind !== "load" || n < 2) for (let i = 0; i < folders.length; i++) {
    // (Which build comes first changes too.)
    const which = (i + n) % folders.length, folder = folders[which][1];
    let got = null;
    for (let k = 0; k < 4 && !got; k++) { got = kind === "load" ? await cost(browser, folder, as, longestRest) : await firstDrag(browser, folder, as, kind.hold, kind.rest); if (!got) lost[which]++; }
    if (!got) throw new Error(`${as}: the token was not dragged in 4 loads (is Drag pathfinding on?)`);
    of(which, as, name(kind)).push(got);
    if (kind.rest === longestRest) of(which, as, "rested").push(got);
  }
  const sorted = (rows, what) => rows.map(r => r[what]).sort((a, b) => a - b), median = list => (list[(list.length - 1) >> 1] + list[list.length >> 1]) / 2, num = (v, digits = 0) => (v === Infinity ? "never" : v.toFixed(digits));
  const show = (as, kind, what, unit, digits) => folders.map((_, i) => { const list = sorted(of(i, as, name(kind)), what); return `median ${num(median(list), digits)}, worst ${num(list.at(-1), digits)} ${unit}`; }).join("  | against: ") + (folders.length > 1 ? `  | ${(d => (d > 0 ? "+" : "") + num(d, digits))(median(sorted(of(0, as, name(kind)), what)) - median(sorted(of(1, as, name(kind)), what)))}` : "");
  let bad = 0;
  console.log(`${o.first} loads of each kind, ${o.scene ? `map ${o.scene}` : "the drawn map"}.${folders.length > 1 ? "\nThis build | the one against | the difference of the medians (below 0: this one is less)." : ""}`);
  for (const as of ["player", "GM"]) {
    for (const drag of drags) {
      const rows = of(0, as, name(drag)), slow = o.line && median(sorted(rows, "line")) > LINE;
      if (slow) bad++;
      console.log(`${slow ? "SLOW" : "    "} ${as.padEnd(6)} ${String(drag.rest).padStart(4)} ms left alone, then ${String(drag.hold).padStart(3)} ms on the token (really ${num(median(sorted(rows, "rest")))}): first line ${show(as, drag, "line", "ms")}\n${" ".repeat(12)}from the press: ${show(as, drag, "press", "ms")}\n${" ".repeat(12)}every load: ${folders.map((_, i) => of(i, as, name(drag)).map(r => num(r.line)).join(", ")).join("  | ")}`);
    }
    if (longestRest) for (const [what, text, unit, digits] of [["longest", "longest stretch the page is held", "ms"], ["held", "held in all (long tasks)", "ms"], ["late", "frames late", "%", 1], ["ours", "longest piece of our planning", "ms", 1], ["heap", "heap in use afterwards", "MB", 1], ["ready", "from calling the page to game.ready", "ms"]]) console.log(`     ${as.padEnd(6)} ${longestRest} ms left alone: ${text.padEnd(36)} ${show(as, what === "ours" || what === "heap" ? "load" : "rested", what, unit, digits)}`);
  }
  if (lost.some(Boolean)) console.log(`(Loads that did not count and were played again: ${folders.map((_, i) => lost[i]).join(" | ")}.)`);
  if (o.line) console.log(bad ? `${bad} first lines over ${LINE} ms.` : `Every first line within ${LINE} ms.`);
  if (bad) process.exitCode = 1;
}
await main();
