// Browser smoke check (needs a real browser: ES module loading, the stylesheets and the service worker). Runs on GitHub
// Actions: serves the repo, continues as Guest, restores the sample budget, opens every screen and a few sheets, and
// fails on any page error, console error or missing file. Screenshots go to $SHOTS (default /tmp/smoke).
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { buildSampleBudget } from "../fixtures/sampleBudget.mjs";
import { quickTaps } from "./taps.mjs";
import { comingAndYear } from "./coming.mjs";
import { coverSliders } from "./cover.mjs";
import { storeLinks } from "./stores.mjs";
import { openings } from "./openings.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const shots = process.env.SHOTS || "/tmp/smoke";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^\/+/, "") || "index.html";
  try {
    const body = await readFile(join(root, path.endsWith("/") ? path + "index.html" : path));
    res.writeHead(200, { "Content-Type": TYPES[extname(path)] || "application/octet-stream" }).end(body);
  } catch { res.writeHead(404).end("not found"); }
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const base = `http://127.0.0.1:${server.address().port}/`;

// The sample with one monthly goal half funded this month, so the Fund goals banner and sheet have something to show.
function sampleWithShortGoal() {
  const backup = buildSampleBudget();
  const b = backup.budgets[0];
  const d = new Date();
  const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const cat = (b.categories || []).find((c) => c.goal?.type === "monthly");
  if (cat) b.monthlyBudgets = { ...b.monthlyBudgets, [mk]: { ...(b.monthlyBudgets?.[mk] || {}), [cat.id]: Math.round(cat.goal.target / 2) } };
  // The early-month review pop-up would cover the screens on days 1 to 5.
  b.monthCardSeen = mk;
  // Two suggested categories nobody confirmed yet, for the Fix transactions sheet.
  const open = (b.transactions || []).filter((t) => t.type === "expense" && !t.reconciled && t.categoryId && !t.splits).slice(-2);
  for (const t of open) t.categoryConfirmed = false;
  // A no-target category that spends $40 and gets $1 in each of the last 3 full months, so its "ran over" alert shows.
  const ym = (k) => { const x = new Date(d.getFullYear(), d.getMonth() - k, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`; };
  const over = (b.categories || []).find((c) => !c.goal && !c.creditCardId && b.transactions.some((t) => t.categoryId === c.id));
  const acct = b.accounts[0];
  for (const m of [1, 2, 3].map(ym)) {
    b.transactions.push({ id: `smoke-over-${m}`, type: "expense", accountId: acct.id, categoryId: over.id, amount: 40, date: `${m}-05`, payee: "Smoke Test Store", cleared: true });
    b.monthlyBudgets = { ...b.monthlyBudgets, [m]: { ...(b.monthlyBudgets?.[m] || {}), [over.id]: 1 } };
  }
  overrunCat = over;
  // Not cleared yet, Merged from and the wrong-account alert: a $100 cash entry the card also reported, and a pending merge.
  const cash = b.accounts.find((a) => a.type === "cash") || b.accounts[0];
  const card = b.creditCards[0];
  const day = (k) => { const x = new Date(d); x.setDate(x.getDate() - k); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  b.transactions.push(
    { id: "smoke-wa-typed", type: "expense", accountId: cash.id, categoryId: over.id, amount: 100, date: day(1), payee: "Smoke Grocer", cleared: false },
    { id: "plaid-smoke-wa", type: "expense", accountId: card.id, categoryId: over.id, amount: 100, date: day(0), payee: "Smoke Grocer", cleared: true, bankId: "smoke-wa", bankAccountId: "p-x", bankPending: false, bankName: "Smoke Grocer" },
    { id: "smoke-merged", type: "expense", accountId: card.id, categoryId: over.id, amount: 21.5, date: day(0), payee: "Smoke Cafe", cleared: false, bankId: "smoke-m", bankAccountId: "p-x", bankPending: true, bankName: "Smoke Cafe",
      merged: { entry: { by: null, accountId: card.id, amount: 20, date: day(1), payee: "Smoke Cafe" }, bank: { institution: "Chase", name: "Smoke Cafe", amount: 21.5, date: day(0), pending: true } } },
  );
  return backup;
}
let overrunCat = null;
const sample = sampleWithShortGoal();
// An account the reconcile sheet opens for: open lines to list, none waiting on a category.
const recAccount = (() => {
  const b = sample.budgets[0];
  // Trends wait for three months of spending, so one spend has to be older than that on any date.
  const spend = b.transactions.find((t) => t.type === "expense");
  const old = new Date(Date.now() - 100 * 86400000).toISOString().slice(0, 10);
  b.transactions.push({ ...spend, id: "smoke-old-spend", date: old, amount: 1 });
  const blocks = (t) => t.type === "expense" && t.subtype !== "starting_balance" && !t.splits && (!t.categoryId || t.categoryConfirmed === false);
  return [...b.accounts, ...b.creditCards].find((a) => {
    const txs = b.transactions.filter((t) => t.accountId === a.id);
    return !txs.some(blocks) && txs.filter((t) => !t.reconciled && t.subtype !== "starting_balance").length >= 2;
  });
})();
await mkdir(shots, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
// Never touch the live server from a test: answer it as "down" (the app then works as Guest).
await page.route(/^https:\/\/[^/]*workers\.dev\//, (r) => r.fulfill({ status: 503, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }));
const errors = [];
page.on("pageerror", (e) => errors.push(`page error: ${e.message}`));
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`console: ${m.text()}`); });
page.on("response", (r) => { if (r.url().startsWith(base) && r.status() >= 400) errors.push(`${r.status()} ${r.url().slice(base.length)}`); });
// No emoji or symbol glyph on screen: they all render as drawings (js/art.js). Arrows and Mac key names may stay text.
const GLYPH = /[\u2195\u21A9\u21AA\u21BB\u2261\u232B\u25A0-\u25FF\u2713-\u2716]|\p{Extended_Pictographic}/gu;
const shot = async (name) => {
  const found = [...new Set((await page.evaluate(() => document.body.innerText)).match(GLYPH) || [])];
  if (found.length) errors.push(`${name}: symbols on screen ${found.join(" ")}`);
  return page.screenshot({ path: join(shots, `${name}.png`) });
};
// The full Alerts sheet: + then the last row of its "to fix" list.
const openAlerts = async () => {
  await page.locator(".tabs .nav-add .am-add").click({ timeout: 3000 });
  await page.locator(".am-wrap .fix-all").click({ timeout: 3000 });
};
const step = async (name, fn) => {
  try { await fn(); } catch (e) { errors.push(`${name}: ${e.message.split("\n")[0]}`); }
  await page.waitForTimeout(600);
  await shot(name);
  console.log(`${name}: ${(await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 120)))}`);
};

await step("01-start", () => page.goto(base, { waitUntil: "networkidle" }));
await step("02-guest", () => page.getByRole("button", { name: "Try it on this device" }).click());
await step("02b-back-to-sign-in", () => page.getByRole("button", { name: "Back to sign in" }).click());
await step("02c-guest-again", () => page.getByRole("button", { name: "Try it on this device" }).click());
await step("03-restore", async () => {
  await page.locator('input[type="file"]').first().setInputFiles({ name: "sample.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(sample)) });
  await page.waitForTimeout(1500);
});
for (const nav of ["budget", "transactions", "accounts", "payees", "settings"]) {
  await step(`10-${nav}`, async () => {
    await page.evaluate((n) => { location.hash = "#" + n; }, nav);
    await page.waitForTimeout(800);
    const text = await page.evaluate(() => document.body.innerText.trim().length);
    if (text < 40) throw new Error(`the ${nav} screen looks empty`);
  });
}
await step("15-hide-amounts", async () => {
  await page.evaluate(() => { location.hash = "#budget"; });
  await page.waitForTimeout(500);
  await page.locator(".tabs .nav-btn").last().click({ button: "right" });
  await page.waitForTimeout(500);
  const real = await page.evaluate(() => [...document.querySelectorAll(".amt-h")].filter((e) => !/^\$8,888$/.test(e.textContent)).length);
  if (!await page.locator(".amt-h.hid").count() || real) throw new Error("amounts not hidden");
  await page.locator(".amt-h.hid:visible").first().click({ force: true });
  if (await page.locator(".amt-h:not(.hid)").count() !== 1) throw new Error("tap did not reveal one amount");
  await page.locator(".tabs .nav-btn").last().click({ button: "right" });
  await page.waitForTimeout(300);
  if (await page.locator(".amt-h").count()) throw new Error("amounts not restored");
});
await step("16-desktop-right-click", async () => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.waitForTimeout(500);
  const blocked = await page.evaluate(() => { const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; });
  if (!blocked) throw new Error("the browser's own right-click menu is not blocked");
  await page.locator(".side .nav-btn").first().click({ button: "right" });
  await page.waitForTimeout(300);
  if (!/Only one budget|Switch budget/.test(await page.evaluate(() => document.body.innerText))) throw new Error("right-click on the desktop Budget button did nothing");
  await page.setViewportSize({ width: 390, height: 844 });
});
await step("17-category-drawing", async () => {
  await page.evaluate(() => { location.hash = "#budget"; });
  await page.waitForTimeout(500);
  await page.locator(".bud-cat-label").first().click();
  await page.locator(".scrim").getByText("Settings", { exact: true }).click({ timeout: 3000 });
  await page.locator(".icon-field").click({ timeout: 3000 });
  await page.locator(".icon-grid").waitFor({ timeout: 3000 });
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(shots, "17a-picker.png") });
  await page.getByRole("button", { name: "truck", exact: true }).click();
  await page.screenshot({ path: join(shots, "17b-form.png") });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.locator(".bud-cat-label .art-lib").first().waitFor({ timeout: 3000 });
});
await step("20-new-transaction", async () => {
  await page.evaluate(() => { location.hash = "#transactions"; });
  await page.waitForTimeout(500);
  await page.keyboard.press("n");
  await page.locator(".scrim").first().waitFor({ timeout: 3000 });
});
await step("21-shortcuts", async () => {
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await page.keyboard.press("?");
  await page.waitForTimeout(500);
});
await step("22-budget-again", async () => {
  await page.keyboard.press("Escape");
  await page.evaluate(() => { location.hash = "#budget"; });
});

// Fund goals sheet with a keep-at-least slider, when the sample month has a goal short (it depends on today's date).
await step("23-fund-goals", async () => {
  await page.waitForTimeout(500);
  if (!(await page.locator("button.bud-goal").count())) { console.log("23-fund-goals: no goal short this month, skipped"); return; }
  await page.locator(".bud-actbar button", { hasText: "Auto-Assign" }).click();
  await page.locator(".fg-list").first().waitFor({ timeout: 3000 });
  await page.locator("button.fg-change").click();
  const boxes = page.locator(".fg-list").first().locator('input[type="checkbox"]:not([disabled])');
  if ((await boxes.count()) > 1) await boxes.nth(1).check();
  const slider = page.locator(".fg-slider").last();
  if (!(await slider.count())) throw new Error("no keep-at-least slider under a picked source");
  // The keep slider starts at the least that matters (money the goals don't need stays anyway).
  const [min, max] = await slider.evaluate((el) => [Number(el.min), Number(el.max), el.disabled]);
  if (!(await slider.isDisabled())) {
    const v = Math.round((min + max) / 2);
    await slider.fill(String(v));
    const kept = await page.locator(".fg-keep-t").last().innerText();
    if (!kept.includes(`$${v}.00`) && !kept.includes(`$${v.toLocaleString("en-US")}.00`)) throw new Error(`slider label reads "${kept}", expected $${v}.00`);
  }
  console.log(`23-fund-goals sheet: ${(await page.locator(".fg-list").first().innerText()).replace(/\s+/g, " ").slice(0, 200)}`);
});
await page.keyboard.press("Escape");

// Tapping a short goal's amber amount opens the one-goal sheet with money already picked.
await step("23b-fund-one-goal", async () => {
  await page.waitForTimeout(400);
  const ring = page.locator("button.bud-goal");
  if (!(await ring.count())) { console.log("23b-fund-one-goal: no goal short this month, skipped"); return; }
  await ring.first().click();
  await page.locator(".fg-list").first().waitFor({ timeout: 3000 });
  if ((await page.locator(".fg-list").first().locator('input[type="checkbox"]:checked').count()) !== 1) throw new Error("only the tapped goal should be ticked");
  if (!(await page.locator(".fg-pay .line").count())) throw new Error("no source picked at the start");
  // The total and Move stay at the bottom while the lists scroll.
  if ((await page.locator(".fg-foot").evaluate((el) => getComputedStyle(el).position)) !== "sticky") throw new Error("fund sheet footer isn't sticky");
  console.log(`23b-fund-one-goal: ${(await page.locator(".fg-sum").innerText()).replace(/\s+/g, " ")}`);
});
await page.keyboard.press("Escape");

await step("24-category-sheet", async () => {
  await page.waitForTimeout(300);
  await page.locator(".bud-cat-label").first().click();
  await page.locator(".cat-left").waitFor({ timeout: 3000 });
  console.log(`24-category-sheet: ${(await page.locator(".sheet").last().innerText()).replace(/\s+/g, " ").slice(0, 200)}`);
  await page.getByRole("tab", { name: "History" }).click();
  await page.locator(".sheet .hist-chart").waitFor({ timeout: 3000 });
  await page.getByRole("tab", { name: "Settings" }).click();
  await page.locator(".sheet .cat-foot").waitFor({ timeout: 3000 });
});
await page.keyboard.press("Escape");

await step("24b-group-history", async () => {
  await page.waitForTimeout(300);
  await page.locator(".bud-group-h").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: /Group history/ }).click({ timeout: 3000 });
  await page.locator(".sheet .hist-chart").waitFor({ timeout: 3000 });
  console.log(`24b-group-history: ${(await page.locator(".sheet").last().innerText()).replace(/\s+/g, " ").slice(0, 200)}`);
});
await page.keyboard.press("Escape");

await step("25-filter-sheet", async () => {
  await page.evaluate(() => { location.hash = "#transactions"; });
  await page.waitForTimeout(500);
  const b = page.locator('.tx-search-tools [aria-label="Filters"]');
  await b.waitFor({ timeout: 3000 });
  console.log(`25-filter-button: ${await b.evaluate((el) => {
    const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return `${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)} hit=${t ? `${t.tagName}.${t.className}` : "none"} inside=${el.contains(t)}`;
  })}`);
  await b.click({ timeout: 5000 });
  await page.locator(".tx-amt-mode").waitFor({ timeout: 3000 });
  const more = page.locator('.tx-amt-mode .seg-btn').first();
  await more.scrollIntoViewIfNeeded();
  console.log(`25-more-than: ${await more.evaluate((el) => {
    const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return `${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)} vh=${innerHeight} hit=${t ? `${t.tagName}.${t.className}` : "none"} inside=${el.contains(t)} text=${el.textContent}`;
  })}`);
  await more.click({ timeout: 5000 });
  // Dropdowns open the app's own picker, and picking still sets the select and applies the filter.
  await page.locator("label.field", { hasText: "Type" }).locator("select").click();
  await page.locator(".sheet.pick .pick-opt", { hasText: "Expenses" }).click({ timeout: 3000 });
  await page.waitForTimeout(300);
  const type = await page.locator("label.field", { hasText: "Type" }).locator("select").inputValue();
  if (type !== "expense" || await page.locator(".sheet.pick").count()) throw new Error(`picking Expenses left Type "${type}"`);
  await page.locator("label.field", { hasText: "Type" }).locator("select").click();
  await page.locator(".sheet.pick .pick-opt", { hasText: "All types" }).click({ timeout: 3000 });
});
await page.keyboard.press("Escape");

await step("26-fix-transactions", async () => {
  await page.evaluate(() => { location.hash = "#transactions"; });
  await page.waitForTimeout(500);
  const line = page.locator("button.tx-attn.slim");
  await line.waitFor({ timeout: 3000 });
  console.log(`26-attention-line: ${await line.innerText()} (${Math.round((await line.boundingBox()).height)}px tall)`);
  await line.click();
  await page.locator(".tx-fix-ok").first().waitFor({ timeout: 3000 });
  await page.locator(".sheet .ssel-trigger").first().focus();
});
await step("27-fix-picker", async () => {
  await page.locator(".sheet .ssel-trigger").first().click();
  await page.locator(".sheet.pick .pick-opt").first().waitFor({ timeout: 3000 });
  const head = await page.locator(".ssel-head").innerText();
  if (!/\$\d/.test(head)) throw new Error(`the picker heading "${head}" doesn't show the amount`);
});
await step("28-fix-confirm", async () => {
  await page.keyboard.press("Escape");
  const before = await page.locator(".tx-fix-row").count();
  await page.locator(".tx-fix-ok").first().click();
  await page.locator(".tx-fix-ok.on").waitFor({ timeout: 3000 });
  if ((await page.locator(".tx-fix-row").count()) !== before) throw new Error("the check saved before Save was tapped");
  await page.screenshot({ path: join(shots, "28a-fix-picked.png") });
  await page.getByRole("button", { name: "Save 1", exact: true }).click();
  await page.waitForTimeout(400);
  if (await page.locator(".tx-fix-row").count()) throw new Error("Save left the Fix transactions sheet open");
});
await page.keyboard.press("Escape");
await step("28b-fix-from-alert", async () => {
  await page.evaluate(() => { location.hash = "#budget"; });
  await page.waitForTimeout(400);
  await openAlerts();
  await page.locator(".notif-row", { hasText: /needs? attention/ }).click({ timeout: 3000 });
  await page.getByRole("button", { name: "Review transactions" }).click({ timeout: 3000 });
  await page.locator(".sheet .tx-fix-row").first().waitFor({ timeout: 3000 });
});
await page.keyboard.press("Escape");

