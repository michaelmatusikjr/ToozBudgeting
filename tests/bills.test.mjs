import { test } from "node:test";
import assert from "node:assert/strict";
import { comingBills, hiddenBills, regularBills, setNotBill } from "../js/bills.js";

const TODAY = "2026-12-30";
const CATS = ["house", "power", "food", "fun", "tv"].map((id) => ({ id, name: { house: "Mortgage", power: "Electric", food: "Dining Out", fun: "Hobbies", tv: "Streaming" }[id], rollover: "rollover" }));
let n = 0;
const pay = (payee, amount, date, categoryId = "house", more = {}) => ({ id: `t${++n}`, type: "expense", accountId: "chk", payee, originalPayee: payee, amount, date, categoryId, categoryConfirmed: true, ...more });
const monthly = (payee, amounts, day, categoryId, end = 12) => amounts.map((a, i) => pay(payee, a, `2026-${String(end - amounts.length + 1 + i).padStart(2, "0")}-${day}`, categoryId));
const budget = (transactions, monthlyBudgets = {}) => ({ id: "b", accounts: [{ id: "chk", name: "Checking", balance: 0 }], creditCards: [{ id: "visa", name: "Visa", balance: 0 }], categories: CATS, payees: [], monthlyBudgets, transactions });
const found = (tx, today = TODAY) => regularBills(budget(tx), today).map((b) => [b.payee, b.due, b.amount, b.about]);

test("three monthly payments make a bill, two don't", () => {
  assert.deepEqual(found(monthly("Bank", [1900, 1900, 1900], "01")), [["Bank", "2027-01-01", 1900, false]]);
  assert.deepEqual(found(monthly("Bank", [1900, 1900], "01")), []);
});

test("weekly shopping, a restaurant and a once-only store are not bills", () => {
  const weekly = Array.from({ length: 12 }, (_, i) => pay("Market", 80 + i, `2026-${i < 4 ? "10" : i < 8 ? "11" : "12"}-${String(1 + (i % 4) * 7).padStart(2, "0")}`, "food"));
  assert.deepEqual(found([...weekly, ...monthly("Grill", [40, 52, 61, 47], "10", "food"), pay("Shop", 30, "2026-12-02", "fun")]), []);
});

test("a power bill that varies counts, with last year's month as the guess, or the average without one", () => {
  const year = monthly("Power Co", [150, 160, 170], "08", "power");
  assert.deepEqual(found(year), [["Power Co", "2027-01-08", 160, true]]);
  const long = Array.from({ length: 12 }, (_, i) => pay("Power Co", i ? 100 + i * 5 : 188, `2026-${String(i + 1).padStart(2, "0")}-08`, "power"));
  const [b] = regularBills(budget(long), TODAY);
  assert.deepEqual([b.amount, b.about, b.lastYear], [188, true, true]);
});

test("a new price is the next guess at once, and stops being one the second time", () => {
  assert.deepEqual(found(monthly("Flix", [15, 15, 15, 18], "09", "tv")), [["Flix", "2027-01-09", 18, true]]);
  assert.deepEqual(found(monthly("Flix", [15, 15, 15, 18, 18], "09", "tv")), [["Flix", "2027-01-09", 18, false]]);
});

test("paid a few days early moves on to the next month; the 31st fits a short month", () => {
  const early = [...monthly("Bank", [1900, 1900, 1900], "01"), pay("Bank", 1900, "2026-12-29")];
  assert.equal(regularBills(budget(early), TODAY)[0].due, "2027-02-01");
  const last = [pay("Rent", 900, "2026-10-31"), pay("Rent", 900, "2026-11-30"), pay("Rent", 900, "2026-12-31"), pay("Rent", 900, "2027-01-31")];
  assert.equal(regularBills(budget(last), "2027-02-10")[0].due, "2027-02-28");
});

test("late for 7 days, then it waits for the next date; missed twice, it's gone; paid again, it's back", () => {
  const tx = monthly("Gym", [40, 40, 40], "05", "fun", 11);
  const at = (day) => regularBills(budget(tx), day).map((b) => [b.due, b.late]);
  assert.deepEqual(at("2026-12-05"), [["2026-12-05", false]]);
  assert.deepEqual(at("2026-12-12"), [["2026-12-05", true]]);
  assert.deepEqual(at("2026-12-13"), [["2027-01-05", false]]);
  assert.deepEqual(at("2027-01-13"), []);
  assert.deepEqual(regularBills(budget([...tx, pay("Gym", 40, "2027-01-06", "fun")]), "2027-01-20").map((b) => b.due), ["2027-02-05"]);
});

test("once a year, twice a year and every three months", () => {
  assert.deepEqual(found([pay("Prime", 139, "2025-01-08", "tv"), pay("Prime", 139, "2026-01-08", "tv")]), [["Prime", "2027-01-08", 139, false]]);
  assert.deepEqual(found([pay("Trip", 900, "2025-01-08", "fun"), pay("Trip", 1500, "2026-01-08", "fun")]), []);
  assert.deepEqual(found(["2026-04-10", "2026-07-10", "2026-10-10"].map((d) => pay("Sewer", 90, d))), [["Sewer", "2027-01-10", 90, false]]);
  assert.deepEqual(found(["2026-01-05", "2026-07-05"].map((d) => pay("Insurer", 600, d))), []);
  assert.deepEqual(found(["2025-07-05", "2026-01-05", "2026-07-05"].map((d) => pay("Insurer", 600, d))), [["Insurer", "2027-01-05", 600, false]]);
});

