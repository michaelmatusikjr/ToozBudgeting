// Offline check (needs a real browser: the service worker, its cache and IndexedDB). Runs on GitHub Actions: a signed-in
// device opens with no connection and on a connection that never answers, makes changes, closes and reopens offline,
// then comes back online, and every change reaches a stand-in household server exactly once. Screenshots in $SHOTS.
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { buildSampleBudget } from "../fixtures/sampleBudget.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const shots = process.env.SHOTS || "/tmp/smoke";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".woff2": "font/woff2", ".svg": "image/svg+xml" };

// "up", "down" (every connection drops at once) or "hang" (requests never get an answer).
let appMode = "up";
let apiMode = "up";
const held = [];
const listen = (handler) => new Promise((ok) => { const s = createServer(handler).listen(0, "127.0.0.1", () => ok(s)); });
const gate = (mode, req, res) => {
  if (mode === "down") { req.socket.destroy(); return true; }
  if (mode === "hang") { held.push(res); return true; }
  return false;
};
const app = await listen(async (req, res) => {
  if (gate(appMode, req, res)) return;
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^\/+/, "") || "index.html";
  try {
    const body = await readFile(join(root, path.endsWith("/") ? path + "index.html" : path));
    res.writeHead(200, { "Content-Type": TYPES[extname(path)] || "application/octet-stream", "Cache-Control": "max-age=600" }).end(body);
  } catch { res.writeHead(404).end("not found"); }
});
const base = `http://127.0.0.1:${app.address().port}/`;

// A stand-in for the household server: keeps what's pushed, answers pulls with nothing new.
const pushes = []; // { id, deleted, phase }
let phase = "setup";
let seq = 1;
const unknown = new Set();
const me = { user: { id: "u-test", email: "test@example.com", name: "Test Person" }, household: { id: "h-test", name: "Test", records: 1 }, role: "owner", householdRole: "owner", access: null, accessRev: 1 };
const hits = {};
const api = await listen(async (req, res) => {
  hits[`${phase}:${apiMode}`] = (hits[`${phase}:${apiMode}`] || 0) + 1;
  if (gate(apiMode, req, res)) return;
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE" };
  if (req.method === "OPTIONS") { res.writeHead(204, cors).end(); return; }
  let raw = "";
  for await (const c of req) raw += c;
  const body = raw ? JSON.parse(raw) : {};
  const path = new URL(req.url, "http://x").pathname;
  const send = (data) => res.writeHead(200, { ...cors, "Content-Type": "application/json" }).end(JSON.stringify(data));
  if (path === "/sync/push") {
    for (const r of body.records || []) pushes.push({ id: r.id, deleted: !!r.deleted, phase });
    const from = seq; seq += (body.records || []).length;
    return send({ applied: (body.records || []).length, from, seq, denied: [], invalidIds: [], current: [] });
  }
  if (path === "/sync/pull") return send({ records: [], seq, more: false, accessRev: 1 });
  if (path === "/me") return send(me);
  if (path === "/bank/inbox") return send({ batches: [], more: false });
  if (path === "/bank/items") return send([]);
  unknown.add(`${req.method} ${path}`);
  return send({});
});
const apiBase = `http://127.0.0.1:${api.address().port}`;
const setMode = (a, b) => {
  appMode = a; apiMode = b;
  if (a !== "up") app.closeAllConnections();
  if (b !== "up") api.closeAllConnections();
  if (a !== "hang" && b !== "hang") for (const r of held.splice(0)) { try { r.socket.destroy(); } catch { /* gone */ } }
};

// The sample budget with two suggested categories nobody confirmed yet, and an account to reconcile.
const sample = buildSampleBudget();
const b0 = sample.budgets[0];
for (const t of b0.transactions.filter((t) => t.type === "expense" && !t.reconciled && t.categoryId && !t.splits).slice(-2)) t.categoryConfirmed = false;
const blocks = (t) => t.type === "expense" && t.subtype !== "starting_balance" && !t.splits && (!t.categoryId || t.categoryConfirmed === false);
const recAccount = [...b0.accounts, ...b0.creditCards].find((a) => {
  const txs = b0.transactions.filter((t) => t.accountId === a.id);
  return !txs.some(blocks) && txs.filter((t) => !t.reconciled && t.subtype !== "starting_balance").length >= 2;
});

