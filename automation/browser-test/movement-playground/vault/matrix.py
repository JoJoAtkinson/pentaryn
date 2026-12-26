"""Vault matrix V01-V26 (plan context/plans/movement-party-2026-12.md §6.3) on the copy Lrc1fwnpCHcgsLr9.

  python3 matrix.py <round> V03,V05 [--runs 10] [--latency 300] [--cpu 4]
Each run is wrapped by the share helper's epoch: a run hit by a restart is thrown away and repeated. Results append to
out/<round>.jsonl (one line per run). Leaves doors, positions, flags and the copy's token vision as it found them."""
import json, sys, time, subprocess, math
from pathlib import Path
from lib import *

SHARE = "/home/joe/code/pentaryn/.tmp/foundry-share.sh"
LAST = {}
PRE = json.loads((Path(__file__).resolve().parent / "fixtures" / "pre.json").read_text())
OUT = HERE / "out"; OUT.mkdir(exist_ok=True)

NW = sq(16, 11)              # (row 11, col 16): the whole map NW of the hall, reachable with the real doors
CARPET = sq(12, 39)          # the carpet room behind 5Ill
NE = sq(33, 16)              # the NE round room behind 8ncW / Byfe
D14 = sq(22, 40)             # south of the stair doors xFZu / SCVO
OPEN_ALL = DOORS_OPEN
CARPET_OPEN = DOORS_OPEN          # the carpet room: 5Ill and the stair doors xFZu / SCVO below the hall
NE_OPEN = DOORS_OPEN
ALL = HEROES
C = lambda p: (p[0] + 75, p[1] + 75)


def epoch():
    return subprocess.run([SHARE, "epoch"], capture_output=True, text=True).stdout.strip()


class Case:
    def __init__(self, R, opts):
        self.R, self.o = R, opts

    def watch(self, keys=("pa",)):
        return list(keys)


def wait_ready(R, key, timeout=90):
    """A page that is loading again (a reload, slower at 300 ms latency) is ready when its game is."""
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            if R.ev(key, "return !!(globalThis.game?.ready && globalThis.canvas?.ready && globalThis.ui?.notifications)"): return True
        except Exception: pass
        time.sleep(1)
    return False


def ensure(R, keys, latency=None, cpu=None):
    LAST.clear()
    # a page left broken by the case before (a reload that never came back): open it again
    for k in [k for k in keys if k in R.pages]:
        try: okp = R.ev(k, "return !!(globalThis.game?.ready && typeof MV?.start === 'function')")
        except Exception: okp = False
        if not okp:
            try: R.close(k)
            except Exception: pass
            R.pages.pop(k, None)
    for k in keys:
        if k not in R.pages:
            R.open(k, latency if k == "pa" else None, cpu if k == "pa" else None)
    for k in list(R.pages):
        if k not in keys: R.close(k)
    if "pa" in keys: R.throttle("pa", latency, cpu)


