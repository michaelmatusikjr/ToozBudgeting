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
// A tiny stand-in for document.createElement: enough for h() to set text and attributes.
if (!globalThis.document) {
  globalThis.document = {
    documentElement: { style: { setProperty() {} } }, addEventListener() {}, readyState: "complete", body: {},
    createElement: (tag) => ({ tagName: tag.toUpperCase(), style: {}, textContent: "", append() {}, addEventListener() {}, setAttribute() {} }),
    createElementNS: () => ({ style: {}, setAttribute() {} }),
  };
}
const { h } = await import("../js/ui.js");

test("user-named options keep every leading emoji", () => {
  for (const name of ["💳 Chase Freedom Unlimited Card", "🎯 Target RedCard", "📦 Amazon Chase Card", "🌐 Sapphire", "👨‍👩‍👧 Family ❤️"]) {
    assert.equal(h("option", { value: "x", plain: name }).textContent, name);
  }
});

test("app labels in options still lose their emoji", () => {
  assert.equal(h("option", { value: "savings", text: "🎯 Savings target" }).textContent, "Savings target");
});
