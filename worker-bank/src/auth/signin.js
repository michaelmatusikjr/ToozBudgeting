// Household accounts: households and membership, signing in, the redirect flow and sessions.
import { randomToken, sha256Hex, safeEqual, sealToken, openToken } from "../crypto.js";
import { HttpError, now, readJson } from "../http.js";
import { can, legacyRole } from "../roles.js";
import { CODE_MS, MAX_SESSIONS_PER_USER, SESSION_DAYS, SIGNIN_FAILS_PER_HOUR, checkInviteEmail, cleanInviteId, clientIds, dbLimitError, fail, isDbLimit, noteSignInFailure, ownerEmails, verifyGoogleIdToken } from "./google.js";
import { householdRoleFromInvite, meView, parseBudgetRoles } from "./household.js";
import { joinLinkAsUser, linkInvite, parseJoinCode } from "./links.js";

/* ---------- households and membership ---------- */

async function upsertUser(env, g) {
  const existing = await env.DB.prepare("SELECT * FROM users WHERE google_sub = ?").bind(g.sub).first();
  if (existing) {
    await env.DB.prepare("UPDATE users SET email = ?, name = ?, picture = ?, last_login = ? WHERE id = ?").bind(g.email, g.name, g.picture, now(), existing.id).run();
    return { ...existing, email: g.email, name: g.name, picture: g.picture };
  }
  const id = "u_" + randomToken(12);
  await env.DB.prepare("INSERT INTO users (id, google_sub, email, name, picture, created_at, last_login) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, g.sub, g.email, g.name, g.picture, now(), now()).run();
  return { id, google_sub: g.sub, email: g.email, name: g.name, picture: g.picture };
}

/** Membership from: an existing one, a pending invite for their email, or ALLOWED_OWNER_EMAILS (owner). Else refused. */
async function resolveMembership(env, user) {
  const mem = await env.DB.prepare("SELECT * FROM memberships WHERE user_id = ? ORDER BY created_at LIMIT 1").bind(user.id).first();
  if (mem) return { membership: mem, joined: null };
  const inv = await env.DB.prepare("SELECT * FROM invites WHERE email = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 1").bind(user.email, now()).first();
  if (inv) {
    const at = now();
    const grantRole = householdRoleFromInvite(inv.role);
    const grants = parseBudgetRoles(inv.budget_roles, { loose: true });
    const stmts = [
      env.DB.prepare("INSERT INTO memberships (household_id, user_id, role, scopes, display_name, access_rev, created_at, invited_by) VALUES (?, ?, ?, ?, ?, 1, ?, ?)")
        .bind(inv.household_id, user.id, grantRole, null, user.name, at, inv.invited_by),
      env.DB.prepare("UPDATE invites SET accepted_at = ?, accepted_by = ? WHERE id = ?").bind(at, user.id, inv.id),
    ];
    for (const [budgetId, role] of Object.entries(grants)) {
      stmts.push(env.DB.prepare(
        "INSERT OR REPLACE INTO budget_access (household_id, budget_id, user_id, role, granted_by, granted_at) VALUES (?, ?, ?, ?, ?, ?)"
      ).bind(inv.household_id, budgetId, user.id, role, inv.invited_by, at));
    }
    await env.DB.batch(stmts);
    return { membership: await env.DB.prepare("SELECT * FROM memberships WHERE household_id = ? AND user_id = ?").bind(inv.household_id, user.id).first(), joined: "invite" };
  }
  if (ownerEmails(env).includes(user.email)) {
    let hh = await env.DB.prepare("SELECT id FROM households ORDER BY created_at LIMIT 1").first();
    let joined = "owner";
    if (!hh) {
      const id = "h_" + randomToken(12);
      await env.DB.prepare("INSERT INTO households (id, name, created_at, created_by, seq) VALUES (?, ?, ?, ?, 0)").bind(id, "Our household", now(), user.id).run();
      hh = { id };
      joined = "created";
    }
    await env.DB.prepare("INSERT INTO memberships (household_id, user_id, role, scopes, display_name, access_rev, created_at, invited_by) VALUES (?, ?, 'owner', NULL, ?, 1, ?, NULL)")
      .bind(hh.id, user.id, user.name, now()).run();
    return { membership: await env.DB.prepare("SELECT * FROM memberships WHERE household_id = ? AND user_id = ?").bind(hh.id, user.id).first(), joined };
  }
  throw new HttpError(403, "This Google account hasn’t been invited. Ask the household owner to invite your email in Settings.", { code: "NOT_INVITED" });
}

export async function newSession(env, user, householdId, deviceName) {
  const id = "s_" + randomToken(12);
  const secret = randomToken(32);
  const old = (await env.DB.prepare("SELECT id FROM sessions WHERE user_id = ? ORDER BY last_seen DESC LIMIT -1 OFFSET ?").bind(user.id, MAX_SESSIONS_PER_USER - 1).all()).results || [];
  const stmts = old.map((r) => env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(r.id));
  stmts.push(env.DB.prepare("INSERT INTO sessions (id, token_hash, user_id, household_id, device_name, created_at, last_seen, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, await sha256Hex(secret), user.id, householdId, String(deviceName || "Device").slice(0, 60), now(), now(), now() + SESSION_DAYS * 86400000));
  await env.DB.batch(stmts);
  return `${id}.${secret}`;
}

export async function checkRate(env, req) {
  const ip = req.headers.get("CF-Connecting-IP") || "unknown";
  const fails = (await env.DB.prepare("SELECT COUNT(*) AS n FROM attempts WHERE ip = ? AND at > ?").bind(ip, now() - 3600000).first())?.n || 0;
  if (fails >= SIGNIN_FAILS_PER_HOUR) throw new HttpError(429, "Too many sign-in tries. Wait an hour.");
  return ip;
}

async function signInWithCredential(env, req, fetchImpl, credential, deviceName, { nonce = null, via = "popup", fields = null, inviteId = null, joinCode = null } = {}) {
  const ip = await checkRate(env, req);
  let g;
  try { g = await verifyGoogleIdToken(env, fetchImpl, String(credential || ""), { nonce }); }
  catch (e) {
    if (e instanceof HttpError && e.status === 401) await env.DB.prepare("INSERT INTO attempts (ip, at) VALUES (?, ?)").bind(ip, now()).run();
    await noteSignInFailure(env, { via, code: e?.extra?.code || "ERROR", fields, ua: uaFamily(req) }, e);
    throw e;
  }
  let res; let user;
  try {
    // An invite link only says which invite to expect. Access still comes from the Google email matching it.
    if (inviteId) await checkInviteEmail(env, inviteId, g.email);
    // A link invite lets any Google account join, once. Someone already in the household just signs in.
    let link = null;
    if (joinCode) {
      const known = await env.DB.prepare("SELECT 1 AS x FROM users u JOIN memberships m ON m.user_id = u.id WHERE u.google_sub = ? LIMIT 1").bind(g.sub).first();
      if (!known) link = await linkInvite(env, joinCode, ["link"]);
    }
    user = await upsertUser(env, g);
    res = link ? await joinLinkAsUser(env, link, user) : await resolveMembership(env, user);
  }
  catch (e) { await noteSignInFailure(env, { via, code: e?.extra?.code || "ERROR", ua: uaFamily(req) }, e); throw e; }
  const token = await newSession(env, user, res.membership.household_id, deviceName);
  return { token, joined: res.joined, user };
}

function uaFamily(req) {
  const ua = req.headers.get("User-Agent") || "";
  const dev = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Other";
  const br = /CriOS|Chrome/.test(ua) ? "Chrome" : /FxiOS|Firefox/.test(ua) ? "Firefox" : /Safari/.test(ua) ? "Safari" : "WebView";
  return dev + " " + br;
}

/** POST /auth/google { credential, deviceName } -> { token, me } */
export async function signInGoogle(env, req, fetchImpl) {
  const body = await readJson(req);
  const { token, joined } = await signInWithCredential(env, req, fetchImpl, body.credential, body.deviceName, { inviteId: cleanInviteId(body.invite), joinCode: parseJoinCode(body.join) });
  const session = await sessionFromToken(env, token);
  return { token, joined, me: await meView(env, session) };
}

const STATE_MS = 10 * 60000;

function appUrl(env) {
  return String(env.APP_URL || "https://michaelmatusikjr.github.io/ToozBudgeting/");
}
function publicBase(env, req) {
  return String(env.PUBLIC_URL || new URL(req.url).origin).replace(/\/+$/, "");
}

/**
 * GET /auth/google/start: the installed iPhone app's sign-in. A plain top-level navigation to Google's OpenID Connect
 * page (response_type=id_token, response_mode=form_post), so it doesn't depend on the Sign in with Google script.
 * Google posts id_token + state back to /auth/google/redirect. The state is sealed with TOKEN_ENC_KEY and carries a
 * one-time nonce that the ID token has to repeat.
 *
 * The state is also bound to this browser with a short-lived cookie (login CSRF): someone else's valid
 * id_token + state, posted from another page, can't sign this browser in to their account.
 */
const BIND_COOKIE = "tz_signin";
function readCookie(req, name) {
  for (const part of String(req.headers.get("Cookie") || "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}
const bindCookie = (value, maxAge) => `${BIND_COOKIE}=${value}; Path=/auth/google; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None`;

export async function signInStart(env, req) {
  const id = clientIds(env)[0];
  if (!id) return Response.redirect(appUrl(env) + "#signin-error=" + encodeURIComponent("Google sign-in isn’t set up on the server yet") + "&signin-code=NOT_CONFIGURED", 303);
  const nonce = randomToken(16);
  const bind = randomToken(16);
  const invite = cleanInviteId(new URL(req.url).searchParams.get("invite"));
  const join = parseJoinCode(new URL(req.url).searchParams.get("join"));
  const state = await sealToken(env.TOKEN_ENC_KEY, "oidc-state", JSON.stringify({ nonce, bind, exp: now() + STATE_MS, ...(invite ? { invite } : {}), ...(join ? { join: `${join.id}.${join.secret}` } : {}) }));
  const q = new URLSearchParams({
    client_id: id,
    redirect_uri: publicBase(env, req) + "/auth/google/redirect",
    response_type: "id_token",
    response_mode: "form_post",
    scope: "openid email profile",
    prompt: "select_account",
    nonce, state,
  });
  return new Response(null, { status: 303, headers: {
    Location: "https://accounts.google.com/o/oauth2/v2/auth?" + q,
    "Set-Cookie": bindCookie(bind, Math.floor(STATE_MS / 1000)),
    "Cache-Control": "no-store",
  } });
}

/**
 * POST /auth/google/redirect (Google's form post): id_token + state. The nonce must match the token and the
 * binding this browser's cookie. Sends the browser back with a one-time code for the session token.
 */
export async function signInRedirect(env, req, fetchImpl) {
  const back = (frag) => new Response(null, { status: 303, headers: {
    Location: appUrl(env) + "#" + frag, "Set-Cookie": bindCookie("", 0), "Cache-Control": "no-store",
  } });
  let fields = null;
  try {
    let form;
    try { form = await req.formData(); }
    catch { throw fail(400, "BAD_FORM", "Google’s reply couldn’t be read. Try again."); }
    fields = [...new Set([...form.keys()])].slice(0, 12).join(",");
    const err = form.get("error");
    if (err) throw fail(401, "GOOGLE_" + String(err).toUpperCase().replace(/[^A-Z_]/g, "").slice(0, 30), err === "access_denied" ? "Sign-in was canceled" : "Google couldn’t finish the sign-in. Try again.");
    const credential = form.get("id_token");
    if (!credential && !form.get("state")) throw fail(401, "NO_CREDENTIAL", "Google didn’t send a sign-in. Try again.");
    const via = "oidc";
    let st = null;
    try { st = JSON.parse(await openToken(env.TOKEN_ENC_KEY, "oidc-state", String(form.get("state") || ""))); } catch { st = null; }
    if (!st || !st.nonce) throw fail(401, "BAD_STATE", "That sign-in link didn’t come from this app. Try again.");
    if (st.exp < now()) throw fail(401, "STATE_EXPIRED", "That sign-in took too long. Try again.");
    const cookie = readCookie(req, BIND_COOKIE);
    if (!st.bind || !cookie || !(await safeEqual(await sha256Hex(cookie), await sha256Hex(st.bind)))) {
      throw fail(401, "BAD_BINDING", "That sign-in started in another browser or window. Start again from the app.");
    }
    if (!credential) throw fail(401, "NO_CREDENTIAL", "Google didn’t send a sign-in. Try again.");
    const nonce = st.nonce;
    const inviteId = cleanInviteId(st.invite);
    const { token } = await signInWithCredential(env, req, fetchImpl, credential, "Installed app", { nonce, via, fields, inviteId, joinCode: parseJoinCode(st.join) });
    const code = randomToken(24);
    await env.DB.prepare("INSERT INTO login_codes (code_hash, sealed, expires_at) VALUES (?, ?, ?)")
      .bind(await sha256Hex(code), await sealToken(env.TOKEN_ENC_KEY, "login-code", token), now() + CODE_MS).run();
    return back("signin=" + code);
  } catch (caught) {
    const e = isDbLimit(caught) ? dbLimitError() : caught;
    const code = e?.extra?.code || "ERROR";
    await noteSignInFailure(env, { via: "redirect", code, fields, ua: uaFamily(req) }, e);
    const msg = e instanceof HttpError ? e.message : "Sign-in failed";
    return back("signin-error=" + encodeURIComponent(msg) + "&signin-code=" + encodeURIComponent(code));
  }
}

/** POST /auth/redeem { code } -> { token, me } */
export async function redeemCode(env, req) {
  const body = await readJson(req);
  const hash = await sha256Hex(String(body.code || ""));
  const row = await env.DB.prepare("SELECT * FROM login_codes WHERE code_hash = ?").bind(hash).first();
  await env.DB.prepare("DELETE FROM login_codes WHERE code_hash = ? OR expires_at < ?").bind(hash, now()).run();
  if (!row || row.expires_at < now()) throw new HttpError(401, "That sign-in link expired. Sign in again.", { code: "CODE_EXPIRED" });
  const token = await openToken(env.TOKEN_ENC_KEY, "login-code", row.sealed);
  const session = await sessionFromToken(env, token);
  return { token, me: await meView(env, session) };
}

/* ---------- sessions ---------- */

export async function sessionFromToken(env, token) {
  const m = /^(s_[\w-]+)\.([\w-]+)$/.exec(String(token || ""));
  if (!m) throw new HttpError(401, "Sign in first", { code: "SIGNED_OUT" });
  const row = await env.DB.prepare(`SELECT s.id AS session_id, s.token_hash, s.expires_at, s.last_seen, s.household_id, s.device_name,
      s.created_at AS session_created, u.id AS user_id, u.email, u.name, u.picture, l.username,
      m.role, m.display_name, m.access_rev
    FROM sessions s JOIN users u ON u.id = s.user_id
    LEFT JOIN logins l ON l.user_id = s.user_id
    LEFT JOIN memberships m ON m.household_id = s.household_id AND m.user_id = s.user_id
    WHERE s.id = ?`).bind(m[1]).first();
  if (!row || !(await safeEqual(row.token_hash, await sha256Hex(m[2])))) throw new HttpError(401, "You’re signed out. Sign in again.", { code: "SIGNED_OUT" });
  if (row.expires_at < now()) {
    await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(row.session_id).run();
    throw new HttpError(401, "Your sign-in expired. Sign in again.", { code: "SIGNED_OUT" });
  }
  if (!row.role) throw new HttpError(403, "You’re no longer in this household.", { code: "REMOVED" });
  const accessRows = (await env.DB.prepare(
    "SELECT budget_id, role FROM budget_access WHERE household_id = ? AND user_id = ?"
  ).bind(row.household_id, row.user_id).all()).results || [];
  const access = Object.fromEntries(accessRows.map((r) => [r.budget_id, r.role]));
  const household = row.role === "owner" ? "owner" : "member";
  const session = {
    sessionId: row.session_id,
    householdId: row.household_id,
    deviceName: row.device_name,
    user: { id: row.user_id, email: row.email, name: row.name, picture: row.picture, username: row.username || null },
    createdAt: row.session_created || 0,
    access,
    member: { householdRole: household, access, displayName: row.display_name || row.name, accessRev: row.access_rev || 1 },
    lastSeen: row.last_seen,
  };
  session.member.role = legacyRole(session);
  return session;
}

/** Bearer session from the request. Refreshes last_seen and slides the expiry about once an hour. */
export async function authSession(env, req) {
  const m = /^Bearer\s+(\S+)$/.exec(req.headers.get("Authorization") || "");
  if (!m) throw new HttpError(401, "Sign in first", { code: "SIGNED_OUT" });
  const s = await sessionFromToken(env, m[1]);
  if (!s.lastSeen || now() - s.lastSeen > 3600000) {
    await env.DB.prepare("UPDATE sessions SET last_seen = ?, expires_at = ? WHERE id = ?").bind(now(), now() + SESSION_DAYS * 86400000, s.sessionId).run();
  }
  return s;
}

export function requireAction(session, action, message) {
  if (!can(session.member, action)) throw new HttpError(403, message || "You don’t have permission to do that", { code: "FORBIDDEN" });
}

export async function signOut(env, session, all = false) {
  if (all) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(session.user.id),
      env.DB.prepare("DELETE FROM push_subs WHERE user_id = ?").bind(session.user.id),
    ]);
  }
  else await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(session.sessionId).run();
  return { ok: true };
}
