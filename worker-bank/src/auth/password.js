// Username and password sign-in.
//
// The phone never sends the password. It asks for the login's salt, runs PBKDF2-SHA-256 (600,000 rounds) on the
// password, and sends the 256-bit result (authKey). The server keeps only a hash of authKey tied to the user id,
// so a copy of the database still needs the full PBKDF2 work per guess. The slow part runs on the phone because
// a Worker on the free plan has little CPU time per request.
import { b64url, randomToken, safeEqual, sha256Hex } from "../crypto.js";
import { HttpError, now, readJson } from "../http.js";
import { meView } from "./household.js";
import { checkRate, newSession, sessionFromToken } from "./signin.js";

export const PBKDF2_ITERATIONS = 600000;
export const USERNAME_FAILS_PER_HOUR = 10;
/** A session this new may change a login without the current password (it just signed in another way). */
export const FRESH_SESSION_MS = 15 * 60000;

/** Lowercase, 3 to 30 of a-z 0-9 . _ - and starting with a letter or digit. Null when it isn't valid. */
export function cleanUsername(v) {
  const s = String(v || "").trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{2,29}$/.test(s) ? s : null;
}

function requireUsername(v) {
  const u = cleanUsername(v);
  if (!u) throw new HttpError(400, "Usernames are 3 to 30 letters, numbers, dots, dashes or underscores", { code: "BAD_USERNAME" });
  return u;
}

/** A base64url 32-byte value: the salt or authKey. */
export function key32(v, what) {
  const s = String(v || "");
  if (!/^[A-Za-z0-9_-]{43}$/.test(s)) throw new HttpError(400, `Bad ${what}`, { code: "BAD_KEY" });
  return s;
}

export const verifierFor = (userId, authKey) => sha256Hex(`tooz-login|${userId}|${authKey}`);

/** Unknown names get a steady made-up salt, so the salt answer doesn't tell anyone which names exist. */
async function fakeSalt(env, username) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(env.TOKEN_ENC_KEY || "")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("salt|" + username))));
}

async function loginByName(env, username) {
  return env.DB.prepare("SELECT * FROM logins WHERE username = ?").bind(username).first();
}

export async function loginForUser(env, userId) {
  return env.DB.prepare("SELECT * FROM logins WHERE user_id = ?").bind(userId).first();
}

/** True when authKey matches the login. A missing login does the same hashing, so the timing is the same. */
export async function checkAuthKey(row, authKey) {
  const got = await verifierFor(row?.user_id || "none", authKey);
  if (!row) { await safeEqual(got, "0".repeat(64)); return false; }
  return safeEqual(got, row.verifier);
}

/** Wrong passwords count per network (the shared Google limit) and per username. */
async function userRate(env, username) {
  const fails = (await env.DB.prepare("SELECT COUNT(*) AS n FROM attempts WHERE ip = ? AND at > ?").bind("u:" + username, now() - 3600000).first())?.n || 0;
  if (fails >= USERNAME_FAILS_PER_HOUR) throw new HttpError(429, "Too many wrong passwords for that username. Wait an hour, or ask the household owner for a new sign-in link.", { code: "RATE_LIMITED" });
}

async function noteFail(env, ip, username) {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO attempts (ip, at) VALUES (?, ?)").bind(ip, now()),
    env.DB.prepare("INSERT INTO attempts (ip, at) VALUES (?, ?)").bind("u:" + username, now()),
  ]);
}

/** Statements that save a login: a new username and password for userId, replacing any it had. */
export async function loginStatements(env, userId, { username, salt, authKey }) {
  const at = now();
  return [
    env.DB.prepare("DELETE FROM logins WHERE user_id = ?").bind(userId),
    env.DB.prepare("INSERT INTO logins (user_id, username, salt, verifier, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(userId, username, salt, await verifierFor(userId, authKey), at, at),
  ];
}

/** Refuses a username someone else already has. */
export async function requireFreeUsername(env, username, userId = null) {
  const row = await loginByName(env, username);
  if (row && row.user_id !== userId) throw new HttpError(409, "That username is taken. Try another.", { code: "USERNAME_TAKEN" });
}

/** The parts of a body that set a login, checked. */
export function readLogin(body) {
  return { username: requireUsername(body.username), salt: key32(body.salt, "salt"), authKey: key32(body.authKey, "authKey") };
}

/** POST /auth/password/salt { username } -> { salt, iterations }. No sign-in needed. */
export async function passwordSalt(env, req) {
  const body = await readJson(req);
  const username = cleanUsername(body.username);
  if (!username) throw new HttpError(400, "Enter your username", { code: "BAD_USERNAME" });
  const row = await loginByName(env, username);
  return { salt: row ? row.salt : await fakeSalt(env, username), iterations: PBKDF2_ITERATIONS };
}

/** POST /auth/password { username, authKey, deviceName } -> { token, me } */
export async function passwordSignIn(env, req) {
  const ip = await checkRate(env, req);
  const body = await readJson(req);
  const username = cleanUsername(body.username);
  if (!username) throw new HttpError(400, "Enter your username", { code: "BAD_USERNAME" });
  const authKey = key32(body.authKey, "authKey");
  await userRate(env, username);
  const row = await loginByName(env, username);
  if (!(await checkAuthKey(row, authKey))) {
    await noteFail(env, ip, username);
    throw new HttpError(401, "That username and password don’t match", { code: "BAD_LOGIN" });
  }
  const mem = await env.DB.prepare("SELECT household_id FROM memberships WHERE user_id = ? ORDER BY created_at LIMIT 1").bind(row.user_id).first();
  if (!mem) throw new HttpError(403, "You’re no longer in this household. Ask the household owner for a new invite.", { code: "REMOVED" });
  await env.DB.prepare("UPDATE users SET last_login = ? WHERE id = ?").bind(now(), row.user_id).run();
  const token = await newSession(env, { id: row.user_id }, mem.household_id, body.deviceName);
  return { token, me: await meView(env, await sessionFromToken(env, token)) };
}

/**
 * PUT /me/login { username, salt, authKey, currentAuthKey? } -> me. Adds a username and password, or changes them.
 * Changing an existing one needs the current password, or a session from the last 15 minutes (someone who
 * forgot it can sign in with Google or a new sign-in link, then change it).
 */
export async function setLogin(env, req, session) {
  const body = await readJson(req);
  const next = readLogin(body);
  const existing = await loginForUser(env, session.user.id);
  if (existing) {
    const fresh = now() - (session.createdAt || 0) < FRESH_SESSION_MS;
    if (!fresh) {
      const ip = await checkRate(env, req);
      await userRate(env, existing.username);
      if (!body.currentAuthKey || !(await checkAuthKey(existing, key32(body.currentAuthKey, "currentAuthKey")))) {
        await noteFail(env, ip, existing.username);
        throw new HttpError(403, "Your current password isn’t right", { code: "BAD_LOGIN" });
      }
    }
  }
  await requireFreeUsername(env, next.username, session.user.id);
  await env.DB.batch(await loginStatements(env, session.user.id, next));
  session.user.username = next.username;
  return meView(env, session);
}

/** A new random salt, for tests and tools. The app makes its own. */
export const newSalt = () => randomToken(32);
