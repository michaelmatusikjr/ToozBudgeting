import { viewMonths } from "../js/guided/moveplan.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { payeesNear, payeeCategories, recentPayees, orderItems, frequentCategories, lastWeek, incomeAccountId } from "../js/guided/data.js";
import { pushTarget } from "../js/guided/push.js";
import { GUIDE_LOOKS, lookById } from "../js/guided/looks.js";
import { changeSpot, placeCounts, placesAt, renamedPlaces, sharePlace, sharedWith, spotsByPayee } from "../js/places.js";
import { readFileSync } from "node:fs";
import { addPayee, removePayee } from "../js/mutate.js";
import { prunePayees } from "../js/payees.js";

const budget = {
  categories: [{ id: "g" }, { id: "h" }, { id: "old", archived: true }],
  payees: [],
  transactions: [
    { type: "expense", payee: "Walmart", categoryId: "h", date: "2026-12-01" },
    { type: "expense", payee: "Walmart", categoryId: "g", date: "2026-12-02" },
    { type: "expense", payee: "Walmart", splits: [{ categoryId: "g" }, { categoryId: "old" }], date: "2026-12-03" },
    { type: "expense", payee: "Cafe", categoryId: "old", date: "2026-12-04" },
    { type: "income", payee: "Job", date: "2026-12-05" },
  ],
};
const here = { lat: 33.2, lng: -96.6, accuracy: 10 };

test("a store lists its live categories, most used first", () => {
  assert.deepEqual(payeeCategories(budget, "Walmart"), ["g", "h"]);
  assert.deepEqual(payeeCategories(budget, "Cafe"), []);
});

test("every payee saved near the spot is offered, and far or vague fixes offer none", () => {
  const places = { Walmart: [[33.2, -96.6]], Cafe: [[33.2001, -96.6]], Far: [[34, -96.6]] };
  assert.deepEqual(payeesNear(budget, places, here), ["Cafe", "Walmart"]);
  assert.deepEqual(payeesNear(budget, places, { ...here, accuracy: 900 }), []);
});

test("recent payees skip income and lead with the most frequent", () => {
  assert.deepEqual(recentPayees(budget), ["Walmart", "Cafe"]);
});

test("the card a notification was about is dealt first", () => {
  const items = [{ key: "tx:1" }, { key: "tx:2" }, { key: "over:2026-12:g" }];
  assert.deepEqual(orderItems(items, "tx:2").map((i) => i.key), ["tx:2", "tx:1", "over:2026-12:g"]);
  assert.equal(orderItems(items, "over:2026-12:")[0].key, "over:2026-12:g");
});

test("a notification picks its budget and card, and other links stay in the full app", () => {
  const state = { budgets: [{ id: "a", transactions: [{ id: "t" }] }, { id: "b", transactions: [] }] };
  assert.deepEqual(pushTarget(state, ["tx", "t", "approve"]), { budgetId: "a", focus: "tx:t" });
  assert.deepEqual(pushTarget(state, ["banksync", "b"]), { budgetId: "b", fetch: true });
  assert.equal(pushTarget(state, ["settings"]), null);
});

test("Check the budget lists categories used over twice a month, most first, ties as arranged, at most 12", () => {
  const ids = Array.from({ length: 14 }, (_, i) => `c${i}`);
  const buy = (id, n) => Array.from({ length: n }, () => ({ type: "expense", categoryId: id, date: "2026-12-01" }));
  const b = {
    categoryGroups: [{ id: "x" }],
    categories: ids.map((id, i) => ({ id, groupId: "x", sort: 14 - i })),
    transactions: [{ type: "expense", categoryId: "none", date: "2026-01-01" }, ...ids.flatMap((id) => buy(id, id === "c0" ? 6 : id === "c1" ? 20 : 7))],
  };
  const got = frequentCategories(b, "2026-12-20").map((c) => c.id);
  assert.equal(got.length, 12);
  assert.deepEqual(got.slice(0, 3), ["c1", "c13", "c12"]);
  assert.ok(!got.includes("c0"));
});

test("with little history the bar is lower, and with no frequent category the page still lists some", () => {
  const b = { categoryGroups: [{ id: "x" }], categories: [{ id: "a", groupId: "x" }, { id: "b", groupId: "x" }],
    transactions: ["2026-12-10", "2026-12-11", "2026-12-12"].map((date) => ({ type: "expense", categoryId: "b", date })) };
  assert.deepEqual(frequentCategories(b, "2026-12-20").map((c) => c.id), ["b"]);
  assert.deepEqual(frequentCategories({ ...b, transactions: [] }, "2026-12-20").map((c) => c.id), ["a", "b"]);
});

