// The cover sliders under a finger (js/ui/linkslider.js), in the Guide's looks and the full app, run by smoke.mjs.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LOOKS = ["atelier", "bank", "glass", "instrument", "stack"];

/** Two categories $100 and $200.50 over, $400 to assign and $80 in a third one. */
function shortBudget(sample) {
  const backup = structuredClone(sample);
  const b = backup.budgets[0];
  const d = new Date();
  const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const [one, two, has] = b.categories.filter((c) => !c.creditCardId && !c.archived);
  const accountId = b.accounts.find((a) => a.type !== "cash").id;
  const t = (id, type, categoryId, amount) => ({ id, type, categoryId, amount, accountId, date: `${mk}-01`, payee: "Smoke Market", cleared: true, approved: true });
  Object.assign(b, { monthCardSeen: mk, creditCards: [], moneyMoveLog: [], monthlyBudgets: { [mk]: { [has.id]: 80 } },
    accounts: b.accounts.map((a) => ({ ...a, openingBalance: 0 })),
    categories: b.categories.filter((c) => !c.creditCardId).map((c) => ({ ...c, goal: undefined })),
    transactions: [t("cov-in", "income", "__rta__", 480), t("cov-1", "expense", one.id, 100), t("cov-2", "expense", two.id, 200.5)] });
  return { backup, names: [one, two, has].map((c) => c.name), one: one.id, accountId, mk };
}

