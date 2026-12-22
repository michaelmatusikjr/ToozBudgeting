import { test } from "node:test";
import assert from "node:assert/strict";
import { recordBalances, purgeBalances } from "../src/balance-history.js";
import { makeD1 } from "./d1-mock.mjs";

const acct = (current) => [{ account_id: "p1", balances: { current, available: null } }];

test("saves a reading only when a balance changes, and purges old days", async () => {
  const env = { DB: makeD1() };
  await recordBalances(env, "item", acct(10));
  await recordBalances(env, "item", acct(10));
  await recordBalances(env, "item", acct(12));
  const row = env.DB.raw.prepare("SELECT v FROM meta WHERE k LIKE 'balhist:%'").get();
  assert.deepEqual(JSON.parse(row.v).map((r) => r.b.p1[0]), [10, 12]);
  env.DB.raw.prepare("INSERT INTO meta (k, v) VALUES ('balhist:2020-01-01:item', '[]'), ('other', '1')").run();
  await purgeBalances(env);
  assert.deepEqual(env.DB.raw.prepare("SELECT k FROM meta").all().map((r) => r.k.slice(0, 5)).sort(), ["balhi", "other"]);
});
