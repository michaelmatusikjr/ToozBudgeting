import { test } from "node:test";
import assert from "node:assert/strict";
import { ESLint } from "eslint";

test("app and Worker code: no undefined names, no const used before it is defined", async () => {
  const eslint = new ESLint({ cwd: new URL("..", import.meta.url).pathname });
  const results = await eslint.lintFiles(["js/**/*.js", "sw.js", "worker-bank/src/**/*.js"]);
  const errors = results.flatMap((r) => r.messages.filter((m) => m.severity === 2).map((m) => `${r.filePath.split("ToozBudgeting/")[1]}:${m.line} ${m.message}`));
  assert.deepEqual(errors, []);
});
