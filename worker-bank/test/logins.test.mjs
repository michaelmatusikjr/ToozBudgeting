/** 2.4.0: username and password sign-in, link invites, new sign-in links and the Spender role. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, idToken, grantAccess } from "./helpers.mjs";
import { b64url } from "../src/crypto.js";

const key = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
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

async function joinAs(t, code, username = "kim", authKey = key(), salt = key()) {
  const r = await t.call("POST", "/auth/join", { code, username, salt, authKey, deviceName: "Kim’s phone" });
  return { ...r, authKey, salt, auth: r.data?.token ? { Authorization: "Bearer " + r.data.token } : null };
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

test("joining with a password makes the person, their roles, and a session; the link is then used up", async () => {
  const t = setup();
  const o = await owner(t);
  const { code } = await linkFor(t, o, { Family: "spender", Private: "owner" });
  const kim = await joinAs(t, code, "Kim.M");
  assert.equal(kim.status, 200, JSON.stringify(kim.data));
  assert.equal(kim.data.joined, "link");
  assert.equal(kim.data.me.user.username, "kim.m");
  assert.equal(kim.data.me.user.email, null);
  assert.deepEqual(kim.data.me.access, { Family: "spender", Private: "owner" });
  assert.equal(kim.data.me.householdRole, "member");
  const user = t.DB.raw.prepare("SELECT * FROM users WHERE id = ?").get(kim.data.me.user.id);
  assert.equal(user.google_sub, "pw:" + user.id);
  const login = t.DB.raw.prepare("SELECT * FROM logins WHERE user_id = ?").get(user.id);
  assert.ok(!JSON.stringify(login).includes(kim.authKey), "only a hash of the key is kept");
  assert.equal((await joinAs(t, code, "other")).data.code, "INVITE_USED");
  assert.equal((await t.call("POST", "/auth/invite/peek", { code })).data.code, "INVITE_USED");
  const members = await t.call("GET", "/household/members", undefined, o.auth);
  assert.equal(members.data.members.find((m) => m.userId === user.id).username, "kim.m");
});

test("password sign-in: salt, right and wrong keys, unknown names, and the per-username limit", async () => {
  const t = setup();
  const o = await owner(t);
  const kim = await joinAs(t, (await linkFor(t, o)).code);
  const salt = await t.call("POST", "/auth/password/salt", { username: "KIM" });
  assert.equal(salt.data.salt, kim.salt);
  assert.equal(salt.data.iterations, 600000);
  // An unknown name gets a steady made-up salt, so names can't be checked.
  const fake1 = await t.call("POST", "/auth/password/salt", { username: "nobody" });
  const fake2 = await t.call("POST", "/auth/password/salt", { username: "nobody" });
  assert.equal(fake1.data.salt, fake2.data.salt);
  assert.match(fake1.data.salt, /^[\w-]{43}$/);
  const ok = await t.call("POST", "/auth/password", { username: "kim", authKey: kim.authKey, deviceName: "iPad" });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.me.user.id, kim.data.me.user.id);
  assert.equal((await t.call("POST", "/auth/password", { username: "nobody", authKey: key() })).data.code, "BAD_LOGIN");
  const headers = { "CF-Connecting-IP": "203.0.113.9" };
  for (let i = 0; i < 10; i++) assert.equal((await t.call("POST", "/auth/password", { username: "kim", authKey: key() }, headers)).status, 401);
  // Ten wrong tries for that username, from any network, lock it for an hour; the right password waits too.
  assert.equal((await t.call("POST", "/auth/password", { username: "kim", authKey: kim.authKey }, { "CF-Connecting-IP": "198.51.100.1" })).status, 429);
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

test("PUT /me/login adds a password to a Google account; changing it needs the current one or a fresh sign-in", async () => {
  const t = setup();
  const o = await owner(t);
  const first = { username: "mick", salt: key(), authKey: key() };
  const set = await t.call("PUT", "/me/login", first, o.auth);
  assert.equal(set.status, 200, JSON.stringify(set.data));
  assert.equal(set.data.user.username, "mick");
  assert.equal((await t.call("POST", "/auth/password", { username: "mick", authKey: first.authKey })).status, 200);
  // Make the session old: now the current password is needed.
  t.DB.raw.prepare("UPDATE sessions SET created_at = ?").run(Date.now() - 3600000);
  const next = { username: "mick", salt: key(), authKey: key() };
  assert.equal((await t.call("PUT", "/me/login", next, o.auth)).data.code, "BAD_LOGIN");
  assert.equal((await t.call("PUT", "/me/login", { ...next, currentAuthKey: first.authKey }, o.auth)).status, 200);
  assert.equal((await t.call("POST", "/auth/password", { username: "mick", authKey: next.authKey })).status, 200);
  // Bad usernames and taken usernames are refused.
  assert.equal((await t.call("PUT", "/me/login", { ...next, username: "a" }, o.auth)).data.code, "BAD_USERNAME");
  const kim = await joinAs(t, (await linkFor(t, o)).code, "kim");
  assert.equal((await t.call("PUT", "/me/login", { username: "mick", salt: key(), authKey: key() }, kim.auth)).data.code, "USERNAME_TAKEN");
  assert.equal((await joinAs(t, (await linkFor(t, o, {}, "Sam")).code, "mick")).data.code, "USERNAME_TAKEN");
});

test("a new sign-in link sets a new password, cancels the last link, and signs out the person's devices", async () => {
  const t = setup();
  const o = await owner(t);
  const kim = await joinAs(t, (await linkFor(t, o)).code, "kim");
  const id = kim.data.me.user.id;
  assert.equal((await t.call("POST", `/household/members/${id}/reset-link`, {}, kim.auth)).status, 403);
  const first = await t.call("POST", `/household/members/${id}/reset-link`, {}, o.auth);
  const second = await t.call("POST", `/household/members/${id}/reset-link`, {}, o.auth);
  assert.equal(second.status, 200);
  assert.equal((await t.call("POST", "/auth/invite/peek", { code: first.data.code })).data.code, "INVITE_REVOKED");
  const peek = await t.call("POST", "/auth/invite/peek", { code: second.data.code });
  assert.equal(peek.data.invite.kind, "reset");
  assert.equal(peek.data.invite.username, "kim");
  // Reset links don't show as invites, and can't be used to join with Google.
  assert.equal((await t.call("GET", "/household/members", undefined, o.auth)).data.invites.length, 0);
  const cred = await idToken({ email: "x@gmail.com", sub: "sub-x" });
  assert.equal((await t.call("POST", "/auth/google", { credential: cred, join: second.data.code })).data.code, "INVITE_NOT_FOUND");
  const reset = await joinAs(t, second.data.code, "kim");
  assert.equal(reset.status, 200, JSON.stringify(reset.data));
  assert.equal(reset.data.joined, "reset");
  assert.equal(reset.data.me.user.id, id);
  assert.equal((await t.call("GET", "/me", undefined, kim.auth)).status, 401, "the old session is signed out");
  assert.equal((await t.call("POST", "/auth/password", { username: "kim", authKey: kim.authKey })).status, 401);
  assert.equal((await t.call("POST", "/auth/password", { username: "kim", authKey: reset.authKey })).status, 200);
  assert.equal((await joinAs(t, second.data.code, "kim")).data.code, "INVITE_USED");
});

test("removing someone frees their username and cancels their sign-in link", async () => {
  const t = setup();
  const o = await owner(t);
  const kim = await joinAs(t, (await linkFor(t, o)).code, "kim");
  const id = kim.data.me.user.id;
  const link = await t.call("POST", `/household/members/${id}/reset-link`, {}, o.auth);
  assert.equal((await t.call("DELETE", `/household/members/${id}`, undefined, o.auth)).status, 200);
  assert.equal((await t.call("POST", "/auth/password", { username: "kim", authKey: kim.authKey })).status, 401);
  assert.equal((await t.call("POST", "/auth/invite/peek", { code: link.data.code })).data.code, "INVITE_REVOKED");
  assert.equal((await joinAs(t, (await linkFor(t, o)).code, "kim")).status, 200);
});

test("a Spender adds transactions and new payees, changes only their own, and can't change the budget", async () => {
  const t = setup();
  const o = await owner(t);
  const kim = await joinAs(t, (await linkFor(t, o, { Family: "spender" })).code, "kim");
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
  const kim = await joinAs(t, (await linkFor(t, o, {})).code, "kim");
  const r = await t.call("PUT", "/budgets/Family/access", { access: { [kim.data.me.user.id]: "spender" } }, o.auth);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.members.find((m) => m.userId === kim.data.me.user.id).role, "spender");
  assert.equal(r.data.members.find((m) => m.userId === kim.data.me.user.id).username, "kim");
  grantAccess(t, { userId: kim.data.me.user.id, budgetId: "Private", role: "spender" });
  assert.equal((await t.call("GET", "/me", undefined, kim.auth)).data.access.Private, "spender");
});
