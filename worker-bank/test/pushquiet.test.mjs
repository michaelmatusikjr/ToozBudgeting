/** Quiet sign-ups: counted from the last opening, warned once, removed only after the warning. */
import { test } from "node:test";
import assert from "node:assert/strict";
import nodeCrypto from "node:crypto";
import { setup, OWNER } from "./helpers.mjs";
import { sweepQuiet } from "../src/pushquiet.js";
import { b64urlEncode } from "../src/b64.js";

const key = () => { const e = nodeCrypto.createECDH("prime256v1"); e.generateKeys(); return e; };
const DAY = 86400000;

test("60 quiet days: a notice 3 days ahead, then removal; opening starts over", async (ctx) => {
  ctx.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2027, 0, 1, 23) });
  const vapid = key();
  let notices = 0;
  const t = setup({
    VAPID_PUBLIC_KEY: b64urlEncode(vapid.getPublicKey()), VAPID_PRIVATE_KEY: b64urlEncode(vapid.getPrivateKey()),
    PUSH_FETCH: async () => { notices++; return new Response(null, { status: 201 }); },
  });
  const owner = await t.signIn(OWNER);
  const sub = { endpoint: "https://web.push.apple.com/quiet-1", keys: { p256dh: b64urlEncode(key().getPublicKey()), auth: b64urlEncode(nodeCrypto.randomBytes(16)) } };
  await t.call("POST", "/push/subscribe", { subscription: sub }, owner.auth);
  const count = () => t.DB.raw.prepare("SELECT COUNT(*) AS n FROM push_subs").get().n;
  const after = async (days) => { ctx.mock.timers.tick(days * DAY); await sweepQuiet(t.env); };

  await after(56);
  assert.equal(notices, 0);
  await t.call("POST", "/push/status", { endpoint: sub.endpoint }, owner.auth);
  await after(56);
  assert.equal(notices, 0, "opening the app started the count again");
  await after(1);
  await after(1);
  assert.equal(notices, 1, "warned once");
  assert.equal(count(), 1);
  await after(2);
  assert.equal(count(), 0);
  assert.equal(t.DB.raw.prepare("SELECT COUNT(*) AS n FROM meta WHERE k LIKE 'pushseen:%'").get().n, 0);
});

test("a sign-up with no recorded opening starts counting at the first run", async (ctx) => {
  ctx.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2027, 0, 1, 23) });
  const vapid = key();
  const t = setup({ VAPID_PUBLIC_KEY: b64urlEncode(vapid.getPublicKey()), VAPID_PRIVATE_KEY: b64urlEncode(vapid.getPrivateKey()) });
  t.DB.raw.prepare("INSERT INTO push_subs (id, household_id, user_id, endpoint, p256dh, auth, created_at, fails) VALUES ('ps_old','h','u','https://web.push.apple.com/o','p','a',0,0)").run();
  await sweepQuiet(t.env);
  assert.equal(t.DB.raw.prepare("SELECT COUNT(*) AS n FROM push_subs").get().n, 1);
  ctx.mock.timers.tick(60 * DAY);
  await sweepQuiet(t.env);
  assert.equal(t.DB.raw.prepare("SELECT COUNT(*) AS n FROM push_subs").get().n, 0, "signed out: nothing to warn");
});
