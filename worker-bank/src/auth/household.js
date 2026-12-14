// Household accounts: me, members, invites, the household log and per-budget access.
import { randomToken } from "../crypto.js";
import { HttpError, now, readJson } from "../http.js";
import { BUDGET_ROLES, can, budgetRole, householdRole } from "../roles.js";
import { INVITE_DAYS, lc } from "./google.js";
import { requireAction } from "./signin.js";
import { createLinkInvite } from "./links.js";

/* ---------- me, members, invites ---------- */

function memberView(row, budgetRoles = {}) {
  const household = householdRoleFromInvite(row.role);
  return {
    userId: row.user_id, email: row.email, name: row.display_name || row.name, googleName: row.name, picture: row.picture,
    role: household, householdRole: household, joinedAt: row.created_at, budgetRoles,
  };
}

export function inviteView(row) {
  return {
    id: row.id, kind: row.kind || "email", name: row.name || null, email: row.email || null, role: householdRoleFromInvite(row.role), householdRole: householdRoleFromInvite(row.role),
    budgetRoles: parseBudgetRoles(row.budget_roles, { loose: true }),
    createdAt: row.created_at, expiresAt: row.expires_at, invitedBy: row.invited_by || null,
  };
}

export async function meView(env, session) {
  const hh = await env.DB.prepare("SELECT id, name, seq FROM households WHERE id = ?").bind(session.householdId).first();
  let count = 0;
  if (householdRole(session) === "owner") {
    // Whether the household has anything yet (the app only checks for zero). EXISTS stops at the first row:
    // a COUNT read every record on each call.
    count = (await env.DB.prepare("SELECT EXISTS (SELECT 1 FROM records WHERE household_id = ? AND deleted = 0) AS n").bind(session.householdId).first())?.n || 0;
  } else {
    const ids = Object.keys(session.access || {});
    if (ids.length) {
      const payload = JSON.stringify(ids);
      count = (await env.DB.prepare(`SELECT EXISTS (SELECT 1 FROM records WHERE household_id = ? AND deleted = 0 AND (
        budget_id IN (SELECT value FROM json_each(?))
        OR (kind = 'budget' AND (id IN (SELECT value FROM json_each(?)) OR id IN (SELECT 'budget:' || value FROM json_each(?))))
      )) AS n`).bind(session.householdId, payload, payload, payload).first())?.n || 0;
    }
  }
  // Household Owners are Owner of every budget (D2), including ones other people created.
  let access = session.access || {};
  if (householdRole(session) === "owner") {
    const rows = (await env.DB.prepare("SELECT id, budget_id, body FROM records WHERE household_id = ? AND kind = 'budget' AND deleted = 0")
      .bind(session.householdId).all()).results || [];
    access = { ...access };
    for (const r of rows) {
      let bid = r.budget_id;
      if (!bid) { try { bid = JSON.parse(r.body || "null")?.id; } catch { bid = null; } }
      if (!bid && String(r.id).startsWith("budget:")) bid = String(r.id).slice(7);
      if (bid) access[bid] = "owner";
    }
  }
  return {
    user: { ...session.user, displayName: session.member.displayName },
    household: { id: hh?.id, name: hh?.name, seq: hh?.seq || 0, records: count },
    role: session.member.role,
    householdRole: session.member.householdRole,
    access,
    accessRev: session.member.accessRev,
    sessionId: session.sessionId,
  };
}

export async function updateMe(env, req, session) {
  const body = await readJson(req);
  const name = String(body.displayName || "").trim().slice(0, 60);
  if (!name) throw new HttpError(400, "Enter a name");
  await env.DB.prepare("UPDATE memberships SET display_name = ? WHERE household_id = ? AND user_id = ?").bind(name, session.householdId, session.user.id).run();
  session.member.displayName = name;
  return meView(env, session);
}

export async function listMembers(env, session) {
  requireAction(session, "household.read");
  const members = (await env.DB.prepare(`SELECT m.*, u.email, u.name, u.picture FROM memberships m JOIN users u ON u.id = m.user_id
    WHERE m.household_id = ? ORDER BY m.created_at`).bind(session.householdId).all()).results || [];
  // Budget roles only for owners: a member mustn't learn which budgets exist beyond their own.
  const manage = can(session.member, "household.manage");
  const access = manage ? (await env.DB.prepare("SELECT user_id, budget_id, role FROM budget_access WHERE household_id = ?").bind(session.householdId).all()).results || [] : [];
  const rolesOf = (userId) => Object.fromEntries(access.filter((a) => a.user_id === userId).map((a) => [a.budget_id, a.role]));
  const out = { members: members.map((m) => memberView(m, manage ? rolesOf(m.user_id) : undefined)), invites: [] };
  if (manage) {
    const inv = (await env.DB.prepare("SELECT * FROM invites WHERE household_id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ? AND (kind IS NULL OR kind = 'link') ORDER BY created_at")
      .bind(session.householdId, now()).all()).results || [];
    out.invites = inv.map(inviteView);
  }
  return out;
}

