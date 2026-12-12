// Household accounts: Google ID tokens, sign-in errors and invite links.
import { safeEqual, verifyRs256, jwtHeader } from "../crypto.js";
import { HttpError, now, meta, setMeta } from "../http.js";

export const GOOGLE_CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ISS = new Set(["accounts.google.com", "https://accounts.google.com"]);
export const SESSION_DAYS = 180;
export const INVITE_DAYS = 14;
export const SIGNIN_FAILS_PER_HOUR = 20;
export const MAX_SESSIONS_PER_USER = 20;
export const CODE_MS = 2 * 60000;

export const lc = (s) => String(s || "").trim().toLowerCase();
export const clientIds = (env) => String(env.GOOGLE_CLIENT_ID || "").split(",").map((s) => s.trim()).filter(Boolean);
export const ownerEmails = (env) => String(env.ALLOWED_OWNER_EMAILS || "").split(",").map(lc).filter(Boolean);
export const signInReady = (env) => clientIds(env).length > 0;
export const ownerEmailCount = (env) => ownerEmails(env).length;

/** Google's signing keys, cached in D1 best effort: with D1 out of quota they still come from Google (Dec 6 incident). */
async function googleKeys(env, fetchImpl, force = false) {
  if (!force) {
    let cached = null;
    try { cached = await meta(env, "google_jwks"); } catch { cached = null; }
    if (cached) {
      try {
        const o = JSON.parse(cached);
        if (o.exp > now() && Array.isArray(o.keys)) return o.keys;
      } catch { /* refetch */ }
    }
  }
  let keys;
  let maxAge = 3600;
  try {
    const res = await fetchImpl(GOOGLE_CERTS_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    maxAge = Number(/max-age=(\d+)/.exec(res.headers.get("Cache-Control") || "")?.[1] || 3600);
    keys = Array.isArray(data.keys) ? data.keys : [];
  } catch {
    throw new HttpError(502, "Couldn’t reach Google to check the sign-in");
  }
  try { await setMeta(env, "google_jwks", JSON.stringify({ keys, exp: now() + Math.min(Math.max(maxAge, 300), 86400) * 1000 })); } catch { /* cache only */ }
  return keys;
}

/** D1's daily free limit is used up: say so plainly, not "Server error". */
export function isDbLimit(e) {
  return /D1_ERROR/.test(String(e?.message || e)) && /(exceeded|limit)/i.test(String(e?.message || e));
}
export const dbLimitError = () => fail(503, "SERVER_LIMIT", "The sync server reached its daily limit. It resets at midnight UTC (6 PM Central). Try again after that.");

/** A sign-in failure with a short reason code the app shows. */
export const fail = (status, code, message) => new HttpError(status, message, { code });

export async function verifyGoogleIdToken(env, fetchImpl, idToken, { nonce = null } = {}) {
  const auds = clientIds(env);
  if (!auds.length) throw fail(503, "NOT_CONFIGURED", "Google sign-in isn’t set up on the server yet");
  if (!idToken) throw fail(401, "NO_CREDENTIAL", "Google didn’t send a sign-in. Try again.");
  let header;
  try { header = jwtHeader(idToken); } catch { throw fail(401, "BAD_TOKEN", "That sign-in didn’t look right. Try again."); }
  if (header.alg !== "RS256" || !header.kid) throw fail(401, "BAD_ALG", "That sign-in didn’t look right. Try again.");
  let keys;
  try { keys = await googleKeys(env, fetchImpl); } catch (e) { throw fail(502, "JWKS_UNREACHABLE", e instanceof HttpError ? e.message : "Couldn’t reach Google to check the sign-in"); }
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) { keys = await googleKeys(env, fetchImpl, true); jwk = keys.find((k) => k.kid === header.kid); }
  if (!jwk) throw fail(401, "UNKNOWN_KEY", "Google’s sign-in key wasn’t recognized. Try again.");
  let p;
  try { p = await verifyRs256(idToken, jwk); } catch { throw fail(401, "BAD_SIGNATURE", "That sign-in couldn’t be verified"); }
  const t = Math.floor(now() / 1000);
  if (!GOOGLE_ISS.has(p.iss)) throw fail(401, "WRONG_ISSUER", "That sign-in isn’t from Google");
  const aud = Array.isArray(p.aud) ? p.aud : [p.aud];
  if (!aud.some((a) => auds.includes(a))) throw fail(401, "WRONG_AUDIENCE", "That sign-in was for a different app");
  if (!p.exp || p.exp < t - 60) throw fail(401, "EXPIRED", "That sign-in expired. Try again.");
  if (p.iat && p.iat > t + 300) throw fail(401, "CLOCK", "That sign-in’s clock is off");
  if (nonce !== null && !(await safeEqual(String(p.nonce || ""), nonce))) throw fail(401, "BAD_NONCE", "That sign-in didn’t match this request. Try again.");
  if (!p.sub) throw fail(401, "NO_SUB", "That sign-in has no account id");
  if (!p.email || !(p.email_verified === true || p.email_verified === "true")) throw fail(403, "EMAIL_UNVERIFIED", "Your Google email isn’t verified");
  return { sub: String(p.sub), email: lc(p.email), name: String(p.name || p.given_name || p.email).slice(0, 80), picture: p.picture ? String(p.picture).slice(0, 500) : null };
}

