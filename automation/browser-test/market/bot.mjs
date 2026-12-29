// Party market tests: the headless GM's hands. The bodies in bodies/ run on its page through the bridge's own control channel (JSON lines on 127.0.0.1:31414, the
// tool eval-js), so setup, reset, teardown and the fingerprint need no browser and no login. The bridge logs every script, never an answer: a password is made on that page and
// comes back in the answer only, and lives in `passwords` here until this process ends.
import net from "node:net";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { L } from "./layout.mjs";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const BODIES = Object.fromEntries(["setup", "reset", "teardown", "fingerprint", "books"].map(n => [n, readFileSync(join(HERE, "bodies", `${n}.js`), "utf8")]));

/** One eval-js on the headless GM's page; answers what the script returned. As one text: the tool cuts deep objects off. */
export function onBot(body, params = {}, { purpose, timeoutMs = 60_000 } = {}) {
  const script = `return JSON.stringify(await (async P => {\n${body}\n})(${JSON.stringify(params)}) ?? null);`, id = randomUUID();
  return new Promise((done, no) => {
    const socket = net.connect({ port: 31414, host: "127.0.0.1" });
    let got = "";
    socket.setEncoding("utf8");
    const fail = why => { socket.destroy(); no(new Error(`the headless GM's page did not answer (${why}); see make foundry-headless-status`)); };
    socket.setTimeout(timeoutMs + 5000, () => fail("time out"));
    socket.on("error", err => fail(err.message));
    socket.on("connect", () => socket.write(`${JSON.stringify({ id, method: "call_tool", params: { name: "eval-js", args: { script, purpose: purpose ?? "party market tests", timeoutMs }, client: { pid: process.pid, ppid: process.ppid } } })}\n`));
    socket.on("data", chunk => {
      got += chunk;
      const end = got.indexOf("\n");
      if (end < 0) return;
      socket.destroy();
      try {
        done(unwrap(JSON.parse(got.slice(0, end))));
      } catch (err) {
        no(err);
      }
    });
  });
}

/** The tool's answer is text with JSON in it. */
function unwrap({ result, error }) {
  if (error) throw new Error(`bridge: ${error.message ?? JSON.stringify(error)}`);
  const text = result?.content?.[0]?.text ?? result, out = typeof text === "string" ? JSON.parse(text) : text;
  if (out?.ok === false && "phase" in out) throw new Error(`on the headless GM's page: ${out.error?.message ?? JSON.stringify(out.error ?? out)}`);
  const value = out && typeof out === "object" && "result" in out ? out.result : out;
  return typeof value === "string" ? JSON.parse(value) : value;
}

const passwords = new Map();

/** New passwords for these logins, once in this process. Never printed, never stored. A GM login is made anew instead: an Assistant GM may not change another one's password. */
export async function openLogins(users) {
  const need = users.filter(u => !passwords.has(u));
  if (!need.length) return;
  const made = await onBot(`
    const out = {};
    for (const id of P.need) {
      const gm = P.gms.find(g => g.user === id);
      if (gm) {
        const old = game.users.get(id), password = foundry.utils.randomID(32);
        for (let n = 0; n < 40 && old?.active; n++) await new Promise(r => setTimeout(r, 250));
        if (old?.active) throw new Error(old.name + " is still connected: close that page first");      // deleted while connected, it would keep everybody from logging in
        if (old) await old.delete();
        await User.create({ _id: id, name: gm.login, role: CONST.USER_ROLES.ASSISTANT, password, color: "#7f8c8d", flags: { world: { zzMarket: true } } }, { keepId: true });
        out[id] = password;
        continue;
      }
      const user = game.users.get(id), password = foundry.utils.randomID(32);
      if (user?.flags.world?.zzMarket !== true) throw new Error(id + " is no login of the market tests: run setup");
      await user.update({ password });
      out[id] = password;
    }
    return out;`, { need, gms: Object.values(L.GMS) }, { purpose: "party market tests: a new password for the ZZ logins of this run" });
  for (const [id, password] of Object.entries(made)) passwords.set(id, password);
}
/** The GM logins go again at the end of a run; a page that has just closed takes a moment to be gone. */
export const closeLogins = () => onBot(`
  const left = [];
  for (const { user: id } of P.gms) {
    const user = game.users.get(id);
    for (let n = 0; n < 40 && user?.active; n++) await new Promise(r => setTimeout(r, 250));
    if (user?.active) left.push(user.name); else if (user) await user.delete();
  }
  return left;`, { gms: Object.values(L.GMS) }, { purpose: "party market tests: remove the two GM logins of this run" });
export const passwordOf = user => passwords.get(user) ?? "";

export const setup = () => onBot(BODIES.setup, { L }, { purpose: "party market tests: setup of the ZZ test bed" });
export const reset = (S = {}) => onBot(BODIES.reset, { L, S }, { purpose: "party market tests: back to the start state S0" });
export const teardown = go => onBot(BODIES.teardown, { L, go }, { purpose: go ? "party market tests: remove the ZZ test bed" : "party market tests: list what teardown would remove" });
export const fingerprint = () => onBot(BODIES.fingerprint, { L }, { purpose: "party market tests, read-only: fingerprint of the real heroes, piles, stock and log" });
