/**
 * Pentaryn Stash — the desk every relayed write passes, one at a time (README "Two sessions / who
 * writes"). ADAPTER: the only file that touches the records on the GM users.
 *
 * A request reaches every tab of the GM login that writes (settings.mjs `writer`). Each tab puts it in its own
 * queue, looks for a record of it, and stakes one with its socket id; the tab still named there a moment later does the writing,
 * the others wait for its answer. A record left open belongs to a tab that is gone: the next one here,
 * or the writer at login, finishes it, or drops it when nothing of it had arrived.
 */

import { MODULE, MOVE_OPTION, goesBefore, isGiving, isMove, no, receiversOf, stillToDo, withoutReceivers } from "./stash-core.mjs";
import { flagPath, readFlag } from "./lib/flags.mjs";

/** ms: stake, how long a stake stands before it counts; poll; orphan, how long an open record may stand still;
 *  patience, how old a request may be (the asking client gives up after 10 s); keep, finished records: how long a repeated request gets
 *  its answer again, and how long "Marwen already took it" and "Somebody already took that" are known. */
export const TIMING = Object.freeze({ stake: 250, poll: 100, orphan: 4000, patience: 9000, keep: 600000 });

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const pathOf = (id, key = "") => flagPath(MODULE, `intents.${id}${key}`);
const rowsOf = d => JSON.stringify([d.create, d.raise, d.reduce, d.coins, d.mark, d.unmark, d.flags]);
const isOpen = r => r.record.state !== "done";
/** How many rows of a record or a decision give somebody something. */
const gives = d => d.create.length + d.raise.length + d.coins.filter(c => c.side === "in").length;
/** Every actor whose things, coins or flags a record writes. */
const actorsOf = r => new Set([r.from, r.pile?.actor, ...r.create.map(c => c.to), ...r.raise.map(x => x.to), ...r.coins.map(c => c.doc), ...(r.flags ?? []).map(f => f.actor)]
  .filter(Boolean).map(uuid => uuid.split(".Item.")[0]));

/** Every record on every GM user (the writer can change half-way), oldest first. */
function records() {
  return [...game.users].filter(u => u.isGM)
    .flatMap(user => Object.values(readFlag(user, MODULE, "intents") ?? {}).filter(r => r?.v === 1).map(record => ({ user, record })))
    .sort((a, b) => goesBefore(a.record, b.record));
}

const find = id => records().find(r => r.record.id === id) ?? null;

/**
 * @param {object} deps
 * @param {object} deps.log
 * @param {() => boolean} [deps.isWriter]  does this page's login write now?
 * @param {() => Promise} [deps.first]  before everything that is written here: finishes the buys left open (plan-deal.mjs)
 * @param {object} deps.seen  the world, as core/settle.mjs stillToDo asks for it
 * @param {(record, d, note: object|null) => Promise} deps.give  @param {(record, d) => Promise} deps.takeAway
 *   the two halves; note: an operation to write last of all in the first
 * @param {(record, lost: string[]) => Promise<object>} deps.after  History, chat, the emptied pile;
 *   must be safe to repeat; returns the answer
 */