test("one payee can hold two bills, and an extra payment doesn't hide one", () => {
  const two = [...monthly("Apple", [3, 3, 3], "04", "tv"), ...monthly("Apple", [10, 10, 10], "18", "tv")];
  assert.deepEqual(found(two), [["Apple", "2027-01-04", 3, false], ["Apple", "2027-01-18", 10, false]]);
  assert.deepEqual(found([...monthly("Bank", [1900, 1900, 1900, 1900], "01"), pay("Bank", 200, "2026-11-12")]), [["Bank", "2027-01-01", 1900, false]]);
});

test("transfers, card payments, refunds, starting balances and money sent to Ready to Assign are never bills", () => {
  const each = (more, amount = 50) => [10, 11, 12].map((m) => pay("Thing", amount, `2026-${m}-05`, "house", more));
  for (const tx of [each({ type: "transfer" }), each({ type: "payment" }), each({}, -50), each({ subtype: "starting_balance" }), each({ transferAccountId: "x" }), each({ categoryId: "__rta__" })]) assert.deepEqual(found(tx), []);
  assert.deepEqual(found([10, 11, 12].map((m) => pay("Visa", 50, `2026-${m}-05`))), []);
});

test("Not a bill hides it, stays after the next payment, and can be taken back", () => {
  const b = budget(monthly("Club", [20, 20, 20], "05", "fun"));
  const off = setNotBill(b, regularBills(b, TODAY)[0]);
  assert.deepEqual(regularBills(off, TODAY), []);
  assert.equal(off.transactions.filter((t) => t.notBill).length, 1);
  const paid = { ...off, transactions: [...off.transactions, pay("Club", 20, "2027-01-05", "fun")] };
  const [h] = hiddenBills(paid, "2027-01-06");
  assert.equal(h.payee, "Club");
  assert.equal(regularBills(setNotBill(paid, h, false), "2027-01-06").length, 1);
});

test("each bill takes from its category in its own month, earliest first", () => {
  const tx = [...monthly("Flix", [15, 15, 15], "09", "tv"), ...monthly("Tunes", [12, 12, 12], "11", "tv"), ...monthly("Bank", [1900, 1900, 1900], "01")];
  const spent = { "2026-10": { house: 1900, tv: 27 }, "2026-11": { house: 1900, tv: 27 }, "2026-12": { house: 1900, tv: 27 } };
  const c = comingBills(budget(tx, { ...spent, "2027-01": { house: 1900, tv: 20 } }), TODAY);
  assert.deepEqual(c.bills.map((b) => [b.payee, b.state, b.short]), [["Bank", "ok", 0], ["Flix", "ok", 0], ["Tunes", "short", 7]]);
  assert.equal(c.total, 1927);
  // Nothing assigned in January yet: not called short.
  assert.deepEqual(comingBills(budget(tx, spent), TODAY).bills.map((b) => b.state), ["unset", "unset", "unset"]);
  assert.equal(comingBills(budget(tx, spent), "2026-12-15").bills.length, 0);
});

test("a split bill checks every line, and a bill due this month also lowers what rolls into the next", () => {
  const split = (d) => pay("Lender", 100, d, null, { splits: [{ categoryId: "house", amount: 60 }, { categoryId: "fun", amount: 40 }] });
  const tx = ["2026-10-05", "2026-11-05", "2026-12-05"].map(split);
  const done = Object.fromEntries(["2026-10", "2026-11", "2026-12"].map((m) => [m, { house: 60, fun: 40 }]));
  const [b] = comingBills(budget(tx, { ...done, "2027-01": { house: 60, fun: 10 } }), TODAY).bills;
  assert.deepEqual([b.state, b.short, b.categoryId], ["short", 30, "fun"]);
  const roll = [...monthly("Late Co", [50, 50, 50], "30", "fun", 11), ...monthly("New Co", [50, 50, 50], "02", "fun")];
  const c = comingBills(budget(roll, { "2026-09": { fun: 50 }, "2026-10": { fun: 100 }, "2026-11": { fun: 100 }, "2026-12": { fun: 100 }, "2027-01": { house: 1 } }), TODAY);
  assert.deepEqual(c.bills.map((x) => [x.payee, x.state]), [["Late Co", "ok"], ["New Co", "short"]]);
});

test("a bill in a category already overspent asks for enough to clear that too", () => {
  const tx = [...monthly("Flix", [15, 15, 15], "02", "tv", 12), pay("Other", 40, "2026-10-09", "tv")];
  const jan = (mb) => comingBills(budget(tx, mb), TODAY).bills.find((b) => b.payee === "Flix");
  const b = jan({ "2027-01": { house: 1 } });
  assert.ok(b.over > 0);
  assert.equal(b.short, 15 + b.over);
  assert.equal(jan({ [b.month]: { house: 1, tv: b.short } }).state, "ok");
});
