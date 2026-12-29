import test from "node:test";
import assert from "node:assert/strict";
import { keepOwnNames, artLabel, stripEmoji, findInside } from "../js/art.js";

// Drawing a label builds an SVG, so stand in for the two DOM calls it makes.
const el = () => ({ setAttribute() {} });
globalThis.document = { createElementNS: el, createElement: el };

test("names the user typed keep their emoji", () => {
  keepOwnNames({ budgets: [{ name: "Home", categories: [{ name: "🔧 Repairs" }, { name: "⚠️Gun" }], transactions: [{ payee: "💰 Bank" }] }] });
  for (const s of ["🔧 Repairs", "⚠️Gun", "💰 Bank", "🔧 Repairs history"]) {
    assert.deepEqual(artLabel(s), [s]);
    assert.equal(stripEmoji(s), s);
  }
  keepOwnNames({ budgets: [] });
});

test("a name that is only an emoji does not stop the app's labels being drawn", () => {
  keepOwnNames({ budgets: [{ categories: [{ name: "📝" }] }] });
  assert.equal(stripEmoji("📝 Note"), "Note");
  keepOwnNames({ budgets: [] });
});

test("a category name is found after other words, only when it starts with an emoji", () => {
  assert.deepEqual(findInside("Approve 🎁 Gifts", ["🎁 Gifts"]), [8, "🎁 Gifts"]);
  assert.equal(findInside("Approve 🎁 Giftsware", ["🎁 Gifts"]), null);
  assert.equal(findInside("Send Gifts", ["Gifts"]), null);
});
