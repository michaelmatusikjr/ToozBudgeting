// Catches the mistakes that broke Settings in 1.6.0: a helper used but never imported (no-undef),
// and a const used before its line runs (no-use-before-define, same scope only; later use inside
// callbacks is fine). Run with `npm run lint`; tests/lint.test.mjs runs it with `npm test`.
import globals from "globals";
export default [
  { ignores: ["node_modules/**", "worker-bank/node_modules/**"] },
  {
    files: ["**/*.js", "**/*.mjs"],
    languageOptions: { ecmaVersion: 2024, sourceType: "module", globals: { ...globals.browser, ...globals.serviceworker, ...globals.node } },
    linterOptions: { reportUnusedDisableDirectives: "off" },
    rules: {
      "no-undef": "error",
      "no-use-before-define": ["error", { functions: false, classes: true, variables: false }],
    },
  },
];