def party_run(R, *, dest, members, doors=None, pos=None, req="pa", leader="ZZ Hero 1", via="menu", keys=("gmr", "pa"), lat=None, cpu=None,
              during=None, tokflags=None, userfollow=None, hidden=None, statuses=None, expect_move=None, named_ok=None, expect_note=None,
              expect_none=False, sent_ms=4000, allow_overlap=(), extra_js="", wait=60, quiet_on=None, combat_case=False):
    ensure(R, list(keys), lat, cpu)
    R.last_up_wall = None
    R.reset(pos=pos, doors=doors, tokflags=tokflags, userfollow=userfollow, hidden=hidden, statuses=statuses, extra_js=extra_js)
    # the production shape is the bot as the only GM (our own GM tabs come after it by id): another job's GM user that
    # outranks it would take every tick (and, hidden or busy, time them out): such a run is void and repeated
    agm = R.ev(req, "return game.users.activeGM?.name ?? null")
    for k in keys:
        if k != "gmr": R.ev(k, "canvas.tokens.releaseAll(); return 1")
    if leader: R.control(req, [leader] if isinstance(leader, str) else leader)
    d0 = R.docs(); watch = [k for k in keys if k != "gmr"] or ["gmr"]
    R.start(watch)
    t0 = time.time()
    if via == "menu": act = R.menu_move(req, *C(dest))
    elif via == "api": act = R.api_move(req, *C(dest))
    else: act = via(R)
    if during: during(R, t0)
    # a hidden tab never draws its tweens to the end (V17's GM tabs): it is recorded but not waited on
    q = R.wait_quiet(quiet_on or watch, timeout=wait)
    recs = R.stop(watch); rec = recs[watch[0]]
    if len(watch) > 1:
        for k in watch[1:]:
            rec["errs"] = rec.get("errs", []) + [{**e, "page": k} for e in recs[k].get("errs", [])]
            rec["notes"] = rec.get("notes", []) + recs[k].get("notes", [])
    d1 = R.docs()
    LAST.update(rec=rec, d0=d0, d1=d1)
    ok, det = judge(R, rec, d0, d1, [] if expect_none else members, sent_ms=sent_ms, named_ok=named_ok, expect_move=expect_move, allow_overlap=allow_overlap, combat_case=combat_case)
    if expect_note and not any(expect_note in n["text"] for n in rec.get("notes", [])):
        ok = False; det["fails"].append(f"expected notice {expect_note!r}")
    if expect_none:
        mv = [t["n"] for t in d1["toks"] if (t["x"], t["y"]) != next(((s["x"], s["y"]) for s in d0["toks"] if s["n"] == t["n"]), None)]
        if mv: ok = False; det["fails"].append(f"moved though nothing should: {mv}")
    sl = (rec.get("st") or {}).get("sliced") or {}
    det.update(quiet_s=q, act=act if isinstance(act, (dict, str, type(None))) else str(act), busyMs=sl.get("busyMs"), wallMs=sl.get("wallMs"),
               longestMs=sl.get("longestMs"), party=(rec.get("st") or {}).get("party", {}).get("last"), gaps=len(rec.get("gaps", [])))
    if q is None: ok = False; det["fails"].append("never quiet within the wait")
    det["activeGM"] = agm
    if agm not in ("Claude", "ZZ GM8R", "ZZ GM8", None): det["void"] = f"another job's GM user {agm} was the active GM"
    return ok, det


# ---------------------------------------------------------------------- the cases
def v01(R, lat=None, cpu=None, k=0):
    """Single token whole map, doors open and real; the route within 10 % of the field."""
    doors, dest, field = [(None, NW, PRE["costs"]["real_11_16"]), (OPEN_ALL, NE, PRE["costs"]["open_16_33"])][k % 2]
    ensure(R, ["gmr", "pa"], lat, cpu)
    R.reset(doors=doors)
    d0 = R.docs(); R.start(["pa"])
    R.drag("pa", ["ZZ Hero 1"], "ZZ Hero 1", dest)
    q = R.wait_quiet(["pa"]); rec = R.stop(["pa"])["pa"]; d1 = R.docs()
    ok, det = judge(R, rec, d0, d1, ["ZZ Hero 1"], expect_move={"ZZ Hero 1": True})
    end = next((t["x"], t["y"]) for t in d1["toks"] if t["n"] == "ZZ Hero 1")
    if end != dest: ok = False; det["fails"].append(f"Hero 1 ended {end}, not {dest}")
    mv = [m for m in rec["moves"] if m["n"] == "ZZ Hero 1"]
    if mv:
        wp = [mv[0]["origin"]] + mv[-1]["wp"] if mv[0]["origin"] else mv[-1]["wp"]
        L = sum(max(abs(b[0] - a[0]), abs(b[1] - a[1])) / G for a, b in zip(wp, wp[1:]))   # 2024 rule: a diagonal costs one square
        det["route_sq"] = round(L, 2); det["field_sq"] = field
        if L > field * 1.10 + 0.5: ok = False; det["fails"].append(f"route {L:.1f} sq > field {field} +10 %")
    det["quiet_s"] = q
    LAST.update(rec=rec, d0=d0, d1=d1)
    # budgets (plan §6.3): one whole-map route <= 250 ms, a whole-map field <= 300 ms busy, on the player's GPU page;
    # measured from where it rests back to its start
    back = next((t["x"], t["y"]) for t in d0["toks"] if t["n"] == "ZZ Hero 1")
    bud = R.ev("pa", """const PF = await import('/modules/pentaryn-movement/pathfind.mjs');
const t = canvas.tokens.placeables.find(t => t.name === 'ZZ Hero 1'); const to = %s;
const a = performance.now(); const r = game.pentaryn.movement.pathfind.route(t.document, { to }); const routeMs = performance.now() - a;
const f = PF.fieldSteps(t, to); let n = 0; while (f && !f.done && n++ < 10000) f.step(8);
return JSON.stringify({ routeMs: +routeMs.toFixed(1), reached: r?.reached ?? null, fieldBusyMs: f ? +f.busyMs.toFixed(1) : null, fieldDone: !!f?.done });""" % json.dumps({"x": back[0], "y": back[1]}))
    det["budget"] = bud
    if not isinstance(bud, dict) or bud.get("routeMs") is None: ok = False; det["fails"].append(f"no budget measured: {bud}")
    else:
        if bud["routeMs"] > 250: ok = False; det["fails"].append(f"route {bud['routeMs']} ms > 250")
        if bud.get("fieldBusyMs") is None or not bud.get("fieldDone"): ok = False; det["fails"].append(f"field not built: {bud}")
        elif bud["fieldBusyMs"] > 300: ok = False; det["fails"].append(f"field {bud['fieldBusyMs']} ms busy > 300")
    return ok, det


