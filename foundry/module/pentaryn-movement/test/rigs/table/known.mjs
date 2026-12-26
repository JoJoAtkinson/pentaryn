/**
 * What the open bugs of FOUND.md look like to the judge, so that a run of many seeds counts them apart and shows what
 * is new. Never for a named case: one that shows an open bug is marked with it, any other that fails has something new. An entry leaves with its bug. `is(fail)`: does this complaint (judge.mjs: { rule, text, ... }) look like it?
 */
export const KNOWN = [];
export const looksLike = f => KNOWN.find(k => k.is(f))?.id ?? null;