await step("29-payees", async () => {
  await page.evaluate(() => { location.hash = "#payees"; });
  await page.locator(".pay-row").first().waitFor({ timeout: 3000 });
  const wide = await page.evaluate(() => [...document.querySelectorAll(".pay-row, .pay-filters")].filter((el) => el.scrollWidth > el.clientWidth + 1).length);
  if (wide) throw new Error(`${wide} payee rows are wider than the screen`);
});
await step("29b-payee-sheet", async () => {
  const none = page.locator(".pay-row", { has: page.locator(".pay-status.none") }).first();
  await (await none.count() ? none : page.locator(".pay-row").first()).click();
  await page.locator(".pay-seg").waitFor({ timeout: 3000 });
});
await step("29c-payee-picker", async () => {
  await page.locator(".pay-seg-btn", { hasText: "Suggested" }).click();
  if (!(await page.locator(".sheet.pick").count())) await page.locator(".sheet .ssel-trigger").click();
  await page.locator(".sheet.pick .pick-opt").first().waitFor({ timeout: 3000 });
});
await step("29d-payee-set", async () => {
  await page.locator(".sheet.pick .pick-opt").first().click();
  await page.locator(".pay-seg-btn.on.suggested").waitFor({ timeout: 3000 });
  await page.keyboard.press("Escape");
  await page.locator(".pay-status.suggested").first().waitFor({ timeout: 3000 });
});
await step("29e-payees-select", async () => {
  const box = await page.locator(".pay-row").first().boundingBox();
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  const boxes = page.locator(".pay-row.selecting input[type=checkbox]");
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await page.getByRole("button", { name: "Merge 2 payees" }).waitFor({ timeout: 3000 });
  await page.keyboard.press("Escape");
});

