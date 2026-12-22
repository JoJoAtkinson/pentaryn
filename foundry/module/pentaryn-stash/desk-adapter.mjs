/**
 * Pentaryn Stash — the desk every relayed write passes, one at a time (README "Two sessions / who
 * writes"). ADAPTER: the only file that touches the records on the GM users.
 *
 * A request reaches every tab of the active GM. Each tab puts it in its own queue, looks for a record
 * of it, and stakes one with its socket id; the tab still named there a moment later does the writing,
 * the others wait for its answer. A record left open belongs to a tab that is gone: the next one here,
 * or the active GM at login, finishes it, or drops it when nothing of it had arrived.
 */

import { MODULE, MOVE_OPTION, goesBefore, isGiving, isMove, no, receiversOf, stillToDo, withoutReceivers } from "./stash-core.mjs";
import { flagPath, readFlag } from "./lib/flags.mjs";

/** ms: stake, how long a stake stands before it counts; poll; orphan, how long an open record may stand still;
 *  patience, how long a request may wait here (the asking client gives up after 10 s); keep, finished records. */
export const TIMING = Object.freeze({ stake: 250, poll: 100, orphan: 4000, patience: 9000, keep: 600000 });

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const pathOf = (id, key = "") => flagPath(MODULE, `intents.${id}${key}`);
const rowsOf = d => JSON.stringify([d.create, d.raise, d.reduce, d.coins, d.flags]);
const isOpen = r => r.record.state !== "done";

/** Every record on every GM user (the active GM can change half-way), oldest first. */
function records() {
  return [...game.users].filter(u => u.isGM)
    .flatMap(user => Object.values(readFlag(user, MODULE, "intents") ?? {}).filter(r => r?.v === 1).map(record => ({ user, record })))
    .sort((a, b) => goesBefore(a.record, b.record));
}

const find = id => records().find(r => r.record.id === id) ?? null;

/**
 * @param {object} deps
 * @param {object} deps.log
 * @param {object} deps.seen  the world, as core/settle.mjs stillToDo asks for it
 * @param {(record, d) => Promise} deps.give  @param {(record, d) => Promise} deps.takeAway  the two halves
 * @param {(record, lost: string[]) => Promise<object>} deps.after  History, chat, the emptied pile;
 *   must be safe to repeat; returns the answer
 */