test("recent covers 7 days and shows a two-sided move once", () => {
  const b = { creditCards: [{ id: "card" }], transactions: [
    { id: "old", type: "expense", date: "2026-12-16" },
    { id: "in", type: "income", date: "2026-12-17" },
    { id: "p1", type: "payment", accountId: "bank", paymentLinkId: "p2", date: "2026-12-20" },
    { id: "p2", type: "payment", accountId: "card", paymentLinkId: "p1", date: "2026-12-20" },
    { id: "t1", type: "transfer", amount: -5, transferLinkId: "x", date: "2026-12-23" },
    { id: "t2", type: "transfer", amount: 5, transferLinkId: "x", date: "2026-12-23" },
  ] };
  assert.deepEqual(lastWeek(b, "2026-12-23").map((t) => t.id), ["t1", "p1", "in"]);
});

test("every look has its styles, and the status bar color matches its background", () => {
  const css = ["guide-looks", "guide-glass"].map((f) => readFileSync(new URL(`../css/${f}.css`, import.meta.url), "utf8")).join("");
  for (const l of GUIDE_LOOKS) {
    const bg = css.match(new RegExp(`\\.gd\\[data-look="${l.id}"\\], body\\[data-look="${l.id}"\\] \\{ --bg: (#[0-9a-f]+);`))[1];
    assert.equal(bg.length === 4 ? `#${[...bg.slice(1)].map((c) => c + c).join("")}` : bg, l.bg, l.id);
  }
  assert.equal(lookById("gone").id, "atelier");
});

test("a payee added at a store stays until it is removed, and a known name is reused", () => {
  const b = { accounts: [{ id: "a", name: "Checking" }], creditCards: [], payees: [], transactions: [{ type: "expense", originalPayee: "Walmart", payee: "Walmart" }] };
  assert.equal(addPayee(b, "walmart").budget, b);
  assert.ok(addPayee(b, " ").error);
  assert.ok(addPayee(b, "checking").error);
  const made = addPayee(b, "corner nails");
  assert.equal(made.name, "Corner Nails");
  assert.equal(prunePayees(made.budget.payees, made.budget.transactions).length, 1);
  assert.equal(removePayee(made.budget, "Corner Nails").payees.length, 0);
});

test("saved spots are counted under the name each payee is shown as", () => {
  const b = { payees: [{ name: "WM SUPERCENTER", canonicalName: "Walmart" }] };
  const n = placeCounts(b, { "WM SUPERCENTER": [[1, 1]], Walmart: [[2, 2], [3, 3]], Cafe: [] });
  assert.equal(n.get("Walmart"), 3);
  assert.equal(n.has("Cafe"), false);
});

test("spots are numbered until named, and one can be renamed or removed", () => {
  const b = { payees: [] };
  const places = { Walmart: [[1, 1], [2, 2, "Hwy 380"]] };
  const [[payee, spots]] = spotsByPayee(b, places);
  assert.equal(payee, "Walmart");
  assert.deepEqual(spots.map((s) => s.label), ["Location 1", "Hwy 380"]);
  assert.deepEqual(changeSpot(places, spots[0], [1, 1, "Main"]).Walmart[0], [1, 1, "Main"]);
  assert.deepEqual(changeSpot(changeSpot(places, spots[0], null), spots[1], null), {});
});

test("a location shared by two payees renames for both and leaves one when removed from the other", () => {
  const b = { payees: [] };
  let places = { Shell: [[1, 1]], Subway: [[1.0001, 1]] };
  const spot = () => spotsByPayee(b, places).find(([p]) => p === "Subway")[1][0];
  const [at] = placesAt(b, places, spot());
  assert.deepEqual(at.payees, ["Shell"]);
  assert.equal(placesAt(b, { ...places, Far: [[2, 2]] }, spot()).length, 1);
  places = sharePlace(b, places, spot(), at.spot, "Town Center");
  assert.deepEqual(places, { Shell: [[1, 1, "Town Center"]], Subway: [[1, 1, "Town Center"]] });
  assert.deepEqual(sharedWith(b, places, spot()), ["Shell"]);
  places = renamedPlaces(b, places, spot(), "Plaza");
  assert.equal(places.Shell[0][2], "Plaza");
  assert.deepEqual(changeSpot(places, spot(), null), { Shell: [[1, 1, "Plaza"]] });
});

test("money in: income lands in cash", () => {
  const b = {
    accounts: [{ id: "a1" }, { id: "a2" }], creditCards: [{ id: "cc" }], payees: [],
    transactions: [
      { type: "income", payee: "Job", accountId: "a2", date: "2026-12-05" },
      { type: "income", payee: "Side", accountId: "a1", date: "2026-12-01" },
      { type: "expense", payee: "Target", accountId: "cc", date: "2026-12-06" },
    ],
  };
  assert.equal(incomeAccountId(b), "a2");
  assert.equal(incomeAccountId({ accounts: [{ id: "a1" }], creditCards: [{ id: "cc" }] }), "a1");
});

test("the month picker reaches back to the budget's first month and a year ahead at most", () => {
  const b = { categories: [{ id: "a" }], monthlyBudgets: { "2025-01": { a: 1 }, "2026-12": { a: 1 } }, transactions: [] };
  const got = viewMonths(b, "2026-12");
  assert.equal(got[0], "2025-01");
  assert.ok(got.includes("2026-12"));
  assert.ok(got.filter((m) => m > "2026-12").length <= 12);
});