// The next steps are touch gestures (swipe, long-press); a mouse gets right-click menus instead, so pretend to be a finger.
// Chromium can't emulate pointer type at run time, so the app's own check (matchMedia) is answered by a flag.
const patchMedia = () => {
  const real = window.matchMedia.bind(window);
  window.matchMedia = (q) => (window.__finger && /hover:\s*hover/.test(q) ? { ...real("not all"), media: q, matches: false } : real(q));
};
await page.addInitScript(patchMedia);
await page.evaluate(patchMedia);
const pointer = (kind) => page.evaluate((f) => { window.__finger = f; }, kind === "touch");
await pointer("touch");
// The selection toolbar sits over the tab bar: no row is ever hidden behind it, and it fits a phone.
await step("30-tx-select", async () => {
  await page.keyboard.press("Escape");
  await page.evaluate(() => { location.hash = "#transactions"; });
  // The pending section starts closed.
  const head = page.locator(".tx-unclr-head");
  await head.waitFor({ timeout: 3000 });
  if ((await head.getAttribute("aria-expanded")) !== "false") throw new Error("Pending at the bank starts open");
  await head.click();
  await page.locator(".tx-list > .tx").nth(3).waitFor({ timeout: 3000 });
  const row = page.locator(".tx-list > .tx").nth(3);
  await row.click({ button: "right" });
  const bar = page.locator(".bulk");
  await bar.waitFor({ timeout: 3000 });
  await page.waitForTimeout(300);
  const check = await page.evaluate(() => {
    const bar = document.querySelector(".bulk").getBoundingClientRect();
    const sel = document.querySelector(".tx-list > .tx.sel");
    const r = sel.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    const wide = [...document.querySelectorAll(".bulk, .bulk-tools, .bulk-tool")].filter((el) => el.scrollWidth > el.clientWidth + 1).length;
    // Every tool must be the top element at its own center (the tab bar once sat on top of them).
    const hidden = [...document.querySelectorAll(".bulk-tool")].filter((el) => {
      const b = el.getBoundingClientRect();
      return !el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
    }).length;
    return { covered: !sel.contains(hit), barTop: bar.top, barW: bar.width, vw: innerWidth, wide, hidden, tools: document.querySelectorAll(".bulk-tool").length };
  });
  console.log(`30-tx-select: ${JSON.stringify(check)}`);
  if (check.covered) throw new Error("the picked row is covered");
  if (check.wide || check.barW > check.vw) throw new Error("the selection toolbar is wider than the screen");
  if (check.tools < 4) throw new Error(`only ${check.tools} tools on the selection toolbar`);
  if (check.hidden) throw new Error(`${check.hidden} selection tools are hidden under something`);
});
await step("31-tx-select-bottom", async () => {
  await page.locator(".tx-list > .tx").nth(4).click();
  const hidden = await page.evaluate(() => [...document.querySelectorAll(".bulk-tool")].filter((el) => {
    const b = el.getBoundingClientRect();
    return !el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
  }).length);
  if (hidden) throw new Error(`with two picked, ${hidden} selection tools are hidden under something`);
  // Every picked row must look picked: the even-row stripe once won over the selected color.
  const look = await page.evaluate(() => {
    const rows = [...document.querySelectorAll(".tx-list > .tx")];
    const bg = (el) => getComputedStyle(el).backgroundColor;
    return { sel: rows.filter((r) => r.classList.contains("sel")).map(bg), plain: rows.filter((r) => !r.classList.contains("sel")).slice(0, 4).map(bg) };
  });
  console.log(`31-tx-select-look: ${JSON.stringify(look)}`);
  if (look.sel.length !== 2 || look.sel[0] !== look.sel[1]) throw new Error("the two picked rows are not shaded alike");
  if (look.plain.includes(look.sel[0])) throw new Error("a picked row looks like an unpicked one");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(300);
  const gap = await page.evaluate(() => {
    const items = document.querySelectorAll(".tx-list > .tx, .tx-show-more");
    const last = items[items.length - 1].getBoundingClientRect();
    return document.querySelector(".bulk").getBoundingClientRect().top - last.bottom;
  });
  console.log(`31-tx-select-bottom: last row ends ${Math.round(gap)}px above the toolbar`);
  if (gap < 0) throw new Error("the last row is hidden behind the selection toolbar");
});
await step("32-tx-select-done", async () => {
  await page.locator(".bulk-link.done").click();
  await page.waitForTimeout(300);
  if (await page.locator(".bulk").count()) throw new Error("Done left the toolbar up");
});
// Reconcile: swipe a row to delete (then Undo) or edit it, and Add; the sheet stays open and its figures follow.
const swipe = (loc, dx) => loc.evaluate(async (el, dx) => {
  const r = el.getBoundingClientRect(), y = r.top + r.height / 2, x0 = r.left + r.width / 2;
  const t = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
  const fire = (type, x, on) => el.dispatchEvent(new TouchEvent(type, { touches: on ? [t(x)] : [], changedTouches: [t(x)], bubbles: true, cancelable: true }));
  fire("touchstart", x0, true);
  for (let i = 1; i <= 8; i++) { fire("touchmove", x0 + (dx * i) / 8, true); await new Promise((ok) => setTimeout(ok, 16)); }
  fire("touchend", x0 + dx, false);
}, dx);
const recRows = () => page.locator(".acc-rec-tx");
const recShows = () => page.locator(".acc-rec-shows").innerText();
let recCount = 0, recBefore = "";
await step("33-reconcile", async () => {
  if (!recAccount) throw new Error("the sample has no account to reconcile");
  await page.evaluate((id) => { location.hash = `#accounts/${id}`; }, recAccount.id);
  await page.locator(".acc-rec-list").waitFor({ timeout: 3000 });
  recCount = await recRows().count();
  recBefore = await recShows();
  console.log(`33-reconcile ${recAccount.name}: ${recCount} rows, ${recBefore}, ${await page.locator(".acc-rec-block > .btn").innerText()}`);
  if (await page.getByRole("button", { name: /Finish reconciliation/ }).isEnabled()) throw new Error("Finish works before a bank balance is entered");
  const wide = await page.evaluate(() => [...document.querySelectorAll(".sheet .acc-rec-block *")].filter((el) => el.getBoundingClientRect().right > innerWidth + 1).length);
  if (wide) throw new Error(`${wide} parts of the reconcile sheet run past the screen edge`);
});
await step("33b-reconcile-delete", async () => {
  await swipe(recRows().first(), -110);
  await page.locator(".sw-delete").click({ timeout: 3000 });
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await page.waitForTimeout(300);
  if ((await recRows().count()) !== recCount - 1) throw new Error(`after a delete the sheet lists ${await recRows().count()} rows, expected ${recCount - 1}`);
  if ((await recShows()) === recBefore) throw new Error("the balance didn't change after a delete");
  console.log(`33b after delete: ${await recShows()}; ${await page.locator(".acc-rec-diff").innerText()}; ${await page.locator(".acc-rec-block > .btn").innerText()}`);
});
await step("33c-reconcile-undo", async () => {
  await page.locator(".toast-action").click({ timeout: 3000 });
  await page.waitForTimeout(300);
  if ((await recRows().count()) !== recCount || (await recShows()) !== recBefore) throw new Error("Undo didn't bring the transaction back into the sheet");
});
await step("33d-reconcile-edit", async () => {
  // Undo's money bubble can still be up; a tap while it is only closes it.
  await page.evaluate(() => document.querySelectorAll(".toast.bubble, .bubble-shade").forEach((el) => el.remove()));
  await swipe(recRows().first(), 110);
  await page.locator(".sw-edit").click({ timeout: 3000 });
  await page.locator(".sheet-title", { hasText: "Edit Transaction" }).waitFor({ timeout: 3000 });
  if (!(await page.locator('.sheet input[placeholder="Add a note..."]').count())) await page.locator(".sheet .tx-more").click();
  await page.locator('.sheet input[placeholder="Add a note..."]').fill("smoke note");
  await page.getByRole("button", { name: "Save & close" }).click();
  await page.waitForTimeout(300);
  if (!(await page.locator(".acc-rec-list").count())) throw new Error("the reconcile sheet closed after an edit");
});
await step("33e-reconcile-add", async () => {
  await page.locator(".acc-rec-block > .btn").click();
  await page.locator(".sheet-title", { hasText: "New Transaction" }).waitFor({ timeout: 3000 });
});
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await pointer("mouse");
// A computer window: Budget buttons fit one row and stay under the header, the app column is centered, and pointing
// at a transaction shows its labeled buttons inside the row. The measures print as notices on the run.
await page.setViewportSize({ width: 1250, height: 900 });
await step("40-desktop-budget", async () => {
  await page.evaluate(() => { location.hash = "#budget"; });
  await page.waitForTimeout(800);
  const m = await page.evaluate(() => {
    const bar = document.querySelector(".bud-actbar");
    const view = document.querySelector(".view").getBoundingClientRect();
    const main = document.querySelector(".view").parentElement.getBoundingClientRect();
    const btns = [...document.querySelectorAll(".bud-abtn")].map((b) => Math.round(b.getBoundingClientRect().width));
    const mid = (r) => (r.left + r.right) / 2;
    const all = [...document.querySelectorAll(".bud-abtn")].map((b) => b.getBoundingClientRect());
    const row = all.length ? { left: all[0].left, right: all[all.length - 1].right } : view;
    const off = (el) => Math.round(mid(document.querySelector(el).getBoundingClientRect()) - mid(view));
    return { bar: !!bar, fits: bar ? bar.scrollWidth <= bar.clientWidth + 1 : false, btns, left: Math.round(view.left - main.left), right: Math.round(main.right - view.right),
      btnOff: Math.round(mid(row) - mid(view)), monthOff: off(".hdr-month"), aheadOff: document.querySelector(".hdr-ahead") ? off(".hdr-ahead") : 0 };
  });
  console.log(`::notice::desktop budget: buttons ${m.btns.join(", ")} px; app column gaps left ${m.left}, right ${m.right}; off center: buttons ${m.btnOff}, month ${m.monthOff}, future line ${m.aheadOff}`);
  if ([m.btnOff, m.monthOff, m.aheadOff].some((d) => Math.abs(d) > 3)) throw new Error(`the buttons, month or future line are off center (${m.btnOff}, ${m.monthOff}, ${m.aheadOff})`);
  if (!m.bar) throw new Error("no Budget action bar with a mouse");
  if (!m.fits) throw new Error("the Budget action buttons don't fit on one row");
  if (m.btns.some((w) => w > 240)) throw new Error(`a Budget action button is ${Math.max(...m.btns)}px wide`);
  if (Math.abs(m.left - m.right) > 2) throw new Error(`the app column isn't centered (left ${m.left}, right ${m.right})`);
  await page.evaluate(() => scrollTo(0, 700));
  await page.waitForTimeout(400);
  const stick = await page.evaluate(() => Math.round(document.querySelector(".bud-actbar").getBoundingClientRect().top - document.querySelector(".topbar").getBoundingClientRect().bottom));
  console.log(`::notice::desktop budget: after scrolling, the button row sits ${stick}px under the header`);
  if (Math.abs(stick) > 2) throw new Error(`after scrolling, the Budget buttons sit ${stick}px from the header`);
});
await step("41-desktop-hover-row", async () => {
  await page.evaluate(() => { location.hash = "#transactions"; });
  await page.waitForTimeout(800);
  await page.locator(".tx-list > .tx.has-acts").first().click({ button: "right" });
  await page.waitForTimeout(300);
  const labels = await page.locator(".ctx-menu").innerText();
  console.log(`::notice::desktop right-click row: "${labels.replace(/\s+/g, " ")}"`);
  if (!/Edit/.test(labels)) throw new Error(`the right-click menu reads "${labels}"`);
  await page.keyboard.press("Escape");
});

