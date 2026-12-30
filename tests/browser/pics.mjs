import { createServer } from "node:http"; import { readFile } from "node:fs/promises"; import { extname, join, normalize } from "node:path"; import { fileURLToPath } from "node:url";
import * as pw from "playwright"; import { buildSampleBudget } from "../fixtures/sampleBudget.mjs"; import { shortBudget } from "./cover.mjs";
const E = process.env.ENGINE, root = fileURLToPath(new URL("../../", import.meta.url));
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const srv = createServer(async (q, r) => { const p = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)).replace(/^\/+/, "") || "index.html"; try { const b = await readFile(join(root, p)); r.writeHead(200, { "Content-Type": T[extname(p)] || "application/octet-stream" }).end(b); } catch { r.writeHead(404).end(); } }).listen(0, "127.0.0.1"); await new Promise((r) => srv.once("listening", r));
const base = `http://127.0.0.1:${srv.address().port}/`, w = (n) => new Promise((r) => setTimeout(r, n));
const br = await pw[E].launch(), made = shortBudget(buildSampleBudget()), [one, two, has] = made.names;
const cx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: "block" }), p = await cx.newPage(); p.setDefaultTimeout(6000);
p.on("pageerror", (e) => console.log("ERR", e.message)); await p.route((u) => !u.href.startsWith(base) && /^http/.test(u.href), (r) => r.abort());
const shot = (n) => p.screenshot({ path: `out/${E}-${n}.png` });
await p.goto(base); await p.getByRole("button", { name: "Try it on this device" }).click(); await p.locator('input[type="file"]').first().setInputFiles({ name: "s.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(made.backup)) }); await w(1500);
const vals = () => p.evaluate(() => [...document.querySelectorAll(".slide-link")].map((e) => Number(e.value)));
const drag = async (name, to) => { const el = p.locator(".slide-link").and(p.getByLabel(new RegExp(`${name}$`))); await el.scrollIntoViewIfNeeded(); const b = await el.boundingBox(); const at = await el.evaluate((e) => e.value / e.max); const x = (f) => b.x + 8 + (b.width - 16) * f, y = b.y + b.height / 2; await p.mouse.move(x(at), y); await p.mouse.down(); const steps = []; for (let i = 1; i <= 8; i++) { await p.mouse.move(x(at + (to - at) * i / 8), y); steps.push((await vals()).join("/")); } await p.mouse.up(); await w(80); console.log("  drag", name, to, steps.join("  "), "=>", (await vals()).join("/")); };
const clean = () => p.evaluate(() => document.querySelectorAll("#toasts > *, #notes > *").forEach((e) => e.remove()));
const add = async (n) => { await p.getByRole("button", { name: "+ Add a category" }).click(); await w(500); await p.locator(".gd-move-row").filter({ hasText: n }).first().click(); await w(500); };
const guide = async (look) => { await p.evaluate(async (l) => { const S = await import("./js/store.js"); await S.deviceSet("guidedTab", true); await S.deviceSet("guideLook", l); location.hash = "#guided"; }, look); await p.reload(); await w(900); await p.evaluate(async () => { const { ctx } = await import("./js/app.js"); (await import("./js/guided/cover.js")).startCover(ctx); }); await w(600); };
for (const look of ["glass", "atelier", "bank", "instrument", "stack"]) {
  try {
    await guide(look); if (look === "glass") await shot("empty");
    await add("Ready to Assign"); await add(has); await drag("Ready to Assign", 0.5); await drag(has, 0.5); await clean(); await w(200); await shot(`now-${look}`);
    if (look !== "glass") continue;
    await drag(one, 0.3); await drag(two, 0); await drag(two, 1); await drag("Ready to Assign", 0.2); await drag("Ready to Assign", 0.5); await clean();
    if (E === "chromium") { const cdp = await cx.newCDPSession(p); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 }); console.log("ms per step, 6x slower phone:", await p.evaluate(() => { const el = document.querySelectorAll(".slide-link")[2]; const t = performance.now(); for (let i = 0; i < 300; i++) { el.value = String(i); el.dispatchEvent(new Event("input")); document.body.offsetHeight; } return ((performance.now() - t) / 300).toFixed(2); })); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 }); await drag("Ready to Assign", 0.5); }
    const mock = async (v) => { await guide(look); await add("Ready to Assign"); await add(has); await drag("Ready to Assign", 0.5); await drag(has, 0.5); await clean(); await p.evaluate((v) => {
      const mk = (t, c, x) => Object.assign(document.createElement(t), { className: c, textContent: x });
      if (v === "A") document.querySelectorAll(".gd-pour-top").forEach((e) => e.prepend(mk("span", "gd-pour-drag", "⠿")));
      if (v === "B") document.querySelectorAll(".gd-move-rows").forEach((l) => [...l.children].forEach((b, i, a) => { const m = document.createElement("span"); m.style.cssText = "display:flex;margin-right:2px"; for (const [t, off] of [["↑", !i], ["↓", i === a.length - 1]]) { const s = mk("span", "", t); s.style.cssText = `width:32px;text-align:center;font-size:1.2rem;line-height:40px;opacity:${off ? 0.25 : 1}`; m.append(s); } b.querySelector(".gd-pour-top").prepend(m); }));
      if (v === "C" || v === "C2") document.querySelectorAll(".gd-sub").forEach((s) => { if (!s.nextElementSibling?.matches(".gd-move-rows")) return; s.style.cssText = "display:flex;justify-content:space-between;align-items:center"; const b = mk("button", "gd-short", v === "C" ? "Change order" : "Done"); b.style.minHeight = "36px"; s.append(b); });
      if (v === "C2") { document.querySelectorAll(".gd-move-box").forEach((b) => { b.querySelector("input").remove(); b.querySelector(".gd-move-mid").remove(); b.querySelector(".gd-move-x")?.remove(); b.querySelector(".gd-pour-top").prepend(mk("span", "gd-pour-drag", "⠿")); }); document.querySelector(".gd-move-add").remove(); }
    }, v); await w(150); await shot(`mock-${v}`); };
    for (const v of ["A", "B", "C", "C2"]) await mock(v);
  } catch (e) { console.log(look, "STOP", e.message.split("\n").slice(0, 3).join(" | ")); await shot(`stop-${look}`); }
}
try {
  await p.evaluate(async (mk) => { const { ctx } = await import("./js/app.js"); ctx.ui.guided = false; ctx.go("budget"); (await import("./js/views/budget/move.js")).openCover(ctx, mk); }, made.mk); await w(800); await shot("full-empty");
  await p.locator(".fg-row").filter({ hasText: "Ready to Assign" }).click(); await p.locator(".fg-row").filter({ hasText: has }).click(); await drag("Ready to Assign", 0.5); await drag(has, 0.5); await clean(); await shot("full");
  await p.evaluate(() => document.querySelectorAll(".fg-row.on").forEach((e) => e.prepend(Object.assign(document.createElement("span"), { className: "fg-drag", textContent: "⠿" })))); await shot("full-A");
} catch (e) { console.log("full STOP", e.message.split("\n")[0]); await shot("stop-full"); }
await br.close(); srv.close();
