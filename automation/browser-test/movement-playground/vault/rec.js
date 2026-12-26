// MV: page-side recorder for the vault matrix (pentaryn-movement 0.12, plan movement-party-2026-12 §6.3). Injected over
// CDP (harness /eval), never module code. Records per frame the drawn position of every "ZZ " token, every move each
// client sees (moveToken: who, when, waypoints), notifications, console errors and the module's telemetry.
if (window.MV?.v === 12) return "mv ok (already)";
const MV = window.MV = { v: 12, on: false, ups: [] };
window.addEventListener("pointerup", e => { if (MV.on && e.button === 0) MV.ups.push(NOW()); }, true);
const NOW = () => performance.now();
const isZZ = n => /^ZZ /.test(n ?? "");
const errs = []; const notes = []; const moves = [];
const oerr = console.error;
console.error = function (...a) { try { errs.push({ t: NOW(), text: a.map(x => x?.stack ?? x?.message ?? String(x)).join(" ").slice(0, 1600) }); } catch (e) {} return oerr.apply(this, a); };
window.addEventListener("error", e => errs.push({ t: NOW(), text: "window.error " + e.message }));
window.addEventListener("unhandledrejection", e => errs.push({ t: NOW(), text: "rejection " + String(e.reason?.stack ?? e.reason?.message ?? e.reason).slice(0, 1600) }));
let inN = 0; const N = ui.notifications;
for (const name of ["notify", "info", "warn", "error"]) { const o = N[name]; if (!o || o.__mv) continue; const f = function (...a) {
  if (!inN) { try { let m = typeof a[0] === "string" ? a[0] : (a[0]?.message ?? String(a[0])); try { if (game.i18n.has(m)) m = game.i18n.localize(m); } catch (e) {} notes.push({ t: NOW(), type: name === "notify" ? (a[1] ?? "info") : name, text: String(m).replace(/<[^>]+>/g, "").slice(0, 300) }); } catch (e) {} }
  inN++; try { return o.apply(this, a); } finally { inN--; } }; f.__mv = true; N[name] = f; }
Hooks.on("moveToken", (doc, movement, opts, uid) => { if (!MV.on || !isZZ(doc.name) || doc.parent?.id !== canvas.scene?.id) return;   // this scene only (another job moves its own ZZ tokens elsewhere)
  moves.push({ t: NOW(), id: doc.id, n: doc.name, by: game.users.get(uid)?.name ?? uid, wp: (movement.passed?.waypoints ?? []).concat(movement.pending?.waypoints ?? []).map(w => [Math.round(w.x), Math.round(w.y), w.action ?? null]),
    dest: movement.destination ? [Math.round(movement.destination.x), Math.round(movement.destination.y)] : null, origin: movement.origin ? [Math.round(movement.origin.x), Math.round(movement.origin.y)] : null, method: movement.method ?? null }); });
const queries = [];
{ const P = foundry.documents.User.prototype; if (!P.__mvQ) { const oq = P.query; P.query = async function (n, d, o) { const rec = { t: NOW(), n, to: this.name, stops: d?.stops?.map(s => [s.tokenId, s.at, s.to ?? null]), moves: d?.moves?.map(m => m.tokenId) };
  if (MV.on) queries.push(rec); try { const r = await oq.call(this, n, d, o); rec.r = r?.results ? r.results.map(x => [x.tokenId, x.code]) : (r?.code ?? r?.ok); rec.rt = NOW(); return r; } catch (e) { rec.err = String(e); throw e; } }; P.__mvQ = true; } }
MV.start = function () { queries.length = 0;
  errs.length = 0; notes.length = 0; moves.length = 0; this.ups = []; this.fr = []; this.gaps = []; this.t0 = NOW(); this.w0 = Date.now(); this.on = true; this.rafs = 0;
  const last = new Map(); let lastRaf = NOW();
  const tick = () => { if (!this.on) return; const p = NOW(); this.rafs++; if (p - lastRaf > 60) this.gaps.push([Math.round(p - this.t0), Math.round(p - lastRaf)]); lastRaf = p;
    for (const t of canvas.tokens.placeables) { if (!isZZ(t.name) || t.destroyed) continue; const x = Math.round(t.x), y = Math.round(t.y); const l = last.get(t.id);
      if (!l || l[0] !== x || l[1] !== y) { this.fr.push([Math.round(p - this.t0), t.id, x, y]); last.set(t.id, [x, y]); } }
    this.raf = requestAnimationFrame(tick); };
  this.raf = requestAnimationFrame(tick); return true; };
MV.stop = function () { this.on = false; cancelAnimationFrame(this.raf); const t0 = this.t0;
  let tele = null; try { const T = game.pentaryn.movement.telemetry({ seconds: 600 }); tele = { fallbacks: T.summary?.fallbacks ?? null, tripped: T.tripped ?? null, counts: T.summary?.counts ?? null }; } catch (e) { tele = { err: String(e) }; }
  let st = null; try { const S = game.pentaryn.movement.status(); st = { party: S.party, last: S.group?.last ? { mode: S.group.last.mode, reason: S.group.last.reason, shape: S.group.last.shape, stayed: S.group.last.stayed } : null, sliced: S.group?.sliced ?? null, tripped: S.assist?.tripped ?? null, told: S.group?.told ?? null, stop: S.stop ?? null }; } catch (e) { st = { err: String(e) }; }
  return JSON.stringify({ w0: this.w0, queries: queries.map(q => ({ ...q, t: Math.round(q.t - t0), rt: q.rt ? Math.round(q.rt - t0) : null })), ups: this.ups.map(u => Math.round(u - t0)), ms: Math.round(NOW() - t0), rafs: this.rafs, fr: this.fr, gaps: this.gaps, moves: moves.map(m => ({ ...m, t: Math.round(m.t - t0) })),
    notes: notes.map(n => ({ ...n, t: Math.round(n.t - t0) })), errs: errs.map(e => ({ ...e, t: Math.round(e.t - t0) })), tele, st }); };
MV.peek = () => moves.map(m => ({ t: Math.round(m.t - MV.t0), n: m.n, by: m.by }));
MV.busy = () => { if (MV.moving()) return true; try { const S = game.pentaryn.movement.status(); if ((S.party?.open ?? []).length) return true; if (S.group?.sliced?.state === "planning") return true; if ((S.group?.pending ?? []).length) return true; } catch (e) {} return false; };
MV.moving = () => canvas.tokens.placeables.some(t => isZZ(t.name) && (t.document.movement?.state === "pending" || t.animationContexts?.size > 0));
return "mv ok";
