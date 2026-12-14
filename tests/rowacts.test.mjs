import test from "node:test";
import assert from "node:assert/strict";

if (!globalThis.window || !globalThis.window.addEventListener) {
  globalThis.window = new Proxy(globalThis, {
    get(target, prop) {
      if (prop === "addEventListener" || prop === "removeEventListener") return () => {};
      return target[prop];
    },
  });
}
if (!globalThis.document) {
  globalThis.document = { documentElement: { style: { setProperty() {} } }, addEventListener() {}, readyState: "complete", body: {}, createElement: () => ({ style: {}, append() {}, addEventListener() {} }) };
}

const { rowActions, rowActionOrder } = await import("../js/rowacts.js");
const { hoverUi, padKey } = await import("../js/ui.js");

const a = (name) => ({ name, label: name, icon: name, run() {} });

test("hover buttons read Edit, Details, Clear, Select, then Delete", () => {
  // swipeActions gives the left side as [Delete (inner), Clear (outer)].
  const order = rowActionOrder([a("edit"), a("details")], [a("delete"), a("clear")], [a("select")]);
  assert.deepEqual(order.map((x) => x.name), ["edit", "details", "clear", "select", "delete"]);
});

test("a read-only or locked row keeps only what it can do", () => {
  assert.deepEqual(rowActionOrder([a("details")], []).map((x) => x.name), ["details"]);
  assert.deepEqual(rowActionOrder([a("edit")], [a("delete")]).map((x) => x.name), ["edit", "delete"]);
});

test("a touch screen gets no hover buttons", () => {
  const prev = globalThis.matchMedia;
  globalThis.matchMedia = () => ({ matches: false });
  try {
    assert.equal(hoverUi(), false);
    const el = { classList: { add() { throw new Error("touched the row"); } }, append() { throw new Error("touched the row"); } };
    assert.equal(rowActions(el, [a("edit")]), null);
  } finally {
    globalThis.matchMedia = prev;
  }
});

test("a mouse is told apart by hover and a fine pointer", () => {
  const prev = globalThis.matchMedia;
  globalThis.matchMedia = (q) => ({ matches: q === "(hover: hover) and (pointer: fine)" });
  try { assert.equal(hoverUi(), true); } finally { globalThis.matchMedia = prev; }
});

test("the computer keyboard types on the amount pad, cents-first", () => {
  for (const k of ["0", "7", "9", "+", "-", "*", "/"]) assert.equal(padKey(k), k);
  assert.equal(padKey("Backspace"), "BACK");
  assert.equal(padKey("Enter"), "DONE");
  assert.equal(padKey("Delete"), "CLEAR");
  assert.equal(padKey("Escape"), "ESC");
  // A decimal point is swallowed: 1250 typed is $12.50, as on the pad.
  assert.equal(padKey("."), "SKIP");
  assert.equal(padKey("a"), null);
  assert.equal(padKey("Tab"), null);
});
