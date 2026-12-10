import { test } from "node:test";
import assert from "node:assert/strict";
import { importData, exportData } from "../js/store.js?v=1111";
import { buildSampleBudget as buildTestBudget } from "./fixtures/sampleBudget.mjs";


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

