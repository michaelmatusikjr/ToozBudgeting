// Invite links. Whoever holds the link can join once with their Google account, so the server keeps only a hash
// of its secret, and the app puts it after # so it never reaches a web server's logs.
import { randomToken, safeEqual, sha256Hex } from "../crypto.js";
import { HttpError, now, readJson } from "../http.js";
import { budgetRole } from "../roles.js";
import { checkHouseholdRole, householdRoleFromInvite, inviteView, parseBudgetRoles, writeHouseholdLog } from "./household.js";
import { requireAction } from "./signin.js";

export const LINK_INVITE_DAYS = 7;

export function parseJoinCode(v) {
  const m = /^(i_[\w-]{8,40})\.([\w-]{20,64})$/.exec(String(v || "").trim());
  return m ? { id: m[1], secret: m[2] } : null;
}

const BAD = {
  INVITE_NOT_FOUND: [404, "That link isn’t valid. Ask the household owner for a new one."],
  INVITE_USED: [410, "That link was already used. If it was yours, just sign in."],
  INVITE_REVOKED: [410, "That link was canceled. Ask the household owner for a new one."],
  INVITE_EXPIRED: [410, "That link expired. Ask the household owner for a new one."],
};
const bad = (code) => new HttpError(BAD[code][0], BAD[code][1], { code });

export async function linkInvite(env, code, kinds = ["link"]) {
  const parsed = typeof code === "string" ? parseJoinCode(code) : code;
  if (!parsed) throw bad("INVITE_NOT_FOUND");
  const row = await env.DB.prepare(`SELECT i.*, h.name AS household_name, COALESCE(m.display_name, u.name, u.email) AS inviter_name
    FROM invites i JOIN households h ON h.id = i.household_id
    LEFT JOIN users u ON u.id = i.invited_by
    LEFT JOIN memberships m ON m.user_id = i.invited_by AND m.household_id = i.household_id
    WHERE i.id = ?`).bind(parsed.id).first();
  if (!row || !kinds.includes(row.kind) || !row.token_hash || !(await safeEqual(await sha256Hex(parsed.secret), row.token_hash))) throw bad("INVITE_NOT_FOUND");
  if (row.accepted_at) throw bad("INVITE_USED");
  if (row.revoked_at) throw bad("INVITE_REVOKED");
  if (row.expires_at < now()) throw bad("INVITE_EXPIRED");
  return row;
}

// False when someone else used it a moment ago.
async function claim(env, row, userId) {
  const r = await env.DB.prepare("UPDATE invites SET accepted_at = ?, accepted_by = ? WHERE id = ? AND accepted_at IS NULL AND revoked_at IS NULL")
    .bind(now(), userId, row.id).run();
  return (r?.meta?.changes ?? 1) > 0;
}

function joinStatements(env, row, userId, displayName) {
  const at = now();
  const stmts = [
    env.DB.prepare("INSERT INTO memberships (household_id, user_id, role, scopes, display_name, access_rev, created_at, invited_by) VALUES (?, ?, ?, NULL, ?, 1, ?, ?)")
      .bind(row.household_id, userId, householdRoleFromInvite(row.role), displayName, at, row.invited_by),
  ];
  for (const [budgetId, role] of Object.entries(parseBudgetRoles(row.budget_roles, { loose: true }))) {
    stmts.push(env.DB.prepare("INSERT OR REPLACE INTO budget_access (household_id, budget_id, user_id, role, granted_by, granted_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(row.household_id, budgetId, userId, role, row.invited_by, at));
  }
  return stmts;
}

export async function joinLinkAsUser(env, row, user) {
  if (!(await claim(env, row, user.id))) throw bad("INVITE_USED");
  await env.DB.batch(joinStatements(env, row, user.id, row.name || user.name));
  return {
    membership: await env.DB.prepare("SELECT * FROM memberships WHERE household_id = ? AND user_id = ?").bind(row.household_id, user.id).first(),
    joined: "link",
  };
}

export async function createLinkInvite(env, session, body) {
  requireAction(session, "household.manage", "Only an owner can invite people");
  const name = String(body.name || "").trim().slice(0, 60);
  if (!name) throw new HttpError(400, "Enter their name");
  const role = checkHouseholdRole(body.householdRole || body.role || "member");
  const budgetRoles = parseBudgetRoles(body.budgetRoles || body.budget_roles);
  for (const budgetId of Object.keys(budgetRoles)) {
    if (budgetRole(session, budgetId) !== "owner") throw new HttpError(403, "You can only grant access to budgets you own", { code: "FORBIDDEN" });
  }
  const id = "i_" + randomToken(10);
  const secret = randomToken(24);
  const at = now();
  await env.DB.prepare(`INSERT INTO invites (id, household_id, email, role, scopes, budget_roles, invited_by, created_at, expires_at, kind, name, token_hash)
    VALUES (?, ?, '', ?, NULL, ?, ?, ?, ?, 'link', ?, ?)`)
    .bind(id, session.householdId, role, Object.keys(budgetRoles).length ? JSON.stringify(budgetRoles) : null, session.user.id, at, at + LINK_INVITE_DAYS * 86400000, name, await sha256Hex(secret)).run();
  await writeHouseholdLog(env, session, { action: "invite.create", targetUser: name, after: { role, budgetRoles, link: true } });
  return { invite: inviteView(await env.DB.prepare("SELECT * FROM invites WHERE id = ?").bind(id).first()), code: `${id}.${secret}` };
}

export async function peekInvite(env, req) {
  const body = await readJson(req);
  const row = await linkInvite(env, body.code);
  return {
    invite: {
      kind: row.kind, household: row.household_name || "a household", invitedBy: row.inviter_name || "A household owner",
      name: row.name || null, role: householdRoleFromInvite(row.role), expiresAt: row.expires_at,
    },
  };
}