await mkdir(shots, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
// Never touch the live server from a test.
await context.route(/^https:\/\/[^/]*workers\.dev\//, (r) => r.fulfill({ status: 503, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }));
const errors = [];
let page;
const trace = [];
await context.addInitScript(() => {
  const f = window.fetch;
  window.fetch = function (input, init) {
    const url = String(input?.url || input);
    if (!/\/(sync|bank)\//.test(url)) return f.apply(this, arguments);
    const t0 = Date.now();
    console.log(`TRACE fetch ${url.replace(/^.*?\/(sync|bank)/, "/$1")}`);
    return f.apply(this, arguments).then((r) => r, (e) => { console.log(`TRACE fail after ${Date.now() - t0}ms: ${e.message}`); throw e; });
  };
  for (const ev of ["online", "offline", "focus", "visibilitychange"]) window.addEventListener(ev, () => console.log(`TRACE event ${ev}`));
});
const watch = (p) => {
  p.on("console", (m) => { if (m.text().startsWith("TRACE")) trace.push(`${phase} ${((Date.now() - T0) / 1000).toFixed(1)}s ${m.text().slice(6)}`); });
  p.on("pageerror", (e) => errors.push(`page error: ${e.message}`));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_|net::/.test(m.text())) errors.push(`console: ${m.text()}`); });
};
const netLog = [];
const T0 = Date.now();
const newPage = async () => {
  page = await context.newPage(); watch(page);
  page.on("requestfailed", (r) => { if (r.url().startsWith(apiBase)) netLog.push(`${phase} ${r.method()} ${r.url().slice(apiBase.length)} failed: ${r.failure()?.errorText}`); });
  page.on("requestfinished", (r) => { if (r.url().startsWith(apiBase)) netLog.push(`${phase} ${r.method()} ${r.url().slice(apiBase.length)} ok`); });
  return page;
};
const shot = (name) => page.screenshot({ path: join(shots, `offline-${name}.png`) });
const fail = (msg) => { throw new Error(msg); };
const step = async (name, fn) => {
  try { await fn(); } catch (e) { errors.push(`${name}: ${e.message.split("\n")[0]}`); }
  await page.waitForTimeout(400);
  await shot(name);
  console.log(`${name}: ${(await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 140)).catch(() => "(no page)"))}`);
};
const store = (fn, arg) => page.evaluate(async ([src, a]) => (0, eval)(src)(await import("./js/store.js"), a), [fn.toString(), arg]);
const pending = () => store((s) => s.pendingCount());
const netLine = () => page.locator(".hdr-net").innerText().catch(() => "");
const lineSays = (re) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector(".hdr-net")?.textContent || ""), re.source, { timeout: 5000 }).catch(() => {});
const syncState = () => page.evaluate(async () => {
  const st = (await import("./js/sync.js")).syncStatus();
  const a = await (await import("./js/account.js")).account();
  return JSON.stringify({ busy: st.busy, error: st.error, pending: st.pending, offline: st.offline, onLine: navigator.onLine, syncError: a?.syncError });
});
const opens = async (ms) => {
  const t0 = Date.now();
  await page.goto(base, { timeout: 60000 }).catch((e) => fail(`the app didn't open: ${e.message.split("\n")[0]}`));
  await page.locator(".topbar").waitFor({ timeout: ms }).catch(() => fail(`no budget on screen after ${ms / 1000}s`));
  return Date.now() - t0;
};

