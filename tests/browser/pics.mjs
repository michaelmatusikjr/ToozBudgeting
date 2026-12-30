import { createServer } from "node:http"; import { readFile } from "node:fs/promises"; import { extname, join, normalize } from "node:path"; import { fileURLToPath } from "node:url";
import { chromium } from "playwright"; import { buildSampleBudget } from "../fixtures/sampleBudget.mjs"; import { coverSliders } from "./cover.mjs";
if (process.env.ENGINE !== "chromium") process.exit();
const root = fileURLToPath(new URL("../../", import.meta.url));
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const srv = createServer(async (q, r) => { const p = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)).replace(/^\/+/, "") || "index.html"; try { const b = await readFile(join(root, p)); r.writeHead(200, { "Content-Type": T[extname(p)] || "application/octet-stream" }).end(b); } catch { r.writeHead(404).end(); } }).listen(0, "127.0.0.1"); await new Promise((r) => srv.once("listening", r));
const br = await chromium.launch(), errors = [];
await coverSliders(br, `http://127.0.0.1:${srv.address().port}/`, buildSampleBudget(), errors, "out");
console.log("errors", errors); await br.close(); srv.close();
