/**
 * Pentaryn Movement — the clock: the server's time as well as this page can know it. Core's own averages a few pings and
 * can be 200 ms off for half a minute; here the quickest of the last questions counts, for its answer had least on its way.
 */
const KEEP = 12, EVERY = 60000;
let samples = [], timer = null, tell = null;

const best = list => list.reduce((a, b) => (b.trip < a.trip ? b : a));
/** Server time, ms. Before the first answer: core's. */
export const now = () => (samples.length ? performance.now() + best(samples).off : game.time.serverTime);
/** This page's round trip to the server of late, ms. */
export const trip = () => (samples.length ? best(samples.slice(-4)).trip : 100);

async function ask() {
  const from = performance.now(), { serverTime } = await new Promise(ok => { game.socket.emit("time", ok); }), to = performance.now();
  const last = { trip: to - from, off: serverTime - (from + to) / 2 }, was = samples.length ? best(samples) : last;
  // (Two honest answers cannot be so far apart: this page's own count stood still, or leapt, as the machine slept.)
  samples = [...(Math.abs(last.off - was.off) > last.trip + was.trip ? [] : samples), last].slice(-KEEP);
}
const round = async n => { for (let i = 0; i < n; i++) await ask(); tell?.(); };
/** The line is back: one question at once. */
export const again = () => round(1);
/** `told`: called after each round of questions. */
export async function start(told) {
  tell = told;
  timer = setInterval(() => void round(3), EVERY);
  timer.unref?.();
  await round(5);
}
export function stop() { clearInterval(timer); samples = []; tell = null; }