await newPage();
await step("01-online-first-visit", async () => {
  await page.goto(base, { waitUntil: "networkidle" });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
  await page.getByRole("button", { name: "Try it on this device" }).click();
  await page.locator('input[type="file"]').first().setInputFiles({ name: "sample.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(sample)) });
  await page.waitForTimeout(1500);
});
await step("02-signed-in-and-synced", async () => {
  await store((s, srv) => s.deviceSet("bankConfig", { serverUrl: srv }), apiBase);
  await store((s, m) => s.deviceSet("account", { token: "test-token", me: m, linked: true, cursor: 0, accessRev: 1, at: Date.now() }), me);
  await page.reload();
  await page.locator(".topbar").waitFor({ timeout: 10000 });
  await page.waitForFunction(async () => (await (await import("./js/store.js")).pendingCount()) === 0, null, { timeout: 20000, polling: 500 });
  console.log(`setup: ${pushes.length} records reached the stand-in server`);
});

phase = "offline";
setMode("down", "down");
await context.setOffline(true);
await step("10-cold-start-offline", async () => {
  const ms = await opens(8000);
  console.log(`::notice::offline: the app opened in ${(ms / 1000).toFixed(1)}s with no connection`);
  await lineSays(/Offline/);
  if (!/Offline/.test(await netLine())) fail(`the header line reads "${await netLine()}", expected Offline`);
});
for (const nav of ["budget", "transactions", "accounts", "payees", "settings"]) {
  await step(`11-${nav}-offline`, async () => {
    await page.evaluate((n) => { location.hash = "#" + n; }, nav);
    await page.waitForTimeout(600);
    if ((await page.evaluate(() => document.body.innerText.trim().length)) < 40) fail(`the ${nav} screen looks empty`);
  });
}
await step("12-confirm-category-offline", async () => {
  await page.evaluate(() => { location.hash = "#transactions"; });
  await page.locator("button.tx-attn.slim").click({ timeout: 4000 });
  await page.locator(".tx-fix-ok").first().click({ timeout: 4000 });
  await page.keyboard.press("Escape");
});
const swipe = (loc, dx) => loc.evaluate(async (el, dx) => {
  const r = el.getBoundingClientRect(), y = r.top + r.height / 2, x0 = r.left + r.width / 2;
  const t = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
  const fire = (type, x, on) => el.dispatchEvent(new TouchEvent(type, { touches: on ? [t(x)] : [], changedTouches: [t(x)], bubbles: true, cancelable: true }));
  fire("touchstart", x0, true);
  for (let i = 1; i <= 8; i++) { fire("touchmove", x0 + (dx * i) / 8, true); await new Promise((ok) => setTimeout(ok, 16)); }
  fire("touchend", x0 + dx, false);
}, dx);
await step("13-reconcile-edit-and-delete-offline", async () => {
  if (!recAccount) fail("the sample has no account to reconcile");
  await page.evaluate((id) => { location.hash = `#accounts/${id}`; }, recAccount.id);
  const rows = page.locator(".acc-rec-tx");
  await rows.first().waitFor({ timeout: 4000 });
  await swipe(rows.first(), 110);
  await page.locator(".sw-edit").click({ timeout: 3000 });
  await page.locator('.sheet input[placeholder="Add a note..."]').fill("written offline");
  await page.getByRole("button", { name: "Save & close" }).click();
  await page.waitForTimeout(300);
  await swipe(rows.nth(1), -110);
  await page.locator(".sw-delete").click({ timeout: 3000 });
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
});
await step("14-fund-goal-offline", async () => {
  await page.evaluate(() => { location.hash = "#budget"; });
  const ring = page.locator("button.bud-goal");
  if (!(await ring.count())) { console.log("14: no goal short this month, skipped"); return; }
  await ring.first().click();
  await page.locator(".fg-foot button").last().click({ timeout: 3000 });
});
let waiting = [];
await step("15-changes-waiting", async () => {
  await lineSays(/changes? waiting/);
  waiting = await store((s) => s.pendingRecords().then((r) => r.map((x) => ({ id: x.id, deleted: x.deleted }))));
  console.log(`::notice::offline: ${waiting.length} changes waiting; header reads "${await netLine()}"`);
  if (waiting.length < 3) fail(`only ${waiting.length} changes waiting after the offline edits`);
  if (!waiting.some((r) => r.deleted)) fail("the offline delete isn't waiting to sync");
  if (!(await netLine()).includes(`${waiting.length} change`)) fail(`the header line reads "${await netLine()}"`);
});
// Closed and opened again, still offline, on a computer-sized window.
await step("20-reopen-offline-desktop", async () => {
  await page.close();
  await newPage();
  await page.setViewportSize({ width: 1250, height: 900 });
  await opens(8000);
  const n = await pending();
  if (n !== waiting.length) fail(`after reopening, ${n} changes wait (was ${waiting.length})`);
});
// A connection that never answers (one bar, Wi-Fi with no internet): the app must still open from this device's copy.
await context.setOffline(false);
setMode("hang", "hang");
await step("21-reopen-on-a-dead-connection", async () => {
  await page.close();
  await newPage();
  const ms = await opens(12000);
  console.log(`::notice::dead connection: the app opened in ${(ms / 1000).toFixed(1)}s`);
  if ((await pending()) !== waiting.length) fail("the offline changes aren't all still waiting");
  await page.waitForTimeout(2000);
  console.log(`21: sync state ${await syncState()}`);
});

phase = "back";
setMode("up", "up");
await step("30-back-online", async () => {
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  const synced = await page.waitForFunction(async () => (await (await import("./js/store.js")).pendingCount()) === 0, null, { timeout: 70000, polling: 500 }).then(() => true, () => false);
  console.log(`30: sync state ${await syncState()}; server saw ${JSON.stringify(hits)}`);
  console.log(`30: requests: ${netLog.slice(-25).join(" | ")}`);
  console.log(`30: trace: ${trace.filter((t) => !t.startsWith("setup")).join(" | ")}`);
  console.log(`30: syncNow by hand: ${await page.evaluate(async () => {
    const p = (await import("./js/sync.js")).syncNow({ state: { budgets: [{}] } });
    return Promise.race([p.then((r) => `done ${JSON.stringify(r)}`, (e) => `failed ${e.message} status=${e.status}`), new Promise((ok) => setTimeout(() => ok("still running after 10s"), 10000))]);
  })}`);
  console.log(`30: requests after: ${netLog.slice(-5).join(" | ")}`);
  console.log(`30: a plain fetch now: ${await page.evaluate((u) => fetch(u + "/sync/pull?since=0", { headers: { Authorization: "Bearer x" } }).then((r) => `HTTP ${r.status}`, (e) => `failed: ${e.message}`), apiBase)}`);
  if (!synced) fail("changes still waiting 70 seconds after the connection came back");
  await page.waitForTimeout(800);
  const sent = pushes.filter((p) => p.phase === "back");
  const times = new Map();
  for (const p of sent) times.set(p.id, (times.get(p.id) || 0) + 1);
  const lost = waiting.filter((w) => !times.has(w.id));
  const twice = [...times].filter(([, n]) => n > 1);
  console.log(`::notice::back online: ${sent.length} records sent for ${waiting.length} offline changes; header line "${await netLine()}"`);
  if (pushes.some((p) => p.phase === "offline")) fail("something was sent while offline");
  if (lost.length) fail(`${lost.length} offline changes never reached the server`);
  if (twice.length) fail(`${twice.length} records were sent more than once`);
  if (!sent.some((p) => p.deleted)) fail("the offline delete didn't reach the server as a delete");
  if (await page.locator(".hdr-net").isVisible()) fail("the offline line is still showing");
});

if (unknown.size) console.log(`other server calls: ${[...unknown].join(", ")}`);
await browser.close();
setMode("up", "up");
app.close(); api.close();
if (errors.length) {
  console.error(`\nOffline check found ${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log("\nOffline check passed.");
