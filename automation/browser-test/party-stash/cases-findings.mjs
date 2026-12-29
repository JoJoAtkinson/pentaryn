// L17 to L22: one case for each thing the player tester and the visual review found on 2026-12-22, so that it stays fixed. L23, L24: who is in the party, whose stash the GM sees.
import { CELLAR, LAYOUT, LOFT, hero, sleep, waitFor, census, has, qty } from "./lib.mjs";
import { ABCD, add, crafted, gem, names, potion, row, shared, waitDocs } from "./case-kit.mjs";

/* ── what the player tester and the visual review found ────────────────── */

add("L17", "A double click asks once and acts once: I'll carry it, Put in, Tell them, the sheet's icon", ["A", "B"],
  () => ({ heroes: { A: { items: [gem("ZZ Told Gem", { shared: ["A"] })], coins: { gp: 20 } }, B: { items: [{ k: "arrows", n: "ZZ Double Arrows", q: 10, shared: "all" }, { k: "purse", n: "Party Purse", shared: "all", coins: { gp: 3 } }, gem("ZZ Double Gem")] } } }),
  async t => {
    const a = t.p("A"), dialogs = () => a.ev(`return document.querySelectorAll(".pst-ask").length`);
    await a.openStash();
    for (const [i, gap] of [80, 180, 350].entries()) {
      await a.doubleClick(a.takeFinder(), { name: "ZZ Double Arrows", carrier: hero("B") }, "I'll carry it", { gap });
      await sleep(700);
      t.check(await dialogs() === 1, `two presses ${gap} ms apart: one question`, await dialogs());
      t.check(await a.ev(`return document.activeElement?.closest(".pst-ask") !== null && document.activeElement.name === "n"`), `${gap} ms: the keyboard is in the number box`);
      if (i < 2) { await a.key("Escape"); await waitFor(async () => await dialogs() === 0, "the question to go"); }
    }
    const top = await a.ev(`const q = document.querySelector(".pst-ask"), w = document.querySelector("#pentaryn-stash-window"); return Number(getComputedStyle(q).zIndex) > Number(getComputedStyle(w).zIndex)`);
    t.check(top, "and the question lies on top of the window that was pressed again");
    await t.shot("one-question", ["A"]);
    await a.answerQuantity(3);
    await waitDocs(t, x => qty(x, "A", "ZZ Double Arrows") === 3, "three arrows");
    await sleep(1200);
    let d = await t.docs();
    t.check(qty(d, "A", "ZZ Double Arrows") === 3 && qty(d, "B", "ZZ Double Arrows") === 7 && await dialogs() === 0, "3 moved, once", d.heroes);

    const purse = action => [x => document.querySelector(`#pentaryn-stash-window .pst-row button[data-action="${x}"]`), action];
    const money = async () => { const x = await t.docs(); return [x.heroes.A.coins.gp ?? 0, has(x, "B", "Party Purse")[0]?.coins.gp ?? 0]; };
    for (const [action, n, want] of [["purseIn", 5, [15, 8]]]) {
      await a.doubleClick(...purse(action), action);
      await sleep(700);
      t.check(await dialogs() === 1, `${action}: one question`, await dialogs());
      await a.type(() => document.querySelector('.pst-ask input[name="gp"]'), null, "the gold box", n);
      await a.click(a.okButton(), null, "OK");
      await waitFor(async () => JSON.stringify(await money()) === JSON.stringify(want), `${action} to land`).catch(() => {});
      await sleep(1000);
      t.check(JSON.stringify(await money()) === JSON.stringify(want) && await dialogs() === 0, `${action}: ${n} gp, once`, { have: await money(), want });
    }

    await a.clearMarks();
    await a.doubleClick(() => document.querySelector('#pentaryn-stash-window button[data-action="tell"]'), null, "Tell them");
    await sleep(700);
    t.check(await dialogs() === 1, "Tell them: one question", await dialogs());
    await a.click(() => document.querySelector('.pst-ask button[data-action="yes"]'), null, "Yes");
    await a.waitToast(/^Told/);
    await sleep(1000);
    const told = await a.toasts();
    t.check(told.length === 1 && told[0] === `Told ${hero("B")} about 1 thing.` && await dialogs() === 0, "one toast, which says how much", told);

    const b = t.p("B");
    await b.openSheet();
    for (const gap of [90, 450]) {
      await b.clearMarks();
      const id = await b.itemId("ZZ Double Gem");
      await b.doubleClick(x => game.actors.get(x.actor).sheet.element.querySelector(`li.item[data-item-id="${x.id}"] .pst-share`), { actor: b.def.hero, id }, "the share icon", { gap });
      await sleep(2000);
      const toasts = await b.toasts();
      d = await t.docs();
      t.check(has(d, "B", "ZZ Double Gem")[0].shared && toasts.length === 1 && toasts[0] === `Shared. ${hero("A")} can see it.`, `the icon pressed twice, ${gap} ms apart: shared, one toast`, { toasts, item: has(d, "B", "ZZ Double Gem")[0] });
      await b.rowIcon("ZZ Double Gem");
      const waiting = () => b.ev(`return document.querySelectorAll(".pst-share.pst-pending").length`);
      t.check(await waiting() === 1, "the pressed icon says it is on its way");
      await waitDocs(t, x => !has(x, "B", "ZZ Double Gem")[0].shared, "private again by a single press");
      await sleep(600);
      t.check(await waiting() === 0, "and no longer, once it is done");
    }
  });

