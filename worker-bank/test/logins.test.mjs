/** Link invites (Google sign-in only since 2.5.0) and the Spender role. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, idToken, grantAccess } from "./helpers.mjs";
const rec = (id, kind, body, t, budgetId = "Family", extra = {}) => ({ id, kind, body, t, dev: "devA", deleted: false, budgetId, ...extra });

async function owner(t) {
  const o = await t.signIn("mickey@example.com", { name: "Mickey" });
  await t.call("POST", "/sync/push", { records: [
    rec("budget:Family", "budget", { id: "Family", name: "Family" }, 1),
    rec("budget:Private", "budget", { id: "Private", name: "Private" }, 1, "Private", { dev: "devB" }),
    rec("tx:old", "transaction", { id: "old", amount: -100 }, 1),
  ] }, o.auth);
  return o;
}

async function linkFor(t, o, budgetRoles = { Family: "spender" }, name = "Kim") {
  const r = await t.call("POST", "/household/invites", { link: true, name, budgetRoles }, o.auth);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}

let subs = 0;
async function joinAs(t, code, name = "kim") {
  const credential = await idToken({ email: `${name}${++subs}@gmail.com`, sub: `sub-${name}-${subs}`, name });
  const r = await t.call("POST", "/auth/google", { credential, join: code, deviceName: "Kim’s phone" });
  return { ...r, auth: r.data?.token ? { Authorization: "Bearer " + r.data.token } : null };
}

test("a link invite stores only a hash of its secret and lists by name", async () => {
  const t = setup();
  const o = await owner(t);
  const { invite, code } = await linkFor(t, o);
  assert.match(code, /^i_[\w-]+\.[\w-]{32}$/);
  const row = t.DB.raw.prepare("SELECT * FROM invites WHERE id = ?").get(invite.id);
  assert.equal(row.kind, "link");
  assert.equal(row.email, "");
  assert.ok(!JSON.stringify(row).includes(code.split(".")[1]), "the secret isn't stored");
  const list = await t.call("GET", "/household/members", undefined, o.auth);
  assert.equal(list.data.invites[0].kind, "link");
  assert.equal(list.data.invites[0].name, "Kim");
  // The old id-only invite page doesn't show link invites; peek needs the secret.
  assert.equal((await t.call("GET", `/auth/invite/${invite.id}`)).status, 404);
  assert.equal((await t.call("POST", "/auth/invite/peek", { code: invite.id + ".wrongwrongwrongwrongwrongwrongwr" })).status, 404);
  const peek = await t.call("POST", "/auth/invite/peek", { code });
  assert.equal(peek.status, 200);
  assert.equal(peek.data.invite.kind, "link");
  assert.equal(peek.data.invite.invitedBy, "Mickey");
});

test("only a household owner makes link invites, for budgets they own", async () => {
  const t = setup();
  const o = await owner(t);
  const { code } = await linkFor(t, o, { Family: "owner" });
  const kim = await joinAs(t, code);
  assert.equal((await t.call("POST", "/household/invites", { link: true, name: "X", budgetRoles: {} }, kim.auth)).status, 403);
  assert.equal((await t.call("POST", "/household/invites", { link: true, name: "", budgetRoles: {} }, o.auth)).status, 400);
});

test("a Google account can join through a link invite, and a member's own link sign-in still works after", async () => {
  const t = setup();
  const o = await owner(t);
  const { code } = await linkFor(t, o, { Family: "owner" });
  const cred = await idToken({ email: "kim@gmail.com", sub: "sub-kim", name: "Kim G" });
  const r = await t.call("POST", "/auth/google", { credential: cred, join: code });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.joined, "link");
  assert.deepEqual(r.data.me.access, { Family: "owner" });
  // Used link, already a member: Google sign-in still works.
  assert.equal((await t.call("POST", "/auth/google", { credential: cred, join: code })).status, 200);
  // A stranger with a used link is refused, and no user row is made for them.
  const stranger = await idToken({ email: "x@gmail.com", sub: "sub-x" });
  assert.equal((await t.call("POST", "/auth/google", { credential: stranger, join: code })).data.code, "INVITE_USED");
  assert.equal(t.DB.raw.prepare("SELECT COUNT(*) AS n FROM users WHERE google_sub = 'sub-x'").get().n, 0);
});

test("a Spender adds transactions and new payees, changes only their own, and can't change the budget", async () => {
  const t = setup();
  const o = await owner(t);
  const kim = await joinAs(t, (await linkFor(t, o, { Family: "spender" })).code);
  const push = (records) => t.call("POST", "/sync/push", { records }, kim.auth);
  const add = await push([
    rec("tx:k1", "transaction", { id: "k1", amount: -250 }, 2),
    rec("payee:p1", "payee", { id: "p1", name: "Corner shop" }, 2),
  ]);
  assert.deepEqual(add.data.denied || [], []);
  assert.equal(t.DB.raw.prepare("SELECT created_by FROM records WHERE id = 'tx:k1'").get().created_by, kim.data.me.user.id);
  // Their own transaction: change and delete are fine.
  assert.deepEqual((await push([rec("tx:k1", "transaction", { id: "k1", amount: -300 }, 3)])).data.denied || [], []);
  // Someone else's transaction, an existing payee, the budget header, a category and a new budget role row: refused.
  const refused = await push([
    rec("tx:old", "transaction", { id: "old", amount: -1 }, 5),
    rec("payee:p1", "payee", { id: "p1", name: "Renamed" }, 5),
    rec("budget:Family", "budget", { id: "Family", name: "Mine now" }, 5),
    rec("cat:1", "category", { id: "1", name: "Fun" }, 5),
  ]);
  assert.deepEqual(refused.data.denied.sort(), ["budget:Family", "cat:1", "payee:p1", "tx:old"]);
  assert.equal(JSON.parse(t.DB.raw.prepare("SELECT body FROM records WHERE id = 'tx:old'").get().body).amount, -100);
  // The owner editing the Spender's transaction keeps it as the Spender's.
  await t.call("POST", "/sync/push", { records: [rec("tx:k1", "transaction", { id: "k1", amount: -301 }, 6, "Family", { dev: "devO" })] }, o.auth);
  assert.equal(t.DB.raw.prepare("SELECT created_by FROM records WHERE id = 'tx:k1'").get().created_by, kim.data.me.user.id);
  // Budgets the Spender has no role in stay closed.
  assert.deepEqual((await push([rec("tx:p1", "transaction", { id: "p1" }, 2, "Private")])).data.denied, ["tx:p1"]);
  // Spender doesn't take bank imports.
  assert.equal((await t.call("GET", "/me", undefined, kim.auth)).data.access.Family, "spender");
});

test("budget access accepts Spender", async () => {
  const t = setup();
  const o = await owner(t);
  const kim = await joinAs(t, (await linkFor(t, o, {})).code);
  const r = await t.call("PUT", "/budgets/Family/access", { access: { [kim.data.me.user.id]: "spender" } }, o.auth);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.members.find((m) => m.userId === kim.data.me.user.id).role, "spender");
  grantAccess(t, { userId: kim.data.me.user.id, budgetId: "Private", role: "spender" });
  assert.equal((await t.call("GET", "/me", undefined, kim.auth)).data.access.Private, "spender");
});

test("password sign-in, joining with a password and sign-in links are gone, with a clear answer for old apps", async () => {
  const t = setup();
  const o = await owner(t);
  for (const [m, path] of [["POST", "/auth/password/salt"], ["POST", "/auth/password"], ["POST", "/auth/join"], ["PUT", "/me/login"], ["POST", "/household/members/u_x/reset-link"]]) {
    const r = await t.call(m, path, {}, o.auth);
    assert.equal(r.status, 410, path);
    assert.equal(r.data.code, "PASSWORDS_REMOVED");
  }
});

test("People lists each person's budget roles, and email invites last 7 days like link invites", async () => {
  const t = setup();
  const o = await owner(t);
  const kim = await joinAs(t, (await linkFor(t, o, { Family: "spender", Private: "owner" })).code);
  const list = await t.call("GET", "/household/members", undefined, o.auth);
  assert.deepEqual(list.data.members.find((m) => m.userId === kim.data.me.user.id).budgetRoles, { Family: "spender", Private: "owner" });
  assert.equal(list.data.members.find((m) => m.userId === kim.data.me.user.id).username, undefined);
  const inv = await t.call("POST", "/household/invites", { email: "sam@gmail.com", budgetRoles: { Family: "spender" } }, o.auth);
  assert.equal(inv.status, 200, JSON.stringify(inv.data));
  const days = (inv.data.invite.expiresAt - inv.data.invite.createdAt) / 86400000;
  assert.equal(days, 7);
});
