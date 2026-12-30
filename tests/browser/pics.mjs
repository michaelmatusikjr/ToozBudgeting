import { createServer } from "node:http"; import { readFile } from "node:fs/promises"; import { extname, join, normalize } from "node:path"; import { fileURLToPath } from "node:url";
import { chromium } from "playwright"; import { buildSampleBudget } from "../fixtures/sampleBudget.mjs"; import { shortBudget } from "./cover.mjs";
const root = fileURLToPath(new URL("../../", import.meta.url));
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const srv = createServer(async (q, r) => { const p = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)).replace(/^\/+/, "") || "index.html"; try { const b = await readFile(join(root, p)); r.writeHead(200, { "Content-Type": T[extname(p)] || "application/octet-stream" }).end(b); } catch { r.writeHead(404).end(); } }).listen(0, "127.0.0.1"); await new Promise((r) => srv.once("listening", r));
const base = `http://127.0.0.1:${srv.address().port}/`, w = (n) => new Promise((r) => setTimeout(r, n));
const br = await chromium.launch(), made = shortBudget(buildSampleBudget()); const cats = made.backup.budgets[0].categories.filter((c) => made.names.includes(c.name)); ["Gas", "Gifts", "Dining Out"].forEach((n, i) => { cats.find((c) => c.name === made.names[i]).name = n; });
const EMO = { Gas: "⛽", Gifts: "🎁", "Dining Out": "🍽️" }; void EMO;
const cx = await br.newContext({ viewport: { width: 390, height: 940 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: "block" }), p = await cx.newPage(); p.setDefaultTimeout(6000);
p.on("pageerror", (e) => console.log("ERR", e.message)); await p.route((u) => !u.href.startsWith(base) && /^http/.test(u.href), (r) => r.abort());
await p.goto(base); await p.getByRole("button", { name: "Try it on this device" }).click(); await p.locator('input[type="file"]').first().setInputFiles({ name: "s.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(made.backup)) }); await w(1500);
const add = async (n) => { await p.getByRole("button", { name: "+ Add a category" }).click(); await w(400); await p.locator(".gd-move-row").filter({ hasText: n }).first().click(); await w(400); };
const set = (i, v) => p.evaluate(([i, v]) => { const el = document.querySelectorAll(".slide-link")[i]; el.value = v; el.dispatchEvent(new Event("input")); }, [i, v]);
const CSS = await readFile(join(root, "tests/browser/mock.css"), "utf8");
for (const look of ["atelier", "bank", "glass", "instrument", "stack"]) {
  await p.evaluate(async (l) => { const S = await import("./js/store.js"); await S.deviceSet("guidedTab", true); await S.deviceSet("guideLook", l); location.hash = "#guided"; }, look); await p.reload(); await w(800);
  await p.evaluate(async () => { const { ctx } = await import("./js/app.js"); (await import("./js/guided/cover.js")).startCover(ctx); }); await w(500);
  await add("Ready to Assign"); await add("Dining Out"); await set(2, 150); await set(3, 40);
  await p.evaluate((css) => { document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
    const subs = [...document.querySelectorAll(".gd-sub")].filter((s) => s.nextElementSibling?.matches(".gd-move-rows")); const more = document.querySelector(".gd-move-add");
    subs.forEach((s, i) => { const box = Object.assign(document.createElement("section"), { className: `part ${i ? "from" : "over"}` }); s.before(box); const inner = document.createElement("div"); inner.className = "in"; inner.append(s.nextElementSibling); if (i) inner.append(more); s.className = "part-h"; box.append(s, inner); }); }, CSS);
  for (const v of ["A", "B", "C"]) { await p.evaluate((v) => { document.querySelector(".gd").dataset.v = v; document.querySelectorAll("#toasts > *, #notes > *").forEach((e) => e.remove()); }, v); await w(120); await p.screenshot({ path: `out/${v}-${look}.png` }); }
}
await br.close(); srv.close(); console.log("done");