add("L18", "A number typed without clicking replaces the one that is there; a wrong one stays in the dialog", ["A", "B"],
  () => ({ heroes: { B: { items: [{ k: "potion", n: "ZZ Secret Draught", hidden: "ZZ Cloudy Potion", code: "Q2", q: 12, shared: "all" }] } } }),
  async t => {
    const a = t.p("A"), open = () => a.ev(`return document.querySelector('.pst-ask input[name="n"]')?.value ?? null`);
    await a.openStash();
    await a.take("ZZ Cloudy Potion", { carrier: hero("B") });
    await waitFor(async () => (await open()) === "12", "the question with the whole stack in it");
    await sleep(300);
    await a.page.keyboard.type("121");
    t.check(await open() === "121", "typing replaces the 12", await open());
    for (const wrong of ["121", "0", "2.5", ""]) {
      await a.quantityDialog("9");
      await a.key("Backspace");
      await a.page.keyboard.type(wrong);
      await a.click(a.okButton(), null, "OK");
      await sleep(400);
      t.check(await open() === wrong, `"${wrong}" of 12: the question stays, nothing is lost`, await open());
      if (wrong === "121") await t.shot("too-many", ["A"]);
    }
    t.check(qty(await t.docs(), "B", "ZZ Secret Draught") === 12, "nothing moved yet");
    await a.quantityDialog("1");
    await a.key("Enter");
    await waitDocs(t, x => qty(x, "A", "ZZ Secret Draught") === 1, "one potion, by Enter");
    await sleep(800);
    const d = await t.docs();
    t.check(qty(d, "A", "ZZ Secret Draught") === 1 && qty(d, "B", "ZZ Secret Draught") === 11, "exactly the one asked for", d.heroes);
  });

