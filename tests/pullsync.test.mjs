// A pull whose finger lifts after a re-render must still put the sync line away.
import test from "node:test";
import assert from "node:assert/strict";

test("touch events that only reach the replaced element still end the pull", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const shown = new Set();
  const make = () => {
    const el = { classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, style: { setProperty() {} }, setAttribute() {}, parentElement: null };
    el.append = (...kids) => kids.forEach((k) => { if (k && typeof k === "object") { k.parentElement = el; shown.add(k); } });
    el.remove = () => shown.delete(el);
    return el;
  };
  const doc = Object.assign(new EventTarget(), { body: make(), documentElement: make(), createElement: make, querySelector: () => null, querySelectorAll: () => [] });
  Object.assign(globalThis, { document: doc, window: Object.assign(new EventTarget(), { scrollY: 0 }), getComputedStyle: () => ({ touchAction: "auto" }), requestAnimationFrame: () => 0, cancelAnimationFrame: () => {}, HTMLSelectElement: class {}, HTMLElement: class {}, MutationObserver: class { observe() {} } });
  const { bindPullSync } = await import("../js/pullsync.js"); // the modules it imports touch document as they load
  bindPullSync({ account: { token: "t" }, budget: () => ({}), ui: {} });

  const target = Object.assign(new EventTarget(), { scrollTop: 0, parentElement: null });
  const fire = (node, type, y) => {
    const e = new Event(type);
    e.touches = y === undefined ? [] : [{ clientX: 0, clientY: y }];
    if (type === "touchstart") Object.defineProperty(e, "target", { value: target });
    node.dispatchEvent(e);
  };
  fire(doc, "touchstart", 0);
  fire(target, "touchmove", 40);
  assert.ok(doc.body && shown.size > 0);
  fire(target, "touchend"); // detached: document never hears it
  t.mock.timers.tick(1000);
  assert.equal([...shown].filter((e) => e.parentElement === doc.body).length, 0);
});
