// A payee's link to its store's purchase history, tapped in every Guide look (it opens a new tab), run by smoke.mjs.
const LOOKS = ["atelier", "bank", "glass", "instrument", "stack"];
const HOMES = { "WM Supercenter #5211": "https://www.walmart.com/orders", Amazon: "https://www.amazon.com/cpe/yourpayments/transactions", "Sam's Club": null };

export async function storeLinks(browser, base, sample, errors, shots) {
  const b = sample.budgets[0];
  const accountId = b.accounts.find((a) => a.type !== "cash").id;
  const names = Object.keys(HOMES);
  names.forEach((payee, i) => b.transactions.push({ id: `store-${i}`, type: "expense", payee, originalPayee: payee, amount: 1234.56, accountId, categoryId: "", date: b.transactions[0].date, needsReview: true, approved: false }));
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  // No store's site is loaded: the address asked for is what counts.
  await context.route(/^https:\/\/www\.(walmart|amazon)\.com\//, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "store" }));
  await context.route(/^https:\/\/[^/]*workers\.dev\//, (r) => r.fulfill({ status: 503, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }));
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(`store links: ${e.message}`));
  await page.goto(base, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Try it on this device" }).click();
  await page.locator('input[type="file"]').first().setInputFiles({ name: "sample.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(sample)) });
  await page.waitForTimeout(1500);
  await page.evaluate(async () => { await (await import("./js/store.js")).deviceSet("guidedTab", true); location.hash = ""; });
  let tapped = 0;
  for (const look of LOOKS) {
    await page.evaluate(async (id) => (await import("./js/guided/looks.js")).setLook(id), look);
    await page.reload({ waitUntil: "networkidle" });
    for (const [i, payee] of names.entries()) for (const id of ["review", "tx"]) {
      const what = `store links, ${look} ${id} ${payee}`;
      try {
        await page.evaluate(async ([step, tx]) => (await import("./js/app.js")).ctx.guideTo(step === "tx" ? { id: "tx", tx } : { id: "review", focus: `tx:${tx}`, only: true }), [id, `store-${i}`]);
        const title = page.locator("h1:visible", { hasText: payee }).last();
        await title.waitFor({ timeout: 4000 });
        await page.waitForTimeout(700);
        const wide = await title.evaluate((e) => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; });
        if (wide) throw new Error("the name runs off the screen");
        const link = title.locator("a.gd-out");
        if (!HOMES[payee]) { if (await link.count()) throw new Error("it should have no link"); continue; }
        if (!i) await page.screenshot({ path: `${shots}/store-${look}-${id}.png` });
        const [tab] = await Promise.all([context.waitForEvent("page", { timeout: 4000 }), link.tap({ timeout: 4000 })]);
        await tab.waitForLoadState();
        if (tab.url() !== HOMES[payee]) throw new Error(`it opened ${tab.url()}`);
        await tab.close();
        tapped++;
      } catch (e) { errors.push(`${what}: ${e.message.split("\n")[0]}`); }
    }
  }
  await context.close();
  console.log(`store links: ${tapped} of 20 opened their purchase history`);
}