await page.setViewportSize({ width: 390, height: 844 });
await step("33b-overrun-alert", async () => {
  if (!overrunCat) throw new Error("the sample has no category with spending in each of the last 3 months");
  await page.evaluate(() => { location.hash = "#budget"; });
  await page.waitForTimeout(400);
  await openAlerts();
  await page.getByText(`${overrunCat.name} ran over 3 months in a row`).click({ timeout: 3000 });
  await page.getByRole("button", { name: "Set a target" }).click({ timeout: 3000 });
  await page.getByText(`Set a ${overrunCat.name} target?`).waitFor({ timeout: 3000 });
  const rows = await page.locator(".overrun-table span").count();
  if (rows !== 12) throw new Error(`the ran-over table has ${rows} cells, expected 12`);
  if (!(await page.getByRole("button", { name: "Keep it without a target" }).count())) throw new Error("the ran-over sheet has no Keep button");
  const clip = await page.evaluate(() => { const b = document.querySelector(".sheet-body"); return Math.round(b.firstElementChild.getBoundingClientRect().top - b.getBoundingClientRect().top); });
  if (clip < 0) throw new Error(`the ran-over sheet's first line is cut off by ${-clip}px`);
  const labels = await page.getByText(/monthly target$/i).count();
  if (labels !== 1) throw new Error(`the ran-over sheet shows ${labels} target labels, expected 1`);
});
await step("33c-overrun-not-now", async () => {
  await page.getByRole("button", { name: "Not now" }).click();
  await page.waitForTimeout(400);
  await openAlerts();
  const left = await page.getByText(`${overrunCat.name} ran over 3 months in a row`).count();
  await page.locator(".notif-close").click();
  if (left) throw new Error("Not now didn't hide the alert");
});
await step("34a-not-cleared-collapsed", async () => {
  await page.evaluate(() => { location.hash = "#transactions"; });
  await page.waitForTimeout(500);
  const sec = page.locator(".tx-unclr-sec");
  await sec.waitFor({ timeout: 3000 });
  if ((await page.locator(".tx-unclr-head").getAttribute("aria-expanded")) === "true") await page.locator(".tx-unclr-head").click();
  if (await sec.locator(".tx").count()) throw new Error("Pending at the bank doesn't close");
  const n = Number(await sec.locator(".tx-unclr-count").innerText());
  if (n !== 1) throw new Error(`Pending at the bank counts ${n}`);
  if (await page.locator('.tx-list > .tx[data-txid="smoke-merged"]').count()) throw new Error("an uncleared row also shows in the main list");
});
await step("34b-not-cleared-open", async () => {
  await page.locator(".tx-unclr-head").click();
  await page.locator('.tx-unclr-sec .tx[data-txid="smoke-merged"] .tx-pend').waitFor({ timeout: 3000 });
  if (!(await page.locator('.tx-list > .tx[data-txid="smoke-wa-typed"] .tx-unclr-dot').count())) throw new Error("a typed uncleared entry is not in the main list with its mark");
});
await step("34c-merged-from", async () => {
  await page.evaluate(async () => {
    const [{ ctx }, { openTxDetails }] = await Promise.all([import("./js/app.js"), import("./js/views/txDetails.js")]);
    openTxDetails(ctx, ctx.budget().transactions.find((t) => t.id === "smoke-merged"));
  });
  await page.getByText("Merged from").waitFor({ timeout: 3000 });
  const text = await page.locator(".sheet").last().innerText();
  if (!/Your entry[\s\S]*\$20\.00[\s\S]*The bank’s version[\s\S]*\$21\.50[\s\S]*Pending/.test(text)) throw new Error(`Merged from reads: ${text.replace(/\s+/g, " ").slice(0, 200)}`);
});
await page.keyboard.press("Escape");
await step("34d-wrong-account-alert", async () => {
  await page.waitForTimeout(300);
  await openAlerts();
  await page.locator(".notif-row", { hasText: "Smoke Grocer · $100.00 may be on the wrong account" }).click({ timeout: 3000 });
  await page.getByRole("button", { name: "Review the match" }).click({ timeout: 3000 });
  await page.getByText("On the wrong account?").waitFor({ timeout: 3000 });
});
await step("34e-wrong-account-merged", async () => {
  await page.getByRole("button", { name: "Merge", exact: true }).click();
  await page.waitForTimeout(400);
  const left = await page.evaluate(async () => {
    const { ctx } = await import("./js/app.js");
    const txs = ctx.budget().transactions;
    const t = txs.find((x) => x.id === "smoke-wa-typed");
    return { gone: !txs.some((x) => x.id === "plaid-smoke-wa"), moved: t?.accountId === ctx.budget().creditCards[0].id, bank: t?.bankId };
  });
  if (!left.gone || !left.moved || left.bank !== "smoke-wa") throw new Error(`merge left ${JSON.stringify(left)}`);
});
await step("33p-settings-payees-card", async () => {
  await page.evaluate(() => { location.hash = "#settings"; });
  await page.waitForTimeout(400);
  await page.getByRole("tab", { name: "Budgets" }).click();
  await page.waitForTimeout(400);
  if (await page.getByText("Accounts and cards").count()) throw new Error("Accounts and cards is still in This budget");
  await page.locator(".set-advanced").click();
  await page.locator(".set-count").first().scrollIntoViewIfNeeded();
});
await step("33q-payee-reset-list", async () => {
  await page.getByRole("button", { name: /^Words to strip from payee names: \d+/ }).click();
  await page.locator(".reset-row").first().waitFor({ timeout: 3000 });
});
await step("33q-settings-alerts", async () => {
  await page.evaluate(() => { location.hash = "#budget"; });
  await page.evaluate(() => { location.hash = "#settings"; });
  await page.getByRole("tab", { name: "Alerts" }).click({ timeout: 3000 });
  await page.getByRole("checkbox", { name: "Notifications", exact: true }).waitFor({ state: "attached", timeout: 3000 });
});
await step("33r-back-to-account-tab", async () => {
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await page.getByRole("tab", { name: "You" }).click();
});
await step("34-sign-out-from-settings", async () => {
  await page.evaluate(() => { location.hash = "#settings"; });
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Back to sign in" }).first().click({ timeout: 3000 });
  await page.getByRole("button", { name: "Back to sign in" }).last().click({ timeout: 3000 });
  await page.getByRole("button", { name: "Try it on this device" }).waitFor({ timeout: 5000 });
  if (await page.getByText("Couldn’t open").count()) throw new Error("signing out from Settings showed the error screen");
});