def v02(R, lat=None, cpu=None, k=0):
    """Single from the 30 tight start squares into the NE and carpet rooms (doors open): 30/30 arrive."""
    ensure(R, ["gmr", "pa"], lat, cpu)
    LAST.clear()
    fails = []; arrived = 0
    for n, (i, j) in enumerate(PRE["tight30"]):
        dest = NE if n % 2 == 0 else CARPET
        R.reset(doors=OPEN_ALL, pos={"ZZ Hero 1": (j * G, i * G)})
        d0 = R.docs(); R.start(["pa"])
        R.drag("pa", ["ZZ Hero 1"], "ZZ Hero 1", dest)
        R.wait_quiet(["pa"], quiet=1.5); rec = R.stop(["pa"])["pa"]; d1 = R.docs()
        ok, det = judge(R, rec, d0, d1, ["ZZ Hero 1"])
        end = next((t["x"], t["y"]) for t in d1["toks"] if t["n"] == "ZZ Hero 1")
        if end == dest and ok: arrived += 1
        else:
            if not fails: LAST.update(rec=rec, d0=d0, d1=d1)   # the first failing start's recording is kept
            fails.append(f"({i},{j})->{'NE' if dest == NE else 'carpet'} end={end} {det['fails']} {det['notes'][:120]}")
    return arrived == 30, {"arrived": arrived, "fails": fails}


def v03(R, lat=None, cpu=None, k=0):
    """Party of 8 by player request, whole map; MT 1 beside the leader (a monster, no non-GM owner) never follows; pb/pc/pd offline (V13/V23)."""
    return party_run(R, dest=NW, members=ALL[1:], pos={"ZZ MT 1": (2850, 5100)}, expect_move={"ZZ MT 1": False}, lat=lat, cpu=cpu)


def v04(R, lat=None, cpu=None, k=0):
    """24 selected by the GM tab, whole map both directions; plan <= 600 ms busy."""
    there = k % 2 == 1
    B = json.loads((Path(__file__).resolve().parent / "fixtures" / "blocks.json").read_text())
    if there:   # all 24 start in the NW and come back to the hall
        pos = {n: sq(j, i) for n, (i, j) in zip(ALL + MTS, B["nw24"])}
    else:       # the 16 MTs join the heroes in the hall
        pos = {n: sq(j, i) for n, (i, j) in zip(MTS, B["hall16"])}
    dest = sq(21, 33) if there else NW
    ok, det = party_run(R, dest=dest, members=(ALL + MTS)[1:], pos=pos, req="gmr", leader=ALL + MTS, keys=("gmr",), lat=lat, cpu=cpu)
    busy = (det.get("party") or {}).get("busyMs")
    det["busyMs"] = busy
    if busy is None: ok = False; det["fails"].append("no plan busy time recorded")
    elif busy > 600: ok = False; det["fails"].append(f"plan busy {busy} ms > 600")
    det["dir"] = "back" if there else "out"
    return ok, det


def v05(R, lat=None, cpu=None, k=0):
    """D8-D10 rooms by drag (the GM tab) and by menu (Player8A): nobody left."""
    which = ["D8drag", "D9drag", "D10drag", "D9menu", "D10menu"][k % 5]
    doors = {**CARPET_OPEN, **NE_OPEN}
    dest = NE if "D10" in which else CARPET
    if which.endswith("menu"):
        ok, det = party_run(R, dest=dest, members=ALL[1:], doors=doors, lat=lat, cpu=cpu)
    else:
        grp = ALL[:4] if which == "D8drag" else ALL
        ok, det = party_run(R, dest=dest, members=grp[1:], doors=doors, req="gmr", leader=None, keys=("gmr", "pa"),
                            via=lambda R: R.drag("gmr", grp, "ZZ Hero 1", dest), lat=lat, cpu=cpu)
    det["which"] = which
    return ok, det