export function makeDesk({ log, isWriter = () => true, seen, give, takeAway, after, first: before = async () => {}, timing = TIMING }) {
  let queue = null, inLine = 0, stopped = false;
  /** Ids of open records this page could not finish: they hold up their own characters only, and are tried again by resume(). */
  const aside = new Set();
  /**
   * One after the other. A request that took long to get here came to a page that stood still, maybe with another tab of
   * this GM beside it that has answered long ago: it hears first what was done meanwhile, or it would write old numbers.
   */
  async function line(fn, asked = Date.now()) {
    const late = Date.now() - asked > timing.poll;
    inLine++;
    try {
      return await (queue ??= new foundry.utils.Semaphore(1)).add(async () => {
        if (late) await sleep(timing.poll);
        if (!stopped && !isWriter()) return no("CONFLICT");             // while this waited, another login became the writer
        if (!stopped) await before();
        return stopped ? new Promise(() => {}) : fn();
      });
    } finally {
      inLine--;
    }
  }
  const tab = () => game.socket?.id ?? "";
  const write = (user, id, changes) => user.update(changes, { [MOVE_OPTION]: id });
  /** Is this open record of ours still in our name? */
  const isMine = r => r !== null && isOpen(r) && r.record.tab === tab();
  /** Does its record say that everything was given? */
  const noted = id => find(id)?.record.given === true;
  /** Has any of it been written, by whichever tab? Only things and coins count: planning flags again does no harm. */
  const begun = ({ record }) => isMove(record) && stillToDo(record, seen, { given: noted(record.id) }).action !== "undo";
  const drop = ({ user, record }) => write(user, record.id, { [pathOf(record.id)]: _del });

  /**
   * After a wait begun at `since`: a page that stood still for long wakes to its own timers and replies before it
   * hears what the others did meanwhile. Shorter ones do not matter: no other tab takes a record over before
   * `orphan`, and a hidden tab's timers are always up to a second late.
   */
  const caughtUp = async since => {
    if (Date.now() - since > timing.orphan / 2) await sleep(timing.poll);
  };
  /** Give a stake the time to be seen, and to be lost to another tab's. */
  async function stand() {
    const since = Date.now();
    await sleep(timing.stake);
    await caughtUp(since);
  }

  async function store(record) {
    const old = Object.values(readFlag(game.user, MODULE, "intents") ?? {}).filter(r => r.state === "done" && Date.now() - r.at > timing.keep);
    await write(game.user, record.id, { ...Object.fromEntries(old.map(r => [pathOf(r.id), _del])), [pathOf(record.id)]: _replace({ ...record, tab: tab() }) });
  }

  /**
   * Write whatever the record still needs, looking at the world again after every write. A page held up
   * in the middle (a scene drawing) knows an old world: when a write took longer than a stake stands, it
   * hears what has come in, and stops (`null`) if another tab has taken the record over or closed it.
   *
   * With a batch that gives everything goes a note on the record: a copy used up before the next tab takes over
   * was given all the same. Read once, before the first look: the tab that gives sees for itself what came of it. When another
   * module vetoes a copy, only the note is written and it is taken back here; that copy counts as given only if
   * this tab goes before that.
   */
  async function settle({ user, record }, start) {
    const stuck = new Set(), lost = new Set(), given = noted(record.id);
    let d = stillToDo(record, seen, { start, given });
    for (let n = 0; d.action === "finish"; n++) {
      if (n >= 12) throw new Error(`${record.kind} ${record.id} does not settle`);
      for (const uuid of d.lost) lost.add(uuid);
      const giving = isGiving(d), before = rowsOf(d), sent = Date.now();
      try {
        if (giving) await give(record, d, gives(d) && gives(d) === gives(record) ? { action: "update", documentName: "User", parent: null, updates: [{ _id: user.id, [pathOf(record.id, ".given")]: true }] } : null);
        else await takeAway(record, d);
      } catch (err) {
        log.warn(`${record.kind}: a write was refused, looking again`, err);
      }
      if (Date.now() - sent > timing.stake) {
        await sleep(timing.poll);
        if (!isMine(find(record.id))) return null;
      }
      const now = stillToDo(record, withoutReceivers(seen, record, stuck), { given });
      // nothing at all came of it: some other module will not have it. It stays where it is
      if (giving && now.action === "finish" && rowsOf(now) === before) {
        if (!isMove(record)) return { action: "done", lost: [] };
        for (const uuid of [...receiversOf(d), ...d.flags.map(f => f.actor)]) stuck.add(uuid);
        for (const uuid of receiversOf(d)) lost.add(uuid);
        if (receiversOf(d).size) await write(user, record.id, { [pathOf(record.id, ".given")]: _del });
      }
      d = stillToDo(record, withoutReceivers(seen, record, stuck), { given });
    }
    for (const uuid of d.lost) lost.add(uuid);
    return { action: d.action, lost: [...lost] };
  }

  /** @returns {Promise<{ how: "finished"|"undone", answer: object }|null>}  null: it is another tab's now, or closed */
  async function finish({ user, record }, { start = false } = {}) {
    const settled = await settle({ user, record }, start);
    if (!settled) return null;
    const { action, lost } = settled;
    if (action === "undo") {
      await drop({ user, record });
      return { how: "undone", answer: no("CONFLICT") };
    }
    const answer = await after(record, lost);
    await write(user, record.id, { [pathOf(record.id, ".state")]: "done", [pathOf(record.id, ".result")]: _replace(answer) });
    return { how: "finished", answer };
  }

  /**
   * An open record: wait while its tab is at it; once it has stood still too long, take it over.
   * @returns {Promise<"finished"|"undone"|null>}  null: its own tab closed it, or somebody else took it
   */
  async function closed({ user, record }) {
    if (record.tab !== tab()) {
      const until = Date.now() + timing.orphan;
      while (Date.now() < until) {
        await sleep(timing.poll);
        const now = find(record.id);
        if (!now || !isOpen(now) || now.record.tab !== record.tab) return null;
      }
      await write(user, record.id, { [pathOf(record.id, ".tab")]: tab() });
      await stand();
    }
    const mine = find(record.id);
    if (!isMine(mine)) return null;
    const { how = null } = await finish(mine) ?? {};
    if (how) log.info(`${record.kind}: ${how} a move left open`, { ids: [record.id], by: record.by });
    return how;
  }

  /** `closed`, for a record that may be past closing here: the server refuses a write every time. */
  async function tryClose(open) {
    try {
      return await closed(open);
    } catch (err) {
      aside.add(open.record.id);
      log.error(`${open.record.kind}: could not finish the move ${open.record.id}, left open`, err);
      return null;
    }
  }

  const waiting = () => records().filter(r => isOpen(r) && !aside.has(r.record.id));
  /** A plan, unless it writes to somebody a record set aside does too: the numbers of the two would undo each other. */
  function apart(planned) {
    const its = planned.record && actorsOf(planned.record);
    return its && records().some(r => isOpen(r) && aside.has(r.record.id) && !its.isDisjointFrom(actorsOf(r.record))) ? { answer: no("CONFLICT") } : planned;
  }

  const same = (a, b) => JSON.stringify({ ...a, tab: null }) === JSON.stringify({ ...b, tab: null });

  /**
   * One request. `plan()` reads the world and answers at once: `{ answer }` when there is nothing to
   * write, else `{ record }`. It runs again when the stake stands, so what is written fits the world as
   * it is then.
   */
  async function serve({ id, by }, plan, asked) {
    const late = () => Date.now() - asked > timing.patience;
    while (!late()) {
      const known = find(id);
      if (known && known.record.by !== by) return no("CONFLICT");          // somebody else's request id
      if (known && !isOpen(known)) return known.record.result;
      const [first] = waiting();
      if (first) {
        await tryClose(first);
        continue;
      }
      const planned = apart(plan());
      if (!planned.record) return planned.answer;
      // a request nobody has a record of cannot have moved anything yet: an old id again, or its copy or stamp made
      // beforehand. Taken for its own, the giver would lose what nobody gets
      if (begun(planned)) return no("CONFLICT");
      await store(planned.record);
      await stand();
      const mine = find(id);
      if (!isMine(mine)) continue;
      // our stake came in over that of a slower tab which had begun to write: a new plan would see the things
      // where they are now and share out what the giver still has once more. Finish what is stored (`closed`)
      if (begun(mine)) continue;
      // two requests at the same moment in two tabs: the older first, unless the other is being written already
      if (waiting().some(r => r.record.id !== id && (goesBefore(r.record, mine.record) < 0 || begun(r)))) {
        await drop(mine);
        continue;
      }
      const now = apart(plan());
      if (!now.record) {
        await drop(mine);
        return now.answer;
      }
      if (!same(now.record, mine.record)) {
        const since = Date.now();
        await store(now.record);
        await caughtUp(since);
        if (!isMine(find(id))) continue;
      }
      const done = await finish({ user: game.user, record: now.record }, { start: true });
      if (done) return done.answer;
    }
    return no("CONFLICT");
  }

  return {
    log,
    /**
     * Serve one request (`{ id, by }`: the sender's user id) in its turn; `dryRun` only plans, and waits for nobody.
     * `asked`: when it was sent. What waited on the way here (a page still loading) counts toward `patience` too.
     */
    async ask(request, plan, { dryRun = false, asked = Date.now() } = {}) {
      if (dryRun) {
        const known = find(request.id);
        const { record, answer } = known?.record.by === request.by && !isOpen(known) ? { answer: known.record.result } : plan();
        const out = record?.answer ?? answer;
        return out.ok ? { ...out, dryRun: true } : out;
      }
      return line(() => serve(request, plan, asked), asked);
    },

    /**
     * Run `fn` in this queue without a record: for what repeats without harm (one key, an absolute value) or is one
     * batch the server takes only once. Every open record is finished first, as for a request, so `fn` sees a world
     * nobody is in the middle of changing. `dryRun`: `fn` only plans, and waits for nobody.
     * @template T
     * @param {{ asked?: number, dryRun?: boolean }} request
     * @param {() => T|Promise<T>} fn
     * @returns {Promise<T|{ ok: false, code: "CONFLICT" }>}  CONFLICT: a record stays open, it waited too long, or another login writes now
     */
    async alone({ asked = Date.now(), dryRun = false }, fn) {
      if (dryRun) {
        const out = await fn();
        return out.ok ? { ...out, dryRun: true } : out;
      }
      return line(async () => {
        while (Date.now() - asked <= timing.patience) {
          const [first] = waiting();
          if (!first) return records().some(isOpen) ? no("CONFLICT") : fn();
          await tryClose(first);
        }
        return no("CONFLICT");
      }, asked);
    },

    /**
     * This page takes something for written that the server has not: nothing more is planned on it, and it loads again.
     * Who waits in the queue hears nothing, and is told to look before asking again (TIMEOUT).
     */
    stop(why) {
      stopped = true;
      log.warn(`${why}. This page loads again`);
      foundry.utils.debouncedReload();
    },

    /** Finish or drop every open record. */
    async resume({ dryRun = false } = {}) {
      const out = { finished: [], undone: [] };
      if (dryRun) {
        for (const { record } of records().filter(isOpen)) (stillToDo(record, seen, { given: noted(record.id) }).action === "undo" ? out.undone : out.finished).push(record.id);
        return out;
      }
      return line(async () => {
        aside.clear();
        for (const open of waiting()) {
          const how = await tryClose(open);
          if (how) out[how].push(open.record.id);
        }
        return out;
      });
    },

    /** Is a request being served, or waiting to be? */
    busy: () => inLine > 0,
    /** Finished records still kept, oldest first: claim and loot read off them who took a thing that is gone. */
    done: () => records().filter(r => !isOpen(r)).map(r => r.record),
    /** Ids of open ones. */
    open: () => records().filter(isOpen).map(r => r.record.id),
  };
}
