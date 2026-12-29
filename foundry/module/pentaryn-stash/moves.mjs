/**
 * Pentaryn Stash — feature: everything that writes, on the active GM (plan 2.2, 2.3, 2.6, 4, 5).
 *
 * Each move is a `plan`: it reads the party and the pile as plain data, asks the same check the
 * window greys its buttons with (core/claim.mjs), and says what to write as a record. The desk
 * (desk-adapter.mjs) stakes, writes and closes it, exactly once whoever is looking. Nothing here needs
 * a canvas: the active GM is usually the headless bot, on another scene.
 *
 * The plans: plan-flags.mjs (flags only) and plan-hands.mjs (things and coins that change hands), made
 * with plan-parts.mjs; the pile they read: pile-cut.mjs. Here: the desk they go through, its last step,
 * and the feature.
 *
 * The party market and the Party tab need no record. plan-market.mjs (the lists), plan-deal.mjs (buy, Undo) and
 * plan-party.mjs (the ticks) write by themselves, alone on the desk; what they read: market-cut.mjs.
 */

import { hashId, isEmptied, no, yes } from "./stash-core.mjs";
import { recordHistory, writing } from "./settings.mjs";
import { makeDesk } from "./desk-adapter.mjs";
import { partyCut } from "./party-adapter.mjs";
import { pilesReady, shareUpdate } from "./pile-adapter.mjs";
import { deleteToken, docAt, give, seen, takeAway, whisper } from "./write-adapter.mjs";
import { isActiveGM } from "./lib/election.mjs";
import { setGroup, share, tell, unshare } from "./plan-flags.mjs";
import { claim, fund, loot, withoutLost } from "./plan-hands.mjs";
import { pileCut } from "./pile-cut.mjs";
import { marketNow } from "./market-cut.mjs";
import { sellSet, wishAdd, wishSet } from "./plan-market.mjs";
import { buy, settleDeals, undo } from "./plan-deal.mjs";
import { firstTicks, tickSet } from "./plan-party.mjs";

/**
 * The moves, on one desk.
 * @param {object} log
 * @param {{ timing?: object, history?: (events: object[]) => Promise }} [opts]  tests give each of their tabs its own
 */
export function makeMoves(log, { timing, history = recordHistory } = {}) {
  /** Safe to repeat: events by id, the line by id, a deleted pile is not there to delete. */
  async function after(record, lost) {
    const { answer, events, chat } = withoutLost(record, lost);
    const step = async (what, fn) => {
      try {
        await fn();
      } catch (err) {
        log.warn(`${record.kind}: ${what} failed, the move itself is done`, err);
      }
    };
    if (events.length) await step("history", () => history(events));
    if (chat) await step("chat", () => whisper(hashId("chat", record.id), { to: chat.whisper, content: chat.content }));
    if (!record.pile) return answer;
    const look = () => (record.pile.token ? pileCut(record.pile.token, null) : null);
    const goes = pile => pile?.goes === true && isEmptied(pile);
    const pile = look();
    const emptied = pile ? isEmptied(pile) : answer.emptied;
    if (goes(pile)) await step("deleting the empty pile", async () => {
      if (!await deleteToken(record.pile.token, record.id, () => goes(look()))) log.warn(`${record.pile.token} is not deleted: it holds something this page has not heard of. Reload the GM's page`);
    });
    return { ...answer, emptied };
  }

  /** The pile's own share records, from what was planned: the desk writes them once, with the coins. */
  function pileUpdate(record) {
    const actor = record.pile && docAt(record.pile.actor);
    if (!actor) return null;
    const raw = id => actor.items.get(id)?.toObject();
    const pieces = to => [...record.create.filter(c => c.to === to && c.source && !c.parent).map(c => [c.source, c.quantity]),
      ...record.raise.filter(r => r.to === to).flatMap(r => r.parts.map(p => [p.source, p.take]))]
      .map(([id, quantity]) => ({ raw: raw(id), quantity })).filter(i => i.raw);
    const taken = record.answer.got.map(g => ({ who: `Actor.${g.id}`, items: pieces(`Actor.${g.id}`), coins: g.coins }));
    return shareUpdate(actor, taken, { emptied: record.answer.emptied });
  }

  const desk = makeDesk({ log, seen, give, after, timing, first: () => settleDeals(desk), takeAway: (record, d) => takeAway(record, d, pileUpdate(record)) });
  const at = plan => (request, by) => desk.ask({ id: request.requestId, by: by.sender.id }, () => plan(request, by, desk), { dryRun: request.dryRun === true, asked: by.asked });
  const alone = write => (request, by) => desk.alone({ asked: by.asked, dryRun: request.dryRun === true }, () => write(request, by, desk));
  return {
    share: at(share), unshare: at(unshare), tell: at(tell), claim: at(claim), loot: at(loot), setGroup: at(setGroup),
    "purse.put": at(fund("put")), "purse.take": at(fund("take")),
    "wish.add": alone(wishAdd), "wish.set": alone(wishSet), "sell.set": alone(sellSet), buy: alone(buy), undo: alone(undo), "party.set": alone(tickSet),
    /** Nothing of its own: the desk settles open buys before whatever it is asked. */
    settle: alone(async () => yes()),
    /** Finish or undo what a reload cut off, and the very first ticks of a world; the active GM only. Never throws. */
    async resume({ dryRun = false } = {}) {
      if (!dryRun && !isActiveGM()) return no("NOT_GM", { what: "resume" });
      try {
        if (!dryRun) await firstTicks();
        return yes(await desk.resume({ dryRun }));
      } catch (err) {
        log.error("resume", err);
        return no("INTERNAL", { what: "resume" });
      }
    },
    open: desk.open,
    busy: desk.busy,
  };
}

/** Undoes what install() listens to on the socket itself. */
let hangUp = null;

/**
 * socket.io forgets the reply to a write when the connection drops, and Foundry loads the page again only after
 * a gap of 5 s: after a shorter one the desk would wait for that reply for ever, and every request behind it. So
 * would the History list behind a line of notices.mjs, and the desk with it at its next move. No retry: this page
 * never heard of a write the server may have, would be told "already exists", and would take the receiver for one
 * who can have nothing. Loaded again, it sees the world as it is and finishes the move.
 */
function reloadWhenCut(busy) {
  let cut = false;
  const listeners = {
    disconnect: () => { cut ||= busy(); },
    connect: () => { if (cut) foundry.utils.debouncedReload(); },
  };
  for (const [name, fn] of Object.entries(listeners)) game.socket?.on(name, fn);
  hangUp = () => { for (const [name, fn] of Object.entries(listeners)) game.socket?.off?.(name, fn); };
}

export function install(reg, ctx) {
  const { open, busy, ...moves } = makeMoves(ctx.log);
  ctx.expose({
    partyCut, pileCut, marketNow, moves,
    checks: () => {
      const waiting = open();
      return [{ label: "item-piles can be read", ok: pilesReady() }, { label: "no move was left half done", ok: !waiting.length, detail: waiting.join(", ") || null }];
    },
  });
  // a GM's tab that goes in the middle of a move leaves it open: whoever is the active GM now closes it
  reg.on("userConnected", (user, connected) => {
    if (!connected && user.isGM && isActiveGM()) void moves.resume();
  }, { label: "moves: a GM left" });
  reloadWhenCut(() => busy() || writing());
}

export function uninstall() {
  hangUp?.();
  hangUp = null;
}
