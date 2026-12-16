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

const { popIn, growFromTap, rememberTap } = await import("../js/ui/motion.js");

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

test("reduce motion: nothing animates", () => {
  reduce = true;
  const el = node(0, 40);
  popIn([el]);
  assert.equal(el.cls.size, 0);
  reduce = false;
});

test("a sheet grows from the tapped row only when a row was just tapped", () => {
  const calls = [];
  const sheet = { animate: (frames, opts) => calls.push({ frames, opts }), getBoundingClientRect: () => ({ left: 0, top: 200, width: 400, height: 400 }) };
  assert.equal(growFromTap(sheet), false, "no tap yet");
  assert.equal(calls.length, 0);
  clock = 1000;
  rememberTap({ getBoundingClientRect: () => ({ left: 10, top: 50, width: 300, height: 40 }) });
  clock = 1100;
  assert.equal(growFromTap(sheet), true);
  assert.equal(calls[0].frames[0].transform, "translate(-40px, -330px) scale(0.75, 0.1)");
  rememberTap({ getBoundingClientRect: () => ({ left: 10, top: 50, width: 300, height: 40 }) });
  assert.equal(growFromTap(sheet, 5000), false, "a tap a few seconds ago does not count");
  reduce = true;
  rememberTap({ getBoundingClientRect: () => ({ left: 10, top: 50, width: 300, height: 40 }) });
  assert.equal(growFromTap(sheet), false, "reduce motion");
  reduce = false;
});