def v06(R, lat=None, cpu=None, k=0):
    """D14 detour with the stair doors shut: nobody parked; all on slots or named."""
    doors = {**OPEN_ALL, PREFIX["xFZu"]: 0, PREFIX["SCVO"]: 0}
    return party_run(R, dest=D14, members=ALL[1:], doors=doors, lat=lat, cpu=cpu)


def v07(R, lat=None, cpu=None, k=0):
    """Shut door then opened and retried."""
    ok1, d1 = party_run(R, dest=CARPET, members=ALL[1:], doors={**OPEN_ALL, PREFIX["5Ill"]: 0}, expect_none=True, expect_note="a door is shut", lat=lat, cpu=cpu)
    ok2, d2 = party_run(R, dest=CARPET, members=ALL[1:], doors=CARPET_OPEN, lat=lat, cpu=cpu)
    out = {"fails": d1["fails"] + d2["fails"], "shut": d1["notes"][:160], "open": d2.get("party")}
    if d1.get("void") or d2.get("void"): out["void"] = d1.get("void") or d2.get("void")
    return ok1 and ok2, out


def v08(R, lat=None, cpu=None, k=0):
    """Locked doors (the copy has no secret door): never crossed. The NE room behind locked 8ncW / Byfe: nobody moves."""
    return party_run(R, dest=NE, members=ALL[1:], expect_none=True, lat=lat, cpu=cpu)


def v09(R, lat=None, cpu=None, k=0):
    """Door shut mid-walk: cut at the door, relayed members stopped."""
    shut_at = {}
    def during(R, t0):
        time.sleep(2.2)
        R.ev("gmr", "await game.scenes.get(%s).walls.get(%s).update({ds:0}); return 1" % (json.dumps(SCENE), json.dumps(PREFIX["5Ill"])))
        shut_at["t"] = time.time() - t0
    ok, det = party_run(R, dest=CARPET, members=[], doors=CARPET_OPEN, during=during, lat=lat, cpu=cpu)
    det["shut_s"] = round(shut_at.get("t", 0), 2)
    # no token may end west of the shut door's line unless it crossed before the shut (judged per frame on the walls
    # blocking both before and after; 5Ill was open before, so here: final positions inside the carpet room are named)
    d1 = R.docs()
    inside = [t["n"] for t in d1["toks"] if t["n"] in ALL and t["x"] < 2250 and 5550 <= t["y"] <= 6150]
    det["inside"] = inside
    return ok, det


def v10(R, lat=None, cpu=None, k=0):
    """Click in rock, on a curved edge, at (40,10): snap within 3 squares or 'No route there'; never into a wall."""
    spots = [(10, 40)] + [(j, i) for i, j in PRE["rocks"]]
    col, row = spots[k % len(spots)]
    doors = None if k % 2 == 0 else OPEN_ALL
    ensure(R, ["gmr", "pa"], lat, cpu)
    R.reset(doors=doors)
    d0 = R.docs(); R.start(["pa"])
    dest = sq(col, row)
    R.drag("pa", ["ZZ Hero 1"], "ZZ Hero 1", dest, check_preview=False)
    q = R.wait_quiet(["pa"]); rec = R.stop(["pa"])["pa"]; d1 = R.docs()
    end = next((t["x"], t["y"]) for t in d1["toks"] if t["n"] == "ZZ Hero 1")
    moved = end != (3000, 5100)
    ok, det = judge(R, rec, d0, d1, [])
    dsq = max(abs(end[0] - dest[0]), abs(end[1] - dest[1])) / G
    if moved and dsq > 3.01: ok = False; det["fails"].append(f"ended {dsq:.1f} sq from the click")
    if not moved and "No route there" not in det["notes"]: ok = False; det["fails"].append("did not move and no 'No route there'")
    det.update(spot=(row, col), doors="open" if doors else "real", end=end, snapped_sq=round(dsq, 2), moved=moved)
    return ok, det


