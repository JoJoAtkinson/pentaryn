// 0.7.0: the menu's DOM for pentaryn-movement's lines: portraits named by their character, redrawn in place, closed once.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dispatch, installDom } from "./fixtures/dom.mjs";
import { closeMenu, openMenu, refreshMenu } from "../menu-ui.mjs";

const { doc } = installDom();

test("lines: a row's text changes in place; a portrait reads as its name; a greyed one does nothing; onClose once", async () => {
  const ran = [];
  let closed = 0;
  const here = { icon: "fa-person-walking", label: "Move here", run: () => ran.push("here") };
  const row = [{ label: "Duggar", hidden: " — asked first", img: "d.webp", badge: "pm-icon pm-cat", run: () => ran.push("Duggar") },
    { label: "Bazgar", hidden: " — a lone wolf", enabled: false, run: () => ran.push("Bazgar") }];
  const nav = openMenu({ x: 1, y: 2, items: [here, { label: "Send one person", row }], onClose: () => closed++ });
  const rows = () => nav.querySelectorAll("a");
  assert.deepEqual(rows().map(a => a.textContent), ["Move here", "Duggar — asked first", "Bazgar — a lone wolf"]);
  assert.deepEqual([rows()[1].getAttribute("aria-label"), rows()[2].getAttribute("aria-disabled")], ["Duggar — asked first", "true"]);
  const [pressed] = rows();
  Object.assign(here, { note: "25 ft", enabled: false });
  refreshMenu();
  assert.deepEqual([rows()[0].textContent, rows()[0].getAttribute("aria-disabled"), rows()[0].className], ["Move here25 ft", "true", "ppi-item ppi-disabled"]);
  Object.assign(here, { note: null, enabled: true });
  refreshMenu();
  assert.deepEqual([rows()[0].textContent, rows()[0].getAttribute("aria-disabled"), rows()[0].className], ["Move here", null, "ppi-item"]);
  assert.equal(rows()[0], pressed, "the row under a press stays: drawn anew, the browser makes no click of it");
  dispatch(rows()[2], "click");
  assert.equal(closed, 0);
  dispatch(rows()[1], "click");
  await Promise.resolve();
  closeMenu();
  assert.deepEqual([ran, closed, doc.body.querySelector("nav")], [["Duggar"], 1, null]);
});