export async function coverSliders(browser, base, sample, errors, shots) {
  const made = shortBudget(sample);
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
  page.on("pageerror", (e) => errors.push(`cover: ${e.message}`));
  await page.route(/^https:\/\/[^/]*workers\.dev\//, (r) => r.fulfill({ status: 503, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }));
  const cdp = await page.context().newCDPSession(page);
  const app = (fn, arg) => page.evaluate(fn, arg);
  const check = async (name, fn) => { try { await fn(); } catch (e) { errors.push(`cover, ${name}: ${e.message.split("\n")[0]}`); } };
  const is = (got, want, what) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); };
  const picture = (name) => shots && page.screenshot({ path: `${shots}/cover-${name}.png` });
  const slider = (name) => page.locator(".slide-link").and(page.getByLabel(new RegExp(`${name}$`)));
  const amounts = () => app(() => [...document.querySelectorAll(".slide-link")].map((e) => Number(e.value)));
  const same = async (gets, what) => {
    const all = await amounts();
    const sum = (l) => Math.round(l.reduce((n, v) => n + v, 0) * 100);
    is(sum(all.slice(0, gets)), sum(all.slice(gets)), `${what}, top and bottom totals`);
    return all;
  };
  /** Drags a slider's thumb to a share of its track, drifting down 70px on the way, and looks at every step. */
  const drag = async (name, to, gets, during) => {
    const el = slider(name);
    await el.scrollIntoViewIfNeeded();
    const box = await el.boundingBox();
    const at = await el.evaluate((e) => Number(e.value) / Number(e.max));
    const x = (f) => box.x + 8 + (box.width - 16) * f;
    const scroll = () => app(() => [scrollY, ...[...document.querySelectorAll(".gd-lead, .gd-scene, .sheet, .sheet-body")].map((e) => e.scrollTop)]);
    const was = await scroll();
    const touch = (type, f, dy = 0) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: x(f), y: box.y + box.height / 2 + dy, id: 1 }] });
    const hit = await app(([X, Y]) => { const e = document.elementFromPoint(X, Y); return e?.outerHTML.slice(0, 90); }, [x(at), box.y + box.height / 2]);
    console.log(name, to, "at", at.toFixed(2), "y", Math.round(box.y), hit, JSON.stringify(await amounts()));
    await touch("touchStart", at);
    for (let i = 1; i <= 12; i++) {
      await touch("touchMove", at + ((to - at) * i) / 12, i * 6);
      await same(gets, `${name} step ${i}`);
      if (i === 6) await during?.();
    }
    await touch("touchEnd");
    console.log("   ->", JSON.stringify(await amounts()));
    is(await scroll(), was, `the page moved with ${name}`);
    await sleep(60);
    return same(gets, `${name} let go`);
  };

  /** Drags a row's handle by `rows` places. */
  const reorder = async (name, rows, block) => {
    const el = page.getByRole("button", { name: `Move ${name} up or down` });
    await el.scrollIntoViewIfNeeded();
    const box = await el.boundingBox();
    const tall = await el.evaluate((e, s) => { const b = e.closest(s); return b.getBoundingClientRect().height + (b.nextElementSibling?.matches(".fg-keep") ? b.nextElementSibling.getBoundingClientRect().height : 0); }, block);
    const touch = (type, dy) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: box.x + box.width / 2, y: box.y + box.height / 2 + dy, id: 1 }] });
    await touch("touchStart", 0);
    for (let i = 1; i <= 8; i++) await touch("touchMove", (rows * tall * 0.8 * i) / 8);
    await sleep(200);
    if (rows > 0) await picture(`drag-${block.slice(1)}`);
    await touch("touchEnd", 0);
    await sleep(400);
  };
  const names = () => app(() => [...document.querySelectorAll(".drag-handle")].map((e) => e.getAttribute("aria-label").slice(5, -11)));

  await page.goto(base, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Try it on this device" }).click();
  await page.locator('input[type="file"]').first().setInputFiles({ name: "short.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(made.backup)) });
  await sleep(1500);
  const [one, two, has] = made.names;
  const quiet = () => app(() => document.querySelectorAll("#toasts > *, #notes > *").forEach((e) => e.remove()));
  const add = async (name) => {
    await page.getByRole("button", { name: "+ Add a category" }).click();
    await sleep(400);
    await page.locator(".gd-move-row").filter({ hasText: name }).first().click();
    await sleep(400);
  };

  for (const look of LOOKS.slice(0, 1)) await check(`Guide, ${look}`, async () => {
    await app(async (l) => { const S = await import("./js/store.js"); await S.deviceSet("guidedTab", true); await S.deviceSet("guideLook", l); location.hash = "#guided"; }, look);
    await page.reload({ waitUntil: "networkidle" });
    await sleep(700);
    await app(async () => { const { ctx } = await import("./js/app.js"); (await import("./js/guided/cover.js")).startCover(ctx); });
    await sleep(500);
    is(await page.locator(".slide-link:disabled").count(), 2, "sliders with no source yet");
    await add("Ready to Assign");
    is(await drag("Ready to Assign", 0.2, 2), await amounts(), "amounts");
    is((await amounts())[1], 0, `${two} before ${one} is full`);
    const half = await drag("Ready to Assign", 0.6, 2);
    is(half[0], 100, `${one} fills first`);
    await quiet();
    await picture(`guide-${look}`);
    if (look !== LOOKS[0]) return;
    is(await drag("Ready to Assign", 1, 2), [100, 200.5, 300.5], "all covered, not all $400");
    is(await drag(one, 0.4, 2), [40, 200.5, 240.5], `${one} down takes Ready to Assign along`);
    await add(has);
    is(await drag(has, 1, 2), [100, 200.5, 240.5, 60], "a second source gives only what is missing");
    is(await drag(two, 0, 2), [100, 0, 100, 0], "the last source gives way first");
    await drag("Ready to Assign", 0.5, 2);
    is(await amounts(), [100, 50, 150, 0], "before a new order");
    await reorder(one, 1, ".gd-move-box");
    is(await names(), [two, one, "Ready to Assign", has], "order after a drag");
    is(await same(2, "a new order"), [150, 0, 150, 0], "the new first one fills first");
    await reorder(has, -1, ".gd-move-box");
    is(await same(2, "sources in a new order"), [150, 0, 80, 70], "the new first source gives first");
    await page.getByRole("button", { name: `Move ${has} up or down` }).focus();
    await page.keyboard.press("ArrowDown");
    await sleep(300);
    is(await same(2, "arrow key"), [150, 0, 150, 0], "arrow key");
    await app(async () => { const { ctx } = await import("./js/app.js"); ctx.guideStart(); (await import("./js/guided/cover.js")).startCover(ctx); });
    await sleep(500);
    is(await names(), [two, one], "order next time");
    await reorder(one, -1, ".gd-move-box");
    await add("Ready to Assign");
    await add(has);
    // A purchase from another phone arrives with the finger down: the card stays, then catches up.
    await drag("Ready to Assign", 0.7, 2, () => app(async ([id, accountId, date]) => {
      const { ctx } = await import("./js/app.js");
      const state = structuredClone(ctx.state);
      state.budgets[0].transactions.push({ id: "cov-late", type: "expense", categoryId: id, amount: 50, accountId, date, payee: "Late", cleared: true, approved: true });
      ctx.applyRemoteState(state);
    }, [made.one, made.accountId, `${made.mk}-01`]));
    await sleep(1600);
    is(await slider(one).getAttribute("max"), "150", "need after the new purchase");
    const [a, b] = await same(2, "after the new purchase");
    await slider("Ready to Assign").focus();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("End");
    is((await same(2, "keys")).slice(0, 2), [150, 200.5], `End from ${a} and ${b}`);
    await page.locator(".gd-pour-val").first().click();
    await sleep(400);
    for (const key of ["Clear", "1", "0", "0", "5"]) await page.locator(".dock-key", { hasText: new RegExp(`^${key}$`) }).first().click();
    await page.locator(".dock-key", { hasText: /Done$/ }).click();
    await sleep(400);
    is((await same(2, "typed"))[0], 10.05, "typed amount");
    await page.locator(".gd-foot button").click();
    await sleep(600);
    const over = () => app(async () => (await import("./js/guided/coverplan.js")).overspent((await import("./js/app.js")).ctx.budget(), new Date().toLocaleDateString("sv").slice(0, 7)).map((o) => o.need));
    is(await over(), [139.95], "left after covering");
    await app(async () => (await import("./js/app.js")).ctx.undo());
    await sleep(500);
    is(await over(), [150, 200.5], "after Undo");
    await app(async () => { const { ctx } = await import("./js/app.js"); await ctx.updateBudget((x) => ({ ...x, transactions: x.transactions.filter((t) => t.id !== "cov-late") })); });
  });

  // Two bills due in three days, $40 and $25.50 short.
  const bills = () => app(async ([skip, accountId]) => {
    const { ctx } = await import("./js/app.js");
    const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const now = new Date();
    const soon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3);
    const ago = (n) => key(new Date(soon.getFullYear(), soon.getMonth() - n, Math.min(soon.getDate(), 28)));
    await ctx.updateBudget((b) => {
      const cats = b.categories.filter((c) => !skip.includes(c.name) && !c.archived).slice(0, 2);
      const monthlyBudgets = structuredClone(b.monthlyBudgets);
      const transactions = [...b.transactions, { id: "cov-pay", type: "income", categoryId: "__rta__", amount: 900, accountId, date: ago(5), payee: "Job", cleared: true, approved: true }];
      cats.forEach((c, i) => {
        const amount = [100, 75.5][i];
        for (const n of [1, 2, 3, 4]) {
          transactions.push({ id: `cov-${i}-${n}`, type: "expense", categoryId: c.id, amount, accountId, date: ago(n), payee: ["Smoke Power", "Smoke Web"][i], cleared: true, approved: true });
          (monthlyBudgets[ago(n).slice(0, 7)] ||= {})[c.id] = amount;
        }
        (monthlyBudgets[key(soon).slice(0, 7)] ||= {})[c.id] = [60, 50][i];
      });
      return { ...b, monthlyBudgets, transactions, categories: b.categories.map((c) => (cats.includes(c) ? { ...c, rollover: "return" } : c)) };
    });
  }, [made.names, made.accountId]);
  const shortBills = () => app(async () => (await import("./js/bills.js")).comingBills((await import("./js/app.js")).ctx.budget()).short.map((b) => [b.payee, b.short]));

  await check("bills in the Guide", async () => {
    await bills();
    is((await shortBills()).sort(), [["Smoke Power", 40], ["Smoke Web", 25.5]], "short bills");
    await app(async () => { const { ctx } = await import("./js/app.js"); ctx.guideStart(); ctx.guideTo({ id: "coming" }); });
    await sleep(500);
    await page.locator(".gd-short", { hasText: "Move $25.50" }).click();
    await sleep(400);
    await add("Ready to Assign");
    is(await drag("Ready to Assign", 0.6, 2), await amounts(), "amounts");
    is((await amounts())[0], 25.5, "the tapped bill fills first");
    await quiet();
    await picture("bills-guide");
    await page.locator(".gd-foot button").click();
    await sleep(600);
    is((await shortBills()).map((b) => b[0]), ["Smoke Power"], "still short");
    await app(async () => (await import("./js/app.js")).ctx.undo());
    await sleep(400);
  });

  await check("bills in the full app", async () => {
    await app(async () => { const { ctx } = await import("./js/app.js"); ctx.ui.guided = false; ctx.go("insights"); });
    await sleep(700);
    await page.locator("button.cmg-line", { hasText: "Smoke Power" }).click();
    await sleep(400);
    await page.locator(".sheet button", { hasText: "Move $40" }).click();
    await sleep(500);
    await page.locator(".fg-row").filter({ hasText: "Smoke Web" }).click();
    await page.locator(".fg-row").filter({ hasText: "Ready to Assign" }).click();
    is(await drag("Ready to Assign", 1, 2), [40, 25.5, 65.5], "both bills");
    await quiet();
    await picture("bills-full-app");
    await page.locator(".fg-foot button", { hasText: "Cover" }).click();
    await sleep(500);
    is(await shortBills(), [], "short bills after covering");
    await app(async () => (await import("./js/app.js")).ctx.undo());
  });

  await check("full app", async () => {
    await app(async (mk) => { const { ctx } = await import("./js/app.js"); ctx.ui.guided = false; ctx.go("budget"); (await import("./js/views/budget/move.js")).openCover(ctx, mk); }, made.mk);
    await sleep(600);
    is(await page.locator(".slide-link:disabled").count(), 2, "sliders with no source yet");
    await page.locator(".fg-row").filter({ hasText: "Ready to Assign" }).click();
    await sleep(200);
    is((await drag("Ready to Assign", 0.6, 2))[0], 100, `${one} fills first`);
    await quiet();
    await picture("full-app");
    is(await drag("Ready to Assign", 1, 2), [100, 200.5, 300.5], "all covered");
    await page.locator(".fg-row").filter({ hasText: has }).click();
    await reorder(two, -1, ".fg-row");
    is(await same(2, "a new order"), [200.5, 100, 300.5, 0], "covered in the new order");
    is(await names(), [two, one, "Ready to Assign", has], "order in the full app");
    await reorder("Ready to Assign", 1, ".fg-row");
    is(await same(2, "sources in a new order"), [200.5, 100, 80, 220.5], "the new first source gives first");
    await page.locator(".fg-row").filter({ hasText: has }).click();
    await drag("Ready to Assign", 1, 2);
    await reorder(two, 1, ".fg-row");
    is(await drag(two, 0, 2), [100, 0, 100], `${two} down takes Ready to Assign along`);
    await page.locator(".fg-row").filter({ hasText: one }).click();
    is(await amounts(), [0, 0], `${one} unticked`);
    await slider("Ready to Assign").focus();
    await page.keyboard.press("End");
    await page.locator(".fg-foot button", { hasText: "Cover" }).click();
    await sleep(500);
    is(await app(async () => (await import("./js/app.js")).ctx.budget().moneyMoveLog.at(-1).entries.map((e) => e.amount)), [200.5], "what was moved");
  });
  await page.close();
}
