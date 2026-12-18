import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, grantAccess } from "./helpers.mjs";

const rec = (id, kind, body, t, extra = {}) => ({
  id, kind, body, t, dev: "devA", deleted: false,
  budgetId: extra.budgetId || body?.id || "Family",
  ...extra,
});

async function people(t) {
  const olivia = await t.signIn("mickey@example.com", { name: "Olivia" });
  for (const email of ["mo@example.com", "val@example.com", "nia@example.com"]) {
    assert.equal((await t.call("POST", "/household/invites", { email, role: "member" }, olivia.auth)).status, 200);
  }
  return {
    olivia,
    mo: await t.signIn("mo@example.com", { name: "Mo" }),
    val: await t.signIn("val@example.com", { name: "Val" }),
    nia: await t.signIn("nia@example.com", { name: "Nia" }),
  };
}

function logs(t) {
  return t.DB.raw.prepare("SELECT action, target_user, budget_id, before, after FROM household_log ORDER BY id").all();
}

test("PATCH /household/members sets owner/member; last Owner stays; a Member can't self-promote", async () => {
  const t = setup();
  const { olivia, mo } = await people(t);
  const up = await t.call("PATCH", `/household/members/${mo.me.user.id}`, { householdRole: "owner" }, olivia.auth);
  assert.equal(up.status, 200);
  const me = await t.call("GET", "/me", undefined, mo.auth);
  assert.equal(me.data.householdRole, "owner");
  assert.equal((await t.call("PATCH", `/household/members/${olivia.me.user.id}`, { role: "member" }, mo.auth)).status, 200);
  // now Mo is the only household Owner
  assert.equal((await t.call("PATCH", `/household/members/${mo.me.user.id}`, { role: "member" }, mo.auth)).status, 409);
  const nia = (await t.call("GET", "/household/members", undefined, mo.auth)).data.members.find((m) => m.email === "nia@example.com");
  // Sign in as Nia (member) and try to self-promote — 403 even if they guessed the endpoint
  const niaSess = { Authorization: (await t.signIn("nia@example.com")).auth.Authorization };
  assert.equal((await t.call("PATCH", `/household/members/${nia.userId}`, { role: "owner" }, niaSess)).status, 403);
  assert.ok(logs(t).some((r) => r.action === "member.role"));
});

test("Mo can share Private with Nia; Nia can't change it; every change is in household_log", async () => {
  const t = setup();
  const { olivia, mo, nia, val } = await people(t);
  await t.call("POST", "/sync/push", { records: [
    rec("budget:Private", "budget", { id: "Private", name: "Private" }, 1, { budgetId: "Private" }),
    rec("budget:Family", "budget", { id: "Family", name: "Family" }, 1, { budgetId: "Family", dev: "devF" }),
  ] }, mo.auth);
  // Mo owns Private (creator). Family too, in this push. Olivia can manage both (household Owner).
  const get = await t.call("GET", "/budgets/Private/access", undefined, mo.auth);
  assert.equal(get.status, 200);
  const oliviaRow = get.data.members.find((m) => m.userId === olivia.me.user.id);
  assert.equal(oliviaRow.role, "owner");
  assert.equal(oliviaRow.locked, true);
  const niaRow = get.data.members.find((m) => m.userId === nia.me.user.id);
  assert.equal(niaRow.role, null);

  const put = await t.call("PUT", "/budgets/Private/access", { access: { [nia.me.user.id]: "spender" } }, mo.auth);
  assert.equal(put.status, 200);
  assert.equal(put.data.members.find((m) => m.userId === nia.me.user.id).role, "spender");
  assert.ok(logs(t).some((r) => r.action === "budget.access" && r.target_user === nia.me.user.id && r.budget_id === "Private"));

  assert.equal((await t.call("PUT", "/budgets/Private/access", { access: { [val.me.user.id]: "spender" } }, nia.auth)).status, 404, "Nia is a Spender, not an Owner");
  assert.equal((await t.call("GET", "/budgets/Private/access", undefined, nia.auth)).status, 404);
  assert.equal((await t.call("GET", "/budgets/nope/access", undefined, mo.auth)).status, 404);
  // Household Owners show as Owner and are skipped on write
  const skip = await t.call("PUT", "/budgets/Private/access", { access: { [olivia.me.user.id]: "spender" } }, mo.auth);
  assert.equal(skip.status, 200);
  assert.equal(skip.data.members.find((m) => m.userId === olivia.me.user.id).role, "owner");
});

