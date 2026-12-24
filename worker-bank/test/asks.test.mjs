import { test } from "node:test";
import assert from "node:assert/strict";
import nodeCrypto from "node:crypto";
import { setup, grantAccess } from "./helpers.mjs";

const rec = (id, kind, body, t, dev = "devA") => ({ id, kind, body, t, dev, deleted: false, budgetId: "Family" });
const txBody = (extra = {}) => ({ id: "t1", type: "expense", amount: 64.18, categoryId: null, payee: "Target", ...extra });
const askBody = (from, to, extra = {}) => ({ id: "a1", key: "tx:t1", from, to, fromName: "Fake", toName: "Fake", title: "Target, $64.18", status: "open", at: 1, ...extra });

async function house(env) {
  const t = setup(env);
  const olivia = await t.signIn("mickey@example.com", { name: "Olivia" });
  for (const email of ["sam@example.com", "out@example.com"]) await t.call("POST", "/household/invites", { email, role: "member" }, olivia.auth);
  const sam = await t.signIn("sam@example.com", { name: "Sam" });
  const out = await t.signIn("out@example.com", { name: "Out" });
  await t.call("POST", "/sync/push", { records: [rec("budget:Family", "budget", { id: "Family", name: "Family" }, 1), rec("tx:t1", "transaction", txBody(), 1)] }, olivia.auth);
  grantAccess(t, { userId: sam.me.user.id, budgetId: "Family", role: "spender" });
  const push = async (who, records) => (await t.call("POST", "/sync/push", { records }, who.auth)).data;
  return { t, olivia, sam, out, push, oid: olivia.me.user.id, sid: sam.me.user.id };
}

test("askable lists the others who can open the budget", async () => {
  const { t, olivia, sam, out, sid } = await house();
  const r = await t.call("GET", "/budgets/Family/askable", undefined, olivia.auth);
  assert.deepEqual(r.data.people, [{ userId: sid, name: "Sam", role: "spender", push: false }]);
  assert.equal((await t.call("GET", "/budgets/Family/askable", undefined, sam.auth)).data.people[0].name, "Olivia");
  assert.equal((await t.call("GET", "/budgets/Family/askable", undefined, out.auth)).status, 403);
});

test("an ask needs someone with access, takes its names from the server, and can't be forged", async () => {
  const { t, olivia, sam, out, push, oid, sid } = await house();
  assert.deepEqual((await push(olivia, [rec("ask:a1", "ask", askBody(oid, out.me.user.id), 2)])).denied, ["ask:a1"]);
  assert.deepEqual((await push(sam, [rec("ask:a1", "ask", askBody(oid, sid), 2)])).denied, ["ask:a1"], "from must be the sender");
  assert.deepEqual((await push(olivia, [rec("ask:a1", "ask", askBody(oid, sid), 2)])).denied, []);
  const body = JSON.parse(t.DB.raw.prepare("SELECT body FROM records WHERE id = 'ask:a1'").get().body);
  assert.equal(body.fromName, "Olivia");
  assert.equal(body.toName, "Sam");
  assert.deepEqual((await push(out, [rec("ask:a1", "ask", askBody(oid, sid, { status: "done" }), 9)])).denied, ["ask:a1"]);
  assert.equal(t.DB.raw.prepare("SELECT COUNT(*) AS n FROM activity WHERE target_id = 'a1'").get().n, 0);
});

test("a Spender who was asked may set that transaction's category and nothing else", async () => {
  const { olivia, sam, push, oid, sid } = await house();
  const set = (extra, t) => rec("tx:t1", "transaction", txBody({ categoryId: "c1", categoryConfirmed: true, ...extra }), t, "devS");
  assert.deepEqual((await push(sam, [set({}, 3)])).denied, ["tx:t1"], "not asked yet");
  await push(olivia, [rec("ask:a1", "ask", askBody(oid, sid), 2)]);
  assert.deepEqual((await push(sam, [set({ amount: 1 }, 4)])).denied, ["tx:t1"]);
  const ok = await push(sam, [set({}, 5), rec("ask:a1", "ask", askBody(oid, sid, { status: "done", fromName: "Olivia", toName: "Sam" }), 5, "devS")]);
  assert.deepEqual(ok.denied, []);
  assert.deepEqual((await push(sam, [set({ categoryId: "c2" }, 6)])).denied, ["tx:t1"], "answered, so no longer allowed");
});

test("the person asked gets a notice for a new ask, and the asker one when it is done", async () => {
  const sent = [];
  const vapid = nodeCrypto.createECDH("prime256v1");
  vapid.generateKeys();
  const { t, olivia, sam, push, oid, sid } = await house({
    VAPID_PUBLIC_KEY: vapid.getPublicKey("base64url"), VAPID_PRIVATE_KEY: vapid.getPrivateKey("base64url"),
    PUSH_FETCH: async (url) => { sent.push(String(url)); return new Response(null, { status: 201 }); },
  });
  for (const [who, name] of [[olivia, "olivia"], [sam, "sam"]]) {
    const ua = nodeCrypto.createECDH("prime256v1");
    ua.generateKeys();
    const keys = { p256dh: ua.getPublicKey("base64url"), auth: nodeCrypto.randomBytes(16).toString("base64url") };
    await t.call("POST", "/push/subscribe", { subscription: { endpoint: `https://web.push.apple.com/${name}`, keys } }, who.auth);
  }
  await push(olivia, [rec("ask:a1", "ask", askBody(oid, sid), 2)]);
  assert.deepEqual(sent, ["https://web.push.apple.com/sam"]);
  await push(sam, [rec("ask:a1", "ask", askBody(oid, sid, { status: "done", fromName: "Olivia", toName: "Sam" }), 3, "devS")]);
  assert.deepEqual(sent.slice(1), ["https://web.push.apple.com/olivia"]);
});