add("L19", "A row dragged from the loot window onto a sheet or a bag: refused with a word, nothing doubled", ["A", "B"],
  () => ({ heroes: { A: { items: [{ k: "bag", n: "ZZ Drag Bag" }] } }, piles: [{ key: "Drag", spot: "pile", items: [gem("ZZ Once Shared", { shared: "all" }), gem("ZZ Never Shared")] }] }),
  async t => {
    const a = t.p("A"), before = census(await t.docs());
    await a.openPile(t.fx.piles.Drag);
    await a.openSheet();
    await a.ev(`Object.values(ui.windows)[0]?.setPosition({ left: 1000, top: 100 }); return true`);
    await sleep(400);
    const from = n => [...document.querySelectorAll(".item-piles-item-row[data-pd-item-uuid]")].find(r => r.innerText.includes(n))?.querySelector(".item-piles-name");
    for (const [name, onto, where] of [["ZZ Once Shared", ".inventory-element", "the sheet"], ["ZZ Never Shared", ".containers .container", "the bag's picture"]]) {
      await a.clearMarks();
      await a.drag(from, name, x => game.actors.get(x.id).sheet.element.querySelector(x.onto), { id: a.def.hero, onto }, `${name} onto ${where}`);
      await a.waitToast(/^Dragging does not take it\. Press Take…/).then(() => t.check(true, `${where}: a word on how to take it`), e => t.check(false, `${where}: told how to take it`, e.message));
    }
    await a.openBag("ZZ Drag Bag").catch(() => {});
    const bag = await a.itemId("ZZ Drag Bag");
    if (await a.ev(`return game.actors.get(A.actor).items.get(A.bag).sheet.rendered`, { actor: a.def.hero, bag })) {
      await a.ev(`game.actors.get(A.actor).items.get(A.bag).sheet.setPosition({ left: 300, top: 420 }); return true`, { actor: a.def.hero, bag });
      await a.clearMarks();
      await a.drag(from, "ZZ Never Shared", x => game.actors.get(x.actor).items.get(x.bag).sheet.element.querySelector(".window-content"), { actor: a.def.hero, bag }, "into the bag's own sheet");
      await a.waitToast(/^Dragging does not take it/).then(() => t.check(true, "the bag's sheet: refused too"), e => t.check(false, "the bag's sheet", e.message));
    } else t.note("bagSheet", "did not open");
    await sleep(1500);
    const after = await t.docs();
    t.check(JSON.stringify(census(after)) === JSON.stringify(before) && after.piles.Drag.items.length === 2, "every thing once, still in the pile", after);
    await t.shot("dragged", ["A"]);
    await a.closeWindows();
    await a.openPile(t.fx.piles.Drag);
    await a.click(from2 => [...document.querySelectorAll(".item-piles-item-row[data-pd-item-uuid]")].find(r => r.innerText.includes(from2))?.querySelector(".pd-loot-more"), "ZZ Never Shared", "Take…");
    await a.menuClick("Keep it");
    await waitDocs(t, x => has(x, "A", "ZZ Never Shared").length === 1 && x.piles.Drag.items.length === 1, "the button to move it").then(() => t.check(true, "and the button moves it"), e => t.check(false, "the button moves it", e.message));
  });

add("L20", "The share icon stands only where a press can work: not on an unpinned character's open sheet, back when pinned again", ["A", "B"],
  () => ({ heroes: { A: { items: [gem("ZZ Lit Gem", { shared: "all" }), gem("ZZ Faint Gem")] } } }),
  async t => {
    const a = t.p("A"), icons = () => a.ev(`return game.actors.get(A).sheet.element.querySelectorAll(".pst-share").length`, a.def.hero);
    await a.openSheet();
    t.check(await icons() === 2, "two icons to start", await icons());
    await t.gm.ev(`return (await game.pentaryn.pins.unpin(game.users.get(A))).ok`, LAYOUT.users.A.id);
    await waitFor(async () => await icons() === 0, "the icons to go").then(() => t.check(true, "unpinned: no icon to press in vain"), e => t.check(false, "unpinned: no icons", e.message));
    const menu = await a.itemMenu("ZZ Lit Gem");
    t.check(!menu.some(m => /Share with party|Make private/.test(m)), "nor a menu entry", menu);
    await a.key("Escape");
    await t.shot("unpinned", ["A"]);
    await t.gm.ev(`return (await game.pentaryn.pins.pin(game.users.get(A.user), { actor: game.actors.get(A.actor) })).ok`, { user: LAYOUT.users.A.id, actor: LAYOUT.users.A.hero });
    await waitFor(async () => await icons() === 2, "the icons to come back").then(() => t.check(true, "pinned: back, on the open sheet"), e => t.check(false, "pinned: icons back", e.message));
  });

