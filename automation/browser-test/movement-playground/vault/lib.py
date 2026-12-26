"""Vault matrix rig (pentaryn-movement 0.12, plan context/plans/movement-party-2026-12.md §6.3).

Drives the BOSS GPU Chrome through the suite's GPU harness (:31991, suite/harness/gpu.mjs). Only ZZ documents on the
vault COPY (Lrc1fwnpCHcgsLr9) are written; the real vault fEa93ES1ZzmxGrCZ is never touched. Pages:
  gmr  ZZ GM8R (role 3: its id sorts after the bot's, so the bot "Claude" stays game.users.activeGM) - resets only
  pa/pb/pc/pd  ZZ Player8A/8B/8C/8D, each owning two ZZ heroes (1-2, 5-6, 3-4, 7-8)
Every run: reset (positions, doors, flags), MV.start on the watching pages, the action, wait until quiet, judge.
"""
import json, math, re, time, urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
REC = (HERE / "rec.js").read_text()
PORT = 31991
SCENE = "Lrc1fwnpCHcgsLr9"
REAL_VAULT = "fEa93ES1ZzmxGrCZ"
G = 150
USERS = {"gmr": "zzGameMaster008R", "gm4": "zzGameMaster008M", "pa": "zzPlayer0000008A", "pb": "zzPlayer0000008B",
         "pc": "zzPlayer0000008C", "pd": "zzPlayer0000008D"}
UNAME = {"pa": "ZZ Player8A", "pb": "ZZ Player8B", "pc": "ZZ Player8C", "pd": "ZZ Player8D"}
OWNS = {"pa": ["ZZ Hero 1", "ZZ Hero 2"], "pc": ["ZZ Hero 3", "ZZ Hero 4"], "pb": ["ZZ Hero 5", "ZZ Hero 6"], "pd": ["ZZ Hero 7", "ZZ Hero 8"]}
HEROES = [f"ZZ Hero {i}" for i in range(1, 9)]
MTS = [f"ZZ MT {i}" for i in range(1, 17)]
ORIG = json.loads((Path(__file__).resolve().parent / "fixtures" / "orig.json").read_text())
ORIG_POS = {n: (x, y) for _id, n, x, y in ORIG["tokens"]}
# the matrix home: Hero 4 off (33,20), a pocket no route leaves (the vault fixture: nothing reached from its centre)
HOME = {**ORIG_POS, "ZZ Hero 4": (3000, 5250)}
DOORS_REAL = dict(ORIG["doors"])
DOORS_OPEN = {k: 1 for k in DOORS_REAL}
PREFIX = {"8ncW": "8ncWspXdDrBjAnf8", "Byfe": "ByfeTKiP22qj1roP", "5Ill": "5IllErtiuB4YhSOt", "xFZu": "xFZuTZ6BpWICD9UC",
          "SCVO": "SCVOmkCsLv2YxF7o", "FmPr": "FmPrbnbvBq28KUrx", "gVKE": "gVKEGPXVEOlB0HlD"}


def sq(col, row):
    """top-left px of absolute square (row, col) given as (col, row) = (x, y) in squares."""
    return (int(col) * G, int(row) * G)


def post(ep, obj, timeout=300):
    req = urllib.request.Request(f"http://127.0.0.1:{PORT}/{ep}", data=json.dumps(obj).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read() or b"{}")


# Core drops a drag's pointermove that comes within one frame of the one before (MouseInteractionManager dragTime, no
# trailing call): a synthetic sweep's last step can be lost and the preview left a square short. A hand on a mouse keeps
# sending moves; so does this: two more, frames apart, inside the same square (+-20 px of its centre).
def SETTLE(tx, ty):
    # 250 ms apart: a throttled page's frame is long, and core drops a move inside one frame of the last
    return [{"wait": 250}, {"move": [tx + 20, ty + 20], "world": True, "steps": 1}, {"wait": 250}, {"move": [tx, ty], "world": True, "steps": 1}]