def v11(R, lat=None, cpu=None, k=0):
    """Crowded room: 16 MTs (allies) in the carpet room, the party dropped in it: the farthest named, zero overlaps."""
    pos = {n: sq(10 + i % 5, 37 + i // 5) for i, n in enumerate(MTS[:16])}
    pos.update({MTS[15]: sq(15, 40)})
    return party_run(R, dest=sq(13, 40), members=ALL[1:], doors=CARPET_OPEN, pos=pos, lat=lat, cpu=cpu)


def v12(R, lat=None, cpu=None, k=0):
    """A Large follower (Hero 8 made 2x2) at the carpet room's narrow door (5Ill, 1.8 squares): stays, named."""
    big = "const t=game.scenes.get(%s).tokens.find(t=>t.name==='ZZ Hero 8'); if (t.width!==%d) await t.update({width:%d,height:%d}); " % (json.dumps(SCENE), 2, 2, 2)
    ok, det = party_run(R, dest=CARPET, members=ALL[1:], doors=CARPET_OPEN, pos={"ZZ Hero 8": sq(25, 32)}, extra_js=big, lat=lat, cpu=cpu)
    if "ZZ Hero 8" not in det["notes"]: ok = False; det["fails"].append("the Large Hero 8 not named")
    R.ev("gmr", "const t=game.scenes.get(%s).tokens.find(t=>t.name==='ZZ Hero 8'); await t.update({width:1,height:1}); return 1" % json.dumps(SCENE))
    return ok, det


def v14(R, lat=None, cpu=None, k=0):
    """Follow off (Player8C, online): Hero 3 and 4 stay, not reported as failures."""
    ok, det = party_run(R, dest=NW, members=[h for h in ALL[1:] if h not in ("ZZ Hero 3", "ZZ Hero 4")], userfollow={"ZZ Player8C": False},
                        keys=("gmr", "pa", "pc"), expect_move={"ZZ Hero 3": False, "ZZ Hero 4": False}, lat=lat, cpu=cpu)
    if "ZZ Hero 3" in det["notes"] or "ZZ Hero 4" in det["notes"]: ok = False; det["fails"].append("Follow-off tokens reported")
    return ok, det


def v15(R, lat=None, cpu=None, k=0):
    """Player8B on another scene (ZZ Playground): Hero 5 and 6 on the leader's scene follow."""
    ensure(R, ["gmr", "pa", "pb"], lat, cpu)
    R.ev("pb", "await game.scenes.getName('ZZ Playground').view(); await new Promise(r=>setTimeout(r,2500)); return canvas.scene.name")
    ok, det = party_run(R, dest=NW, members=ALL[1:], keys=("gmr", "pa", "pb"), lat=lat, cpu=cpu)
    det["pb_scene"] = R.ev("pb", "return canvas.scene.name")
    R.ev("pb", f"await game.scenes.get('{SCENE}').view(); await new Promise(r=>setTimeout(r,2500)); return 1")
    return ok, det


def v17(R, lat=None, cpu=None, k=0):
    """A role-4 GM tab (ZZ GM8, hidden) plus the bot, then two tabs of it: exactly one apply per member."""
    keys = ("gmr", "pa", "gm4") if k % 2 == 0 else ("gmr", "pa", "gm4", "gm4b")
    USERS["gm4b"] = USERS["gm4"]
    ensure(R, list(keys), lat, cpu)
    for g in keys[2:]: post("hide", {"user": g, "ms": 60000})
    ok, det = party_run(R, dest=NW, members=ALL[1:], keys=keys, lat=lat, cpu=cpu, quiet_on=["pa"])
    det["activeGM"] = R.ev("pa", "return game.users.activeGM?.name")
    return ok, det


def v18(R, lat=None, cpu=None, k=0):
    """Two requests 200 ms apart (Player8C then Player8A): the newer wins, the older requester is told."""
    def go(R):
        R.control("pc", ["ZZ Hero 3"])
        import threading
        th = threading.Thread(target=lambda: R.api_move("pc", *C(sq(16, 13)))); th.start()
        time.sleep(0.2)
        r = R.api_move("pa", *C(NW)); th.join(); return r
    ok, det = party_run(R, dest=NW, members=[], via=go, keys=("gmr", "pa", "pc"), lat=lat, cpu=cpu)
    told = "took over" in det["notes"]
    if not told: ok = False; det["fails"].append("the older requester was not told")
    return ok, det


def v19(R, lat=None, cpu=None, k=0):
    """Follower stop (Player8C clicks its own Hero 3: only it stops) and requester stop (Player8A clicks Hero 5: the group stops)."""
    follower = k % 2 == 0
    clicked = {}
    def during(R, t0):
        # a real click on the token while it is drawn walking (1 square from its start), on the clicking player's page
        clicked["r"] = R.click_drawn("pc", "ZZ Hero 3") if follower else R.click_drawn("pa", "ZZ Hero 5")
    ok, det = party_run(R, dest=NW, members=[], during=during, keys=("gmr", "pa", "pc"), lat=lat, cpu=cpu)
    d = {t["n"]: (t["x"], t["y"]) for t in R.docs()["toks"]}
    dest_hits = [n for n in ALL if d[n][1] < 2700]
    det["kind"] = "follower" if follower else "requester"; det["near_dest"] = dest_hits; det["click"] = clicked.get("r")
    if not clicked.get("r") or clicked["r"].get("missed"): ok = False; det["fails"].append(f"the click never found it walking (instrument): {clicked.get('r')}")
    if follower and "ZZ Hero 3" in dest_hits: ok = False; det["fails"].append("Hero 3 did not stop")
    if follower and len([n for n in ALL if n != "ZZ Hero 3" and n in dest_hits]) < 6: ok = False; det["fails"].append(f"others stopped too: {dest_hits}")
    if not follower and dest_hits: ok = False; det["fails"].append(f"group did not stop: {dest_hits}")
    return ok, det


def v20(R, lat=None, cpu=None, k=0):
    """Combat starts mid-move (the GM starts one with every hero 0.5 s after the click): unsent named, walkers finish."""
    def during(R, t0):
        time.sleep(0.5)
        R.ev("gmr", """const sc=game.scenes.get(%s); const c=await Combat.create({scene:sc.id, active:true, flags:{world:{mvS6:true}}});
await c.createEmbeddedDocuments('Combatant', sc.tokens.filter(t=>/^ZZ Hero/.test(t.name)).map(t=>({tokenId:t.id, sceneId:sc.id, actorId:t.actorId, initiative: 10})));
await c.startCombat(); return 1""" % json.dumps(SCENE))
    ok, det = party_run(R, dest=NW, members=ALL[1:], during=during, lat=lat, cpu=cpu, combat_case=True)
    R.ev("gmr", "for (const c of game.combats.filter(c=>c.getFlag('world','mvS6'))) await c.delete(); return 1")
    return ok, det


def v21(R, lat=None, cpu=None, k=0):
    """The requester reloads mid-move: its own walkers stop (core), the relayed finish."""
    def during(R, t0):
        time.sleep(1.4)
        post("reload", {"user": "pa"}, 120)
        wait_ready(R, "pa")
        R.ev("pa", REC); R.ev("pa", f"if (canvas.scene?.id !== '{SCENE}') await game.scenes.get('{SCENE}').view(); MV.start(); return 1")
    rel = {}
    def via(R):
        R.ev("gmr", "MV.start(); return 1")            # the GM page sees every relayed write, also those made after the requester reloads
        return R.menu_move("pa", *C(NW))
    def during2(R, t0):
        during(R, t0)
    ok, det = party_run(R, dest=NW, members=[], via=via, during=during2, keys=("gmr", "pa", "pb"), lat=lat, cpu=cpu)
    g = R.ev("gmr", "return MV.stop()")
    d = {t["n"]: (t["x"], t["y"]) for t in R.docs()["toks"]}
    name = lambda m: (m.get("by") or {}).get("name") if isinstance(m.get("by"), dict) else m.get("by")
    gm_moves = [m for m in g.get("moves", []) if name(m) not in ("ZZ Player8A", "ZZ Player8B", "ZZ Player8C", "ZZ Player8D")]
    last = {}
    for m in gm_moves: last[m["n"]] = m
    # every relayed walk the GM wrote (sent before the reload, or in flight then) finishes on its end; the members whose
    # tick had not gone are simply never sent (the requester is gone: nobody names them)
    not_done = [n for n, m in last.items() if m.get("dest") and tuple(m["dest"]) != d[n]]
    det.update(relayed=sorted(last), relayed_unfinished=not_done)
    if not last: ok = False; det["fails"].append("no relayed member was written (instrument: reload too early)")
    if not_done: ok = False; det["fails"].append(f"relayed walks that did not finish: {not_done}")
    return ok, det


def v22(R, lat=None, cpu=None, k=0):
    """Hidden (Hero 6), dead (Hero 7) and grappled (Hero 8) members: not moved; the grappled named."""
    ok, det = party_run(R, dest=NW, members=[h for h in ALL[1:] if h not in ("ZZ Hero 6", "ZZ Hero 7", "ZZ Hero 8")],
                        hidden={"ZZ Hero 6": True}, statuses={"ZZ Hero 7": ["dead"], "ZZ Hero 8": ["grappled"]},
                        expect_move={"ZZ Hero 6": False, "ZZ Hero 7": False, "ZZ Hero 8": False}, allow_overlap=(), lat=lat, cpu=cpu)
    if "ZZ Hero 8" not in det["notes"]: ok = False; det["fails"].append("grappled Hero 8 not named")
    R.reset(hidden={}, statuses={"ZZ Hero 7": [], "ZZ Hero 8": []})
    return ok, det


def v24(R, lat=None, cpu=None, k=0):
    """The requester's tab hidden after the click: the remainder sent at once; all arrive."""
    def during(R, t0):
        time.sleep(0.25); post("hide", {"user": "pa", "ms": 15000})
    return party_run(R, dest=NW, members=ALL[1:], during=during, lat=lat, cpu=cpu)


def v25(R, lat=None, cpu=None, k=0):
    """D0: a single drag down the corridor two allies (MT 1, MT 2) stand across: through their squares, ends on a free one."""
    ensure(R, ["gmr", "pa"], lat, cpu)
    pos = {"ZZ Hero 1": sq(22, 33), "ZZ MT 1": sq(22, 37), "ZZ MT 2": sq(23, 37), "ZZ Hero 3": sq(30, 30), "ZZ Hero 4": sq(31, 30)}
    dest = sq(22, 40) if k % 2 == 0 else sq(22, 37)
    R.reset(doors=OPEN_ALL, pos=pos)
    d0 = R.docs(); R.start(["pa"])
    R.drag("pa", ["ZZ Hero 1"], "ZZ Hero 1", dest)
    q = R.wait_quiet(["pa"]); rec = R.stop(["pa"])["pa"]; d1 = R.docs()
    ok, det = judge(R, rec, d0, d1, ["ZZ Hero 1"], expect_move={"ZZ Hero 1": True, "ZZ MT 1": False, "ZZ MT 2": False})
    end = next((t["x"], t["y"]) for t in d1["toks"] if t["n"] == "ZZ Hero 1")
    if k % 2 == 0 and end != dest: ok = False; det["fails"].append(f"ended {end} not on the drop {dest}")
    det.update(end=end, drop="past" if k % 2 == 0 else "on an ally")
    return ok, det


def v16(R, lat=None, cpu=None, k=0):
    """The bot restarting (share helper 'bot') and no other GM tab: the requester's own tokens move; the notice names the rest."""
    ensure(R, ["gmr", "pa"], lat, cpu)
    R.reset()                                          # on the GM page, then that page goes: the bot is the only GM
    R.close("gmr"); R.doc_page = "pa"
    R.ev("pa", "canvas.tokens.releaseAll(); return 1"); R.control("pa", ["ZZ Hero 1"])
    d0 = R.docs("pa")
    p = subprocess.Popen([SHARE, "bot", "movement"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    t_end = time.time() + 30
    while time.time() < t_end and R.ev("pa", "return !!game.users.activeGM"): time.sleep(0.3)
    gone = not R.ev("pa", "return !!game.users.activeGM")
    R.start(["pa"])
    act = R.menu_move("pa", *C(NW))
    q = R.wait_quiet(["pa"], timeout=60)
    rec = R.stop(["pa"])["pa"]; d1 = R.docs("pa")
    LAST.update(rec=rec, d0=d0, d1=d1)
    ok, det = judge(R, rec, d0, d1, ["ZZ Hero 2"])
    notes = " | ".join(n["text"] for n in rec.get("notes", []))
    if not gone: ok = False; det["fails"].append("the bot never went (instrument)")
    if "No GM connected" not in notes: ok = False; det["fails"].append(f"no 'No GM connected' notice: {notes[:200]}")
    others = [t["n"] for t in d1["toks"] if t["n"] in ALL[2:] and (t["x"], t["y"]) != next((s["x"], s["y"]) for s in d0["toks"] if s["n"] == t["n"])]
    if others: ok = False; det["fails"].append(f"other players' tokens moved with no GM: {others}")
    try: p.wait(timeout=300)
    except Exception: pass
    subprocess.run([SHARE, "wait"]); R.pages.clear(); R.doc_page = "gmr"
    det.update(act=act, quiet_s=q, bot_gone=gone)
    return ok, det


CASES = {"V01": v01, "V02": v02, "V03": v03, "V04": v04, "V05": v05, "V06": v06, "V07": v07, "V08": v08, "V09": v09, "V10": v10,
         "V11": v11, "V12": v12, "V13": v03, "V14": v14, "V15": v15, "V16": v16, "V17": v17, "V18": v18, "V19": v19, "V20": v20,
         "V21": v21, "V22": v22, "V23": v03, "V24": v24, "V25": v25}


def set_owners(R, owners, merge_gm=False):
    """owners: {hero name: ownership}; written on the actor of that name's token on the copy (only ZZ Hero actors).
    merge_gm: keep the actor's GM-level (3) entries for users who are GMs."""
    return R.ev("gmr", """const sc=game.scenes.get(%s); const want=%s; const out=[];
for (const [n, own] of Object.entries(want)) { const a=sc.tokens.find(t=>t.name===n)?.actor; if (!a || !/^ZZ Hero /.test(a.name)) continue;
  const next={...own}; if (%s) for (const [u, v] of Object.entries(a.ownership)) if (game.users.get(u)?.isGM && v >= 3) next[u]=v;
  const same = JSON.stringify(Object.entries(a.ownership).sort()) === JSON.stringify(Object.entries(next).sort());
  if (!same) await a.update({ownership: next}, {diff: false, recursive: false}); out.push(n); }
return out.length""" % (json.dumps(SCENE), json.dumps(owners), "true" if merge_gm else "false"))


def main():
    rnd = sys.argv[1]; sel = sys.argv[2].split(",")
    a = sys.argv[3:]
    runs = int(a[a.index("--runs") + 1]) if "--runs" in a else 10
    lat = int(a[a.index("--latency") + 1]) if "--latency" in a else None
    cpu = int(a[a.index("--cpu") + 1]) if "--cpu" in a else None
    R = Rig()
    out = OUT / f"{rnd}.jsonl"
    # players route only over explored ground (by design): the matrix runs with the copy's token vision off, restored after
    R.open("gmr"); R.ev("gmr", "await game.scenes.get(%s).update({tokenVision:false}); return 1" % json.dumps(SCENE))
    # the four players own two heroes each for the round (OWNS); fixtures/orig.json has the originals, put back after
    set_owners(R, {n: {"default": 0, USERS[k]: 3} for k, ns in OWNS.items() for n in ns}, merge_gm=True)
    try:
        for cid in sel:
            fn = CASES[cid]; passed = 0
            for k in range(runs):
                for attempt in range(4):
                    e0 = epoch()
                    try: ok, det = fn(R, lat, cpu, k)
                    except Exception as ex: ok, det = False, {"fails": [f"exception: {str(ex)[:400]}"]}
                    finally: R.doc_page = "gmr"
                    if det.get("void") and attempt < 3:
                        print(f"{cid} run {k}: void ({det['void']}), repeating in 60 s", flush=True); time.sleep(60); continue
                    if epoch() == e0 or cid == "V16": break
                    print(f"{cid} run {k}: a restart hit it, repeating", flush=True)
                    subprocess.run([SHARE, "wait"]); R.pages.clear()
                passed += ok and not det.get("void")
                line = {"case": cid, "run": k, "ok": ok, "lat": lat, "cpu": cpu, **det}
                if not ok and LAST.get("rec"):
                    (OUT / f"{rnd}-{cid}-{k}.rec.json").write_text(json.dumps({"rec": LAST["rec"], "d0": LAST.get("d0"), "d1": LAST.get("d1")}))
                with out.open("a") as f: f.write(json.dumps(line, default=str) + "\n")
                print(f"{cid} {k}: {'VOID' if det.get('void') else 'PASS' if ok else 'FAIL'} {'' if ok else det.get('fails')} busy={det.get('busyMs')} q={det.get('quiet_s')}", flush=True)
            print(f"== {cid}: {passed}/{runs}", flush=True)
    finally:
        try:
            if "gmr" not in R.pages: R.open("gmr")
            R.reset(pos=ORIG_POS)
            R.ev("gmr", "await game.scenes.get(%s).update({tokenVision:true}); return 1" % json.dumps(SCENE))
            set_owners(R, ORIG["heroOwnership"])
        except Exception as e: print("final reset failed", e)


if __name__ == "__main__":
    main()