const LONG = "ZZ Splint Armor of the Drowned Legion of Old Carrowmere and its Hinterlands";
add("L21", "What the window and the prompts look like, measured: both themes, a long name, a narrow window, the loot rows, the chat card", ["A", "B", "C"],
  () => ({ heroes: { A: { str: 8, items: [{ k: "junk", n: "ZZ Millstone", w: 200 }, gem("ZZ Told Gem", { shared: ["A"] })] },
    B: { items: [gem(LONG, { q: 3, shared: "all" }), { k: "potion", n: "ZZ Truename", hidden: "ZZ Cloudy Potion of Extraordinary and Quite Unreasonable Length and Colour", code: "Q2", q: 2, shared: "all" }, { k: "purse", n: "Party Purse", shared: "all", coins: { gp: 9 } }] },
    D: { at: ["loft", "D"], items: [gem("ZZ Far Gem", { shared: "all" })] } },
  piles: [{ key: "Looks", spot: "pile", items: [potion("ZZ Look Tonic", { q: 3 }), gem("ZZ Look Gem"), { k: "armor", n: LONG }], coins: { gp: 4 } }] }),
  async t => {
    const a = t.p("A");
    const measure = () => a.ev(`
      const root = document.querySelector("#pentaryn-stash-window"), box = e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
      const rows = [...root.querySelectorAll(".pst-item > .pst-row")].map(r => {
        const text = r.querySelector(".pst-text"), inside = e => !e || (e.getBoundingClientRect().right <= text.getBoundingClientRect().right + 1 && e.getBoundingClientRect().width > 0);
        const sub = r.querySelector(".pst-sub");
        return { name: r.querySelector(".pst-name").textContent.slice(0, 24), qty: inside(r.querySelector(".pst-qty")), code: inside(r.querySelector(".pst-code")), face: Math.round(box(r.querySelector("img.pst-carrier")).l), subCut: sub.scrollWidth > sub.clientWidth + 1, h: Math.round(box(r).h) };
      });
      const strip = root.querySelector(".pst-strip"), names = [...strip.querySelectorAll(".pst-member:not(.pst-far) .pst-who")];
      const bar = strip.offsetHeight - strip.clientHeight, who = names.map(n => box(n).b);
      return { width: Math.round(box(root).w), rows, who: [...strip.querySelectorAll(".pst-member")].map(m => m.querySelector(".pst-who").textContent + (m.classList.contains("pst-far") ? " (far)" : "")),
        namesClear: Math.max(...who) <= box(strip).b - bar + 1, tools: ["input.pst-search", ".pst-switch"].map(s => Math.round(box(root.querySelector(s)).w)), lines: [...root.querySelectorAll(".pst-line")].filter(l => l.offsetHeight).length };`);
    for (const theme of ["dark", "light"]) {
      await a.theme(theme);
      await a.openStash();
      await a.ev(`foundry.applications.instances.get("pentaryn-stash-window").setPosition({ width: 620 }); return true`);
      await sleep(500);
      const m = await measure(), s = await a.stash();
      t.check(m.rows.every(r => r.qty && r.code), `${theme}: number and code of a long name are in view`, m.rows);
      t.check(new Set(m.rows.map(r => r.face)).size === 1, `${theme}: every portrait in one column, the purse's too`, m.rows.map(r => [r.name, r.face]));
      t.check(row(s, "ZZ Far Gem")?.sub === `0.1 lb · ${hero("D")} is not here today.`, `${theme}: a far row says the name once, with the reason`, row(s, "ZZ Far Gem"));
      t.check(m.who.slice(0, 4).join() === [hero("A"), hero("B"), hero("C"), "Party"].join() && m.who.slice(4).every(n => n.endsWith("(far)")), `${theme}: oneself, those in reach, the party, then the rest`, m.who);
      t.check(m.lines === 2, `${theme}: two lines under the strip`, m.lines);
      await t.shot(`stash-${theme}`, ["A"]);
      await a.click(a.takeFinder(), { name: LONG, carrier: hero("B") }, "I'll carry it");
      await sleep(600);
      const ok = await a.ev(`const f = document.querySelector(".pst-ask .form-footer"); return { back: getComputedStyle(f).backgroundColor, text: getComputedStyle(f.querySelector("button")).color }`);
      t.check(/rgba\(0, 0, 0, 0\)|transparent/.test(ok.back), `${theme}: no black bar behind OK`, ok);
      await t.shot(`ask-${theme}`, ["A"]);
      await a.key("Escape");
      await sleep(400);
      await a.click(() => document.querySelector('#pentaryn-stash-window button[data-action="tell"]'), null, "Tell them");
      await sleep(600);
      const bars = await a.ev(`return [...document.querySelectorAll(".pst-ask .form-footer")].map(f => getComputedStyle(f).backgroundColor)`);
      t.check(bars.length === 1 && bars.every(b => /rgba\(0, 0, 0, 0\)|transparent/.test(b)), `${theme}: nor behind Yes and No`, bars);
      await t.shot(`tell-${theme}`, ["A"]);
      await a.key("Escape");
      await sleep(400);
      if (theme === "dark") {
        const red = await a.contrast("#pentaryn-stash-window .pst-overs");
        t.note("redOnDark", red);
        const colour = await a.ev(`return getComputedStyle(document.querySelector("#pentaryn-stash-window .pst-overs")).color`);
        t.check(colour === "rgb(255, 123, 123)" && (red === null || red >= 4.5), "the red words are light enough on the dark theme", { colour, red });
        for (const w of [480, 200]) {
          await a.ev(`foundry.applications.instances.get("pentaryn-stash-window").setPosition({ width: A }); return true`, w);
          await sleep(300);
          const small = await measure();
          t.check(small.width === 480 && small.tools[0] >= 150 && small.tools[1] >= 150 && small.namesClear && small.rows.every(r => r.qty && r.code), `asked for ${w} px wide: 480, search and switch whole, names clear of the scrollbar`, small);
        }
        await t.shot("narrow", ["A"]);
        await a.ev(`foundry.applications.instances.get("pentaryn-stash-window").setPosition({ width: 620 }); return true`);
      }
      await a.click(n => [...document.querySelectorAll("#pentaryn-stash-window .pst-row")].find(r => r.querySelector(".pst-name").textContent === n)?.querySelector(".pst-text"), LONG, "a row's name", { button: "right" });
      await sleep(1300);
      t.check(await a.ev(`return !!document.querySelector("#context-menu") && !game.tooltip.tooltip.classList.contains("active")`), `${theme}: no tooltip over the row's menu`);
      await a.click(() => document.querySelector("#pentaryn-stash-window .window-title"), null, "the title, to close the menu");
      await a.click(() => document.querySelector('#pentaryn-stash-window .pst-tab[data-tab="history"]'), null, "History");
      await a.waitStash(x => x.onHistory, "History");
      t.check((await measure()).lines === 0, `${theme}: no empty lines above History`);
      await t.shot(`history-${theme}`, ["A"]);
      await a.click(() => document.querySelector('#pentaryn-stash-window .pst-tab[data-tab="stash"]'), null, "the Stash tab");
      await a.waitStash(x => !x.onHistory, "the Stash tab");
      await a.closeStash();
      await a.openPile(t.fx.piles.Looks);
      const loot = await a.ev(`return {
        rows: [...document.querySelectorAll(".item-piles-item-row[data-pd-item-uuid]")].map(r => { const b = r.querySelector(".pd-loot-more").getBoundingClientRect(), n = r.querySelector(".item-piles-name").getBoundingClientRect(), all = r.getBoundingClientRect(); return { name: r.innerText.trim().slice(0, 12), h: Math.round(all.height), take: Math.round(b.width), beside: b.left >= n.right - 1 && b.top < all.bottom && all.right - b.right < 20 }; }),
        extra: [...document.querySelectorAll(".pd-stash-window footer button, .pd-stash-window a.item-piles-clickable")].filter(e => e.offsetWidth).map(e => e.innerText.trim()) }`);
      t.check(loot.rows.length === 3 && loot.rows.every(r => r.beside && r.take < 90 && r.h <= 48), `${theme}: Take… at the end of the item's own line`, loot.rows);
      t.check(loot.extra.join() === "Share the load,I'll carry it,Keep it,Leave", `${theme}: our three buttons and Leave, no Config Update, no Add currency`, loot.extra);
      await a.click(() => document.querySelector(".pd-loot-more"), null, "Take…");
      await sleep(1300);
      t.check(await a.ev(`return !!document.querySelector("#context-menu") && !game.tooltip.tooltip.classList.contains("active")`), `${theme}: no tooltip over the Take… menu`);
      await t.shot(`loot-${theme}`, ["A"]);
      if (theme === "light") {
        await a.menuClick("I'll carry it");
        await waitFor(async () => (await a.chat()).length > 0, "the chat line");
        await a.ev(`ui.sidebar.changeTab("chat", "primary"); ui.sidebar.expand(); return true`);
        const card = await waitFor(() => a.ev(`const m = [...document.querySelectorAll(".chat-message")].filter(e => e.querySelector(".pst-chat") && e.offsetHeight).at(-1); return m?.innerText ?? null`), "the card in the log");
        t.check(/carries what was in/.test(card) && !/\bTo:/.test(card) && !card.includes("ZZ Stash GM"), "the card says what happened, not whom it went to", card);
        await t.shot("chat-card", ["A"]);
        await a.ev(`ui.sidebar.collapse(); return true`);
      } else await a.click(() => document.querySelector(".item-pile-inventory .window-title, .pd-stash-window .window-title"), null, "the title, to close the menu").catch(() => {});
      await a.closeLoot();
    }
  });