// Phone with touch: the bottom bar's + button and its pop-out menu.
const tp = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
tp.on("pageerror", (e) => errors.push(`page error (touch): ${e.message}`));
await tp.route(/^https:\/\/[^/]*workers\.dev\//, (r) => r.fulfill({ status: 503, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }));
const tStep = async (name, fn) => {
  try { await fn(); } catch (e) { errors.push(`${name}: ${e.message.split("\n")[0]}`); }
  await tp.waitForTimeout(500);
  await tp.screenshot({ path: join(shots, `${name}.png`) });
};
await tStep("50-touch-budget-fab", async () => {
  await tp.goto(base, { waitUntil: "networkidle" });
  await tp.getByRole("button", { name: "Try it on this device" }).click();
  await tp.locator('input[type="file"]').first().setInputFiles({ name: "sample.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(sample)) });
  await tp.waitForTimeout(1500);
  await tp.evaluate(() => { location.hash = "#budget"; });
  await tp.locator(".tabs .am-add").waitFor({ timeout: 4000 });
  const m = await tp.evaluate(() => {
    const f = document.querySelector(".tabs .am-add").getBoundingClientRect(), t = document.querySelector(".tabs").getBoundingClientRect();
    return { inBar: f.top >= t.top && f.bottom <= t.bottom, off: Math.round(f.left + f.width / 2 - innerWidth / 2), bar: !!document.querySelector(".bud-actbar") };
  });
  console.log(`::notice::touch budget: + button in the tab bar ${m.inBar}, ${m.off}px from its middle`);
  if (!m.inBar || Math.abs(m.off) > 2) throw new Error("the + button isn't in the middle of the tab bar");
  if (m.bar) throw new Error("the desktop button row shows on a touch phone");
  await tp.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await tp.waitForFunction(() => !document.querySelector("#notes > *"), null, { timeout: 8000 }); // a message lifts the totals bar while it shows
  await tp.waitForTimeout(400);
  const gap = await tp.evaluate(() => Math.round(document.querySelector(".tabs").getBoundingClientRect().top - document.querySelector(".bud-totals").getBoundingClientRect().bottom));
  if (Math.abs(gap) > 1) throw new Error(`at the end of the budget the totals bar floats ${gap}px above the tab bar`);
});
await tStep("51-touch-fab-open", async () => {
  await tp.locator(".tabs .am-add").first().tap();
  await tp.waitForTimeout(600);
  const m = await tp.evaluate(() => [...document.querySelectorAll(".am-stack .am-item")].map((b) => {
    const r = b.getBoundingClientRect();
    return { t: b.innerText.trim(), in: r.left >= 0 && r.right <= innerWidth && r.top >= 0, o: getComputedStyle(b).opacity };
  }));
  console.log(`::notice::touch budget menu: ${m.map((x) => x.t.replace(/\s+/g, " ")).join(" | ")}`);
  if (m.length < 3) throw new Error(`the + menu shows ${m.length} actions`);
  if (!/transaction/i.test(m[0].t)) throw new Error(`the action nearest the + button is "${m[0].t}"`);
  if (m.some((x) => !x.in)) throw new Error("a + menu action runs off the screen");
  if (m.some((x) => x.o !== "1")) throw new Error("a + menu action didn't finish popping in");
});
await tStep("52-touch-fab-action", async () => {
  await tp.locator(".am-item", { hasText: "Edit categories" }).tap();
  await tp.waitForTimeout(500);
  if (await tp.locator(".am-wrap").count()) throw new Error("the + menu stayed open after picking an action");
  if (!(await tp.locator(".arrange").count())) throw new Error("Edit categories from the + menu didn't open its screen");
  if (await tp.locator(".tabs").isVisible()) throw new Error("the tab bar shows over Edit categories");
  await tp.locator(".arrange .btn", { hasText: "Add category" }).tap();
  await tp.locator(".sheet input").first().fill("Smoke");
  if (!(await tp.locator(".sheet .btn", { hasText: "Add category" }).isEnabled())) throw new Error("Add category stays off after typing a name");
});
await tStep("53-touch-add-elsewhere", async () => {
  await tp.keyboard.press("Escape");
  await tp.waitForTimeout(500);
  await tp.locator(".arr-bar .btn", { hasText: "Done" }).tap();
  await tp.waitForTimeout(500);
  await tp.locator(".tabs .nav-btn", { hasText: "Accounts" }).tap();
  await tp.waitForTimeout(500);
  await tp.locator(".tabs .am-add").tap();
  await tp.waitForTimeout(600);
  // With something to fix, the + opens the list first; Add transaction is one more tap.
  if (await tp.locator(".tabs .fix-n").count()) {
    await tp.locator(".am-item", { hasText: "Add transaction" }).tap();
    await tp.waitForTimeout(600);
  } else if (await tp.locator(".am-wrap").count()) throw new Error("+ away from Budget opened the menu");
  if (!(await tp.locator(".sheet").count())) throw new Error("+ away from Budget didn't open a new transaction");
});
await tp.close();

// The Guide's looks are stylesheets and motion only a browser can run. Own browser context, so no other step's data is touched.
{
  const gp = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: "reduce" })).newPage();
  await gp.route(/^https:\/\/[^/]*workers\.dev\//, (r) => r.fulfill({ status: 503, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }));
  gp.on("pageerror", (e) => errors.push(`guide looks page error: ${e.message} ${String(e.stack).split("\n").slice(1, 5).join(" | ")}`));
  try {
    await gp.goto(base, { waitUntil: "networkidle" });
    await gp.getByRole("button", { name: "Try it on this device" }).click();
    await gp.locator('input[type="file"]').first().setInputFiles({ name: "sample.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(sample)) });
    await gp.waitForTimeout(1500);
    await gp.evaluate(async () => { await (await import("./js/store.js")).deviceSet("guidedTab", true); location.hash = ""; });
    await gp.reload({ waitUntil: "networkidle" });
    const gd = gp.locator(".gd");
    // The money bubble keeps every tap to itself (taps.mjs tries that): here it goes before the next click.
    await gp.addLocatorHandler(gp.locator(".bubble-shade"), () => gp.evaluate(() => document.querySelector("#toasts").replaceChildren()));
    await gd.locator(".gd-short", { hasText: "Settings" }).click({ timeout: 5000 });
    // Picking a look lands on Start, so each one is chosen from Settings again.
    for (const [i, [id, name]] of [["bank", "Private bank"], ["glass", "Liquid glass"], ["instrument", "Instrument"], ["stack", "Card stack"], ["atelier", "Atelier"]].entries()) {
      if (i) await gd.locator(".gd-short", { hasText: "Settings" }).click({ timeout: 5000 });
      await gd.getByRole("button", { name: /^Look/ }).click({ timeout: 3000 });
      await gd.locator(".gd-row", { hasText: name }).click({ timeout: 3000 });
      await gp.locator(`.gd[data-look="${id}"]`).waitFor({ timeout: 3000 });
      await gp.waitForTimeout(1500);
      await gp.screenshot({ path: join(shots, `24-look-${id}.png`) });
    }
    console.log("24-guide-looks: all five opened");
    // A purchase typed one question at a time: amount, store, check, save. Then every look's check card.
    await gd.locator(".gd-home").click();
    await gd.getByRole("button", { name: "I bought something" }).click({ timeout: 3000 });
    for (const k of ["8", "7", "5"]) await gp.locator(".dock-key", { hasText: k }).first().dispatchEvent("pointerdown");
    await gp.screenshot({ path: join(shots, "25a-amount.png") });
    await gp.locator(".dock-key.done").dispatchEvent("pointerdown");
    await gd.getByText("Where was it?").waitFor({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "25b-store.png") });
    await gd.locator(".gd-lead input").fill("Spot");
    await gd.locator(".gd-cats button").first().click();
    await gd.getByRole("button", { name: "Save", exact: true }).waitFor({ timeout: 3000 });
    await gp.setViewportSize({ width: 390, height: 750 });
    if (!(await gd.getByRole("button", { name: /^Save this location\s*Off/ }).count())) errors.push("25: a new purchase must start with location saving off");
    // Split: a line per category, saved only once nothing is left to assign. Transfer is its own card.
    const fit = async (name) => {
      for (const id of ["atelier", "bank", "glass", "instrument", "stack"]) {
        await gp.evaluate((look) => { document.querySelector(".gd").dataset.look = look; document.body.dataset.look = look; }, id);
        await gp.waitForTimeout(700);
        await gp.screenshot({ path: join(shots, `${name}-${id}.png`) });
        const over = await gp.evaluate(() => { const el = document.querySelector(".gd-scene.tight > .gd-lead"); return el.scrollHeight - el.clientHeight; });
        if (over > 1) errors.push(`${name} ${id}: the card scrolls by ${over}px`);
      }
    };
    await gd.getByRole("button", { name: "Split", exact: true }).click();
    await gd.getByText("Split $8.75").waitFor({ timeout: 3000 });
    await fit("25e-split");
    await gd.getByRole("button", { name: "Transfer instead" }).click();
    await gd.getByText("Transfer $8.75").waitFor({ timeout: 3000 });
    await fit("25f-transfer");
    await gd.getByRole("button", { name: "Back", exact: true }).click();
    await gd.getByRole("button", { name: "Back", exact: true }).click();
    await gd.getByRole("button", { name: "Save", exact: true }).waitFor({ timeout: 3000 });
    for (const id of ["atelier", "bank", "glass", "instrument", "stack"]) {
      await gp.evaluate(async (look) => { document.querySelector(".gd").dataset.look = look; document.body.dataset.look = look; }, id);
      await gp.waitForTimeout(900);
      await gp.screenshot({ path: join(shots, `25c-check-${id}.png`) });
      const over = await gp.evaluate(() => { const el = document.querySelector(".gd-scene.tight > .gd-lead"); return el.scrollHeight - el.clientHeight; });
      if (over > 1) errors.push(`25 ${id}: the check card scrolls by ${over}px`);
    }
    await gd.getByRole("button", { name: "Save", exact: true }).click();
    await gp.setViewportSize({ width: 390, height: 844 });
    await gd.locator(".gd-buf").waitFor({ timeout: 3000 });
    // The saved purchase opens from its Guide card into the same questions, filled in.
    await gd.getByRole("button", { name: /^Recent activity/ }).click();
    await gd.locator(".gd-row", { hasText: "8.75" }).first().click({ timeout: 3000 });
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren()); // the Saved pop-up sits over Edit
    await gd.getByRole("button", { name: "Edit", exact: true }).click({ timeout: 3000 });
    await gd.getByText("$8.75").first().waitFor({ timeout: 3000 });
    await gp.screenshot({ path: join(shots, "25d-edit.png") });
    console.log("25-guide-purchase: saved and reopened");
    // Money in: a return asks for its category, income goes to Ready to Assign.
    for (const [kind, shot] of [["A return", "25g-return"], ["Income", "25h-income"]]) {
      await gd.locator(".gd-home").click();
      await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
      await gd.getByRole("button", { name: "Money came in" }).click({ timeout: 3000 });
      await gd.getByRole("button", { name: new RegExp(`^${kind}`) }).click({ timeout: 3000 });
      for (const k of ["5", "0", "0"]) await gp.locator(".dock-key", { hasText: k }).first().dispatchEvent("pointerdown");
      await gp.locator(".dock-key.done").dispatchEvent("pointerdown");
      await gd.getByText(kind === "Income" ? "Who paid you?" : "Where was it?").waitFor({ timeout: 3000 });
      await gp.waitForTimeout(900);
      await gp.screenshot({ path: join(shots, `${shot}-payee.png`) });
      // The box is there from the start and narrows the list; the tiles step aside while typing.
      const box = gd.locator(".gd-lead input");
      if (await gd.locator(".gd-pick").count()) errors.push(`${shot}: no payee should be suggested away from a saved spot`);
      await box.fill("Spot");
      await gp.screenshot({ path: join(shots, `${shot}-typing.png`) });
      await gd.locator(".gd-cats button").first().click();
      if (kind === "A return") {
        await gd.getByText("What was it spent from?").waitFor({ timeout: 3000 });
        await gp.waitForTimeout(900);
        await gp.screenshot({ path: join(shots, `${shot}-category.png`) });
        await gd.locator(".gd-pick").first().click();
      }
      await gd.getByRole("button", { name: "Save", exact: true }).waitFor({ timeout: 3000 });
      await gp.waitForTimeout(900);
      await gp.screenshot({ path: join(shots, `${shot}.png`) });
      if (!(await gd.locator(".gd-row", { hasText: "+$500.00" }).count())) errors.push(`${shot}: the amount should come in as money in`);
      if (kind === "Income" && !(await gd.locator(".gd-row", { hasText: "Ready to Assign" }).count())) errors.push(`${shot}: income should go to Ready to Assign`);
      await gd.getByRole("button", { name: "Save", exact: true }).click();
      await gd.locator(".gd-buf").waitFor({ timeout: 3000 });
    }
    // Start with its shortcuts in every look.
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    for (const id of ["bank", "glass", "instrument", "stack", "atelier"]) {
      await gp.evaluate((look) => { document.querySelector(".gd").dataset.look = look; document.body.dataset.look = look; }, id);
      await gp.waitForTimeout(700);
      await gp.screenshot({ path: join(shots, `25i-start-${id}.png`) });
    }
    // Move money: a category, the switch, another category, an amount, every look.
    await gd.locator(".gd-home").click();
    await gd.getByRole("button", { name: /^Plan\b/ }).click({ timeout: 3000 });
    await gd.getByRole("button", { name: "Move or assign money" }).click({ timeout: 3000 });
    await gd.locator(".gd-lead .gd-row", { hasText: "Ready to Assign" }).click({ timeout: 3000 });
    await gd.getByRole("button", { name: "+ Add a category" }).click({ timeout: 3000 });
    // The first source row: the list's end can sit under a toast or a moving card on a slow runner.
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    await gp.waitForTimeout(900);
    await gd.locator(".gd-lead .gd-row").first().click({ timeout: 8000 });
    await gd.locator(".gd-move-box input[type=range]").fill("1");
    for (const id of ["bank", "glass", "instrument", "stack", "atelier"]) {
      await gp.evaluate((look) => { document.querySelector("#toasts")?.replaceChildren(); document.querySelector(".gd").dataset.look = look; document.body.dataset.look = look; }, id);
      await gp.waitForTimeout(700);
      await gp.screenshot({ path: join(shots, `26a-move-${id}.png`) });
    }
    await gd.getByRole("button", { name: /^Move \$/ }).click({ timeout: 3000 });
    await gd.getByText("Ready to Assign").first().waitFor({ timeout: 3000 });
    // Goal funding: Ready to Assign, then Auto-assign.
    await gd.getByRole("button", { name: "Move or assign money" }).click({ timeout: 3000 });
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    await gd.locator(".gd-lead .gd-row", { hasText: "Ready to Assign" }).click({ timeout: 8000 });
    await gd.getByRole("button", { name: "Auto-assign goals" }).click({ timeout: 8000 });
    await gd.locator(".gd-lead .gd-row").first().click({ timeout: 8000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "26b-auto.png") });
    await gd.locator(".gd-pill", { hasText: "Cancel" }).click({ timeout: 8000 });
    console.log("26-guide-move: moved");
    // Cancel and the keypad's ✕ both leave without saving.
    await gd.locator(".gd-home").click();
    const count = () => gp.evaluate(() => Object.entries(localStorage).join("").length);
    const before = await count();
    await gd.getByRole("button", { name: "I bought something" }).click({ timeout: 3000 });
    await gp.locator(".dock-x").dispatchEvent("pointerdown");
    await gp.waitForTimeout(900); // the keypad eats one click after closing on pointerdown
    await gd.locator(".gd-buf").waitFor({ timeout: 3000 });
    await gd.getByRole("button", { name: "I bought something" }).click({ timeout: 3000 });
    await gp.locator(".dock-key", { hasText: "5" }).first().dispatchEvent("pointerdown");
    await gp.locator(".dock-key.done").dispatchEvent("pointerdown");
    await gd.getByText("Where was it?").waitFor({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "27-back-cancel.png") });
    await gd.locator(".gd-pill", { hasText: "Back" }).click();
    await gd.getByText("How much?").waitFor({ timeout: 3000 });
    await gd.locator(".gd-pill", { hasText: "Cancel" }).click({ timeout: 3000 });
    await gd.locator(".gd-buf").waitFor({ timeout: 3000 });
    if (await count() !== before) throw new Error("cancelling an entry changed stored data");
    console.log("27-guide-cancel: nothing saved");
    // A split saved from its two lines.
    const keys = async (digits) => {
      for (const k of digits) await gp.locator(".dock-key", { hasText: k }).first().dispatchEvent("pointerdown");
      await gp.locator(".dock-key.done").dispatchEvent("pointerdown");
      await gp.waitForTimeout(900);
    };
    const line = async (nth) => {
      await gd.getByRole("button", { name: /^Add a category/ }).click();
      await gp.locator('.pick-list [role="option"]').nth(nth).click();
      await gp.waitForTimeout(900);
    };
    await gd.getByRole("button", { name: "I bought something" }).click({ timeout: 3000 });
    await keys("5555");
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    await gd.locator(".gd-lead input").fill("Smoke Split Shop");
    await gd.getByRole("button", { name: "Next", exact: true }).click();
    await gd.getByRole("button", { name: "Split", exact: true }).click({ timeout: 3000 });
    await line(0);
    await line(1);
    const bars = gd.locator(".split-bar");
    const sums = () => gd.locator(".gd-split .gd-amt").allInnerTexts();
    await bars.nth(1).fill("20");
    if ((await sums()).join() !== "$35.55,$20.00") errors.push(`28: after dragging, the lines read ${await sums()}`);
    // A typed amount stays put; dragging the other stops at what is left.
    await gd.locator(".gd-split .gd-amt").first().click();
    await keys("12");
    await bars.nth(1).fill("55");
    if ((await sums()).join() !== "$0.12,$55.43") errors.push(`28: after typing, the lines read ${await sums()}`);
    await bars.nth(1).fill("30");
    for (const id of ["atelier", "bank", "glass", "instrument", "stack"]) {
      await gp.evaluate((look) => { document.querySelector(".gd").dataset.look = look; document.body.dataset.look = look; }, id);
      await gp.waitForTimeout(700);
      await gp.screenshot({ path: join(shots, `28a-split-${id}.png`) });
    }
    await gp.evaluate(() => { document.querySelector(".gd").dataset.look = "atelier"; document.body.dataset.look = "atelier"; });
    await gd.locator(".gd-split").nth(1).locator("button").first().click();
    await gd.getByRole("button", { name: "Remove this line" }).click({ timeout: 3000 });
    await line(1);
    await gd.locator(".split-bar").nth(1).fill("55");
    // Left on the split card and the app closed: Start offers it, and the check card behind it saves the split.
    await gp.reload({ waitUntil: "networkidle" });
    await gd.getByRole("button", { name: /^Pick up where you left off/ }).click({ timeout: 5000 });
    await gd.getByText("Split $55.55").waitFor({ timeout: 3000 });
    await gd.getByRole("button", { name: "Back", exact: true }).click();
    await gd.getByText("Split in 2").waitFor({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gd.getByRole("button", { name: "Save", exact: true }).click({ timeout: 3000 });
    await gd.locator(".gd-buf").waitFor({ timeout: 3000 });
    if (await gd.getByText("Pick up where you left off").count()) errors.push("28: a saved entry is still offered on Start");
    console.log("28-guide-split: saved");
    // Payee editing: its card, a new name, then a merge.
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    await gd.getByRole("button", { name: /^Recent activity/ }).click();
    await gd.locator(".gd-row", { hasText: "Smoke Split Shop" }).first().click({ timeout: 3000 });
    await gp.screenshot({ path: join(shots, "29a-tx.png") });
    await gd.locator(".gd-home").click();
    await gp.locator(".gd-find:not(.gd-undo)").click();
    await gp.locator(".srch input").first().fill("Smoke Split Shop");
    await gp.locator(".srch-row", { has: gp.locator(".srch-detail", { hasText: "1 transaction" }) }).first().click({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "29b-payee.png") });
    await gd.getByRole("button", { name: "Edit", exact: true }).click({ timeout: 3000 });
    await gd.getByRole("button", { name: /^Merge with another/ }).waitFor({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "29c-edit.png") });
    await gd.getByRole("button", { name: /^Name/ }).click();
    await gd.getByLabel("Payee name").fill("Smoke Renamed Shop");
    await gd.getByRole("button", { name: "Save", exact: true }).click();
    await gd.getByRole("heading", { name: "Smoke Renamed Shop" }).waitFor({ timeout: 3000 });
    await gd.getByRole("button", { name: /^New purchases/ }).click();
    await gd.getByRole("button", { name: "Suggest, I confirm" }).click();
    await gp.locator('.pick-list [role="option"]').nth(0).click();
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "29d-category.png") });
    await gd.getByRole("button", { name: "Back", exact: true }).or(gd.locator(".gd-tab", { hasText: "Edit" })).first().click();
    await gd.getByRole("button", { name: /^Merge with another/ }).click({ timeout: 3000 });
    await gd.locator(".gd-lead input").fill("Smoke Grocer");
    await gd.locator(".gd-row", { hasText: "Smoke Grocer" }).click({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "29e-keep.png") });
    await gd.locator(".gd-row", { hasText: "Smoke Grocer" }).click({ timeout: 3000 });
    await gd.getByRole("heading", { name: "Smoke Grocer" }).waitFor({ timeout: 3000 });
    console.log("29-guide-payee: renamed, categorized and merged");
    // Past months: the list, one month, and a category's history.
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    await gd.locator(".gd-home").click();
    await gd.locator(".gd-pick", { hasText: "Recent activity" }).click({ timeout: 3000 });
    await gd.getByRole("button", { name: "Past months" }).click({ timeout: 10000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "30a-past-months.png") });
    await gd.locator(".gd-row").first().click({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "30b-month.png") });
    await gd.locator(".gd-row").first().click({ timeout: 3000 });
    await gd.locator(".gd-kicker", { hasText: "History" }).waitFor({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "30c-category-history.png") });
    // A month in a category's history shows that category only.
    await gd.locator(".gd-row").first().click({ timeout: 3000 });
    await gd.getByText("Assigned", { exact: true }).waitFor({ timeout: 3000 });
    if (await gd.getByText("Left unassigned").count()) errors.push("30d: a category's month shows the whole budget");
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "30d-category-month.png") });
    await gd.locator(".gd-home").click();
    await gd.locator(".gd-pick", { hasText: "Check the budget" }).click({ timeout: 3000 });
    // Another month's amounts, and the card a tile opens stays in that month.
    await gd.getByRole("button", { name: "Earlier month" }).or(gd.getByRole("button", { name: "Later month" })).and(gd.locator(":enabled")).last().click({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "30e-budget-other-month.png") });
    await gd.locator(".gd-pick").first().click({ timeout: 3000 });
    await gd.locator(".gd-kicker", { hasText: "·" }).waitFor({ timeout: 3000 });
    await gp.screenshot({ path: join(shots, "30e-category-other-month.png") });
    await gd.locator(".gd-home").click();
    await gd.locator(".gd-pick", { hasText: "Check the budget" }).click({ timeout: 3000 });
    await gd.locator(".gd-pick").first().click({ timeout: 3000 });
    await gd.locator(".gd-note", { hasText: "spent this month" }).waitFor({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "30e-category-spent.png") });
    console.log("30-guide-history: opened");
    await gd.locator(".gd-home").click();
    // The transaction list: filter it, then change two rows at once.
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    await gd.locator(".gd-home").click();
    await gd.getByRole("button", { name: /^Recent activity/ }).click();
    await gd.getByRole("button", { name: "All transactions" }).click({ timeout: 12000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "30g-list.png") });
    await gd.getByRole("button", { name: /^Filters/ }).click({ timeout: 3000 });
    await gd.getByLabel("Search transactions").fill("Smoke");
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "30h-filters.png") });
    await gd.getByRole("button", { name: /^Show \d+ transaction/ }).click({ timeout: 3000 });
    // Press and hold a row to start picking; lifting the finger keeps it picked.
    const held = gd.locator(".gd-hold").first();
    await held.hover();
    await gp.mouse.down();
    await gp.waitForTimeout(800);
    await gp.mouse.up();
    await gd.getByRole("button", { name: "Change 1 selected" }).waitFor({ timeout: 3000 });
    await gd.getByRole("button", { name: "Select all" }).click();
    await gp.screenshot({ path: join(shots, "30i-select.png") });
    await gd.getByRole("button", { name: /^Change \d+ selected/ }).click();
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "30j-change.png") });
    await gd.locator(".gd-pick", { hasText: /^Mark (not )?cleared/ }).click({ timeout: 3000 });
    await gd.getByRole("button", { name: /^Filters/ }).waitFor({ timeout: 3000 });
    console.log("30-guide-list: filtered and changed");
    // A duplicate pair and a card payment half waiting, each answered on its own card.
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    await gp.evaluate(async () => {
      const { ctx } = await import("./js/app.js");
      const b = ctx.budget();
      const [one, two] = b.transactions.filter((t) => t.type === "expense" && !t.reconciled && !t.splits).slice(-2);
      const card = b.creditCards[0];
      ctx.ui.holdPay = [{ id: "smoke-hold", itemId: "p-x", accountId: card.id, card: true, amount: 61, name: "Smoke Payment", raw: { transaction_id: "smoke-hold", account_id: "p-x", amount: -61, date: one.date, name: "Smoke Payment" } }];
      // From a file, so two different stores may still be one purchase.
      ctx.updateBudget((x) => ({ ...x, transactions: x.transactions.map((t) => (t.id === one.id ? { ...t, fromFile: true, amount: Math.abs(t.amount) } : t.id === two.id ? { ...t, amount: Math.abs(t.amount) } : t)), pendingDuplicates: [{ newTxId: one.id, existingTxId: two.id }] }));
    });
    await gd.locator(".gd-row", { hasText: "possible duplicate" }).click({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "30k-duplicate.png") });
    await gd.getByRole("button", { name: /keep both/ }).click();
    await gd.getByText("No duplicates left").waitFor({ timeout: 3000 });
    await gd.locator(".gd-tab", { hasText: "Transactions" }).click();
    await gd.locator(".gd-row", { hasText: "waiting for a match" }).click({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "30l-waiting.png") });
    await gd.locator(".gd-row", { hasText: "Smoke Payment" }).click();
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "30m-match.png") });
    console.log("30-guide-fix: duplicate kept, match asked");
    // Accounts: add one, rename it, move money into it, delete it.
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    await gd.locator(".gd-home").click();
    await gd.getByRole("button", { name: "My accounts" }).click({ timeout: 3000 });
    await gd.getByRole("button", { name: "Add an account or card" }).click({ timeout: 3000 });
    await gd.getByLabel("Account name").fill("Smoke Jar");
    await gd.getByRole("button", { name: /^Balance now/ }).click();
    await keys("7");
    await gp.screenshot({ path: join(shots, "31a-new-account.png") });
    await gd.getByRole("button", { name: "Add", exact: true }).click();
    await gd.locator(".gd-pick", { hasText: "Smoke Jar" }).click({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "31b-account.png") });
    await gd.getByRole("button", { name: "Edit", exact: true }).click();
    await gd.getByRole("button", { name: /^Name/ }).click({ timeout: 3000 });
    await gd.getByLabel("Account name").fill("Smoke Tin");
    await gd.getByRole("button", { name: "Save", exact: true }).click();
    await gd.getByRole("heading", { name: "Smoke Tin" }).waitFor({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "31c-account-edit.png") });
    await gd.getByRole("button", { name: "Done", exact: true }).click();
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    await gd.getByRole("button", { name: "Transfer", exact: true }).click({ timeout: 3000 });
    await keys("3");
    await gd.getByRole("button", { name: /^To/ }).click({ timeout: 3000 });
    await gp.locator('.pick-list [role="option"]').first().click();
    await gp.waitForTimeout(900);
    await gd.getByRole("button", { name: "Save", exact: true }).click();
    await gd.getByRole("button", { name: "Reconcile" }).waitFor({ timeout: 3000 });
    console.log("31-guide-accounts: added, renamed and transferred");
    // Reconciling that account: a different bank balance is adjusted and finished.
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    await gd.getByRole("button", { name: "Reconcile", exact: true }).click({ timeout: 3000 });
    if (await gd.getByRole("button", { name: "Finish", exact: true }).isEnabled()) throw new Error("the Guide's Finish works before a bank balance is entered");
    await gd.getByRole("button", { name: /^Bank says/ }).click({ timeout: 3000 });
    await keys("99");
    await gp.screenshot({ path: join(shots, "31d-reconcile.png") });
    await gd.getByRole("button", { name: /and finish$|^Finish$/ }).click({ timeout: 3000 });
    await gp.locator(".reveal").waitFor({ timeout: 3000 });
    await gp.waitForTimeout(3200);
    await gp.screenshot({ path: join(shots, "31e-reconcile-reveal.png") });
    await gp.locator(".reveal").click();
    if (await gp.locator(".reveal").count()) throw new Error("the reconcile reveal stayed after a tap");
    await gd.getByRole("heading", { name: "Which account?" }).waitFor({ timeout: 3000 });
    console.log("31-guide-reconcile: finished");
    // Trends as dates.
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    await gd.locator(".gd-home").click();
    await gd.locator(".gd-buf").click({ timeout: 3000 });
    await gd.locator(".gd-chart .ins-chart").waitFor({ timeout: 3000 });
    await gp.waitForTimeout(1500);
    await gp.screenshot({ path: join(shots, "33-trends.png") });
    await gd.getByRole("button", { name: "1 year" }).click({ timeout: 3000 });
    await gd.getByRole("button", { name: "Months" }).click({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "33a-trends-year.png") });
    await gd.locator(".gd-pick", { hasText: "Get more buffer" }).click({ timeout: 3000 });
    await gd.locator(".gd-step").first().waitFor({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "33b-more-buffer.png") });
    console.log("33-guide-trends: opened");
    // The payee list, a filter-free search, and two look-alike names merged from the suggestion card.
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    await gp.evaluate(async () => {
      const { ctx } = await import("./js/app.js");
      const b = ctx.budget();
      const [one, two] = b.transactions.filter((t) => t.type === "expense").slice(-2);
      ctx.updateBudget((x) => ({ ...x, transactions: x.transactions.map((t) => (t.id === one.id ? { ...t, payee: "Smoke Bakery", originalPayee: "Smoke Bakery" } : t.id === two.id ? { ...t, payee: "Smoke Bakery Co", originalPayee: "Smoke Bakery Co" } : t)) }));
    });
    await gd.locator(".gd-home").click();
    await gd.locator(".gd-short", { hasText: "Settings" }).click({ timeout: 5000 });
    await gd.getByRole("button", { name: /^Budgets/ }).click({ timeout: 3000 });
    await gd.getByRole("button", { name: "Payees", exact: true }).click({ timeout: 8000 });
    await gd.getByLabel("Search payees").fill("Smoke Bakery");
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "31e-payees.png") });
    await gd.getByRole("button", { name: /possible duplicate/ }).click({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "31f-suggest.png") });
    await gd.getByRole("button", { name: /^Merge \d/ }).click({ timeout: 3000 });
    console.log("31-guide-payees: listed and merged");
    // Reset lists, a word to strip, then archiving an account that still has money, and erase's card (not pressed).
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    await gd.locator(".gd-tab", { hasText: "Payees" }).click({ timeout: 8000 });
    await gd.getByRole("button", { name: /^Reset lists/ }).click({ timeout: 8000 });
    await gd.getByRole("button", { name: /^Words to strip/ }).click({ timeout: 3000 });
    await gd.getByRole("button", { name: /^Add a word/ }).click({ timeout: 3000 });
    await gd.getByLabel("Word to strip").fill("SQ*");
    await gd.getByRole("button", { name: "Add", exact: true }).click();
    await gd.getByRole("button", { name: /^SQ\*/ }).waitFor({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "32a-words.png") });
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    await gd.locator(".gd-home").click();
    await gd.getByRole("button", { name: "My accounts" }).click({ timeout: 3000 });
    await gd.locator(".gd-pick", { hasText: "Chase Checking" }).click({ timeout: 3000 });
    await gd.getByRole("button", { name: "Edit", exact: true }).click({ timeout: 8000 });
    // It has history: archive only.
    if (await gd.getByRole("button", { name: /^Delete/ }).count()) errors.push("32: an account with history offers Delete");
    await gd.getByRole("button", { name: /^Archive/ }).click({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "32b-close.png") });
    await gd.locator(".gd-home").click();
    await gd.locator(".gd-short", { hasText: "Settings" }).click({ timeout: 8000 });
    await gd.getByRole("button", { name: /^Backup & device/ }).click({ timeout: 3000 });
    await gd.getByRole("button", { name: "Erase this device" }).click({ timeout: 3000 });
    await gd.getByRole("button", { name: "Erase everything" }).waitFor({ timeout: 3000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "32c-erase.png") });
    await gd.locator(".gd-pill", { hasText: "Cancel" }).click({ timeout: 3000 });
    const chooser = gp.waitForEvent("filechooser", { timeout: 8000 });
    await gd.getByRole("button", { name: "Restore a backup" }).click({ timeout: 3000 });
    await (await chooser).setFiles({ name: "sample.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(sample)) });
    await gd.getByRole("button", { name: "Restore backup" }).waitFor({ timeout: 5000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "32d-restore.png") });
    await gd.getByRole("button", { name: "Restore backup" }).click({ timeout: 3000 });
    await gd.locator(".gd-buf").waitFor({ timeout: 5000 });
    console.log("32-guide-upkeep: words, account archive, erase and restore cards");
    // A full-app sheet over the Guide shows as a Guide card, in two looks.
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    for (const [look, shot] of [["Atelier", "33a"], ["Private bank", "33b"]]) {
      await gd.locator(".gd-home").click();
      await gd.locator(".gd-short", { hasText: "Settings" }).click({ timeout: 8000 });
      await gd.getByRole("button", { name: /^Look/ }).click({ timeout: 3000 });
      await gd.getByRole("button", { name: new RegExp(`^${look}`) }).click({ timeout: 3000 });
      await gd.locator(".gd-home").click();
      await gd.locator(".gd-short", { hasText: "Settings" }).click({ timeout: 8000 });
      await gd.getByRole("button", { name: /^About/ }).click({ timeout: 3000 });
      await gd.getByRole("button", { name: "What's new" }).click({ timeout: 3000 });
      await gp.locator(".sheet-close[data-pill=Back]").waitFor({ timeout: 3000 });
      await gp.waitForTimeout(900);
      await gp.screenshot({ path: join(shots, `${shot}-sheet.png`) });
      await gp.locator(".sheet-close").click();
    }
    console.log("33-guide-sheets: full-app sheet dressed as a Guide card");
    await gd.locator(".gd-home").click();
    // The full form has one location control, a switch that starts off.
    await gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    await gd.locator(".gd-short", { hasText: "Full app" }).click({ timeout: 3000 });
    await gp.locator(".tabs .am-add").first().click({ timeout: 3000 });
    await gp.locator(".am-stack .am-item", { hasText: "Add transaction" }).click({ timeout: 3000 });
    const spot = gp.locator(".tx-spot");
    await spot.waitFor({ timeout: 3000 });
    if (await spot.locator("input").isChecked()) errors.push("29f: location saving starts on");
    // The keypad opens with the form; close it first.
    await gp.locator(".dock-x").dispatchEvent("pointerdown", undefined, { timeout: 3000 });
    await gp.waitForTimeout(900);
    await spot.click({ timeout: 3000 });
    if (!(await gp.locator(".tx-spot input").isChecked())) errors.push("29f: the location switch does not turn on");
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "29f-location-switch.png") });
    // The same bars in the full form.
    await gp.locator(".tx-sheet input.amount-input").first().click();
    await keys("5555");
    await gp.locator(".tx-split-toggle").click({ timeout: 3000 });
    const full = gp.locator(".tx-split-ed .split-bar");
    await full.nth(1).fill("20");
    const typed = () => gp.locator(".tx-split-ed-amt input").evaluateAll((els) => els.map((e) => e.value).join());
    if ((await typed()) !== "$35.55,$20.00") errors.push(`29g: the full form's bars read ${await typed()}`);
    await gp.screenshot({ path: join(shots, "29g-full-split.png") });
    // Guide categories: add, set a goal, order by drag, archive. Dragging inside the card needs a real browser.
    await gp.evaluate(async () => { document.querySelector("#toasts")?.replaceChildren(); });
    await gp.reload({ waitUntil: "networkidle" });
    await gp.evaluate(() => { location.hash = "guided"; });
    const clearToasts = () => gp.evaluate(() => document.querySelector("#toasts")?.replaceChildren());
    await gd.locator('.gd-pick[data-tile="plan"]').click({ timeout: 15000 });
    await gd.locator(".gd-pick", { hasText: "Categories and goals" }).click({ timeout: 15000 });
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "30a-categories.png") });
    await gd.getByRole("button", { name: "New category" }).click({ timeout: 15000 });
    await gd.locator(".gd-lead input").fill("Smoke Coffee");
    await gd.getByRole("button", { name: "Next" }).click({ timeout: 15000 });
    await gd.locator(".gd-row").first().click({ timeout: 15000 });
    await gd.getByRole("heading", { name: "Smoke Coffee" }).waitFor({ timeout: 15000 });
    await clearToasts();
    await gp.waitForTimeout(900);
    await gp.screenshot({ path: join(shots, "30b-category.png") });
    await gd.locator(".gd-row", { hasText: "Goal" }).click({ timeout: 15000 });
    await gd.locator(".gd-row", { hasText: "Same amount each month" }).click({ timeout: 15000 });
    for (const k of ["2", "5", "0", "0"]) await gp.locator(".dock-key", { hasText: k }).first().dispatchEvent("pointerdown");
    await gp.locator(".dock-key.done").dispatchEvent("pointerdown");
    await gd.getByRole("button", { name: "Save goal" }).click({ timeout: 15000 });
    await gd.locator(".gd-row", { hasText: "$2,500.00" }).waitFor({ timeout: 15000 });
    await clearToasts();
    await gd.locator(".gd-tab", { hasText: "Categories" }).click({ timeout: 15000 });
    await gd.getByRole("button", { name: "Change the order" }).click({ timeout: 15000 });
    await gp.waitForTimeout(900);
    const names = () => gd.locator(".gd-order .bud-group").first().locator(".arr-name").allTextContents();
    const was = await names();
    const from = await gd.locator(".gd-order .bud-cat .bud-handle").first().boundingBox();
    const to = await gd.locator(".gd-order .bud-group").first().locator(".bud-cat").nth(1).boundingBox();
    await gp.mouse.move(from.x + 20, from.y + from.height / 2);
    await gp.mouse.down();
    await gp.mouse.move(from.x + 20, to.y + to.height * 0.8, { steps: 8 });
    await gp.screenshot({ path: join(shots, "30c-dragging.png") });
    await gp.mouse.up();
    await gp.waitForTimeout(900);
    const now = await names();
    if (now[0] !== was[1] || now[1] !== was[0]) errors.push(`30: drag did not reorder (${was.slice(0, 2)} -> ${now.slice(0, 2)})`);
    await gp.screenshot({ path: join(shots, "30d-order.png") });
    await clearToasts();
    await gd.getByRole("button", { name: "Done" }).click({ timeout: 15000 });
    await gd.locator(".gd-row", { hasText: "Smoke Coffee" }).click({ timeout: 15000 });
    await gd.getByRole("button", { name: "Archive category" }).click({ timeout: 15000 });
    await clearToasts();
    await gd.getByRole("button", { name: /^Archived/ }).click({ timeout: 15000 });
    await gd.locator(".gd-row", { hasText: "Smoke Coffee" }).waitFor({ timeout: 15000 });
    console.log("30-guide-categories: added, goal set, reordered and archived");
    // Last, since it erases this browser's sample budget: the Guide's erase card.
    await gp.goto("about:blank");
    await gp.goto(base, { waitUntil: "networkidle" });
    await gd.locator(".gd-home").click({ timeout: 5000 });
    await gd.locator(".gd-short", { hasText: "Settings" }).click({ timeout: 8000 });
    await gd.getByRole("button", { name: /^Backup & device/ }).click({ timeout: 3000 });
    await gd.getByRole("button", { name: "Erase this device" }).click({ timeout: 3000 });
    await gd.getByRole("button", { name: "Erase everything" }).click({ timeout: 3000 });
    await gp.getByText("Welcome to ToozBudget").waitFor({ timeout: 8000 });
    console.log("32-guide-erase: erased");
  } catch (e) { errors.push(`24-guide-looks: ${e.message.split("\n").slice(0,4).join(" ")}`); await gp.screenshot({ path: join(shots, "fail.png") }); }
  await gp.context().close();
}

