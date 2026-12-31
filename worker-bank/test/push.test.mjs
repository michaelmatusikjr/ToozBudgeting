/** Bank sync notifications (Web Push): subscribe, one notice per budget per sync, who gets what, dead devices. */
import { test } from "node:test";
import assert from "node:assert/strict";
import nodeCrypto from "node:crypto";
import { setup, tx, grantAccess, OWNER } from "./helpers.mjs";
import { syncItem } from "../src/index.js";
import { plaidAccountIndex } from "../src/routes/config.js";
import { plaidClient } from "../src/plaid.js";
import { b64urlEncode } from "../src/b64.js";
import { flushSyncPushes, syncChanges, syncMessage, isPushServiceUrl } from "../src/notify.js";

/** A VAPID key pair (raw public point, private scalar), base64url. */
function vapidKeys() {
  const e = nodeCrypto.createECDH("prime256v1");
  e.generateKeys();
  return { pub: b64urlEncode(e.getPublicKey()), priv: b64urlEncode(e.getPrivateKey()) };
}
const VAPID = vapidKeys();

/** A browser's push subscription, plus what's needed to read what is sent to it. */
function device(n) {
  const ua = nodeCrypto.createECDH("prime256v1");
  ua.generateKeys();
  const auth = nodeCrypto.randomBytes(16);
  return {
    ua, auth,
    sub: { endpoint: `https://web.push.apple.com/dev-${n}-${nodeCrypto.randomBytes(4).toString("hex")}`, keys: { p256dh: b64urlEncode(ua.getPublicKey()), auth: b64urlEncode(auth) } },
  };
}