add("L22", "Losing a race is said in a sentence that fits: one left, none left, somebody took that", ["A", "B", "C"],
  () => ({ heroes: { C: { items: [{ k: "arrows", n: "ZZ Last Arrows", q: 5, shared: "all" }] } }, piles: [{ key: "Race", spot: "pile", items: [gem("ZZ Race Opal"), gem("ZZ Race Agate")] }] }),
  async t => {
    const a = t.p("A");
    await a.openStash();
    for (const [left, words] of [[1, "There is only 1 left."], [0, "There is none left."]]) {
      await t.gm.ev(`await game.actors.get(A.hero).items.get(A.id).update({ "system.quantity": 5 }); return true`, { hero: LAYOUT.users.C.hero, id: t.fx.items.C["ZZ Last Arrows"] });
      await a.waitStash(s => row(s, "ZZ Last Arrows")?.qty === 5, "five of them");
      await a.clearMarks();
      await a.take("ZZ Last Arrows", { carrier: hero("C") });
      await a.quantityDialog(3);
      await t.gm.ev(`await game.actors.get(A.hero).items.get(A.id).update({ "system.quantity": A.left }); return true`, { hero: LAYOUT.users.C.hero, id: t.fx.items.C["ZZ Last Arrows"], left });
      await sleep(500);
      await a.click(a.okButton(), null, "OK");
      await a.waitToast(new RegExp(words.replace(".", "\\."))).then(() => t.check(true, words), async () => t.check(false, words, await a.toasts()));
    }
    await a.closeStash();
    for (const k of ["A", "B"]) { await t.p(k).openPile(t.fx.piles.Race); await t.p(k).clearMarks(); }
    const more = n => [...document.querySelectorAll(".item-piles-item-row[data-pd-item-uuid]")].find(r => r.innerText.includes(n))?.querySelector(".pd-loot-more");
    const keep = l => [...document.querySelectorAll(".context-item")].find(e => e.textContent.trim() === l);
    for (const k of ["A", "B"]) await t.p(k).click(more, "ZZ Race Opal", "Take…");
    await sleep(500);
    await Promise.all(["A", "B"].map(k => t.p(k).hover(keep, "Keep it", "Keep it")));
    await Promise.all(["A", "B"].map(k => t.p(k).press()));
    const d = await waitDocs(t, x => ["A", "B"].some(k => has(x, k, "ZZ Race Opal").length), "one of them to get it");
    const winner = ["A", "B"].find(k => has(d, k, "ZZ Race Opal").length), loser = winner === "A" ? "B" : "A";
    await t.p(loser).waitToast(/^Somebody already took that\.$/).then(() => t.check(true, "the other: Somebody already took that."), async () => t.check(false, "the other: Somebody already took that.", await t.p(loser).toasts()));
    await sleep(800);
    t.check(census(await t.docs())["ZZ Race Opal"] === 1, "one opal", census(await t.docs()));
    // nobody took it: the GM's side has never seen it there
    const unseen = await crafted(t.p("A"), `api.loot({ pile: ${JSON.stringify(t.fx.piles.Race.token)}, mode: "keep", items: ["zzNeverSeen00000"] })`);
    t.check(unseen.code === "ALREADY_LOOTED" && unseen.reason === "The GM's side doesn't see that in the pile. If it is still there, ask the GM to reload.", "a thing no loot is on record for: the GM's side does not see it", unseen);
    await t.shot("race", ["A", "B"]);
  });