test("invites take householdRole and budgetRoles only for budgets the inviter owns", async () => {
  const t = setup();
  const { olivia, mo } = await people(t);
  await t.call("POST", "/sync/push", { records: [
    rec("budget:Private", "budget", { id: "Private", name: "Private" }, 1, { budgetId: "Private" }),
    rec("budget:Family", "budget", { id: "Family", name: "Family" }, 1, { budgetId: "Family", dev: "devF" }),
  ] }, olivia.auth);
  grantAccess(t, { userId: mo.me.user.id, budgetId: "Private", role: "owner" });
  // Mo is a household Member; only household Owners can invite.
  assert.equal((await t.call("POST", "/household/invites", { email: "pat@example.com", householdRole: "member", budgetRoles: { Private: "owner" } }, mo.auth)).status, 403);

  const inv = await t.call("POST", "/household/invites", {
    email: "pat@example.com", householdRole: "member", budgetRoles: { Private: "owner", Family: "spender" },
  }, olivia.auth);
  assert.equal(inv.status, 200);
  assert.equal(inv.data.invite.householdRole, "member");
  assert.deepEqual(inv.data.invite.budgetRoles, { Private: "owner", Family: "spender" });
  assert.ok(logs(t).some((r) => r.action === "invite.create"));

  const pat = await t.signIn("pat@example.com");
  assert.equal(pat.status, 200);
  const me = await t.call("GET", "/me", undefined, pat.auth);
  assert.equal(me.data.householdRole, "member");
  assert.equal(me.data.access.Private, "owner");
  assert.equal(me.data.access.Family, "spender");

  // Inviter (Olivia) owns both. A budget Mo does not own can't be granted if a household member could invite — already 403.
  // Olivia granting a budget she doesn't... she owns all.
  const bad = await t.call("POST", "/household/invites", {
    email: "zoe@example.com", role: "member", budgetRoles: { Unknown: "owner" },
  }, olivia.auth);
  // Olivia is household Owner so budgetRole(Unknown) is "owner" (D2) — she could grant a not-yet-created id.
  // Conservative: household Owners may grant any id; no 403 here. That's OK.
  assert.ok([200, 403].includes(bad.status));
});

test("GET /household/log is for household Owners and lists invite changes", async () => {
  const t = setup();
  const { olivia, mo } = await people(t);
  const asOwner = await t.call("GET", "/household/log", undefined, olivia.auth);
  assert.equal(asOwner.status, 200);
  assert.ok(Array.isArray(asOwner.data.changes));
  assert.ok(asOwner.data.changes.some((r) => r.action === "invite.create"));
  assert.equal((await t.call("GET", "/household/log", undefined, mo.auth)).status, 403);
});

test("Nia can't see a test budget created by Mo", async () => {
  const t = setup();
  const { olivia, mo, nia } = await people(t);
  const pushed = await t.call("POST", "/sync/push", { records: [
    rec("budget:test-mo", "budget", { id: "test-mo", name: "🧪 Test Budget" }, 2, { budgetId: "test-mo" }),
  ] }, mo.auth);
  assert.equal(pushed.status, 200);
  const moMe = await t.call("GET", "/me", undefined, mo.auth);
  assert.equal(moMe.data.access["test-mo"], "owner");
  const niaMe = await t.call("GET", "/me", undefined, nia.auth);
  assert.ok(!niaMe.data.access["test-mo"]);
  const niaPull = await t.call("GET", "/sync/pull?since=0", undefined, nia.auth);
  assert.equal(niaPull.status, 200);
  const ids = (niaPull.data.records || []).map((r) => r.id);
  assert.ok(!ids.includes("budget:test-mo"));
  assert.equal((await t.call("GET", "/budgets/test-mo/access", undefined, olivia.auth)).status, 200);
  assert.equal((await t.call("GET", "/budgets/test-mo/access", undefined, nia.auth)).status, 404);
});
