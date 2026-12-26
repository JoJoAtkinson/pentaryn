"""S17 Move party (pentaryn-movement 0.12): the player right-click 'Move party here' (pentaryn-pins 0.6), Follow (sheep / lone wolf).
A Move party here takes every following player's tokens on the leader's scene, so each check switches Player8A's and Player8B's
Follow off (the other stations' heroes stay put) and restores every Follow flag it touched when it ends."""
import json, re, time
from fw import check, pt, tok_names, Skip
from ck import *

S = "S17"
PARTY = [f"S17 Party Hero {n}" for n in range(1, 5)]
C_OWN, D_OWN = PARTY[:2], PARTY[2:]
MON = "S17 Monster 1"
USER = {"pa": "zzPlayer0000008A", "pb": "zzPlayer0000008B", "pc": "zzPlayer0000008C", "pd": "zzPlayer0000008D"}


def follow(t, on):
    """Set users' Follow flags ({user id: bool}) through the GM page; the originals come back when the check ends."""
    r = t.rig.ev("gm", """const want=%s; const was={}; for (const [id,v] of Object.entries(want)) { const u=game.users.get(id); if(!u) continue;
was[id]=u.getFlag('pentaryn-movement','follow') ?? null; await u.setFlag('pentaryn-movement','follow',v); } return JSON.stringify(was);""" % json.dumps(on))
    t.say(f"Follow flags set: {json.dumps(on)} (restored after)")
    def undo():
        t.rig.ev("gm", """const was=%s; for (const [id,v] of Object.entries(was)) { const u=game.users.get(id); if(!u) continue;
if (v === null) await u.unsetFlag('pentaryn-movement','follow'); else await u.setFlag('pentaryn-movement','follow',v); } return 1;""" % json.dumps(r))
    t.cleanups.append(undo)
    time.sleep(0.6)
    return r


def menu_move(t, key, leader, to, label="Move party here"):
    """Control the leader, then a real right-click on the board at `to` and a real click on the menu entry. Returns the entry's state."""
    rig = t.rig
    rig.select(key, [leader])
    rig.ev(key, "await canvas.animatePan({x:%f,y:%f,scale:0.45,duration:0}); return 1" % (to[0], to[1]))
    cc = rig.ev(key, "const c=canvas.clientCoordinatesFromCanvas({x:%f,y:%f}); return JSON.stringify({x:c.x,y:c.y})" % (to[0], to[1]))
    rig.mouse(key, [{"move": [cc["x"], cc["y"]], "steps": 2}, {"down": "right"}, {"wait": 60}, {"up": "right"}, {"wait": 350}])
    # the menu opens when the page gets to it: wait up to 3 s
    r = rig.ev(key, """const label=%s; let nav=null; const t0=performance.now();
while (!(nav=[...document.querySelectorAll('nav, [class*=ppi], [class*=menu]')].find(n=>n.textContent.includes(label))) && performance.now()-t0 < 3000) await new Promise(r=>setTimeout(r,50));
if(!nav) return JSON.stringify({open:false});
const li=[...nav.querySelectorAll('li, button, a, [role=menuitem]')].filter(e=>e.textContent.includes(label)).pop();
const b=li.getBoundingClientRect(); return JSON.stringify({open:true, text:li.textContent.trim().slice(0,120), disabled: li.matches('.disabled,[aria-disabled=true],[disabled]') || /disabled/.test(li.className), x:b.x+b.width/2, y:b.y+b.height/2})""" % json.dumps(label))
    if r.get("open") and not r.get("disabled"):
        r["upAt"] = int(time.time() * 1000)
        rig.mouse(key, [{"move": [r["x"], r["y"]], "steps": 2}, {"wait": 150}, {"down": "left"}, {"wait": 60}, {"up": "left"}])
    elif r.get("open"):
        rig.mouse(key, [{"key": "Escape"}])
    t.say(f"page {key}: control {leader}, right-click ({to[0]:.0f},{to[1]:.0f}), menu: {r.get('text')} (disabled={r.get('disabled')})")
    return r


def in_room(o, n, x0, y0, x1, y1):
    c = o.c1(n); return x0 * 100 <= c[0] <= x1 * 100 and y0 * 100 <= c[1] <= y1 * 100


def east_room(o, n):
    """S17 sits in the fifth row (origin 0, 100 squares); its east room is local squares x 16-22, y 4-13."""
    return in_room(o, n, 16, 100 + 4, 23, 100 + 14)