/* ── who is in the party ───────────────────────────────────────────────── */

const faces = s => s.members.map(m => m.name.slice(-1) + (m.out ? "-" : "")).sort().join();
const tabOf = (p, tab) => p.click(x => document.querySelector(`#pentaryn-stash-window .pst-tab[data-tab="${x}"]`), tab, `the tab ${tab}`);
/** The Party tab: `[letter, ticked, the line under the name]` of everybody on it. */
const ticks = p => p.ev(`return [...document.querySelectorAll("#pentaryn-stash-window [data-person]")].map(r => [r.querySelector(".pst-name").textContent.trim().slice(-1), r.querySelector('[data-action="tick"]').getAttribute("aria-checked") === "true", r.querySelector(".pst-sub").textContent.trim()])`);
const tick = (p, k) => p.click(id => document.querySelector(`#pentaryn-stash-window [data-person="${id}"] [data-action="tick"]`), LAYOUT.users[k].hero, `the tick of ${k}`);

add("L23", "Two parties see only themselves, also when one walks over to the other; a tick moves him from one to the other, and an untick takes him out", ABCD,
  () => ({ heroes: { C: { at: ["loft", "C"], list: 2 }, D: { at: ["loft", "D"], list: 2 } }, doors: { d2: "closed" } }),
  async t => {
    const expect = async (when, want) => {
      for (const [k, who] of Object.entries(want)) {
        const s = await t.p(k).waitStash(x => faces(x) === who, `the strip ${who}`).catch(() => t.p(k).stash());
        t.check(faces(s) === who, `${when}: ${k}'s strip is ${who}`, s.members);
        const strangers = Object.keys(LAYOUT.users).filter(x => !who.includes(x));
        t.check(!strangers.some(x => s.text.includes(hero(x))), `${when}: no word of ${strangers.join()} in ${k}'s window`, s.text);
      }
    };
    const met = () => t.gm.ev(`return Object.fromEntries(Object.entries(A).map(([k, u]) => [k, Object.keys(game.actors.get(u.hero).flags["pentaryn-stash"]?.met ?? {}).map(id => id.slice(-1)).sort().join("")]))`, LAYOUT.users);
    const recorded = async (when, want) => t.check(await waitFor(async () => JSON.stringify(await met()) === JSON.stringify(want), when, { timeout: 5000 }).catch(() => false), `${when}: on record`, await met());

    await recorded("two groups", { A: "B", B: "A", C: "D", D: "C", E: "" });
    for (const k of ABCD) await t.p(k).openStash();
    await expect("two groups", { A: "A,B", B: "A,B", C: "C,D", D: "C,D" });
    await t.shot("apart", ["A", "C"]);

    await t.gm.ev(`
      const L = game.scenes.get(A.cellar).flags.world.zzStash, cellar = game.scenes.get(A.cellar), c = game.actors.get(L.users.C.hero);
      await game.scenes.get(A.loft).deleteEmbeddedDocuments("Token", [L.users.C.token]);
      const td = (await c.getTokenDocument({ x: 1300, y: 800 }, { parent: cellar })).toObject();
      await cellar.createEmbeddedDocuments("Token", [{ ...td, _id: L.users.C.token, actorLink: true }], { keepId: true });
      return true;`, { cellar: CELLAR, loft: LOFT });
    await t.p("C").view(CELLAR);
    await sleep(1000);
    await t.p("C").closeStash();
    await t.p("C").clickDoor("d2", true);
    await t.p("C").walk(["left", "left", "left", "left"]);
    await t.p("C").openStash();
    await recorded("side by side", { A: "BC", B: "AC", C: "ABD", D: "C", E: "" });
    await expect("side by side", { A: "A,B", B: "A,B", C: "C,D-", D: "C-,D" });

    // A takes C in
    await tabOf(t.p("A"), "party");
    const shown = await waitFor(async () => { const r = await ticks(t.p("A")); return r.length === 3 && r; }, "A's Party tab");
    t.check(shown.find(r => r[0] === "C")?.[1] === false && shown.find(r => r[0] === "C")[2].startsWith("In another party"), "C stands there without a tick, in another party", shown);
    await t.shot("party-tab", ["A"]);
    await tick(t.p("A"), "C");
    await tabOf(t.p("A"), "stash");
    await expect("C ticked by A", { A: "A,B,C", B: "A,B,C", C: "A,B,C", D: "D" });

    // B takes him out again: he sees the Party tab and himself, nobody sees him
    await tabOf(t.p("B"), "party");
    await waitFor(async () => (await ticks(t.p("B"))).find(r => r[0] === "C")?.[1], "C ticked on B's tab");
    await tick(t.p("B"), "C");
    await tabOf(t.p("B"), "stash");
    await expect("C unticked by B", { A: "A,B", B: "A,B", D: "D" });
    await tabOf(t.p("C"), "party");
    const alone = await waitFor(async () => { const r = await ticks(t.p("C")); return r.length === 1 && r; }, "C's Party tab").catch(() => ticks(t.p("C")));
    t.check(alone.length === 1 && alone[0][0] === "C" && alone[0][1] === false, "C, in no party, sees only himself", alone);
  });