export function makeDesk({ log, seen, give, takeAway, after, timing = TIMING }) {
  let queue = null;
  const line = fn => (queue ??= new foundry.utils.Semaphore(1)).add(fn);
  const tab = () => game.socket?.id ?? "";
  const write = (user, id, changes) => user.update(changes, { [MOVE_OPTION]: id });
  /** Is this open record of ours still in our name? */
  const isMine = r => r !== null && isOpen(r) && r.record.tab === tab();
  /** Has any of it been written, by whichever tab? */
  const begun = ({ record }) => isMove(record) && stillToDo(record, seen).action !== "undo";
  const drop = ({ user, record }) => write(user, record.id, { [pathOf(record.id)]: _del });

  async function store(record) {
    const old = Object.values(readFlag(game.user, MODULE, "intents") ?? {}).filter(r => r.state === "done" && Date.now() - r.at > timing.keep);
    await write(game.user, record.id, { ...Object.fromEntries(old.map(r => [pathOf(r.id), _del])), [pathOf(record.id)]: _replace({ ...record, tab: tab() }) });
  }

  /**
   * Write whatever the record still needs, looking at the world again after every write. A page held up
   * in the middle (a scene drawing) knows an old world: when a write took longer than a stake stands, it
   * hears what has come in, and stops (`null`) if another tab has taken the record over or closed it.
   */
  async function settle(record, start) {
    const stuck = new Set(), lost = new Set();
    let d = stillToDo(record, seen, { start });
    for (let n = 0; d.action === "finish"; n++) {
      if (n >= 12) throw new Error(`${record.kind} ${record.id} does not settle`);
      for (const uuid of d.lost) lost.add(uuid);
      const giving = isGiving(d), before = rowsOf(d), sent = Date.now();
      try {
        await (giving ? give : takeAway)(record, d);
      } catch (err) {
        log.warn(`${record.kind}: a write was refused, looking again`, err);
      }
      if (Date.now() - sent > timing.stake) {
        await sleep(timing.poll);
        if (!isMine(find(record.id))) return null;
      }
      const now = stillToDo(record, withoutReceivers(seen, record, stuck));
      // nothing at all came of it: some other module will not have it. It stays where it is
      if (giving && now.action === "finish" && rowsOf(now) === before) {
        if (!isMove(record)) return { action: "done", lost: [] };
        for (const uuid of [...receiversOf(d), ...d.flags.map(f => f.actor)]) stuck.add(uuid);
        for (const uuid of receiversOf(d)) lost.add(uuid);
      }
      d = stillToDo(record, withoutReceivers(seen, record, stuck));
    }
    for (const uuid of d.lost) lost.add(uuid);
    return { action: d.action, lost: [...lost] };
  }

  /** @returns {Promise<{ how: "finished"|"undone", answer: object }|null>}  null: it is another tab's now, or closed */
  async function finish({ user, record }, { start = false } = {}) {
    const settled = await settle(record, start);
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
      await sleep(timing.stake);
    }
    const mine = find(record.id);
    if (!isMine(mine)) return null;
    const { how = null } = await finish(mine) ?? {};
    if (how) log.info(`${record.kind}: ${how} a move left open`, { ids: [record.id], by: record.by });
    return how;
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
      const [first] = records().filter(isOpen);
      if (first) {
        try {
          await closed(first);
        } catch (err) {
          log.error(`${first.record.kind}: could not finish a move left open`, err);
          await sleep(timing.poll);
        }
        continue;
      }
      const planned = plan();
      if (!planned.record) return planned.answer;
      // a request nobody has a record of cannot have moved anything yet: an old id again, or its copy or stamp made
      // beforehand. Taken for its own, the giver would lose what nobody gets
      if (begun(planned)) return no("CONFLICT");
      await store(planned.record);
      await sleep(timing.stake);
      const mine = find(id);
      if (!isMine(mine)) continue;
      // our stake came in over that of a slower tab which had begun to write: a new plan would see the things
      // where they are now and share out what the giver still has once more. Finish what is stored (`closed`)
      if (begun(mine)) continue;
      // two requests at the same moment in two tabs: the older first, unless the other is being written already
      if (records().some(r => isOpen(r) && r.record.id !== id && (goesBefore(r.record, mine.record) < 0 || begun(r)))) {
        await drop(mine);
        continue;
      }
      const now = plan();
      if (!now.record) {
        await drop(mine);
        return now.answer;
      }
      if (!same(now.record, mine.record)) await store(now.record);
      const done = await finish({ user: game.user, record: now.record }, { start: true });
      if (done) return done.answer;
    }
    return no("CONFLICT");
  }

  return {
    /** Serve one request (`{ id, by }`: the sender's user id) in its turn; `dryRun` only plans, and waits for nobody. */
    async ask(request, plan, { dryRun = false } = {}) {
      if (dryRun) {
        const known = find(request.id);
        const { record, answer } = known?.record.by === request.by && !isOpen(known) ? { answer: known.record.result } : plan();
        const out = record?.answer ?? answer;
        return out.ok ? { ...out, dryRun: true } : out;
      }
      const asked = Date.now();
      return line(() => serve(request, plan, asked));
    },

    /** Finish or drop every open record. */
    async resume({ dryRun = false } = {}) {
      const out = { finished: [], undone: [] };
      if (dryRun) {
        for (const { record } of records().filter(isOpen)) (stillToDo(record, seen).action === "undo" ? out.undone : out.finished).push(record.id);
        return out;
      }
      return line(async () => {
        for (const open of records().filter(isOpen)) {
          try {
            const how = await closed(open);
            if (how) out[how].push(open.record.id);
          } catch (err) {
            log.error(`${open.record.kind}: could not finish a move left open`, err);
          }
        }
        return out;
      });
    },

    /** Finished records still kept, oldest first. */
    done: () => records().filter(r => !isOpen(r)).map(r => r.record),
    /** Ids of open ones. */
    open: () => records().filter(isOpen).map(r => r.record.id),
  };
}