export async function listHouseholdLog(env, session) {
  requireAction(session, "household.manage", "Only an owner can view household changes");
  const rows = (await env.DB.prepare(
    "SELECT id, at, user_id, action, target_user, budget_id, before, after FROM household_log WHERE household_id = ? ORDER BY id DESC LIMIT 100"
  ).bind(session.householdId).all()).results || [];
  const parse = (raw) => {
    if (raw == null || raw === "") return null;
    if (typeof raw === "object") return raw;
    try { return JSON.parse(raw); } catch { return raw; }
  };
  return {
    changes: rows.map((r) => ({
      id: r.id,
      at: r.at,
      userId: r.user_id,
      action: r.action,
      targetUser: r.target_user,
      budgetId: r.budget_id,
      before: parse(r.before),
      after: parse(r.after),
    })),
  };
}

/** Household roles are owner or member. A leftover "viewer" invite is stored as member. */
export function householdRoleFromInvite(role) {
  if (role === "owner") return "owner";
  return "member";
}

export function checkHouseholdRole(role) {
  const r = String(role || "member");
  if (r === "admin") throw new HttpError(400, "Household role must be owner or member");
  if (r === "viewer") return "member";
  if (r !== "owner" && r !== "member") throw new HttpError(400, "Household role must be owner or member");
  return r;
}

export function parseBudgetRoles(raw, { loose = false } = {}) {
  if (!raw) return {};
  let s = raw;
  if (typeof raw === "string") { try { s = JSON.parse(raw); } catch { if (loose) return {}; throw new HttpError(400, "budgetRoles must be an object"); } }
  if (!s || typeof s !== "object" || Array.isArray(s)) {
    if (loose) return {};
    throw new HttpError(400, "budgetRoles must be an object");
  }
  const out = {};
  for (const [id, role] of Object.entries(s)) {
    if (role == null || role === "" || role === "none") continue;
    const r = String(role) === "view only" ? "viewer" : String(role);
    if (!BUDGET_ROLES.includes(r)) throw new HttpError(400, "Budget role must be owner, member, spender, or view only");
    out[String(id)] = r;
  }
  return out;
}

export async function writeHouseholdLog(env, session, { action, targetUser = null, budgetId = null, before = null, after = null }) {
  await env.DB.prepare(
    "INSERT INTO household_log (household_id, at, user_id, action, target_user, budget_id, before, after) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(session.householdId, now(), session.user.id, action, targetUser, budgetId,
    before == null ? null : JSON.stringify(before),
    after == null ? null : JSON.stringify(after)).run();
}

