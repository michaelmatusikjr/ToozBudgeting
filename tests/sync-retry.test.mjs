// Sync retries after the connection returns: several triggers joining one failed run must still lead to a quick retry.
import { test, mock } from "node:test";
import assert from "node:assert/strict";

const ls = new Map();
globalThis.localStorage = { getItem: (k) => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
ls.set("toozbudgeting:dev:account", JSON.stringify({ token: "t", linked: true, cursor: 0, accessRev: 1, me: { role: "owner", accessRev: 1 } }));
ls.set("toozbudgeting:dev:bankConfig", JSON.stringify({ serverUrl: "http://x" }));
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
const on = {};
globalThis.window = globalThis.document = { addEventListener: (t, f) => (on[t] ||= []).push(f), visibilityState: "visible" };

test("a hung sync that fails is retried even when other triggers joined it", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  let calls = 0;
  let release;
  globalThis.fetch = () => { calls++; return calls === 1 ? new Promise((_, no) => { release = () => no(new TypeError("Failed to fetch")); }) : Promise.reject(new TypeError("Failed to fetch")); };
  const sync = await import("../js/sync.js");
  sync.startAutoSync({ state: { budgets: [] } });
  const settle = async () => { for (let i = 0; i < 50; i++) await new Promise((r) => setImmediate(r)); };
  await settle();
  assert.equal(calls, 1);
  for (let i = 0; i < 3; i++) on.online.forEach((f) => f());
  await settle();
  release();
  await settle();
  mock.timers.tick(4000);
  await settle();
  assert.equal(calls, 2, "retried 4 seconds after the hung request failed");
  mock.timers.reset();
});
