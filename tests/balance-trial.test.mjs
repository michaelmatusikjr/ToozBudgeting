import { test } from "node:test";
import assert from "node:assert/strict";
import { checkAccount } from "../tools/balance-trial.mjs";

const at = (d) => Date.parse(d + "T18:00:00Z");
const budget = {
  accounts: [{ id: "a", name: "Checking", balance: 0 }],
  transactions: [
    { id: "1", accountId: "a", type: "income", amount: 100, date: "2026-12-10", bankId: "x" },
    { id: "2", accountId: "a", type: "expense", amount: 30, date: "2026-12-14", bankId: "y" },
    { id: "3", accountId: "a", type: "expense", amount: 5, date: "2026-12-14", bankId: "z", bankPending: true },
  ],
};

test("a day matches through itself or up to two days back, and recent days are not judged", () => {
  const r = checkAccount(budget, "a", [
    { at: at("2026-12-12"), value: 100 },
    { at: at("2026-12-15"), value: 70 },
    { at: at("2026-12-16"), value: 65 },
    { at: at("2026-12-21"), value: 1 },
  ], "2026-12-22");
  assert.deepEqual(r.days.map((d) => d.match), [true, true, false]);
  assert.equal(r.matched, 2);
  assert.match(r.days[2].why, /pending/);
});