add("L24", "The GM's window shows one party: that of the hero whose token is selected, and it stays; a drag inside it, onto one who is away", ABCD,
  () => ({ heroes: { A: { items: [gem("ZZ One Ruby", { shared: ["A", "B"] })] }, B: { items: [gem("ZZ One Beryl", { shared: ["B"] })] },
    C: { at: ["loft", "C"], list: 2, items: [gem("ZZ Two Coral", { shared: ["C", "D"] })] }, D: { at: ["loft", "D"], list: 2, items: [potion("ZZ Two Tonic", { shared: ["C", "D"] })] } } }),
  async t => {
    const gm = t.gm, one = ["ZZ One Beryl", "ZZ One Ruby"], two = ["ZZ Two Coral", "ZZ Two Tonic"];
    const others = await gm.ev(`return game.pentaryn.pins.pins().filter(p => p.actor && !p.actor.id.startsWith("zzStash")).map(p => p.actor.name)`);
    const expect = async (when, who, things) => {
      const s = await gm.waitStash(x => faces(x) === who && names(x).join() === things.join(), when).catch(() => gm.stash());
      t.check(faces(s) === who, `${when}: the faces are ${who}`, s.members);
      t.check(names(s).join() === things.join(), `${when}: the rows are ${things.join()}`, names(s));
      const strangers = [...Object.keys(LAYOUT.users).filter(k => !who.includes(k)).map(hero), ...others];
      t.check(!strangers.some(n => s.text.includes(n)), `${when}: no word of anybody else`, s.text);
    };
    /** The GM selects a hero's token on the map he looks at. */
    const select = k => gm.ev(`canvas.tokens.placeables.find(x => x.document.actorId === A).control({ releaseOthers: true }); return true`, LAYOUT.users[k].hero);

    await t.p("B").logOut();
    await gm.view(CELLAR);
    await select("A");
    await gm.openStash();
    await expect("A selected", "A,B-", one);
    await gm.screenshot(t.shotFile("gm-party-1"));
    await gm.drag(() => [...document.querySelectorAll("#pentaryn-stash-window .pst-row")].find(r => r.querySelector(".pst-name").childNodes[0].textContent.trim() === "ZZ One Ruby")?.querySelector(".pst-icon"), null,
      id => document.querySelector(`#pentaryn-stash-window .pst-member[data-drop-actor="${id}"] .pst-face`), LAYOUT.users.B.hero, "the GM's drag onto Hero B, who is away");
    await waitDocs(t, x => has(x, "B", "ZZ One Ruby").length === 1, "the drag to move it").then(() => t.check(true, "the GM drags a thing onto the one who is away"), e => t.check(false, "the GM's drag", e.message));
    await gm.waitStash(x => row(x, "ZZ One Ruby")?.carrier === hero("B"), "the ruby under Hero B").then(() => t.check(true, "and the window shows it there"), e => t.check(false, "the window after the drag", e.message));

    // the window stays open all the while
    await gm.view(LOFT);
    await expect("another map, nothing selected", "A,B-", one);
    await select("D");
    await expect("D selected", "C,D", two);
    await gm.ev("canvas.tokens.releaseAll(); return true");
    await expect("nothing selected again", "C,D", two);
    await tabOf(gm, "party");
    const all = await waitFor(async () => { const r = await gm.ev(`return [...document.querySelectorAll("#pentaryn-stash-window [data-person] .pst-name")].map(n => n.textContent.trim())`); return r.length && r; }, "the GM's Party tab");
    t.check([...Object.values(LAYOUT.users).map(u => u.heroName), ...others].every(n => all.includes(n)), "his Party tab lists everybody who is pinned", all);
  });