@check("S17.a", S, "Player8C: Move party here into the east room: Party Hero 1-4 (two players' heroes) all arrive, each on its own square; the monster beside them stays", path="both", kind="HARD", pages=("gm", "pc", "pd"))
def a(t):
    follow(t, {USER["pa"]: False, USER["pb"]: False, USER["pc"]: True, USER["pd"]: True})
    to = pt(S, "dropE")
    o = t.act(lambda: {"menu": menu_move(t, "pc", PARTY[0], to)}, key="pc", group=PARTY, meta={"dest": to})
    arrived = [n for n in PARTY if east_room(o, n)]
    return t.verdict(o, [("the menu offered Move party here", (o.meta.get("menu") or {}).get("open") and not (o.meta.get("menu") or {}).get("disabled"), json.dumps(o.meta.get("menu"))[:160]),
                         ("all four in the east room", len(arrived) == 4, f"arrived: {arrived}"),
                         ("the monster stayed", not o.moved_doc(MON), "moved" if o.moved_doc(MON) else "")])


@check("S17.b", S, "Lone wolf: Player8D's Follow off: Party Hero 1-2 (Player8C's) come, Party Hero 3-4 stay where they are", path="both", kind="HARD", pages=("gm", "pc", "pd"))
def b(t):
    follow(t, {USER["pa"]: False, USER["pb"]: False, USER["pc"]: True, USER["pd"]: False})
    to = pt(S, "dropE")
    o = t.act(lambda: {"menu": menu_move(t, "pc", PARTY[0], to)}, key="pc", group=C_OWN, meta={"dest": to})
    came = [n for n in C_OWN if east_room(o, n)]; stayed = [n for n in D_OWN if not o.moved_doc(n)]
    return t.verdict(o, [("Player8C's two in the east room", len(came) == 2, f"came: {came}"), ("Player8D's two stayed", len(stayed) == 2, f"stayed: {stayed}"),
                         ("the monster stayed", not o.moved_doc(MON), "")])


@check("S17.c", S, "The east door shut: 'No route there: a door is shut.', nobody moves", path="state", kind="HARD", scenario="shut", pages=("gm", "pc", "pd"))
def c(t):
    follow(t, {USER["pa"]: False, USER["pb"]: False, USER["pc"]: True, USER["pd"]: True})
    to = pt(S, "dropE")
    o = t.act(lambda: {"menu": menu_move(t, "pc", PARTY[0], to)}, key="pc", group=PARTY, meta={"dest": to})
    ns = o.notice_texts(); mv = [n for n in PARTY + [MON] if o.moved_doc(n)]
    return t.verdict(o, [("a notice says a door is shut", any(re.search(r"door is shut|no route", x, re.I) for x in ns), f"{ns[:3]}"), ("nobody moved", not mv, f"moved: {mv}")],
                     guards=dict(account=False, notices_ok=(r"no route|door",)))


@check("S17.d", S, "The Follow tool on Player8C's toolbar: a sheep, orange while on; off it is the lone wolf", path="gpu", kind="HARD", pages=("gm", "pc"))
def d(t):
    follow(t, {USER["pc"]: True})
    js = """ui.controls.render({controls: ui.controls.control?.name ?? 'tokens'}); await new Promise(r=>setTimeout(r,400));
const b=document.querySelector('#scene-controls [data-tool="pentarynFollow"]'); if(!b) return JSON.stringify({found:false});
return JSON.stringify({found:true, cls:b.className, pressed:b.getAttribute('aria-pressed'), bg:getComputedStyle(b).backgroundColor, tip:b.dataset.tooltip||b.getAttribute('aria-label')||''});"""
    on = t.rig.ev("pc", js)
    t.rig.ev("gm", "await game.users.get(%s).setFlag('pentaryn-movement','follow',false); return 1" % json.dumps(USER["pc"])); time.sleep(0.8)
    off = t.rig.ev("pc", js)
    t.say(f"on: {on}; off: {off}")
    sheep = on.get("found") and "pm-sheep" in on.get("cls", "") and on.get("pressed") == "true"
    orange = bool(re.match(r"rgba?\((2[3-5]\d), ?(1[2-6]\d), ?(\d{1,2})", on.get("bg", "")))
    wolf = off.get("found") and "pm-wolf" in off.get("cls", "") and off.get("pressed") != "true"
    ok = sheep and orange and wolf
    return {"ok": ok, "num": None, "unit": None, "note": f"on={on} off={off}"[:600], "conds": [("sheep, pressed", sheep, on), ("orange", orange, on.get("bg")), ("wolf when off", wolf, off)], "expected": "sheep on orange; wolf off"}
