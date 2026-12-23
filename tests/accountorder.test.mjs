import test from "node:test";
import assert from "node:assert/strict";
import { byActivity } from "../js/accountorder.js";
import { todayKey, addDays } from "../js/util.js";

const tx = (accountId, ago, more) => ({ accountId, date: addDays(todayKey(), -ago), ...more });
const ids = (list) => list.map((a) => a.id);
const accounts = [{ id: "old" }, { id: "quiet" }, { id: "busy" }, { id: "bank" }];

test("recent activity wins over old history, then ties keep the given order", () => {
  const transactions = [tx("old", 200), tx("old", 201), tx("old", 202), tx("busy", 1), tx("busy", 2), tx("bank", 3)];
  assert.deepEqual(ids(byActivity({ transactions }, accounts)), ["busy", "bank", "old", "quiet"]);
});

test("a card payment counts for the account that paid; starting balances don't count", () => {
  const transactions = [tx("busy", 1, { paymentFromAccountId: "bank" }), tx("bank", 1), tx("quiet", 1, { subtype: "starting_balance" })];
  assert.deepEqual(ids(byActivity({ transactions }, accounts)), ["bank", "busy", "old", "quiet"]);
});