/** RFC 8291 / 8188 decrypt (single record). */
function decrypt(body, dev) {
  const buf = Buffer.from(body);
  const salt = buf.subarray(0, 16);
  const idlen = buf[20];
  const asPub = buf.subarray(21, 21 + idlen);
  const ct = buf.subarray(21 + idlen);
  const secret = dev.ua.computeSecret(asPub);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), dev.ua.getPublicKey(), asPub]);
  const ikm = Buffer.from(nodeCrypto.hkdfSync("sha256", secret, dev.auth, keyInfo, 32));
  const cek = Buffer.from(nodeCrypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(nodeCrypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const d = nodeCrypto.createDecipheriv("aes-128-gcm", cek, nonce);
  d.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  let end = plain.length - 1;
  while (end >= 0 && plain[end] === 0) end--;
  assert.equal(plain[end], 2, "last-record delimiter");
  return JSON.parse(plain.subarray(0, end).toString("utf8"));
}

function pushService(devices) {
  const sent = [];
  const status = new Map(); // endpoint -> status to answer
  const fetchImpl = async (url, init) => {
    const dev = devices.find((d) => d.sub.endpoint === String(url));
    assert.match(init.headers.Authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);
    sent.push({ url: String(url), dev, payload: dev ? decrypt(new Uint8Array(init.body), dev) : null });
    return new Response(null, { status: status.get(String(url)) || 201 });
  };
  return { sent, status, fetchImpl };
}

const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

async function household() {
  const devs = [device(1), device(2), device(3)];
  const svc = pushService(devs);
  const t = setup({ VAPID_PUBLIC_KEY: VAPID.pub, VAPID_PRIVATE_KEY: VAPID.priv, PUSH_FETCH: svc.fetchImpl });
  const owner = await t.signIn(OWNER);
  t.plaid.state.accounts = [
    { account_id: "acc-chk", name: "Checking", mask: "3769", type: "depository", subtype: "checking", balances: { current: 10 } },
    { account_id: "acc-sav", name: "Savings", mask: "1111", type: "depository", subtype: "savings", balances: { current: 2 } },
  ];
  const ex = await t.call("POST", "/bank/exchange", { publicToken: "public-1", institution: { institution_id: "ins_usaa", name: "USAA" } }, owner.auth);
  assert.equal(ex.status, 200);
  await Promise.all(t.waits.splice(0));
  const itemId = ex.data.item.itemId;
  t.DB.raw.prepare("UPDATE items SET cursor = 'c0'").run();
  const flush = (wait) => flushSyncPushes(t.env, { accountIndex: plaidAccountIndex, wait });
  const hold = async (added, cursor, modified = []) => {
    t.plaid.state.syncPages = [{ cursor, res: { added, modified, removed: [], next_cursor: cursor + "x", has_more: false } }];
    return syncItem(t.env, plaidClient(t.env, t.plaid.fetchImpl), itemId);
  };
  // A sync, then the wait passing.
  const sync = async (...args) => {
    const r = await hold(...args);
    return { ...r, notified: (await flush(0)).sent };
  };
  return { t, owner, devs, svc, itemId, sync, hold, flush };
}

test("push key: public, null until the server has VAPID keys", async () => {
  const bare = setup();
  assert.deepEqual((await bare.call("GET", "/push/key")).data, { publicKey: null });
  const { t } = await household();
  assert.equal((await t.call("GET", "/push/key")).data.publicKey, VAPID.pub);
});

test("subscribe validates the endpoint and keys; status and unsubscribe are per person", async () => {
  const { t, owner, devs } = await household();
  const bad = await t.call("POST", "/push/subscribe", { subscription: { ...devs[0].sub, endpoint: "https://evil.example.com/x" } }, owner.auth);
  assert.equal(bad.status, 400);
  const badKey = await t.call("POST", "/push/subscribe", { subscription: { ...devs[0].sub, keys: { p256dh: "x".repeat(87), auth: devs[0].sub.keys.auth } } }, owner.auth);
  assert.equal(badKey.status, 400);
  assert.equal((await t.call("POST", "/push/subscribe", { subscription: devs[0].sub })).status, 401);
  assert.equal((await t.call("POST", "/push/subscribe", { subscription: devs[0].sub }, owner.auth)).status, 200);
  assert.equal((await t.call("POST", "/push/subscribe", { subscription: devs[0].sub }, owner.auth)).status, 200, "twice is fine");
  assert.equal(t.DB.raw.prepare("SELECT COUNT(*) AS n FROM push_subs").get().n, 1);
  assert.equal((await t.call("POST", "/push/status", { endpoint: devs[0].sub.endpoint }, owner.auth)).data.subscribed, true);
  assert.equal((await t.call("POST", "/push/status", { endpoint: devs[1].sub.endpoint }, owner.auth)).data.subscribed, false);
  await t.call("POST", "/household/invites", { email: "kid@example.com", role: "member" }, owner.auth);
  const kid = await t.signIn("kid@example.com");
  // Someone else can't turn off my device.
  await t.call("POST", "/push/unsubscribe", { endpoint: devs[0].sub.endpoint }, kid.auth);
  assert.equal(t.DB.raw.prepare("SELECT COUNT(*) AS n FROM push_subs").get().n, 1);
  await t.call("POST", "/push/unsubscribe", { endpoint: devs[0].sub.endpoint }, owner.auth);
  assert.equal(t.DB.raw.prepare("SELECT COUNT(*) AS n FROM push_subs").get().n, 0);
  assert.ok(isPushServiceUrl("https://fcm.googleapis.com/fcm/send/abc"));
  assert.ok(!isPushServiceUrl("https://push.apple.com.evil.com/x"));
  assert.ok(!isPushServiceUrl("http://web.push.apple.com/x"));
});

test("one notification with the new and updated counts; it opens that sync's details", async () => {
  const { t, owner, devs, svc, sync } = await household();
  await t.call("POST", "/push/subscribe", { subscription: devs[0].sub }, owner.auth);
  const r = await sync([
    tx("n1", 12.5, { date: today() }),
    tx("n2", -100, { date: today() }),
    tx("p1", 4, { date: today(), pending: true }),
    tx("posted", 6, { date: today(), pending_transaction_id: "p0" }),
  ], "c0", [tx("m1", 3, { date: today() })]);
  assert.equal(r.notified, 1);
  assert.equal(svc.sent.length, 1);
  const p = svc.sent[0].payload;
  assert.equal(p.type, "bank-sync");
  assert.equal(p.count, 5);
  assert.match(p.tag, /^sync:/);
  assert.equal(p.title, "Bank sync");
  assert.equal(p.body, "3 new transactions added · 2 updated");
  assert.match(p.url, /#banksync\//);
});

test("syncs close together wait, then go out as one notification", async () => {
  const { t, owner, devs, svc, hold, flush } = await household();
  await t.call("POST", "/push/subscribe", { subscription: devs[0].sub }, owner.auth);
  assert.equal((await hold([tx("a1", 5, { date: today() })], "c0", [tx("m1", 3, { date: today() })])).queued, true);
  await hold([tx("a2", 5, { date: today() }), tx("a3", 6, { date: today() })], "c0x");
  assert.equal((await flush()).sent, 0, "still inside the wait");
  assert.equal(svc.sent.length, 0);
  // The oldest has now waited long enough; the newer one goes with it.
  const first = t.DB.raw.prepare("SELECT k, v FROM meta WHERE k >= 'pushwait:' AND k < 'pushwait;'").all()[0];
  t.DB.raw.prepare("UPDATE meta SET v = ? WHERE k = ?").run(JSON.stringify({ ...JSON.parse(first.v), at: 0 }), first.k);
  assert.equal((await flush()).sent, 1);
  assert.equal(svc.sent[0].payload.body, "3 new transactions added · 1 updated");
  assert.equal((await flush(0)).sent, 0, "nothing is sent twice");
});

test("a first sync (account history) sends nothing; nothing is sent without subscribers or VAPID keys", async () => {
  const { t, owner, devs, svc, sync } = await household();
  await t.call("POST", "/push/subscribe", { subscription: devs[0].sub }, owner.auth);
  t.DB.raw.prepare("UPDATE items SET cursor = ''").run();
  assert.equal((await sync([tx("h1", 3, { date: today() })], "")).notified, 0);
  await t.call("POST", "/push/unsubscribe", { endpoint: devs[0].sub.endpoint }, owner.auth);
  assert.equal((await sync([tx("h2", 3, { date: today() })], "x")).notified, 0);
  assert.equal(svc.sent.length, 0);
});

test("only changes to existing transactions still notify", async () => {
  const { t, owner, devs, svc, sync } = await household();
  await t.call("POST", "/push/subscribe", { subscription: devs[0].sub }, owner.auth);
  await sync([], "c0", [tx("m1", 3, { date: today() })]);
  assert.equal(svc.sent[0].payload.body, "0 new transactions added · 1 updated");
});

test("roles: owners get every account; a member only accounts linked to their budgets; signed-out and removed people get nothing", async () => {
  const { t, owner, devs, svc, sync } = await household();
  assert.equal((await t.call("POST", "/household/invites", { email: "nia@example.com", role: "member" }, owner.auth)).status, 200);
  const nia = await t.signIn("nia@example.com");
  const niaId = t.DB.raw.prepare("SELECT id FROM users WHERE email = ?").get("nia@example.com").id;
  // Budget "Family" links checking; "Private" links savings. Nia can see Family only.
  const hid = t.DB.raw.prepare("SELECT id FROM households LIMIT 1").get().id;
  const header = (id, acct) => JSON.stringify({ id, bankLinks: { accounts: { [acct]: { target: "a-" + id } } } });
  t.DB.raw.prepare("INSERT INTO records (household_id, id, kind, budget_id, body, deleted, t, seq) VALUES (?, ?, 'budget', ?, ?, 0, 1, 1)").run(hid, "budget:Family", "Family", header("Family", "acc-chk"));
  t.DB.raw.prepare("INSERT INTO records (household_id, id, kind, budget_id, body, deleted, t, seq) VALUES (?, ?, 'budget', ?, ?, 0, 1, 2)").run(hid, "budget:Private", "Private", header("Private", "acc-sav"));
  grantAccess(t, { userId: niaId, budgetId: "Family", role: "spender", householdId: hid });
  await t.call("POST", "/push/subscribe", { subscription: devs[0].sub }, owner.auth);
  await t.call("POST", "/push/subscribe", { subscription: devs[1].sub }, nia.auth);
  await sync([
    tx("fam", 5, { date: today(), account_id: "acc-chk" }),
    tx("prv", 7, { date: today(), account_id: "acc-sav" }),
    tx("unl", 9, { date: today(), account_id: "acc-new" }),
  ], "c0");
  const to = (d) => svc.sent.filter((s) => s.dev === d).map((s) => s.payload.tag.split(":")[1]).sort();
  assert.deepEqual(to(devs[0]), ["", "Family", "Private"], "the owner gets one per budget, and one for the unlinked account");
  assert.deepEqual(to(devs[1]), ["Family"], "Nia sees only Family");

  svc.sent.length = 0;
  t.DB.raw.prepare("DELETE FROM sessions WHERE user_id = ?").run(niaId);
  await sync([tx("fam2", 5, { date: today(), account_id: "acc-chk" })], "c0x");
  assert.deepEqual(to(devs[1]), [], "signed out everywhere: no notifications");

  const nia2 = await t.signIn("nia@example.com");
  await t.call("POST", "/push/subscribe", { subscription: devs[1].sub }, nia2.auth);
  const rm = await t.call("DELETE", "/household/members/" + encodeURIComponent(niaId), undefined, owner.auth);
  assert.equal(rm.status, 200);
  assert.equal(t.DB.raw.prepare("SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ?").get(niaId).n, 0, "removed from the household: device dropped");
});

test("dead devices are removed; a failing push never breaks the sync", async () => {
  const { t, owner, devs, svc, sync } = await household();
  await t.call("POST", "/push/subscribe", { subscription: devs[0].sub }, owner.auth);
  await t.call("POST", "/push/subscribe", { subscription: devs[1].sub }, owner.auth);
  svc.status.set(devs[0].sub.endpoint, 410);
  svc.status.set(devs[1].sub.endpoint, 500);
  const r = await sync([tx("d1", 5, { date: today() })], "c0");
  assert.equal(r.delivered, true);
  assert.equal(r.notified, 0);
  const left = t.DB.raw.prepare("SELECT endpoint, fails FROM push_subs").all();
  assert.equal(left.length, 1);
  assert.equal(left[0].endpoint, devs[1].sub.endpoint);
  assert.equal(left[0].fails, 1);
  assert.equal(t.DB.raw.prepare("SELECT cursor FROM items").get().cursor, "c0x", "the cursor still moved");
  t.env.PUSH_FETCH = async () => { throw new Error("network down"); };
  assert.equal((await sync([tx("d2", 5, { date: today() })], "c0x")).delivered, true);
});

test("test notification goes to this person's devices", async () => {
  const { t, owner, devs, svc } = await household();
  await t.call("POST", "/push/subscribe", { subscription: devs[2].sub }, owner.auth);
  const r = await t.call("POST", "/push/test", {}, owner.auth);
  assert.equal(r.data.sent, 1);
  assert.equal(svc.sent[0].payload.count, 0, "a test doesn't count on the badge");
});

test("pure helpers", () => {
  assert.deepEqual(syncChanges({ added: [{ transaction_id: "a", account_id: "x" }, { transaction_id: "b", account_id: "x", pending_transaction_id: "p" }], modified: [{ transaction_id: "c", account_id: "y" }], removed: [{ transaction_id: "d" }] }).map((c) => c.kind), ["new", "updated", "updated"]);
  const m = syncMessage({ budgetId: "b 1", name: "<b>Home</b>", nNew: 1, nUpdated: 0 }, {});
  assert.equal(m.title, "<b>Home</b> · Bank sync", "plain text; the service worker shows it as text");
  assert.equal(m.body, "1 new transaction added · 0 updated");
  assert.match(m.url, /#banksync\/b%201$/);
});
