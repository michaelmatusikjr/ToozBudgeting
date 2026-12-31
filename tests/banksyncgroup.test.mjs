// A combined bank sync notice opens every sync it counted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { latestBankSync, bankRowsOf, SYNC_GROUP_MS } from "../js/activitybank.js";

const ev = (at, ids, more = 0) => ({ source: "bank", at, after: JSON.stringify({ bankRows: ids.map((id) => ({ id })), bankMore: more }) });

test("syncs shortly before the newest are shown with it; older ones are not", () => {
  const t = 10 * SYNC_GROUP_MS;
  const got = bankRowsOf(latestBankSync([{ source: "app", at: t + 1 }, ev(t, ["a"], 1), ev(t - 30000, ["b", "c"], 2), ev(t - SYNC_GROUP_MS - 1, ["old"])]));
  assert.deepEqual(got.bankRows.map((r) => r.id), ["a", "b", "c"]);
  assert.equal(got.bankMore, 3);
  assert.equal(latestBankSync([{ source: "app", at: 1 }]), null);
});
