import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { webkit, chromium, devices } from "playwright";
const server = createServer(async (req, res) => {
  const p = new URL(req.url, "http://x").pathname.slice(1) || "index.html";
  try { const b = await readFile(p); res.writeHead(200, { "Content-Type": p.endsWith(".css") ? "text/css" : p.endsWith(".js") ? "text/javascript" : "text/html" }).end(b); }
  catch { res.writeHead(404).end(); }
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const html = await readFile("index.html", "utf8");
const links = html.match(/<link rel="stylesheet"[^>]*>/g).join("");
const names = ["Vehicle Registrations/DL Renewal", "Repairs/Tires/Maintenance", "Gifts", "McKinney Sunrise Rotary", "Chase Freedom Unlimited Card", "Supercalifragilisticexpialidocious"];
for (const [engine, type] of [["webkit", webkit], ["chromium", chromium]]) {
  const browser = await type.launch();
  const page = await (await browser.newContext({ ...devices["iPhone 14"] })).newPage();
  for (const width of [375, 393, 430]) for (const tight of [true, false]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`http://127.0.0.1:${server.address().port}/manifest.webmanifest`);
    await page.setContent(`<!doctype html><html lang="en"><head><base href="http://127.0.0.1:${server.address().port}/"><meta name="viewport" content="width=device-width">${links}</head><body data-look="instrument"><div class="gd" data-look="instrument"><div class="gd-scene ${tight ? "tight" : ""}"><section class="gd-lead" style="font-family:monospace">${names.map((n) => `<button class="gd-row"><span><svg class="art" viewBox="0 0 10 10"></svg>${n}</span><span class="gd-amt">$544.25\u00a0\u203a</span></button>`).join("")}</section></div></div></body></html>`, { waitUntil: "load" });
    await page.evaluate(async () => { (await import("./js/wrapwords.js")).watchLongWords(); await new Promise((r) => setTimeout(r, 800)); });
    const bad = await page.evaluate(() => [...document.querySelectorAll(".gd-row")].map((row) => {
      const [n, a] = row.children, r = row.getBoundingClientRect(), x = a.getBoundingClientRect(), s = n.getBoundingClientRect();
      const range = document.createRange(); range.selectNodeContents(a);
      const textRight = Math.max(...[...range.getClientRects()].map((c) => c.right));
      return textRight > r.right + 1 || x.right > r.right + 1 ? `${n.textContent.slice(0, 12)} row=${Math.round(r.width)} name=${Math.round(s.width)} amt=${Math.round(x.width)} over=${Math.round(Math.max(textRight, x.right) - r.right)}` : null;
    }).filter(Boolean));
    console.log(`::notice::${process.argv[2]} ${engine} ${width} tight=${tight}: ${bad.length ? bad.join("; ") : "ok"}`);
  }
  await browser.close();
}
server.close();
