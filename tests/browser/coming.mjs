// Coming up and the whole year, in the Guide and in Insights, run by smoke.mjs.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function comingAndYear(browser, base, sample, errors) {
  const day = (offset, months) => {
    const d = new Date();
    const to = new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset);
    const back = new Date(to.getFullYear(), to.getMonth() - months, 1);
    const last = new Date(back.getFullYear(), back.getMonth() + 1, 0).getDate();
    const at = new Date(back.getFullYear(), back.getMonth(), Math.min(to.getDate(), last));
    return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
  };
  const budget = sample.budgets[0];
  const like = budget.transactions.find((t) => t.type === "expense" && t.categoryId && !t.transferId);
  for (const m of [1, 2, 3]) budget.transactions.push({ ...like, id: `smoke-water-${m}`, payee: "Smoke Water", originalPayee: "Smoke Water", amount: 4321.5, date: day(5, m) });

  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  page.on("pageerror", (e) => errors.push(`coming up: ${e.message}`));
  await page.route(/^https:\/\/[^/]*workers\.dev\//, (r) => r.fulfill({ status: 503, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }));
  const check = async (name, fn) => { try { await fn(); } catch (e) { errors.push(`coming up, ${name}: ${e.message.split("\n")[0]}`); } };
  const tap = async (sel, hasText) => { await page.locator(sel, { hasText }).first().click({ timeout: 4000 }); await sleep(450); };
  const see = (text) => page.getByText(text).first().waitFor({ timeout: 4000 });

  await page.goto(base, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Try it on this device" }).click();
  await page.locator('input[type="file"]').first().setInputFiles({ name: "sample.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(sample)) });
  await sleep(1500);

  await check("Insights", async () => {
    await page.evaluate(() => { location.hash = "#insights"; });
    await tap(".cmg-line", "Smoke Water");
    await page.getByRole("button", { name: "Not a bill" }).click({ timeout: 4000 });
    await sleep(500);
    if (await page.locator(".cmg-line", { hasText: "Smoke Water" }).count()) throw new Error("Not a bill left it in the list");
    await page.getByRole("button", { name: /^Not bills/ }).click({ timeout: 4000 });
    await page.getByRole("button", { name: "It is a bill" }).click({ timeout: 4000 });
    await page.locator("button.cmg-line", { hasText: "Smoke Water" }).waitFor({ timeout: 4000 });
    await page.locator(".yr-head").waitFor({ timeout: 4000 });
  });
  await check("the Guide", async () => {
    await page.evaluate(async () => { const s = await import("./js/store.js"); await s.deviceSet("guidedTab", true); location.hash = ""; });
    await page.reload({ waitUntil: "networkidle" });
    await tap(".gd-pick", "Coming up");
    await tap(".gd-row", "Smoke Water");
    await see("Paid before");
    await page.locator(".gd-home").click({ timeout: 4000 });
    await tap('.gd-pick[data-tile="plan"]');
    await tap(".gd-pick", "Past months");
    await tap(".gd-short", "Your whole year");
    await see(`Your ${new Date().getFullYear()}`);
  });
  await page.close();
  console.log("coming up and the year: opened, hidden and brought back");
}
