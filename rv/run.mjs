// Temporary review tool: runs every scenario in rv/now, a few at a time.
import { readdir } from "node:fs/promises";
import { spawn } from "node:child_process";
const files = (await readdir(new URL("./now/", import.meta.url))).filter((f) => f.endsWith(".mjs")).sort();
let i = 0;
const one = () => new Promise((ok) => {
  const f = files[i++]; if (!f) return ok(false);
  let out = "";
  const p = spawn("node", [`rv/now/${f}`], { env: process.env });
  const kill = setTimeout(() => p.kill("SIGKILL"), 10 * 60000);
  p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { out += d; });
  p.on("close", (c) => { clearTimeout(kill); console.log(`\n##### ${f} exit ${c}\n${out}`); ok(true); });
});
await Promise.all([0, 1, 2, 3].map(async () => { while (await one()); }));
