/**
 * Pentaryn Movement — the API manifest. PURE DATA: node imports it without a Foundry stub,
 * describe() reports it, and buildApi() refuses to load when it and api.mjs drift apart.
 *
 * Every published path from before the migration keeps its signature (`legacy: true`). `core` (the
 * pure module) is published unlisted, as a frozen copy.
 */

import { CONTRACT, MODULE, NS, VERSION } from "./movement-core.mjs";

export const MANIFEST = Object.freeze({
  module: MODULE,
  namespace: NS,
  version: VERSION,
  contract: CONTRACT,
  flagScope: MODULE,
  rows: [
    {
      path: "status",
      params: [{ name: "opts", type: "{ sceneId?: string | Scene } | string | Scene", optional: true,
        doc: "a scene id or Scene, bare or as opts.sceneId; default: the viewed scene" }],
      returns: "{ policy, combatOnScene, allowed, reason, wish, ghost, ownedOnTop, patched: { drag, keyboard }, "
        + "sceneId, version, settings: { <key>: scope }, combatExempt: string[] }",
      gm: false, writes: false, legacy: true,
      doc: "Why ghost is or isn't on for this client on a scene (opts.sceneId, default the viewed one): the GM "
        + "policy, whether a combat there stops ghosting, this client's button (wish), whether the two core methods "
        + "are wrapped, every setting key with its scope (ghost and ownedOnTop are client settings), and combatExempt: the ids "
        + "of your tokens there that may ghost through the fight (incorporeal feat or the GM's flag; [] when no fight blocks).",
    },
    {
      path: "ghostFor",
      params: [{ name: "token", type: "Token placeable | TokenDocument" }],
      returns: "boolean",
      gm: false, writes: false, legacy: true,
      doc: "Is ghost movement in effect for that token on this client (a player, owner, button on, allowed)? "
        + "Always false on a GM client.",
    },
    {
      path: "combatActive",
      params: [{ name: "sceneId", type: "string | Scene", optional: true,
        doc: "a scene id or a Scene; default: the viewed scene" }],
      returns: "boolean",
      gm: false, writes: false, legacy: true,
      doc: "Does a combat stop ghosting on that scene? An active or started encounter counts on its linked scene once it has a "
        + "visible combatant or has started, and on every scene with a visible combatant when it is unlinked or started. "
        + "Hidden combatants do not count.",
    },
    {
      path: "setGhost",
      params: [
        { name: "on", type: "boolean | Actor | Token | TokenDocument | uuid | id | exact name",
          doc: "a boolean: your own button (legacy); a creature reference: the GM's ghost-in-combat override for it" },
        { name: "opts", type: "{ combat: boolean }", optional: true,
          doc: "with a creature reference only: combat true sets flags.pentaryn-movement.ghostInCombat, false takes it away" },
      ],
      returns: "Promise<void> (boolean) | Promise<{ ok, uuid, name, ghostInCombat, feat } | { ok: false, code, reason }> (reference)",
      gm: false, writes: true, legacy: true,
      sideEffects: ["setting pentaryn-movement.ghost (client)", "flags.pentaryn-movement.ghostInCombat (actor; GM, reference form)"],
      doc: "setGhost(true|false): switch ghost on or off for yourself, like the player's button (player clients only: on a GM "
        + "client, and so from the MCP bridge, it sets the GM's own client setting, which changes nothing for players). "
        + "setGhost(creature, { combat }): GM only — let that creature's owner ghost it during a fight (the actor flag "
        + "ghostInCombat; a token's synthetic actor keeps it on that token, where false is stored, so that it overrides the world actor); "
        + "NOT_GM, NOT_FOUND, AMBIGUOUS, BAD_ARGS or INTERNAL (the write failed) as a refusal object. A feat named Incorporeal Passage / "
        + "Incorporeal Movement / Ethereal grants the same without the flag; ghostInCombat in the answer is true where either does.",
    },
    {
      path: "setPolicy",
      params: [{ name: "value", type: '"off" | "exploration" | "always"', doc: "anything else means exploration" }],
      returns: "Promise",
      gm: true, writes: true, legacy: true,
      sideEffects: ["setting pentaryn-movement.ghostPolicy (world)", "setting pentaryn-movement.ghostPolicyLast (world)"],
      doc: "GM: set the player ghost policy. Rejects with Error('GM only') on a player client (legacy: a throw, "
        + "not a refusal object). A mode other than off is also remembered for the GM toolbar button.",
    },
    {
      path: "pinsUnderTokens",
      params: [{ name: "scene", type: "Scene | string", optional: true,
        doc: "a Scene or a scene id; default: the viewed scene" }],
      returns: "{ noteId, label, tokenId, tokenName, playerOwned }[]",
      gm: false, writes: false, legacy: true,
      doc: "Map pins whose centre sits under a visible token (owned-on-top makes them unclickable for that "
        + "player); player-owned tokens first. A pin limited to other scene levels than the token's is skipped. "
        + "[] without a scene or for an unknown scene id.",
    },
    {
      path: "inspect",
      params: [{ name: "ref", kind: "actor", type: "Actor | Token | TokenDocument | uuid | id | exact name",
        doc: "a creature; a token gives its own (synthetic) actor" }],
      returns: "{ uuid, name, flag, feat, ghostInCombat }",
      gm: false, writes: false,
      throws: ["NOT_FOUND", "AMBIGUOUS", "BAD_ARGS"],
      since: "0.2.0",
      doc: "Read-only ghost-in-combat state of one creature, plain JSON: flag (the GM override flags.pentaryn-movement.ghostInCombat), "
        + "feat (the incorporeal feat's name, or null) and ghostInCombat (either grants it). Options are ignored.",
    },
    {
      path: "stop",
      params: [{ name: "ref", kind: "token", type: "Token | TokenDocument | uuid | id | exact name", doc: "a walking token" }],
      returns: "boolean (whether there was a walk to end) | { ok: false, code, reason } (a bad ref)",
      gm: false, writes: true,
      since: "0.4.0",
      sideEffects: ["Token positions"],
      doc: "What a click on a walking token does: whoever gave the order, and a GM, end it for everybody in it; anybody else ends his own token's walk. Everybody stops where he is.",
    },
    {
      path: "leaderOf",
      params: [{ name: "ref", kind: "token", type: "Token | TokenDocument | uuid | id | exact name", doc: "any token" }],
      returns: "string | null (a token id on the same scene)",
      gm: false, writes: false,
      throws: ["NOT_FOUND", "AMBIGUOUS", "BAD_ARGS"],
      since: "0.13.0",
      doc: "Whom this token follows: by \"Follow me\", or, never told otherwise, whoever summoned it if it walks or flies.",
    },
    {
      path: "followersOf",
      params: [
        { name: "ref", kind: "token", type: "Token | TokenDocument | uuid | id | exact name", doc: "any token" },
        { name: "opts", type: "{ level?: string }", optional: true, doc: "level: a level id; who followed it while it stood there (default: where it stands)" },
      ],
      returns: "string[] (token ids on the same scene)",
      gm: false, writes: false,
      throws: ["NOT_FOUND", "AMBIGUOUS", "BAD_ARGS"],
      since: "0.13.0",
      doc: "Who comes along when this token moves: those who follow it and those who follow them, on its floor, the hidden ones not. pentaryn-portals takes them along.",
    },
    {
      path: "loose",
      params: [
        { name: "scene", type: "Scene | string (id)", doc: "where they go" },
        { name: "tokens", type: "TokenDocument[]", optional: true, default: "[]", doc: "who goes there" },
      ],
      returns: "boolean",
      gm: false, writes: false,
      since: "0.13.0",
      doc: "Does nothing hold these tokens to the grid on that scene: the movement help is on, the scene has squares, no fight is on there, and none of them is in an encounter? pentaryn-portals asks before it puts them somewhere.",
    },
    {
      path: "follow",
      params: [
        { name: "ref", kind: "token", type: "Token | TokenDocument | uuid | id | exact name", doc: "a token you own" },
        { name: "leader", type: "Token | TokenDocument | uuid | id | exact name | null", doc: "whom it follows from now on; null: nobody" },
      ],
      returns: "Promise<boolean> (whether it was written) | { ok: false, code, reason } (a bad ref)",
      gm: false, writes: true,
      throws: ["NOT_FOUND", "AMBIGUOUS", "BAD_ARGS"],
      since: "0.13.0",
      sideEffects: ["flags.pentaryn-movement.leader (token)"],
      doc: "\"Follow me\" and \"Stop following\", the buttons on a token's controls. false: you do not own it, or it would follow itself in a circle. "
        + "A bad leader rejects, with one of the codes; a leader's name or id is looked for on the token's own scene.",
    },
    {
      path: "fileWrongMove",
      params: [],
      returns: "Promise<pentaryn-feedback submit's answer: { ok: true, id, status } | { ok: false, code, reason }>",
      gm: false, writes: true,
      since: "0.8.0",
      sideEffects: ["a bug report queued on this user and filed by the GM (pentaryn-feedback)"],
      doc: "What the \"That move was wrong\" key (Alt+W by default) does: files the orders, stops and token moves this page heard of in the last ten seconds "
        + "as a Bug through pentaryn-feedback. NO_FEEDBACK when that module is not active.",
    },
    {
      path: "command",
      params: [{ name: "opts", type: '{ how: "here" | "follow" | "ahead" | "one" | "converge", x: number, y: number, token?: string }', doc: "a point of the viewed map (pixels); token (a token id on the viewed map): whom \"one\" sends, which of mine goes \"here\", or the creature the GM's selected \"converge\" on" }],
      returns: "Promise<{ ok, id, going: [name], stays: [{ name, why }], reason }>", gm: false, writes: true,
      since: "0.13.0",
      sideEffects: ["Token positions: each written by the page of its own player, else the active GM's; converge: all by the page of the GM who asked, in one write"],
      doc: "Ask for a move: here (me, and who follows me), follow (the party behind me), ahead (the party without me), one, or converge (GM: the selected tokens "
        + "each find their way to the point, or surround the creature `token`; one write, so one Ctrl+Z). Everybody starts at once and rests round "
        + "the point, clear of the others where there is room; whoever stays is named to you with the reason. In a fight players drag: every call of "
        + "theirs is refused, and the GM's goes on whole squares, warned when too far. A player's way uses only ground he has explored or can see; "
        + "toward the rest it goes as far as that does. ok is false when nobody goes; another how, or for here an id that is not on the map, moves nobody.",
    },
    {
      path: "plan",
      params: [{ name: "opts", type: '{ how: "here" | "follow" | "ahead" | "one" | "converge", x: number, y: number, token?: string, over?: () => boolean }', doc: "as command(); over: asked now and then; true: the plan is given up" }],
      returns: "Promise<{ ok, reason, walkers: [{ token, name, way: [{ x, y }], length, left?, lead?, why? }], stays: [{ token, name, reason }], asks: [{ token, name }] }>", gm: false, writes: false,
      since: "0.13.0",
      doc: "What command() would do now; sends nothing. way: the middles of the token in pixels; length in the map's units; left, in a fight: what is left "
        + "of his movement after this way (below 0: too far); why he ends short: door or dark.",
    },
    {
      path: "moveMenu",
      params: [{ name: "point", type: "{ x, y }" }, { name: "opts", type: "{ changed: () => void }", optional: true }],
      returns: "{ items, close() } | null", gm: false, writes: false,
      doc: "The movement lines of pentaryn-pins' right-click menu at a scene point; changed() is called when a line's text does. null on a map without a square grid, for a point that is no point, or when there is no line for this user.",
    },
    {
      path: "keepsSelection",
      params: [{ name: "token", type: "Token" }],
      returns: "boolean", gm: false, writes: false,
      since: "0.13.0",
      doc: "Does a right-click on this token (without Shift) keep the GM's selection and open our menu? A GM with two or more tokens selected, this one not, "
        + "with the movement help on, a square grid and pentaryn-pins active.",
    },
    {
      path: "answer",
      params: [{ name: "go", type: "boolean" }],
      returns: "boolean (whether there was a card)", gm: false, writes: true,
      sideEffects: ["with go: command({ how: \"here\" }) for the card's hero"],
      doc: "Answer this client's open cat card: Go or Stay.",
    },
    {
      path: "setMode",
      params: [{ name: "mode", type: '"follow" | "ask" | "never"' }, { name: "user", type: "User | id | name", optional: true }],
      returns: "Promise<mode>", gm: false, writes: true,
      throws: ["BAD_ARGS", "NOT_GM", "NOT_FOUND", "AMBIGUOUS"],
      sideEffects: ["flags.pentaryn-movement.follow (own user; a GM: the user given)"],
      doc: "This user's Follow mode: follow (sheep), ask (cat: a card asks first) or never (wolf). With user, for a GM only, "
        + "that user's, online or not. Rejects: BAD_ARGS for another mode; NOT_GM, NOT_FOUND or AMBIGUOUS for the user.",
    },
    {
      path: "selftest",
      params: [],
      returns: "{ ok, checks: [{ label, ok, detail }] }",
      gm: false, writes: false,
      doc: "Live smoke checks after a sync: published, settings readable, Foundry's methods wrapped, hooks registered.",
    },
  ],
  flags: { writes: ["flags.pentaryn-movement.ghostInCombat", "flags.pentaryn-movement.follow", "flags.pentaryn-movement.leader"], reads: [] },
  unlisted: ["core"],
});