class Rig:
    def __init__(self):
        self.pages = {}

    def ev(self, key, code, timeout=300):
        r = post("eval", {"user": key, "code": code}, timeout)
        if "error" in r: raise RuntimeError(f"{key}: {r['error'][:600]}")
        v = r.get("value")
        if isinstance(v, str) and v[:1] in "{[":
            try: return json.loads(v)
            except Exception: return v
        return v

    def open(self, key, latency=None, cpu=None):
        r = post("open", {"user": key, "id": USERS[key]}, 200)
        if not r.get("ok"): raise RuntimeError(f"open {key}: {json.dumps(r)[:300]}")
        self.pages[key] = r["user"]
        self.ev(key, f"if (canvas.scene?.id !== '{SCENE}') {{ await game.scenes.get('{SCENE}').view(); await new Promise(r=>setTimeout(r,3000)); }} return canvas.scene?.id")
        # a user's first login opens User Configuration (pick a character) over the board, and other windows may be open:
        # close them all, so a real click lands on the canvas (live: ZZ Player8C's clicks never reached #board)
        # (framed windows only: the UI's own apps, sidebar, hotbar, players, have no frame and must stay)
        self.ev(key, "for (const a of [...(foundry.applications.instances?.values?.() ?? [])]) { if (!a.hasFrame || !a.rendered) continue; try { await a.close(); } catch (e) {} } for (const w of Object.values(ui.windows ?? {})) { try { if (w.options?.popOut !== false) await w.close(); } catch (e) {} } return 1")
        self.ev(key, REC)
        self.throttle(key, latency, cpu)
        return r

    def throttle(self, key, latency=None, cpu=None):
        post("cdp", {"user": key, "method": "Emulation.setCPUThrottlingRate", "params": {"rate": cpu or 1}})
        post("cdp", {"user": key, "method": "Network.enable", "params": {}})
        post("cdp", {"user": key, "method": "Network.emulateNetworkConditions",
                     "params": {"offline": False, "latency": latency or 0, "downloadThroughput": -1, "uploadThroughput": -1}})

    def close(self, key):
        try: post("close", {"user": key})
        except Exception: pass
        self.pages.pop(key, None)

    def mouse(self, key, steps): return post("mouse", {"user": key, "steps": steps})

    # ------------------------------------------------------------------ world state (gmr page)
    def reset(self, pos=None, doors=None, tokflags=None, userfollow=None, hidden=None, statuses=None, extra_js=""):
        """pos: {name: (x, y)} top-left px (default HOME); doors: {id: ds} (default the real states); tokflags: {name: 'always'|'never'|None}."""
        assert SCENE != REAL_VAULT
        pos = {**HOME, **(pos or {})}
        doors = {**DOORS_REAL, **(doors or {})}
        tf = {n: None for n in HEROES + MTS}; tf.update(tokflags or {})
        uf = {u: True for u in UNAME.values()}; uf.update(userfollow or {})
        hid = {n: False for n in HEROES + MTS}; hid.update(hidden or {})
        st = {n: [] for n in HEROES + MTS}; st.update(statuses or {})
        code = r"""
const sc = game.scenes.get(%(sc)s); if (!sc || sc.id === %(real)s) throw new Error("wrong scene");
for (const c of game.combats.filter(c => c.scene?.id === sc.id && c.getFlag?.("world","mvS6"))) await c.delete();
const pos = %(pos)s, doors = %(doors)s, tf = %(tf)s, uf = %(uf)s, hid = %(hid)s, st = %(st)s;
const wu = Object.entries(doors).filter(([id, ds]) => sc.walls.get(id) && sc.walls.get(id).ds !== ds).map(([id, ds]) => ({ _id: id, ds }));
if (wu.length) await sc.updateEmbeddedDocuments("Wall", wu);
for (const t of sc.tokens) if (t.movement?.state === "pending") { try { await t.stopMovement?.(); } catch (e) {} }
const tu = [];
for (const t of sc.tokens) { const p = pos[t.name]; if (!p) continue;
  const u = { _id: t.id }; if (t._source.x !== p[0] || t._source.y !== p[1]) { u.x = p[0]; u.y = p[1]; }
  const f = tf[t.name] ?? null; const cur = t.flags?.["pentaryn-movement"]?.follow ?? null;
  if (f !== cur) u[f === null ? "flags.pentaryn-movement.-=follow" : "flags.pentaryn-movement.follow"] = f;
  if (!!t.hidden !== !!hid[t.name]) u.hidden = !!hid[t.name];
  if (Object.keys(u).length > 1) tu.push(u); }
if (tu.length) await sc.updateEmbeddedDocuments("Token", tu, { animate: false, teleport: true, pentarynTest: true });
for (const t of sc.tokens) { const want = st[t.name]; if (!want || !t.actor) continue; const has = [...(t.actor.statuses ?? [])];
  for (const s of ["dead", "grappled", "unconscious"]) { const w = want.includes(s); if (w !== has.includes(s)) await t.actor.toggleStatusEffect(s, { active: w, overlay: false }); } }
for (const [name, on] of Object.entries(uf)) { const u = game.users.getName(name); if (!u) continue; const cur = u.flags?.["pentaryn-movement"]?.follow !== false; if (cur !== on) await u.update({ "flags.pentaryn-movement.follow": on }); }
for (const t of sc.tokens) if (/^ZZ /.test(t.name) && (t.movementHistory?.length)) { try { await t.clearMovementHistory(); } catch (e) {} }
%(extra)s
await new Promise(r => setTimeout(r, 600));
return JSON.stringify({ walls: wu.length, toks: tu.length });
""" % dict(sc=json.dumps(SCENE), real=json.dumps(REAL_VAULT), pos=json.dumps(pos), doors=json.dumps(doors), tf=json.dumps(tf), uf=json.dumps(uf),
           hid=json.dumps(hid), st=json.dumps(st), extra=extra_js)
        return self.ev("gmr", code)

    last_up_wall = None               # wall-clock ms of the last drag's release (judge: the click when another page dragged)
    doc_page = "gmr"                  # the page the documents are read on (V16: the player's, while no GM tab is open)

    def docs(self, key=None):
        key = key or self.doc_page
        return self.ev(key, """const sc=game.scenes.get(%s); return JSON.stringify({ toks: sc.tokens.filter(t=>/^ZZ /.test(t.name)).map(t=>({id:t.id,n:t.name,x:t._source.x,y:t._source.y,w:t._source.width,h:t._source.height,hidden:!!t.hidden,disp:t.disposition,pending:t.movement?.state==="pending"})),
 walls: sc.walls.filter(w=>w.move>0).map(w=>({id:w.id,c:w.c,door:w.door,ds:w.ds,dir:w.dir})) })""" % json.dumps(SCENE))

    def wait_quiet(self, keys, quiet=2.0, timeout=60, min_wait=4.5):
        """Docs stable for `quiet` s, nothing drawn moving, no party request or sliced plan still open on any page, and at
        least `min_wait` s after the action (a whole-map plan runs ~1 s before anything moves)."""
        t0 = time.time(); last = None; since = time.time()
        while time.time() - t0 < timeout:
            d = self.docs()
            sig = json.dumps(sorted((t["n"], t["x"], t["y"], t["pending"]) for t in d["toks"]))
            moving = any(self.ev(k, "return MV.busy()") for k in keys) or time.time() - t0 < min_wait
            if sig != last or moving or any(t["pending"] for t in d["toks"]):
                last = sig; since = time.time()
            elif time.time() - since >= quiet:
                return time.time() - t0
            time.sleep(0.4)
        return None

    def ids(self):
        d = self.docs(); return {t["n"]: t["id"] for t in d["toks"]}

    # ------------------------------------------------------------------ actions
    def control(self, key, names):
        return self.ev(key, "canvas.tokens.releaseAll(); const ns=%s; for (const n of ns) { const t=canvas.tokens.placeables.find(t=>t.name===n); t?.control({releaseOthers:false}); } return canvas.tokens.controlled.map(t=>t.name)" % json.dumps(names))

    LEAD_MS = 0

    def click_drawn(self, key, name, walking=True, timeout=8000, after_sq=1.0):
        """A real click on `name` where page `key` DRAWS it now (a walking token: its tween, not its document): the view is
        panned onto it first, so a token off that page's screen is still hit. `walking`: first wait (page side) until it is
        drawn walking and `after_sq` squares from where it started. Returns where it was drawn (px) or None."""
        r = self.ev(key, """const t=canvas.tokens.placeables.find(t=>t.name===%s); if(!t) return null;
const x0=t.x, y0=t.y, t0=performance.now(), g=canvas.grid.size;
if (%s) { while (performance.now()-t0 < %d) { const mv=Math.hypot(t.x-t.document._source.x, t.y-t.document._source.y) > 20; if (mv && Math.hypot(t.x-x0, t.y-y0) >= %f*g) break; await new Promise(r=>requestAnimationFrame(r)); }
  if (performance.now()-t0 >= %d) return JSON.stringify({missed:true}); }
await canvas.animatePan({x:t.x+t.w/2, y:t.y+t.h/2, scale:0.5, duration:0});
// aim where it will be drawn when the click lands (the harness's mouse call takes ~%d ms): its velocity over two frames
const xa=t.x, ya=t.y, ta=performance.now(); await new Promise(r=>requestAnimationFrame(r)); await new Promise(r=>requestAnimationFrame(r));
const dt=Math.max(1, performance.now()-ta), vx=(t.x-xa)/dt, vy=(t.y-ya)/dt, lead=%d;
const c=canvas.clientCoordinatesFromCanvas({x:t.x+t.w/2+vx*lead, y:t.y+t.h/2+vy*lead}); return JSON.stringify({cx:c.x, cy:c.y, x:Math.round(t.x), y:Math.round(t.y), v:+(Math.hypot(vx,vy)*1000/g).toFixed(2)});""" % (json.dumps(name), "true" if walking else "false", timeout, after_sq, timeout, self.LEAD_MS, self.LEAD_MS), timeout=timeout // 1000 + 30)
        if not r or r.get("missed"): return r
        t0 = time.time()
        self.mouse(key, [{"move": [r["cx"], r["cy"]], "steps": 1}, {"down": "left"}, {"wait": 40}, {"up": "left"}])
        r["mouseMs"] = round((time.time() - t0) * 1000)
        return r

    def pan(self, key, x, y, scale=0.25):
        self.ev(key, f"await canvas.animatePan({{x:{x},y:{y},scale:{scale},duration:0}}); return 1")

    def menu_move(self, key, x, y, label=("Move party here", "Move selected here"), click=True):
        """A real right-click on the board at canvas point (x, y), then a real click on the menu entry. Returns the entry state."""
        self.pan(key, x, y)
        self.mouse(key, [{"move": [x, y], "world": True, "steps": 2}, {"down": "right"}, {"wait": 60}, {"up": "right"}, {"wait": 350}])
        # the menu opens when the page gets to it (a throttled CPU takes longer than a frame): wait up to 3 s for it
        r = self.ev(key, """const labels=%s; let nav=null; const t0=performance.now();
while (!(nav=[...document.querySelectorAll('nav, .ppi-menu, [class*=ppi]')].find(n=>labels.some(l=>n.textContent.includes(l)))) && performance.now()-t0 < 3000) await new Promise(r=>setTimeout(r,50));
if(!nav) return JSON.stringify({open:false});
const li=[...nav.querySelectorAll('li, button, a, [role=menuitem]')].filter(e=>labels.some(l=>e.textContent.includes(l))).pop();
const r=li.getBoundingClientRect(); return JSON.stringify({open:true, text:li.textContent.trim().slice(0,120), disabled: li.matches('.disabled,[aria-disabled=true],[disabled]') || li.classList.contains('ppi-disabled'), title: li.title||null, x:r.x+r.width/2, y:r.y+r.height/2, items:[...nav.querySelectorAll('li')].map(e=>e.textContent.trim().slice(0,40))})""" % json.dumps(list(label)))
        if click and r.get("open") and not r.get("disabled"):
            # hover first and hold a moment: a throttled page sees the entry under the pointer before the press
            self.mouse(key, [{"move": [r["x"], r["y"]], "steps": 2}, {"wait": 150}, {"down": "left"}, {"wait": 60}, {"up": "left"}])
        elif r.get("open") and not click:
            self.mouse(key, [{"key": "Escape"}])
        return r

    def api_move(self, key, x, y, extra=""):
        return self.ev(key, "const r = await game.pentaryn.movement.partyMove({ sceneId: %s, x: %d, y: %d, source: 'api' %s }); return JSON.stringify(r)" % (json.dumps(SCENE), x, y, extra))

    def drag(self, key, names, grab, dest, hold=250, check_preview=True):
        """Box-free group drag: control names, drag `grab` to dest top-left (px)."""
        self.control(key, names)
        c = self.ev(key, "const t=canvas.tokens.placeables.find(t=>t.name===%s); return JSON.stringify({x:t.center.x,y:t.center.y,w:t.w,h:t.h})" % json.dumps(grab))
        tx, ty = dest[0] + c["w"] / 2, dest[1] + c["h"] / 2
        # Both ends in view (the start off screen is no drag at all), as the playground suite's drag: scale to fit.
        sc = self.ev(key, "return Math.max(0.06, Math.min(0.5, 0.55 * Math.min(innerWidth / %f, innerHeight / %f)))" % (abs(tx - c["x"]) + 400, abs(ty - c["y"]) + 400))
        r = None
        for attempt in range(3):
            self.pan(key, (c["x"] + tx) / 2, (c["y"] + ty) / 2, sc)
            self.mouse(key, [{"tok": grab}, {"down": "left"}, {"wait": 80}, {"move": [c["x"] + 20, c["y"] + 20], "world": True, "steps": 3},
                             {"move": [tx, ty], "world": True, "steps": 12}, *SETTLE(tx, ty), {"wait": hold}])
            # the preview follows the pointer once the route for that spot is in (a whole-map route is sliced, up to the
            # pathfinder's 6 s wait cap): wait for it
            WAIT = """const tx=%f, ty=%f, t0=performance.now(); let pv=[];
while (performance.now()-t0 < %d) { pv=(canvas.tokens.preview?.children ?? []).map(o => ({n: o.document?.name, cx: o.x + o.w / 2, cy: o.y + o.h / 2}));
  if (pv.some(o => Math.abs(o.cx-tx) < 60 && Math.abs(o.cy-ty) < 60)) break; await new Promise(r=>setTimeout(r,50)); }
return JSON.stringify(pv);"""
            pv = self.ev(key, WAIT % (tx, ty, 6500))
            # The view moved under the pointer during the drag (core pans at the edges, a pan still settling): the same
            # world point is somewhere else on screen now. Point at it again, as a player would, and wait once more.
            for again in range(2):
                if not check_preview or any(abs(o["cx"] - tx) < 60 and abs(o["cy"] - ty) < 60 for o in (pv or [])): break
                self.mouse(key, [*SETTLE(tx, ty), {"wait": hold}])
                pv = self.ev(key, WAIT % (tx, ty, 4000))
            # check_preview=False (V10: a drop in rock snaps or is refused, the preview is elsewhere or none): release once
            # the token is being dragged at all
            if (not check_preview and pv) or any(abs(o["cx"] - tx) < 60 and abs(o["cy"] - ty) < 60 for o in (pv or [])):
                self.last_up_wall = time.time() * 1000
                return self.mouse(key, [{"up": "left"}])
            self.mouse(key, [{"key": "Escape"}, {"up": "left"}, {"wait": 300}])
            self.control(key, names)
        pf = self.ev(key, "return JSON.stringify(game.pentaryn.movement.pathfind.status().last)")
        raise RuntimeError(f"drag of {grab}: the preview never reached the drop (instrument): preview {pv}, want ({tx:.0f},{ty:.0f}); pathfind last {pf}")

    def start(self, keys):
        for k in keys: self.ev(k, "MV.start(); return 1")

    def stop(self, keys):
        return {k: self.ev(k, "return MV.stop()") for k in keys}


# ---------------------------------------------------------------------- judges
def seg_cross(p, q, a, b):
    def orient(u, v, w): return (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0])
    d1, d2, d3, d4 = orient(a, b, p), orient(a, b, q), orient(p, q, a), orient(p, q, b)
    return (d1 * d2 < -1e-9) and (d3 * d4 < -1e-9)