/** Last sign-in failure for /health: reason code and field names only, never tokens. */
const noted = new WeakSet();
export async function noteSignInFailure(env, info, err = null) {
  if (err && typeof err === "object") { if (noted.has(err)) return; noted.add(err); }
  try {
    console.log("signin_failure", JSON.stringify(info));
    await setMeta(env, "last_signin_error", JSON.stringify({ at: now(), ...info }));
  } catch { /* best effort */ }
}
export async function lastSignInError(env) {
  try { return JSON.parse((await meta(env, "last_signin_error")) || "null"); } catch { return null; }
}

export const cleanInviteId = (v) => (/^i_[\w-]{8,40}$/.test(String(v || "")) ? String(v) : null);

/** "k•••@gmail.com": enough to pick the right Google account without exposing the address. */
export function maskEmail(email) {
  const [user, domain] = String(email || "").split("@");
  if (!domain) return "";
  return `${user.slice(0, 1)}${"•".repeat(Math.min(Math.max(user.length - 1, 3), 6))}@${domain}`;
}

async function inviteRow(env, id) {
  return env.DB.prepare(`SELECT i.*, h.name AS household_name, COALESCE(m.display_name, u.name, u.email) AS inviter_name, u.picture AS inviter_picture
    FROM invites i JOIN households h ON h.id = i.household_id
    LEFT JOIN users u ON u.id = i.invited_by
    LEFT JOIN memberships m ON m.user_id = i.invited_by AND m.household_id = i.household_id
    WHERE i.id = ?`).bind(id).first();
}

function inviteState(row) {
  if (!row) return "INVITE_NOT_FOUND";
  if (row.accepted_at) return "INVITE_USED";
  if (row.revoked_at) return "INVITE_REVOKED";
  if (row.expires_at < now()) return "INVITE_EXPIRED";
  return null;
}

const INVITE_MESSAGES = {
  INVITE_NOT_FOUND: "That invite link isn’t valid. Ask for a new one.",
  INVITE_USED: "That invite was already used. If it was yours, just sign in.",
  INVITE_REVOKED: "That invite was canceled. Ask for a new one.",
  INVITE_EXPIRED: "That invite expired. Ask for a new one.",
};

/** GET /auth/invite/<id> (no sign-in): who invited you, shown before Google sign-in. */
export async function inviteInfo(env, id) {
  const clean = cleanInviteId(id);
  let row = clean ? await inviteRow(env, clean) : null;
  if (row?.kind) row = null; // link and reset invites are read with their secret (POST /auth/invite/peek)
  const bad = inviteState(row);
  if (bad) throw new HttpError(bad === "INVITE_NOT_FOUND" ? 404 : 410, INVITE_MESSAGES[bad], { code: bad });
  return {
    invite: {
      id: row.id, household: row.household_name || "a household", invitedBy: row.inviter_name || "A household owner",
      invitedByPicture: row.inviter_picture || null, role: row.role, emailHint: maskEmail(row.email), expiresAt: row.expires_at,
    },
  };
}

/** A different Google account on an invite link gets a clear error, not "not invited". */
export async function checkInviteEmail(env, id, email) {
  const row = await inviteRow(env, id);
  if (inviteState(row) || row.kind) return; // stale link, or not an email invite: the normal checks apply
  if (row.email !== email) {
    throw new HttpError(403, `This invite is for ${maskEmail(row.email)}. Sign in with that Google account.`, { code: "INVITE_EMAIL_MISMATCH", emailHint: maskEmail(row.email) });
  }
}
