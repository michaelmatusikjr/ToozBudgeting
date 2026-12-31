// Quick taps with a finger (js/ui/taps.js), run by smoke.mjs: every tap counts once, on what was meant.
const LOOKS = ["atelier", "bank", "glass", "instrument", "stack"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function quickTaps(browser, base, sample, errors) {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" })).newPage();
  page.on("pageerror", (e) => errors.push(`taps: ${e.message}`));
  await page.route(/^https:\/\/[^/]*workers\.dev\//, (r) => r.fulfill({ status: 503, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }));
  const cdp = await page.context().newCDPSession(page);
  const fingers = new Map();
  const send = (type) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [...fingers.values()] });
  const down = ([x, y], id = 0) => { fingers.set(id, { x, y, id }); return send("touchStart"); };
  const up = (id = 0) => { fingers.delete(id); return send("touchEnd"); };
  /** Taps the points in turn, each `gap` ms after the one before began. */
  const taps = async (points, gap, hold = 40) => {
    let at = 0;
    for (const p of points) {
      await sleep(Math.max(0, gap - (Date.now() - at)));
      at = Date.now();
      await down(p);
      await sleep(hold);
      await up();
    }
  };
  const app = (fn, arg) => page.evaluate(fn, arg);
  /** Where a control rests once nothing moves. */
  const spot = async (sel, text = "") => {
    const p = await app(([s, t]) => {
      const el = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length && new RegExp(t).test(e.textContent.trim()));
      const r = el?.getBoundingClientRect();
      return r && [r.left + r.width / 2, r.top + r.height / 2];
    }, [sel, text]);
    if (!p) throw new Error(`no ${sel} ${text}`);
    return p;
  };
  const check = async (name, fn) => { try { await fn(); } catch (e) { errors.push(`taps, ${name}: ${e.message.split("\n")[0]}`); } };
  const is = (got, want, what) => { if (String(got) !== String(want)) throw new Error(`${what}: ${got}, expected ${want}`); };

  await page.goto(base, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Try it on this device" }).click();
  await page.locator('input[type="file"]').first().setInputFiles({ name: "sample.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(sample)) });
  await sleep(1500);

  const count = () => app(async () => (await import("./js/app.js")).ctx.budget().transactions.length);
  const assigned = () => app(async () => Math.round(100 * Object.values((await import("./js/app.js")).ctx.budget().monthlyBudgets).flatMap((m) => Object.values(m)).reduce((s, x) => s + (Number(x) || 0), 0)) / 100);
  const where = () => app(() => [...document.querySelectorAll(".gd-tab")].map((b) => b.textContent).join(" > ") || "Start");
  const raw = () => app(() => document.querySelector(".dock-raw")?.textContent);
  const clear = () => app(() => { document.querySelectorAll("#toasts > *, #notes > *").forEach((e) => e.remove()); });
  const full = (nav) => app(async (n) => {
    const { ctx } = await import("./js/app.js");
    ctx.ui.guided = false;
    ctx.go(n);
  }, nav);
  const newTx = async () => {
    await app(async () => { const { ctx } = await import("./js/app.js"); (await import("./js/views/transactions.js")).openTx(ctx, null, { categoryId: ctx.budget().categories.find((c) => !c.creditCardId).id, payee: "Quick Tap" }); });
    await page.locator(".dock-pad").waitFor({ timeout: 1500 }).catch(() => page.locator(".sheet .amount-input").first().click());
    await sleep(600);
  };

  await check("bottom tabs", async () => {
    await full("budget");
    await sleep(700);
    await taps([await spot(".tabs button", "^Accounts"), await spot(".tabs button", "^Transactions")], 90);
    await sleep(500);
    is(await app(async () => (await import("./js/app.js")).ctx.nav), "transactions", "after Accounts, Transactions");
  });

  await check("the same arrow three times", async () => {
    await full("budget");
    await sleep(600);
    const month = () => app(async () => (await import("./js/app.js")).ctx.month);
    const from = await month();
    const back = await app(() => { const r = document.querySelector('[aria-label="Previous month"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await taps([back, back, back], 130);
    await sleep(600);
    const [y, m] = from.split("-").map(Number);
    is(await month(), new Date(Date.UTC(y, m - 4, 1)).toISOString().slice(0, 7), "month");
  });

  await check("repainted under the finger", async () => {
    await full("budget");
    await sleep(500);
    await app(() => { window.__n = 0; addEventListener("click", (e) => { if (e.target.closest(".tabs button")) window.__n++; }, true); });
    await down(await spot(".tabs button", "^Accounts"));
    await app(async () => (await import("./js/app.js")).ctx.render());
    await up();
    await sleep(400);
    is(await app(() => window.__n), 1, "clicks");
  });

  await check("keypad", async () => {
    await full("accounts");
    await newTx();
    const key = {};
    for (const d of "123456789") key[d] = await spot(".dock-key", `^${d}$`);
    const wipe = async () => taps([await spot(".dock-key", "^Clear$")], 0);
    for (const [digits, gap, want] of [["123456", 35, "$1,234.56"], ["5555", 60, "$55.55"], ["1122", 45, "$11.22"]]) {
      await wipe();
      await taps([...digits].map((d) => key[d]), gap, 20);
      is(await raw(), want, digits);
    }
    await wipe();
    await down(key[7], 0);
    await down(key[8], 1);
    fingers.clear();
    await send("touchEnd");
    is(await raw(), "$0.78", "overlapping fingers");
    // Done held long enough that no click follows it: the next tap still counts.
    await taps([await spot(".dock-key", "Done$")], 0, 650);
    await taps([await spot(".sheet button", "More")], 60);
    await sleep(300);
    if (!(await page.locator('.sheet input[placeholder="Add a note..."]').isVisible())) throw new Error("the tap after Done was dropped");
  });

  await check("Save twice, full app", async () => {
    for (const gap of [50, 120, 220]) {
      await app(() => { document.querySelectorAll(".scrim, .dock-host").forEach((e) => e.remove()); });
      await newTx();
      await taps([await spot(".dock-key", "^3$"), await spot(".dock-key", "^2$"), await spot(".dock-key", "^5$"), await spot(".dock-key", "Done$")], 90);
      await sleep(900);
      const before = await count(), save = await spot(".sheet button", "^Save");
      await clear();
      await taps([save, save], gap);
      await sleep(1000);
      is(await count() - before, 1, `added at ${gap} ms`);
      is(await page.locator(".sheet").count(), 0, `sheets opened at ${gap} ms`);
    }
  });

  await check("the same account twice, full app", async () => {
    await full("accounts");
    await sleep(700);
    const row = await spot(".acc-row");
    await taps([row, row], 200);
    await sleep(700);
    is(await page.locator(".sheet").count(), 1, "sheets");
    await app(() => document.querySelectorAll(".scrim").forEach((e) => e.remove()));
  });

  await app(async () => { await (await import("./js/store.js")).deviceSet("guidedTab", true); location.hash = ""; });
  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".gd").waitFor();
  const look = async (id) => { await app(async (l) => { await (await import("./js/guided/looks.js")).setLook(l); await (await import("./js/app.js")).ctx.render(); }, id); };
  const home = async (ms) => { await app(async () => (await import("./js/app.js")).ctx.guideStart()); await sleep(ms); await clear(); };
  const to = async (step) => { await app(async (s) => (await import("./js/app.js")).ctx.guideTo(s), step); await sleep(1700); await clear(); };

  for (const id of LOOKS) {
    await look(id);
    await check(`Start, ${id}`, async () => {
      await home(2200);
      const recent = await spot(".gd-pick", "^Recent activity"), accounts = await spot(".gd-pick", "^My accounts"), budget = await spot(".gd-pick", "^Check the budget");
      for (const ms of [120, 500, 900]) {
        await home(ms);
        await taps([recent], 0);
        await sleep(500);
        is(await where(), "Start > Recent", `${ms} ms after Start opens`);
      }
      await home(2200);
      await taps([accounts, recent], 130);
      await sleep(700);
      is(await where(), "Start > Accounts", "two cards");
      for (const gap of [110, 260]) {
        await home(2200);
        await taps([budget, budget], gap);
        await sleep(700);
        is(await where(), "Start > Budget", `one card twice at ${gap} ms`);
      }
    });
  }

  await look("bank");
  await check("digits right after I bought something", async () => {
    await home(2200);
    await taps([await spot(".gd-pick", "^I bought")], 0);
    await sleep(1200);
    const four = await spot(".dock-key", "^4$");
    await taps([await spot(".dock-x")], 0);
    await home(2200);
    await taps([await spot(".gd-pick", "^I bought"), four, four], 260);
    await sleep(200);
    const typed = await raw();
    await taps([await spot(".dock-x")], 0);
    is(typed, "$0.44", "typed");
  });

  await check("Save twice, Guide", async () => {
    for (const gap of [60, 130]) {
      await home(1500);
      await page.locator(".gd-pick", { hasText: "I bought something" }).click();
      await sleep(900);
      await taps([await spot(".dock-key", "^3$"), await spot(".dock-key", "^2$"), await spot(".dock-key", "^5$"), await spot(".dock-key", "Done$")], 90);
      await page.locator(".gd-lead input").fill("Quick Tap");
      await page.locator(".gd").getByRole("button", { name: "Next", exact: true }).click();
      await sleep(1600);
      await clear();
      const before = await count(), save = await spot(".gd button", "^Save$");
      await taps([save, save], gap);
      await sleep(1000);
      is(await count() - before, 1, `added at ${gap} ms`);
      is(await where(), "Start", `screen after ${gap} ms`);
    }
  });

  await check("Move twice, Guide", async () => {
    await home(600);
    await to({ id: "plan" });
    await page.locator(".gd").getByRole("button", { name: "Move or assign money" }).click();
    await sleep(900);
    const move = page.locator(".gd").getByRole("button", { name: /^Move \$/ });
    const row = (name) => page.locator(".gd .gd-row", { hasText: name }).first().click({ timeout: 3000 });
    await row("Ready to Assign");
    await sleep(900);
    await page.locator(".gd").getByRole("button", { name: /Add a category/i }).click({ timeout: 3000 });
    await sleep(900);
    await row("Dining Out");
    await sleep(900);
    for (const el of await page.locator(".gd-scene input[type=range]").all()) await el.evaluate((e) => { e.value = "20"; for (const t of ["input", "change"]) e.dispatchEvent(new Event(t, { bubbles: true })); });
    await sleep(500);
    await move.first().waitFor({ timeout: 2000 });
    const b = await move.first().boundingBox(), at = [b.x + b.width / 2, b.y + b.height / 2], before = await assigned();
    const by = Number((await move.first().innerText()).replace(/[^\d.]/g, ""));
    await taps([at, at], 110);
    await sleep(1000);
    is((await assigned() - before).toFixed(2), by.toFixed(2), "assigned");
  });

  await check("the money bubble", async () => {
    const buy = () => app(async () => {
      const { ctx } = await import("./js/app.js"), { addTransaction } = await import("./js/mutate.js"), { withUndo } = await import("./js/views/budget/move.js");
      const b = ctx.budget(), form = { type: "expense", accountId: b.accounts[0].id, amount: 5, categoryId: b.categories.find((c) => !c.creditCardId).id, categoryConfirmed: true, date: new Date().toISOString().slice(0, 10), payee: "Bubble" };
      withUndo(ctx, "Saved", () => ctx.updateBudget((x) => addTransaction(x, form).budget));
    });
    const up = () => app(() => !!document.querySelector(".toast.bubble")), undo = ".toast-action:not(.chg-see)";
    for (const id of LOOKS) {
      await look(id);
      await home(2000);
      const from = await count(), other = await spot(".gd-pick", "^Check the budget");
      await buy();
      await sleep(1000);
      const at = await spot(undo);
      await taps([await spot(".toast .chg-name")], 0);
      is(await up(), true, `${id}: a tap on the bubble`);
      await taps([other], 0);
      await sleep(600);
      is(`${await up()} ${await where()} ${await count() - from}`, "false Start 1", `${id}: a tap elsewhere`);
      await buy();
      await sleep(40);
      await taps([at], 0);
      await sleep(1000);
      is(`${await up()} ${await count() - from}`, "true 2", `${id}: Undo too soon`);
      await taps([await spot(undo)], 0);
      await sleep(400);
      is(await count() - from, 1, `${id}: Undo`);
    }
  });

  await check("Erase twice", async () => {
    await home(600);
    await to({ id: "erase" });
    const erase = await spot(".gd button", "^Erase everything$");
    await taps([erase, erase], 120);
    await sleep(1200);
    is(await app(async () => (await import("./js/app.js")).ctx.state.budgets.length), 0, "budgets left");
    if (!/Welcome to ToozBudget/.test(await page.locator("#app").innerText())) throw new Error("the second tap went past the first setup screen");
  });
  console.log("quick taps: tabs, arrows, keypad, five looks, and Save, Move and Erase twice");
  await page.context().close();
}
