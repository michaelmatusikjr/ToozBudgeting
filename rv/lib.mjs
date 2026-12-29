// Temporary review tool: opens the app with made-up data at iPhone size and drives it by touch.
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import pw from "playwright-core";
import { buildSampleBudget } from "../tests/fixtures/sampleBudget.mjs";
export { buildSampleBudget };
const root = fileURLToPath(new URL("../", import.meta.url));
export const LOOKS = ["atelier", "bank", "glass", "instrument", "stack"];
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^\/+/, "") || "index.html";
  try { const body = await readFile(join(root, path.endsWith("/") ? path + "index.html" : path)); res.writeHead(200, { "Content-Type": TYPES[extname(path)] || "application/octet-stream" }).end(body); }
  catch { res.writeHead(404).end("not found"); }
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
export const base = `http://127.0.0.1:${server.address().port}/`;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let browser;
export const BOXES = {};
const engine = process.argv[1].includes(".webkit.") ? "webkit" : "chromium";
export const done = async () => { await browser?.close(); server.close(); };

/** A page with the budget restored and, unless `full`, the Guide on in `look`. */
export async function app(name, { budget, look = "bank", full = false, now = null, w = 393, h = 793, bottom = 34, top = 0, dark = false, raw = false, zone = "America/Chicago" } = {}) {
  browser ||= engine === "webkit" ? await pw.webkit.launch() : await pw.chromium.launch({ channel: "chrome", args: ["--font-render-hinting=none"] });
  const cx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, timezoneId: zone, locale: "en-US", colorScheme: dark ? "dark" : "light", serviceWorkers: "block" });
  const page = await cx.newPage(); page.setDefaultTimeout(15000);
  const S = { page, cx, name, n: 0 };
  page.on("pageerror", (e) => console.log(`[${name}] PAGE ERROR ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) console.log(`[${name}] console error ${m.text().slice(0, 300)}`); });
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.fulfill({ status: 503, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }));
  if (now) await page.clock.install({ time: new Date(now) });
  if (engine === "chromium") { const cdp = S.cdp = await cx.newCDPSession(page); await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top, bottom, left: 0, right: 0 } }); }
  S.wait = async (ms = 700) => { if (now) await page.clock.runFor(ms); else await sleep(ms); };
  if (now) await page.clock.resume?.();
  S.wait = (ms = 700) => sleep(ms);
  S.calm = async () => { for (let i = 0; i < 14; i++) { const busy = await page.evaluate(() => document.getAnimations().some((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime) && a.effect?.target?.closest?.('.gd, .scrim, #toasts, .dock-host, .shell'))); if (!busy) break; await sleep(120); } };
  S.shot = async (label = "", opt = {}) => { if (!opt.now) await S.calm(); const f = `${name}-${String(++S.n).padStart(2, "0")}${label ? "-" + label : ""}`; await page.screenshot({ path: join(root, "out", f + ".png"), ...opt }); return f; };
  S.text = () => page.evaluate(() => { const top = [...document.querySelectorAll(".dock-host, .scrim, .ctx-scrim, .srch, .gd, .shell, .gate")].filter((e) => e.getClientRects().length); const pick = document.querySelector(".ctx-scrim") || [...document.querySelectorAll(".scrim")].at(-1) || document.querySelector(".srch") || top[0] || document.body; return pick.innerText.replace(/\n+/g, " | "); });
  S.say = async (label = "") => { const t = await page.evaluate(() => [...document.querySelectorAll("#toasts, #notes")].map((e) => e.innerText.replace(/\n+/g, " ")).filter(Boolean).join(" / ")); console.log(`[${name}] ${label}: ${(await S.text()).slice(0, 1500)}${t ? `\n      MSG: ${t}` : ""}`); };
  S.look = async (label) => { const f = await S.shot(label); await S.say(f); };
  /** Center of the visible control whose words match. */
  S.find = (what, nth = 0) => page.evaluate(([w, nth]) => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
    let list;
    if (/^[.#\[]/.test(w) || w.startsWith("css=")) list = [...document.querySelectorAll(w.replace(/^css=/, ""))].filter(vis);
    else {
      const scope = document.querySelector(".ctx-scrim") || [...document.querySelectorAll(".scrim")].filter(vis).at(-1) || document.querySelector(".srch") || document.body;
      const norm = (s) => (s || "").replace(/\s+/g, " ").trim().toLowerCase(); w = norm(w);
      const all = [...scope.querySelectorAll("button, a, label, [role=button], [role=menuitem], [role=tab], [role=option], input, select, summary, .bud-cat, .tx, .acc-row, .pick-opt, li, [onclick]")].filter(vis);
      const t = (e) => norm(e.getAttribute("aria-label") ? `${e.innerText || ""}` || e.getAttribute("aria-label") : e.innerText || e.value || e.placeholder);
      const al = (e) => norm(e.getAttribute("aria-label"));
      list = all.filter((e) => t(e) === w || al(e) === w);
      if (!list.length) list = all.filter((e) => t(e).startsWith(w) || al(e).startsWith(w));
      if (!list.length) list = all.filter((e) => t(e).includes(w));
      if (!list.length) { const leaf = [...scope.querySelectorAll("*")].filter((e) => vis(e) && norm(e.innerText).startsWith(w)); if (leaf.length) list = [leaf.at(-1)]; }
    }
    const e = list.at(nth); if (!e) return null;
    let r = e.getBoundingClientRect();
    if (r.top < 40 || r.bottom > innerHeight - 40) { e.scrollIntoView({ block: "center" }); r = e.getBoundingClientRect(); }
    const x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 60); const hit = document.elementFromPoint(x, y);
    return { x, y, w: r.width, h: r.height, covered: !(hit && (e.contains(hit) || hit.contains(e))) ? (hit ? `${hit.tagName}.${hit.className}` : "none") : "" };
  }, [what, nth]);
  S.tap = async (what, nth = 0, ms = 650) => {
    const p = await S.find(what, nth);
    if (!p) { console.log(`[${name}] !! no "${what}"`); await S.look("missing"); throw new Error(`no ${what}`); }
    if (p.covered) console.log(`[${name}] ~ "${what}" is covered by ${p.covered}`);
    await page.touchscreen.tap(p.x, p.y); await sleep(ms);
  };
  S.at = async (x, y, ms = 650) => { await page.touchscreen.tap(x, y); await sleep(ms); };
  S.type = async (text, ms = 400) => { await page.keyboard.type(text); await sleep(ms); };
  /** Digits on the keypad ("1245" is $12.45), then Done. */
  S.pad = async (digits, end = "DONE") => { for (const d of String(digits)) { const p = await S.keyAt(d); await page.touchscreen.tap(p.x, p.y); await sleep(30); } if (end) { const p = await S.keyAt(end); await page.touchscreen.tap(p.x, p.y); await sleep(700); } };
  S.keyAt = (k) => page.evaluate((k) => { const m = { DONE: /Done$/, CLEAR: /^Clear$/, B: /^⌫$/ }[k] || new RegExp(`^\\${{ "*": "×", "/": "÷", "-": "−" }[k] || k}$`.replace(/\\(\d)/, "$1")); const e = [...document.querySelectorAll(".dock-key")].find((x) => m.test(x.textContent.trim())); if (!e) throw new Error("no key " + k); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, k);
  S.ev = (fn, arg) => page.evaluate(fn, arg);
  S.budget = () => page.evaluate(async () => (await import("./js/app.js")).ctx.budget());
  S.go = async (nav) => { await page.evaluate(async (n) => { const { ctx } = await import("./js/app.js"); ctx.go(n); }, nav); await sleep(800); };
  S.audit = async (label) => { const r = await page.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && c.opacity !== '0' && r.top < innerHeight && r.bottom > 0; };
    const top = [...document.querySelectorAll('.scrim')].filter(vis).at(-1) || document.querySelector('.dock-host') || document.body; const out = [];
    const nm = (e) => `${(e.innerText || e.getAttribute('aria-label') || e.tagName).replace(/\s+/g, ' ').slice(0, 60)} <${e.tagName.toLowerCase()}.${String(e.className).split(' ').slice(0, 2).join('.')}>`;
    const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    const rgb = (s) => { const m = s.match(/[\d.]+/g)?.map(Number); return m ? [m.slice(0, 3), m[3] ?? 1] : null; };
    for (const e of top.querySelectorAll('*')) { if (!vis(e)) continue; const r = e.getBoundingClientRect(), c = getComputedStyle(e); const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (own && (r.right > innerWidth + 1 || r.left < -1)) out.push(`OFFSIDE ${nm(e)} ${Math.round(r.left)}..${Math.round(r.right)}`);
      if (own && e.scrollWidth > e.clientWidth + 1 && c.overflowX !== 'visible' && c.display !== 'inline' && c.overflowX !== 'auto' && c.overflowX !== 'scroll') out.push(`CUT ${nm(e)} ${e.scrollWidth}>${e.clientWidth}`);
      if (e.matches('button, a, [role=button], input:not([type=checkbox]):not([type=radio]), select') && r.height < 34 && r.width > 1) out.push(`SMALL ${nm(e)} ${Math.round(r.width)}x${Math.round(r.height)}`);
      if (own && e.innerText?.trim()) { let a = e, bg = null, img = false; while (a) { const s = getComputedStyle(a); if (s.backgroundImage !== 'none') { img = true; break; } const k = rgb(s.backgroundColor); if (k && k[1] > .95) { bg = k[0]; break; } a = a.parentElement; } const f = rgb(c.color); if (bg && f && !img) { let op = f[1]; for (let p = e; p; p = p.parentElement) op *= Number(getComputedStyle(p).opacity); const mix = f[0].map((v, i) => v * op + bg[i] * (1 - op)); const L1 = lum(mix), L2 = lum(bg), k = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05); if (k < 3.6 && !e.closest('[disabled], [aria-disabled=true]')) out.push(`FAINT ${k.toFixed(1)} ${nm(e)}`); } }
    }
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`PAGE WIDE ${document.documentElement.scrollWidth}`);
    return [...new Set(out)].slice(0, 14); }); if (r.length) console.log(`[${name}] AUDIT ${label}: ${r.join(' ;; ')}`); return r; };
  /** A picture plus where the named words are, for the red marks. A mark is words, or [words, nth, levels up]. */
  S.mark = async (label, ...marks) => { await S.calm(); const f = await S.shot(label, { now: true }); const boxes = await page.evaluate((marks) => marks.map((m) => { const [w, nth = 0, up = 0] = Array.isArray(m) ? m : [m]; const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(e).visibility !== 'hidden'; }; const n = (s) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase(); let l; if (w.startsWith('css=')) l = [...document.querySelectorAll(w.slice(4))].filter(vis); else { const all = [...document.querySelectorAll('body *')].filter((e) => vis(e) && (n(e.innerText).includes(n(w)) || (e.matches('input') && n(e.value).includes(n(w))))); l = all.filter((e) => ![...e.children].some((c) => all.includes(c))); } let e = l.at(nth); if (!e) return null; for (let i = 0; i < up && e.parentElement; i++) e = e.parentElement; const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); }), marks); boxes.forEach((b, i) => { if (!b) console.log(`[${name}] ?? no mark ${JSON.stringify(marks[i])} on ${f}`); }); BOXES[f] = boxes.filter(Boolean); await S.say(f); return f; };
  S.to = async (step) => { await page.evaluate(async (st) => { const { ctx } = await import("./js/app.js"); ctx.guideTo(typeof st === "string" ? { id: st } : st); }, step); await sleep(800); };
  S.start = async () => { await page.evaluate(async () => { const { ctx } = await import("./js/app.js"); ctx.guideStart?.(); }); await sleep(900); };
  S.setLook = async (id) => { await page.evaluate(async (id) => { const L = await import("./js/guided/looks.js"); const { ctx } = await import("./js/app.js"); await L.setLook(id); ctx.render(); }, id); await sleep(900); };
  S.sum = () => page.evaluate(async () => { const { ctx } = await import("./js/app.js"); const c = await import("./js/calc.js"); const u = await import("./js/util.js"); const b = ctx.budget(); const m = u.monthKey(); const s = c.budgetSnapshot(b, m); const nm = Object.fromEntries([...b.accounts, ...b.creditCards].map((a) => [a.id, a.name])); return { rta: s.rta, free: s.free, bal: Object.fromEntries(Object.entries(s.balances).map(([k, v]) => [nm[k], v])), av: Object.fromEntries(b.categories.map((c) => [c.name, s.available[c.id]])), gap: c.moneyGap(b, m), n: b.transactions.length }; });
  S.logSum = async (l = "") => { const s = await S.sum(); console.log(`[${name}] SUM ${l} ${JSON.stringify(s)}`); return s; };
  await page.goto(base, { waitUntil: "load" }); await sleep(900);
  if (raw) return S;
  const data = budget || sample();
  await page.evaluate(async ({ data, full, look }) => {
    const st = await import("./js/store.js");
    await st.deviceSet("guidedTab", !full); await st.deviceSet("guideLook", look);
    const b = [...document.querySelectorAll("button")].find((x) => /Try it on this device/.test(x.textContent)); b?.click();
    await new Promise((r) => setTimeout(r, 500));
    const { ctx } = await import("./js/app.js"); ctx.restore(data);
    await new Promise((r) => setTimeout(r, 700));
  }, { data, full, look });
  await page.reload({ waitUntil: "load" }); await sleep(1100);
  return S;
}

/** Made-up budget. */
export function sample(change) {
  const s = buildSampleBudget(); const b = s.budgets[0];
  const d = new Date(); b.monthCardSeen = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const spend = b.transactions.find((t) => t.type === "expense");
  b.transactions.push({ ...spend, id: "old-spend", date: new Date(Date.now() - 100 * 86400000).toISOString().slice(0, 10), amount: 1 });
  change?.(b); return s;
}
export const cat = (b, n) => b.categories.find((c) => c.name.startsWith(n)).id;
export const acc = (b, n) => [...b.accounts, ...b.creditCards].find((c) => c.name.includes(n)).id;

/** Runs scenarios side by side; one failing doesn't stop the rest. */
export async function run(list, at = 3) {
  await mkdir(join(root, "out"), { recursive: true });
  const todo = Object.entries(list);
  const pick = process.env.ONLY;
  await Promise.all(Array.from({ length: at }, async () => { let e; while ((e = todo.shift())) { if (pick && !e[0].includes(pick)) continue; try { await Promise.race([e[1](e[0]), sleep(150000).then(() => { throw new Error("took too long"); })]); } catch (x) { console.log(`[${e[0]}] FAILED ${x.message.split("\n")[0]}`); } } }));
  await writeFile(join(root, "out", `boxes-${Object.keys(list)[0]}.json`), JSON.stringify(BOXES)); await Promise.race([done(), sleep(3000)]); process.exit(0);
}
export const save = (f, x) => writeFile(join(root, "out", f), x);
