/** One page about a run of many cases, made without anybody's help: per category, then the failures by cause. Markdown that reads as text. */
import { grouped } from "./causes.mjs";
import { KEYS, KINDS } from "./kinds.mjs";

const share = (n, of) => (of ? `${((100 * n) / of).toFixed(1)} %` : "-");
const W = 45;
const pad = (s, n) => String(s).padStart(n);

/** The categories: how many ran, failed, how many of those are new, and what passes that did not. */
export function table(list) {
  // (Only where something could not be played: how many cases wait for the module, neither passed nor failed.)
  const waits = list.some(x => x.result.waiting), rows = KEYS.map(k => [k, list.filter(x => x.kind === k)]).filter(([, l]) => l.length);
  const line = (name, l) => { const n = v => l.filter(x => x.verdict === v).length, bad = l.filter(x => !x.result.ok && !x.result.waiting).length, ran = l.length - n("waiting"); return `| ${name.padEnd(W)} | ${pad(ran, 5)} | ${pad(bad, 6)} | ${pad(share(bad, ran), 6)} | ${pad(n("new"), 3)} | ${pad(n("fixed"), 11)} |${waits ? ` ${pad(n("waiting"), 7)} |` : ""}`; };
  return [`| ${"category".padEnd(W)} |   run | failed |  share | new | now passing |${waits ? " not run |" : ""}`, `|${"-".repeat(W + 2)}|------:|-------:|-------:|----:|------------:|${waits ? "--------:|" : ""}`,
    ...rows.map(([k, l]) => line(`${k}: ${KINDS[k].title}`, l)), line("all", list)].join("\n");
}

/**
 * The failures by cause, new ones first: how many, where, the smallest example and how to play them again. `small`:
 * cause id -> { scenario, file } made as small as it goes; `most`: how many causes to tell; `extra`: what else the commands need.
 */
export function causes(list, { small = new Map(), most = 12, extra = "" } = {}) {
  const failed = list.filter(x => !x.result.ok && !x.result.waiting), all = grouped(failed), fresh = g => g.all.some(x => x.verdict === "new");
  const order = [...all.filter(fresh), ...all.filter(g => !fresh(g))], out = [];
  for (const g of order.slice(0, most)) {
    const kinds = Object.entries(Object.groupBy(g.all, x => x.kind)).map(([k, l]) => `${k} ${l.length}`).join(", "), isNew = g.all.filter(x => x.verdict === "new").length;
    const s = small.get(g.id), example = g.all.toSorted((a, b) => size(a.result.scenario) - size(b.result.scenario))[0];
    out.push(`### ${g.id}: ${g.all.length} ${g.all.length === 1 ? "case" : "cases"}${isNew ? `, ${isNew} new` : ", none new"}`, "", `${g.rule}: ${g.text}`, "",
      `- in: ${kinds}`, `- like: ${g.all.slice(0, 6).map(x => x.name).join(", ")}${g.all.length > 6 ? ", ..." : ""}`,
      s ? `- smallest: \`${command(`--case ${s.file}${extra}`)}\`: ${inWords(s.scenario)}` : `- one: \`${command(`${again(example.name)}${extra}`)}\`: ${inWords(example.result.scenario)}`,
      `- all of them: \`${command(`--cause ${g.id}${extra}`)}\``, "");
  }
  if (order.length > most) out.push(`And ${order.length - most} more causes with ${order.slice(most).reduce((n, g) => n + g.all.length, 0)} cases.`, "");
  return out.join("\n");
}

/** The one way in, with these options. */
export const command = (options = "") => `make foundry-movement-rig RIG=table${options.trim() ? ` ARGS="${options.trim()}"` : ""}`;
export const again = name => (/^(seed|ask) /.test(name) ? `--${name}` : /^[a-z]+:h?\d+$/.test(name) ? `--seed ${name}` : `--case ${name}`);
/** What was not run, by what it lacks, each case named: [] where everything was. */
export function notRun(list) {
  const by = Object.groupBy(list.filter(x => x.result.waiting), x => x.result.waiting.join(", "));
  return Object.entries(by).map(([what, l]) => `Not run, neither passed nor failed: ${l.length} for want of ${what} (${l.map(x => x.name).join(", ")}).`);
}
const size = s => (s ? s.steps.length * 10 + (s.seats?.length ?? 1) * 3 + (s.world?.add?.length ?? s.world?.heroes ?? 8) : 1e9);

/** A scenario in a line. */
function inWords(s) {
  if (!s) return "";
  const map = s.map?.sim ? `${s.map.sim} ${s.map.seed}` : s.map?.art ? `${s.key?.map ?? "a map"}, a picture` : /\n/.test(s.map) ? "a drawing" : s.map;
  const steps = s.steps.map(x => `${x.who} ${x.do}${x.do === "door" ? (x.open ? " open" : " shut") : ""}${x.token ? ` ${x.token}` : ""}${x.with?.length ? ` with ${x.with.length} more` : ""}${x.at !== undefined ? ` at ${Math.round(x.at)}` : ""}`).join(", ");
  return `${map}; ${steps}; line ${s.latency ?? 20}${s.jitter ? `+${s.jitter}` : ""} ms${s.cpu > 0.25 ? ", a slow page" : ""}`;
}
