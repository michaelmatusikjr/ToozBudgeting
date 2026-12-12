// Invite links and new sign-in links.
//
// A link invite works for whoever holds it, so its secret is the key: the server keeps only a hash, and the
// app puts it after # in the link so it never reaches a web server's logs. The person opening it picks a
// username and password, or signs in with Google. A reset link ("new sign-in link") lets one existing member
// set a new username and password, and signs out their other devices.
import { randomToken, safeEqual, sha256Hex } from "../crypto.js";
import { HttpError, now, readJson } from "../http.js";
import { budgetRole } from "../roles.js";
import { checkHouseholdRole, householdRoleFromInvite, inviteView, meView, parseBudgetRoles, writeHouseholdLog } from "./household.js";
import { loginStatements, readLogin, requireFreeUsername } from "./password.js";
import { checkRate, newSession, requireAction, sessionFromToken } from "./signin.js";
import { maskEmail } from "./google.js";

export const LINK_INVITE_DAYS = 7;
export const RESET_LINK_HOURS = 24;

/** "i_<id>.<secret>" from the app's #join= link. Null when it isn't one. */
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

/** The open invite behind a join code, checked against its secret. kinds: which kinds this caller accepts. */
export async function linkInvite(env, code, kinds = ["link", "reset"]) {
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

/** Marks the invite used. False when someone else used it a moment ago. */
async function claim(env, row, userId) {
  const r = await env.DB.prepare("UPDATE invites SET accepted_at = ?, accepted_by = ? WHERE id = ? AND accepted_at IS NULL AND revoked_at IS NULL")
    .bind(now(), userId, row.id).run();
  return (r?.meta?.changes ?? 1) > 0;
}

/** Statements that add userId to the household with the invite's roles. */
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

/** A Google account joins through a link invite. Returns what resolveMembership returns. */
export async function joinLinkAsUser(env, row, user) {
  if (!(await claim(env, row, user.id))) throw bad("INVITE_USED");
  await env.DB.batch(joinStatements(env, row, user.id, row.name || user.name));
  return {
    membership: await env.DB.prepare("SELECT * FROM memberships WHERE household_id = ? AND user_id = ?").bind(row.household_id, user.id).first(),
    joined: "link",
  };
}

/** POST /household/invites { link: true, name, householdRole?, budgetRoles } -> { invite, code } */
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

/** POST /household/members/<id>/reset-link -> { code, expiresAt }. One open link per person; a new one cancels the last. */
export async function createResetLink(env, session, userId) {
  requireAction(session, "household.manage", "Only an owner can send a new sign-in link");
  const mem = await env.DB.prepare("SELECT display_name FROM memberships WHERE household_id = ? AND user_id = ?").bind(session.householdId, userId).first();
  if (!mem) throw new HttpError(404, "That person isn’t in the household");
  const id = "i_" + randomToken(10);
  const secret = randomToken(24);
  const at = now();
  const expiresAt = at + RESET_LINK_HOURS * 3600000;
  await env.DB.batch([
    env.DB.prepare("UPDATE invites SET revoked_at = ? WHERE household_id = ? AND kind = 'reset' AND target_user = ? AND accepted_at IS NULL AND revoked_at IS NULL")
      .bind(at, session.householdId, userId),
    env.DB.prepare(`INSERT INTO invites (id, household_id, email, role, invited_by, created_at, expires_at, kind, name, token_hash, target_user)
      VALUES (?, ?, '', 'member', ?, ?, ?, 'reset', ?, ?, ?)`)
      .bind(id, session.householdId, session.user.id, at, expiresAt, mem.display_name || null, await sha256Hex(secret), userId),
  ]);
  await writeHouseholdLog(env, session, { action: "member.reset_link", targetUser: userId });
  return { code: `${id}.${secret}`, expiresAt };
}

/** POST /auth/invite/peek { code } (no sign-in): what the link is for, shown before they choose how to join. */
export async function peekInvite(env, req) {
  const body = await readJson(req);
  const row = await linkInvite(env, body.code);
  let username = null;
  let email = null;
  if (row.kind === "reset") {
    const who = await env.DB.prepare("SELECT u.email, l.username FROM users u LEFT JOIN logins l ON l.user_id = u.id WHERE u.id = ?").bind(row.target_user).first();
    username = who?.username || null;
    email = who?.email ? maskEmail(who.email) : null;
  }
  return {
    invite: {
      kind: row.kind, household: row.household_name || "a household", invitedBy: row.inviter_name || "A household owner",
      name: row.name || null, role: householdRoleFromInvite(row.role), expiresAt: row.expires_at, username, emailHint: email,
    },
  };
}

/**
 * POST /auth/join { code, username, salt, authKey, deviceName, displayName? } -> { token, joined, me }
 * A link invite makes a new person with that username and password. A reset link sets a new username and
 * password for the person it was made for and signs out their other devices.
 */
export async function joinWithPassword(env, req) {
  await checkRate(env, req);
  const body = await readJson(req);
  const row = await linkInvite(env, body.code);
  const login = readLogin(body);
  if (row.kind === "reset") {
    const userId = row.target_user;
    const mem = await env.DB.prepare("SELECT 1 AS x FROM memberships WHERE household_id = ? AND user_id = ?").bind(row.household_id, userId).first();
    if (!mem) throw bad("INVITE_REVOKED");
    await requireFreeUsername(env, login.username, userId);
    if (!(await claim(env, row, userId))) throw bad("INVITE_USED");
    await env.DB.batch([
      ...(await loginStatements(env, userId, login)),
      env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId),
    ]);
    const token = await newSession(env, { id: userId }, row.household_id, body.deviceName);
    return { token, joined: "reset", me: await meView(env, await sessionFromToken(env, token)) };
  }
  await requireFreeUsername(env, login.username);
  const userId = "u_" + randomToken(12);
  const displayName = String(body.displayName || "").trim().slice(0, 60) || row.name || login.username;
  if (!(await claim(env, row, userId))) throw bad("INVITE_USED");
  const at = now();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO users (id, google_sub, email, name, picture, created_at, last_login) VALUES (?, ?, NULL, ?, NULL, ?, ?)")
      .bind(userId, "pw:" + userId, displayName, at, at),
    ...(await loginStatements(env, userId, login)),
    ...joinStatements(env, row, userId, displayName),
  ]);
  const token = await newSession(env, { id: userId }, row.household_id, body.deviceName);
  return { token, joined: "link", me: await meView(env, await sessionFromToken(env, token)) };
}