// First screen and join links, against a stand-in server. Nothing reaches the live one.
const pw = await browser.newPage({ viewport: { width: 390, height: 844 } });
pw.on("pageerror", (e) => errors.push(`page error (sign-in): ${e.message}`));
await pw.route(/^https:\/\/[^/]*workers\.dev\//, (r) => {
  const path = new URL(r.request().url()).pathname;
  const json = (status, body) => r.fulfill({ status, headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" } });
  if (path === "/auth/config") return json(200, { ready: false, googleClientId: null });
  if (path === "/auth/invite/peek") return json(200, { invite: { kind: "link", household: "Test", invitedBy: "Pat", name: "Sam" } });
  return json(503, {});
});
const pwStep = async (name, fn) => {
  try { await fn(); } catch (e) { errors.push(`${name}: ${e.message.split("\n")[0]}`); }
  await pw.screenshot({ path: join(shots, `${name}.png`) });
};
await pwStep("30-first-screen", async () => {
  await pw.goto(base, { waitUntil: "networkidle" });
  await pw.getByRole("button", { name: "Try it on this device" }).waitFor({ timeout: 5000 });
  if (await pw.getByPlaceholder("Password").count()) throw new Error("a password box is still on the first screen");
});
await pwStep("31-join-link", async () => {
  await pw.goto("about:blank"); // a link from a text opens the app fresh, not as a hash change
  await pw.goto(base + "#join=i_AbCdEfGhIjKlMn.0123456789abcdefghijABCDEFGHIJ", { waitUntil: "networkidle" });
  await pw.getByText("Pat invited Sam to join Test.").waitFor({ timeout: 5000 });
  if (await pw.getByPlaceholder("Password").count()) throw new Error("the join link still asks for a password");
  if (/#join=/.test(pw.url())) throw new Error("the join code stayed in the address bar");
});
await pwStep("32-budget-picker", async () => {
  const two = [sample.budgets[0], { ...sample.budgets[0], id: "b-copy", name: "Matusik Budget (from 2026-09)" }];
  const count = await pw.evaluate(async (budgets) => {
    const { renderPicker } = await import("./js/views/gate/picker.js");
    const host = document.createElement("div"); // beside #app, so an app re-render can't replace it
    document.getElementById("app").style.display = "none";
    document.body.prepend(host);
    const account = { token: "t", linked: true, me: { householdRole: "owner", access: {}, user: { email: "pat@example.com" } } };
    renderPicker(host, { state: { budgets }, account, commit(next) { window.__picked = next.activeBudgetId; } });
    return document.querySelectorAll(".pick-card").length;
  }, two);
  if (count !== 2) throw new Error(`the budget picker shows ${count} budgets, expected 2`);
  await pw.locator(".pick-card").nth(1).click();
  if ((await pw.evaluate(() => window.__picked)) !== "b-copy") throw new Error("one click on a budget card didn't open it");
  const wide = await pw.evaluate(() => [...document.querySelectorAll(".pick-card *")].filter((el) => el.getBoundingClientRect().right > innerWidth + 1).length);
  if (wide) throw new Error("a budget picker card runs off the screen");
});

await quickTaps(browser, base, buildSampleBudget(), errors);
await comingAndYear(browser, base, buildSampleBudget(), errors);
await coverSliders(browser, base, buildSampleBudget(), errors, shots);
await storeLinks(browser, base, buildSampleBudget(), errors, shots);
await openings(browser, base, buildSampleBudget(), errors, shots);

await browser.close();
server.close();
if (errors.length) { console.log(`\nFAILED (${errors.length}):\n  ${errors.join("\n  ")}`); process.exit(1); }
console.log("\nBrowser smoke check passed.");
