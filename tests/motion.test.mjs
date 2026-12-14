import { test } from "node:test";
import assert from "node:assert/strict";

// A tiny fake DOM: just what js/ui/motion.js reads (sizes, classes, a CSS variable).
let reduce = false;
globalThis.matchMedia = () => ({ matches: reduce });
globalThis.innerHeight = 800;
globalThis.getComputedStyle = (el) => ({ position: el.fixed ? "fixed" : "static" });
let clock = 0;
globalThis.performance = { now: () => clock };

function node(top, height, kids = [], extra = {}) {
  const el = {
    top, height, children: kids, cls: new Set(), vars: {}, ...extra,
    getBoundingClientRect() { return { top, bottom: top + height, height, width: height ? 300 : 0 }; },
    classList: { add: (...c) => c.forEach((x) => el.cls.add(x)), remove: (...c) => c.forEach((x) => el.cls.delete(x)), toggle() {} },
    style: { setProperty: (k, v) => { el.vars[k] = v; }, removeProperty: (k) => { delete el.vars[k]; } },
    addEventListener() {}, removeEventListener() {},
    querySelector: (s) => (s === "#view" ? extra.view || null : null),
  };
  return el;
}

const { popIn, popChildren, popScreen } = await import("../js/ui/motion.js");

test("popIn staggers and caps the delay", () => {
  const els = Array.from({ length: 14 }, () => node(0, 40));
  popIn(els);
  assert.ok(els[0].cls.has("pop-in") && els[0].cls.has("pop-row"));
  assert.equal(els[0].vars["--pop-i"], "0");
  assert.equal(els[2].vars["--pop-i"], "2");
  assert.equal(els[13].vars["--pop-i"], els[9].vars["--pop-i"]);
  const small = node(0, 20);
  popIn([small], { small: true });
  assert.ok(small.cls.has("pop-in") && !small.cls.has("pop-row"), "small things grow like the + menu");
});

test("tall blocks split into rows; hidden, fixed and off-screen pieces are left alone", () => {
  const rows = [node(0, 40), node(40, 40), node(900, 40)];
  const list = node(0, 400, rows);
  const fixed = node(500, 50, [], { fixed: true });
  const empty = node(450, 0);
  const root = node(0, 900, [list, empty, fixed]);
  popChildren(root);
  assert.ok(rows[0].cls.has("pop-in") && rows[1].cls.has("pop-in"));
  assert.ok(!rows[2].cls.has("pop-in"), "below the screen");
  assert.ok(!list.cls.has("pop-in") && !fixed.cls.has("pop-in") && !empty.cls.has("pop-in"));
});

test("a screen pops when it first appears, not on later repaints", () => {
  const paint = () => { const row = node(0, 40); const view = node(0, 300, [row]); popScreen(node(0, 900, [], { view }), "budget2026-12"); return row; };
  clock = 1000;
  assert.ok(paint().cls.has("pop-in"), "first paint");
  clock = 1300;
  const mid = paint();
  assert.ok(mid.cls.has("pop-in"), "repaint mid-animation carries on");
  assert.ok(Number(mid.vars["--pop-i"]) < -7, "starts 300 ms in");
  clock = 5000;
  assert.ok(!paint().cls.has("pop-in"), "a later sync repaint stays still");
});

test("reduce motion: nothing animates", () => {
  reduce = true;
  const el = node(0, 40);
  popIn([el]);
  assert.equal(el.cls.size, 0);
  reduce = false;
});
