import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { importData, exportData } from "../js/store.js?v=163";
import { buildTestBudget } from "../js/dev/testtools.js?v=163";

// ref-testdata.json is a sample household kept next to the repo, not in it. Without it, its test is skipped.
const REF = new URL("../../ref-testdata.json", import.meta.url);
const NO_REF = !existsSync(REF) && "ref-testdata.json is not in the folder above the repo";
const ref = NO_REF ? null : JSON.parse(readFileSync(REF, "utf8"));

test("importTemplates in a JSX backup become csvMappings", () => {
  const template = { columns: ["date", "payee", "amount"], dateFormat: "ymd" };
  const parsed = {
    budgets: [{
      id: "b1", name: "Demo", accounts: [], creditCards: [], categoryGroups: [],
      categories: [], transactions: [], payees: [],
      importTemplates: { checking: template },
    }],
  };
  const state = importData(parsed);
  assert.deepEqual(state.budgets[0].csvMappings.checking, template);
});

test("the built-in sample budget imports and round-trips through export/import", () => {
  const first = importData(buildTestBudget());
  assert.ok(first.budgets[0].transactions.length > 0);
  const second = importData(exportData(first));
  assert.equal(second.budgets.length, first.budgets.length);
  assert.equal(second.budgets[0].id, first.budgets[0].id);
  assert.equal(second.budgets[0].transactions.length, first.budgets[0].transactions.length);
  assert.deepEqual(second.budgets[0].categories, first.budgets[0].categories);
});

test("ref-testdata.json imports and round-trips through export/import", { skip: NO_REF }, () => {
  const first = importData(ref);
  assert.ok(first.budgets.length >= 1);
  assert.equal(first.setupComplete, true);
  const snapshot = exportData(first);
  const second = importData(snapshot);
  assert.equal(second.budgets.length, first.budgets.length);
  assert.equal(second.budgets[0].id, first.budgets[0].id);
  assert.equal(second.budgets[0].transactions.length, first.budgets[0].transactions.length);
  assert.deepEqual(second.budgets[0].csvMappings || {}, first.budgets[0].csvMappings || {});
});