export async function createInvite(env, req, session) {
  requireAction(session, "household.manage", "Only an owner can invite people");
  const body = await readJson(req);
  if (body.link) return createLinkInvite(env, session, body);
  const email = lc(body.email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, "Enter a valid email");
  const role = checkHouseholdRole(body.householdRole || body.role || "member");
  const budgetRoles = parseBudgetRoles(body.budgetRoles || body.budget_roles);
  for (const budgetId of Object.keys(budgetRoles)) {
    if (budgetRole(session, budgetId) !== "owner") {
      throw new HttpError(403, "You can only grant access to budgets you own", { code: "FORBIDDEN" });
    }
  }
  const already = await env.DB.prepare("SELECT 1 AS x FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.household_id = ? AND u.email = ?").bind(session.householdId, email).first();
  if (already) throw new HttpError(409, "That person is already in the household. Change their role instead.");
  const id = "i_" + randomToken(10);
  const at = now();
  await env.DB.batch([
    env.DB.prepare("UPDATE invites SET revoked_at = ? WHERE household_id = ? AND email = ? AND accepted_at IS NULL AND revoked_at IS NULL").bind(at, session.householdId, email),
    env.DB.prepare("INSERT INTO invites (id, household_id, email, role, scopes, budget_roles, invited_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, session.householdId, email, role, null, Object.keys(budgetRoles).length ? JSON.stringify(budgetRoles) : null, session.user.id, at, at + INVITE_DAYS * 86400000),
  ]);
  await writeHouseholdLog(env, session, { action: "invite.create", targetUser: email, after: { role, budgetRoles } });
  return { invite: inviteView(await env.DB.prepare("SELECT * FROM invites WHERE id = ?").bind(id).first()) };
}

export async function revokeInvite(env, session, id) {
  requireAction(session, "household.manage", "Only an owner can change invites");
  await env.DB.prepare("UPDATE invites SET revoked_at = ? WHERE id = ? AND household_id = ? AND accepted_at IS NULL").bind(now(), id, session.householdId).run();
  return { ok: true };
}

async function ownerCount(env, householdId) {
  return (await env.DB.prepare("SELECT COUNT(*) AS n FROM memberships WHERE household_id = ? AND role = 'owner'").bind(householdId).first())?.n || 0;
}

export async function updateMember(env, req, session, userId) {
  requireAction(session, "household.manage", "Only an owner can change roles");
  const body = await readJson(req);
  const row = await env.DB.prepare("SELECT * FROM memberships WHERE household_id = ? AND user_id = ?").bind(session.householdId, userId).first();
  if (!row) throw new HttpError(404, "That person isn’t in the household");
  const requested = body.householdRole !== undefined ? body.householdRole : body.role;
  const role = requested === undefined ? (row.role === "owner" ? "owner" : "member") : checkHouseholdRole(requested);
  if (row.role === "owner" && role !== "owner" && (await ownerCount(env, session.householdId)) <= 1) throw new HttpError(409, "The household needs at least one owner");
  const name = body.displayName === undefined ? row.display_name : String(body.displayName || "").trim().slice(0, 60) || row.display_name;
  await env.DB.prepare("UPDATE memberships SET role = ?, display_name = ?, access_rev = access_rev + 1 WHERE household_id = ? AND user_id = ?")
    .bind(role, name, session.householdId, userId).run();
  if (role !== row.role) await writeHouseholdLog(env, session, { action: "member.role", targetUser: userId, before: { role: row.role }, after: { role } });
  return listMembers(env, session);
}

export async function removeMember(env, session, userId) {
  const self = userId === session.user.id;
  if (!self) requireAction(session, "household.manage", "Only an owner can remove people");
  const row = await env.DB.prepare("SELECT * FROM memberships WHERE household_id = ? AND user_id = ?").bind(session.householdId, userId).first();
  if (!row) throw new HttpError(404, "That person isn’t in the household");
  if (row.role === "owner" && (await ownerCount(env, session.householdId)) <= 1) throw new HttpError(409, "The household needs at least one owner");
  await env.DB.batch([
    env.DB.prepare("DELETE FROM memberships WHERE household_id = ? AND user_id = ?").bind(session.householdId, userId),
    env.DB.prepare("DELETE FROM sessions WHERE household_id = ? AND user_id = ?").bind(session.householdId, userId),
    env.DB.prepare("DELETE FROM budget_access WHERE household_id = ? AND user_id = ?").bind(session.householdId, userId),
    env.DB.prepare("DELETE FROM push_subs WHERE household_id = ? AND user_id = ?").bind(session.householdId, userId),
    // Leftover password logins and sign-in links from before 2.5.0 go with the person.
    env.DB.prepare("DELETE FROM logins WHERE user_id = ?").bind(userId),
    env.DB.prepare("UPDATE invites SET revoked_at = ? WHERE household_id = ? AND kind = 'reset' AND target_user = ? AND accepted_at IS NULL").bind(now(), session.householdId, userId),
  ]);
  await writeHouseholdLog(env, session, { action: "member.remove", targetUser: userId, before: { role: row.role } });
  return self ? { ok: true } : listMembers(env, session);
}

export async function renameHousehold(env, req, session) {
  requireAction(session, "household.manage", "Only an owner can rename the household");
  const body = await readJson(req);
  const name = String(body.name || "").trim().slice(0, 60);
  if (!name) throw new HttpError(400, "Enter a name");
  await env.DB.prepare("UPDATE households SET name = ? WHERE id = ?").bind(name, session.householdId).run();
  return meView(env, session);
}

/* ---------- per-budget access (WU-43) ---------- */

async function liveBudget(env, householdId, id) {
  const key = String(id || "");
  if (!key) return null;
  const row = await env.DB.prepare(
    "SELECT id, budget_id, body FROM records WHERE household_id = ? AND kind = 'budget' AND deleted = 0 AND (id = ? OR budget_id = ? OR id = ?)"
  ).bind(householdId, key, key, "budget:" + key).first();
  if (!row) return null;
  let name = key;
  try { name = JSON.parse(row.body || "null")?.name || row.budget_id || key; } catch { /* keep */ }
  return { id: row.budget_id || (String(row.id).startsWith("budget:") ? row.id.slice(7) : row.id), name };
}

function unknownBudget() {
  return new HttpError(404, "Not found", { code: "NOT_FOUND" });
}

function mayManageBudgetAccess(session, budgetId) {
  return budgetRole(session, budgetId) === "owner";
}

export async function listBudgetAccess(env, session, budgetId) {
  const budget = await liveBudget(env, session.householdId, budgetId);
  if (!budget) throw unknownBudget();
  if (!mayManageBudgetAccess(session, budget.id)) throw unknownBudget();
  const members = (await env.DB.prepare(`SELECT m.user_id, m.role AS household_role, m.display_name, u.email, u.name
    FROM memberships m JOIN users u ON u.id = m.user_id
    WHERE m.household_id = ? ORDER BY m.created_at`)
    .bind(session.householdId).all()).results || [];
  const rows = (await env.DB.prepare("SELECT user_id, role FROM budget_access WHERE household_id = ? AND budget_id = ?")
    .bind(session.householdId, budget.id).all()).results || [];
  const map = Object.fromEntries(rows.map((r) => [r.user_id, r.role]));
  return {
    budget: { id: budget.id, name: budget.name },
    members: members.map((m) => {
      const household = m.household_role === "owner" ? "owner" : "member";
      const locked = household === "owner";
      const role = locked ? "owner" : (map[m.user_id] || null);
      return {
        userId: m.user_id,
        email: m.email,
        name: m.display_name || m.name,
        householdRole: household,
        role,
        locked,
      };
    }),
  };
}

export async function setBudgetAccess(env, req, session, budgetId) {
  const budget = await liveBudget(env, session.householdId, budgetId);
  if (!budget) throw unknownBudget();
  if (!mayManageBudgetAccess(session, budget.id)) throw unknownBudget();
  const body = await readJson(req);
  const incoming = body.access && typeof body.access === "object" ? body.access
    : Object.fromEntries((Array.isArray(body.members) ? body.members : []).map((m) => [m.userId, m.role]));
  const current = await listBudgetAccess(env, session, budget.id);
  const byId = Object.fromEntries(current.members.map((m) => [m.userId, m]));
  const at = now();
  const stmts = [];
  const changed = [];
  for (const [userId, raw] of Object.entries(incoming)) {
    const person = byId[userId];
    if (!person) throw new HttpError(404, "That person isn’t in the household");
    if (person.locked) continue;
    const next = (raw == null || raw === "" || raw === "none") ? null
      : (String(raw) === "view only" ? "viewer" : String(raw));
    if (next != null && !BUDGET_ROLES.includes(next)) throw new HttpError(400, "Budget role must be owner, member, spender, view only, or no access");
    if ((person.role || null) === next) continue;
    changed.push({ userId, before: person.role, after: next });
    if (next == null) {
      stmts.push(env.DB.prepare("DELETE FROM budget_access WHERE household_id = ? AND budget_id = ? AND user_id = ?")
        .bind(session.householdId, budget.id, userId));
    } else {
      stmts.push(env.DB.prepare("INSERT OR REPLACE INTO budget_access (household_id, budget_id, user_id, role, granted_by, granted_at) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(session.householdId, budget.id, userId, next, session.user.id, at));
    }
    stmts.push(env.DB.prepare("UPDATE memberships SET access_rev = access_rev + 1 WHERE household_id = ? AND user_id = ?")
      .bind(session.householdId, userId));
  }
  // Every budget keeps at least one Owner (household Owners count).
  const nextMap = Object.fromEntries(current.members.map((m) => [m.userId, m.role]));
  for (const c of changed) nextMap[c.userId] = c.after;
  const hasOwner = current.members.some((m) => m.householdRole === "owner" || nextMap[m.userId] === "owner");
  if (!hasOwner) throw new HttpError(409, "This budget needs at least one owner");
  if (stmts.length) await env.DB.batch(stmts);
  for (const c of changed) {
    await writeHouseholdLog(env, session, { action: "budget.access", targetUser: c.userId, budgetId: budget.id, before: { role: c.before }, after: { role: c.after } });
  }
  return listBudgetAccess(env, session, budget.id);
}