def blocking(walls, doors_now=None):
    out = []
    for w in walls:
        if w["door"] and w["door"] != 2 and w["ds"] == 1: continue
        out.append(((w["c"][0], w["c"][1]), (w["c"][2], w["c"][3]), w["id"]))
    return out


def judge(rig, rec, d0, d1, members, *, sent_ms=4000, named_ok=None, expect_move=None, slots=None, allow_overlap=(), combat_case=False):
    """rec: MV.stop() of the watching page; d0/d1: docs before/after; members: names that must be on a slot or named.
    Returns (ok, details)."""
    fails = []
    by_id = {t["id"]: t for t in d1["toks"]}
    name_of = {t["id"]: t["n"] for t in d1["toks"]}
    start = {t["n"]: (t["x"], t["y"]) for t in d0["toks"]}
    end = {t["n"]: (t["x"], t["y"]) for t in d1["toks"]}
    size = {t["n"]: (t["w"], t["h"]) for t in d1["toks"]}
    notes = " | ".join(n["text"] for n in rec.get("notes", []))
    moves = rec.get("moves", [])
    last_move = {}
    for m in moves: last_move[m["n"]] = m
    # 1. every member on its slot (its last move's destination) or named
    unmoved_unnamed = []
    for n in members:
        named = n in notes or (named_ok and n in named_ok)
        moved = start.get(n) != end.get(n)
        on_dest = n in last_move and last_move[n]["dest"] and tuple(last_move[n]["dest"]) == end.get(n)
        if not named and not (moved and on_dest):
            unmoved_unnamed.append(f"{n} start={start.get(n)} end={end.get(n)} last={last_move.get(n, {}).get('dest')}")
    if unmoved_unnamed: fails.append("not on slot and not named: " + "; ".join(unmoved_unnamed))
    # 2. sent within 4 s
    first = moves[0]["t"] if moves else 0
    ups = list(rec.get("ups", []))
    # a drag made on another page (the GM tab's drop, watched from the player's): its release, by the wall clock
    if getattr(rig, "last_up_wall", None) and rec.get("w0"): ups.append(round(rig.last_up_wall - rec["w0"]))
    click = max([u for u in ups if u <= first] or [0])   # the click (menu entry or drop) that started it
    late = [f"{m['n']}@{m['t'] - click}ms" for m in moves if m["t"] - click > sent_ms]
    if late: fails.append("sent after 4 s: " + ", ".join(late[:6]))
    sends = sorted(m["t"] - click for m in moves)
    send_info = {"first": sends[0] if sends else None, "last": sends[-1] if sends else None, "n": len(sends), "click": click}
    # 3. rest overlaps: the module's own metric, as the playground suite (an.py rest_overlaps, TOL_REST) and the simulator
    # judge it: two bodies are circles of radius max(w, h)/2 squares; deeper than 0.05 square is an overlap. A pair
    # already that deep at the start (stacked before the case) is not the case's doing.
    TOL_REST = 0.05
    ov = []
    vis = [t for t in d1["toks"] if not t["hidden"]]
    c0 = {t["id"]: t for t in d0["toks"]}
    def depth(a, b):
        ra, rb = max(a["w"], a["h"]) * G / 2, max(b["w"], b["h"]) * G / 2
        ca = (a["x"] + a["w"] * G / 2, a["y"] + a["h"] * G / 2); cb = (b["x"] + b["w"] * G / 2, b["y"] + b["h"] * G / 2)
        return (ra + rb - math.hypot(ca[0] - cb[0], ca[1] - cb[1])) / G
    for i, a in enumerate(vis):
        for b in vis[i + 1:]:
            if (a["n"], b["n"]) in allow_overlap: continue
            if a["id"] in c0 and b["id"] in c0 and depth(c0[a["id"]], c0[b["id"]]) > TOL_REST: continue
            d = depth(a, b)
            if d > TOL_REST: ov.append(f"{a['n']}~{b['n']}({d:.2f} sq)")
    if ov: fails.append("rest overlap: " + ", ".join(ov))
    # 4. wall crossings, per frame (walls blocking both before and after)
    b0 = {w[2]: w for w in blocking(d0["walls"])}
    bw = [w for w in blocking(d1["walls"]) if w[2] in b0]
    cross = []
    path = {}
    # A page draws no frames while its tab is hidden (V24): a jump across such a gap (over 500 ms between two frames) is
    # not a drawn step, so it is not judged as one; every move's own route (origin, then its waypoints: what core walks
    # and the server checked) is judged instead, below, for every move of the run.
    last_t = {}
    for t, tid, x, y in rec.get("fr", []):
        n = name_of.get(tid)
        if not n: continue
        w, h = size[n]
        c = (x + w * G / 2, y + h * G / 2)
        if n in path and t - last_t.get(n, t) <= 500:
            p = path[n]
            if abs(p[0] - c[0]) + abs(p[1] - c[1]) > 0.01:
                for a, b, wid in bw:
                    if seg_cross(p, c, a, b): cross.append(f"{n}@{t}ms wall {wid}")
        path[n] = c; last_t[n] = t
    for m in rec.get("moves", []):
        n = m.get("n"); w, h = size.get(n, (1, 1))
        pts = [m.get("origin")] + list(m.get("wp") or [])
        acts = [None] + [q[2] if len(q) > 2 else None for q in (m.get("wp") or [])]
        pts = [(q[0] + w * G / 2, q[1] + h * G / 2) for q in pts if q]
        for k, (p, c) in enumerate(zip(pts, pts[1:])):
            # a displace is no walk: a stop puts the token back where it is drawn (from the document's end), as core does
            if k + 1 < len(acts) and acts[k + 1] == "displace": continue
            for a, b, wid in bw:
                if seg_cross(p, c, a, b): cross.append(f"{n} route@{m.get('t')}ms wall {wid}")
    if cross: fails.append("wall crossing: " + ", ".join(cross[:6]))
    # 5. errors, fallbacks, breaker
    # Another job's combat on the shared server (its combat HUD's updateCombat hook throwing on a page that does not show
    # it) is not this case's: an error in a combat hook whose detected packages name neither of our modules, while the
    # case made no combat, is reported apart (det["foreign_errs"]), not failed.
    def foreign(t):
        m = re.search(r"\[Detected \d+ packages?: ([^\]]*)\]", t)
        return (not combat_case and m and "pentaryn-movement" not in m.group(1) and "pentaryn-pins" not in m.group(1)
                and re.search(r"hook '(update|create|delete)Combat", t) is not None)
    errs = [e["text"][:160] for e in rec.get("errs", []) if not benign(e["text"]) and not foreign(e["text"])]
    foreign_errs = [e["text"][:200] for e in rec.get("errs", []) if not benign(e["text"]) and foreign(e["text"])]
    if errs: fails.append("console errors: " + " || ".join(errs[:3]))
    tele = rec.get("tele") or {}
    fb = tele.get("fallbacks") or {}
    if fb and any(v for v in (fb.values() if isinstance(fb, dict) else [fb])): fails.append(f"core fallbacks: {fb}")
    if tele.get("tripped") or (rec.get("st") or {}).get("tripped"): fails.append(f"breaker tripped: {tele.get('tripped')}")
    if expect_move is not None:
        for n, should in expect_move.items():
            if (start.get(n) != end.get(n)) != should: fails.append(f"{n} {'did not move' if should else 'moved'}")
    return (not fails), {"sends": send_info, "fails": fails, "notes": notes[:600], "moves": len(moves), "frames": len(rec.get("fr", [])), "errs": len(rec.get("errs", [])), "foreign_errs": foreign_errs}


BENIGN = ("READ-usage buffer", "libWrapper", "deprecat", "WebGL", "Tour", "favicon", "ERR_INTERNET", "GL_INVALID", "Lighting", "fa-nexus")


def benign(text):
    return any(b.lower() in text.lower() for b in BENIGN)
