import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

test("the service worker precaches every app module, so the installed app opens offline", () => {
  const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  const dir = (d) => readdirSync(new URL(`../${d}/`, import.meta.url)).filter((f) => f.endsWith(".js")).map((f) => `./${d}/${f}`);
  // connect.js runs only on connect.html, which is always loaded from the network.
  const missing = [...dir("js"), ...dir("js/views")].filter((f) => f !== "./js/connect.js" && !sw.includes(`"${f}"`));
  assert.deepEqual(missing, []);
});
