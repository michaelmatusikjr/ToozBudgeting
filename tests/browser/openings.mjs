// Each look's opening on Start (needs a real browser: Web Animations and layout), run by smoke.mjs.
const LOOKS = ["atelier", "bank", "glass", "instrument", "stack"];

export async function openings(browser, base, sample, errors, shots) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await context.route(/^https:\/\/[^/]*workers\.dev\//, (r) => r.fulfill({ status: 503, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }));
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(`openings: ${e.message}`));
  await page.goto(base, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Try it on this device" }).click();
  await page.locator('input[type="file"]').first().setInputFiles({ name: "sample.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(sample)) });
  await page.waitForTimeout(1500);
  await page.evaluate(async () => { await (await import("./js/store.js")).deviceSet("guidedTab", true); location.hash = ""; });
  const running = () => page.evaluate(() => document.getAnimations().filter((a) => a.id === "opening").length);
  const left = () => page.evaluate(() => ({ extra: document.querySelectorAll(".gd-open").length, styled: document.querySelectorAll(".gd-pick[style]:not([style=''])").length, days: document.querySelector(".gd-lead h1")?.textContent }));
  for (const look of LOOKS) {
    try {
      await page.evaluate(async (id) => (await import("./js/guided/looks.js")).setLook(id), look);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForSelector(".gd-scene.start");
      for (const [i, wait] of [500, 700, 900].entries()) { await page.waitForTimeout(wait); await page.screenshot({ path: `${shots}/opening-${look}-${i}.png` }); }
      if (!(await running())) throw new Error("no opening played");
      // A slow runner can start late, so wait for the end rather than a fixed time.
      await page.waitForFunction(() => !document.querySelector(".gd-open, .gd-pick[style]:not([style=''])") && !document.getAnimations().some((a) => a.id === "opening"), null, { timeout: 15000 }).catch(async () => {
        throw new Error("never ended: " + JSON.stringify(await page.evaluate(() => ({ extra: document.querySelectorAll(".gd-open").length, styles: [...document.querySelectorAll(".gd-pick[style]")].map((e) => e.getAttribute("style")), anims: document.getAnimations().filter((a) => a.id === "opening").map((a) => `${a.playState} ${a.currentTime}`), look: document.querySelector(".gd").dataset.look, hidden: document.visibilityState }))));
      });
      await page.screenshot({ path: `${shots}/opening-${look}-end.png` });
      const end = await left();
      if (await running() || end.extra || end.styled) throw new Error(`it left ${JSON.stringify(end)} behind`);
      // Picked in Settings: Start opens with it, and a tap ends it without opening what's under the finger.
      await page.evaluate(async () => (await import("./js/app.js")).ctx.guideTo({ id: "setlook" }));
      await page.locator('.gd-row[aria-pressed="true"]').tap();
      await page.waitForSelector(".gd-scene.start");
      await page.waitForTimeout(400);
      if (!(await running())) throw new Error("picking the look did not replay it");
      await page.touchscreen.tap(100, 200);
      await page.waitForTimeout(400);
      if (await running()) throw new Error("a tap did not end it");
      if (!(await page.locator(".gd-scene.start").count())) throw new Error("the skipping tap opened something");
      const after = await left();
      if (after.days !== end.days || after.extra) throw new Error(`a skip left ${JSON.stringify(after)}`);
    } catch (e) { errors.push(`openings, ${look}: ${e.message.split("\n")[0]}`); }
  }
  await context.close();
  console.log("openings: all five played, replayed and skipped");
}
