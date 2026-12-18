/**
 * Closed-app notifications for new bank transactions (Web Push, VAPID + aes128gcm, see webpush.js).
 *
 * Each person turns it on per device (Settings › Notifications). After a bank sync puts new transactions in the
 * household's inbox, everyone subscribed who may see them gets one notification per transaction (a few at most, then
 * one summary), and the app icon's badge counts them. Who may see a transaction follows the budget roles: household
 * Owners see every account; other people only accounts linked to a budget they have access to.
 */
import { HttpError, now, readJson } from "./http.js";
import { b64urlDecode } from "./b64.js";
import { importVapidKeys, sendPush } from "./webpush.js";
import { householdPrefs, wantsPush } from "./pushprefs.js";

const PUSH_HOSTS = ["fcm.googleapis.com", "updates.push.services.mozilla.com"];
const PUSH_SUFFIXES = [".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com"];
/** Only transactions dated this many days back (or later) notify, so a first sync's history stays quiet. */
export const RECENT_DAYS = 4;
/** Per person and sync: this many notifications one by one, then one summary for the rest. */
export const PER_SYNC = 6;
/** A device that failed this many times in a row (not "gone") is dropped. */
const MAX_FAILS = 20;

export function isPushServiceUrl(u) {
  if (typeof u === "string") { try { u = new URL(u); } catch { return false; } }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
  const host = u.hostname.toLowerCase();
  if (/^[\d.]+$/.test(host) || host.includes(":") || host.startsWith("[")) return false;
  return PUSH_HOSTS.includes(host) || PUSH_SUFFIXES.some((s) => host.endsWith(s) && host.length > s.length);
}

const isStr = (v, max, min = 1) => typeof v === "string" && v.length >= min && v.length <= max;

export function validateSubscription(sub) {
  if (!sub || typeof sub !== "object") throw new HttpError(400, "subscription is required");
  const { endpoint, keys } = sub;
  if (!isStr(endpoint, 1024, 10) || !isPushServiceUrl(endpoint)) throw new HttpError(400, "Endpoint is not a known push service");
  if (!keys || !isStr(keys.p256dh, 200, 80) || !isStr(keys.auth, 50, 16)) throw new HttpError(400, "Invalid subscription keys");
  try {
    const p = b64urlDecode(keys.p256dh), a = b64urlDecode(keys.auth);
    if (p.length !== 65 || p[0] !== 4 || a.length !== 16) throw new Error();
  } catch { throw new HttpError(400, "Invalid subscription keys"); }
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth };
}

async function endpointId(endpoint) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint)));
  return "ps_" + [...d.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const pushReady = (env) => !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

/** GET /push/key: the public VAPID key, or null while the server isn't set up for push. */
export function pushKey(env) {
  return { publicKey: pushReady(env) ? String(env.VAPID_PUBLIC_KEY) : null };
}

/** POST /push/status { endpoint }: whether this device gets transaction notifications for the signed-in person. */
export async function pushStatus(env, req, s) {
  const b = await readJson(req);
  if (!isStr(b?.endpoint, 1024, 10)) return { subscribed: false };
  const row = await env.DB.prepare("SELECT user_id, household_id FROM push_subs WHERE id = ?").bind(await endpointId(b.endpoint)).first();
  return { subscribed: !!row && row.user_id === s.user.id && row.household_id === s.householdId };
}

/** POST /push/subscribe { subscription }: one row per device endpoint; the last person to turn it on owns it. */
export async function pushSubscribe(env, req, s) {
  if (!pushReady(env)) throw new HttpError(503, "Notifications aren’t set up on the server yet");
  const b = await readJson(req);
  const sub = validateSubscription(b?.subscription);
  const id = await endpointId(sub.endpoint);
  const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ? AND id != ?").bind(s.user.id, id).first())?.n || 0;
  if (n >= 20) throw new HttpError(429, "Too many devices with notifications on. Turn them off on an old device first.");
  await env.DB.prepare(`INSERT INTO push_subs (id, household_id, user_id, endpoint, p256dh, auth, created_at, fails)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0)
      ON CONFLICT(id) DO UPDATE SET household_id = excluded.household_id, user_id = excluded.user_id,
        p256dh = excluded.p256dh, auth = excluded.auth, fails = 0`)
    .bind(id, s.householdId, s.user.id, sub.endpoint, sub.p256dh, sub.auth, now()).run();
  return { ok: true, subscribed: true };
}

/** POST /push/unsubscribe { endpoint }: only your own device row. */
export async function pushUnsubscribe(env, req, s) {
  const b = await readJson(req);
  if (!isStr(b?.endpoint, 1024, 10)) throw new HttpError(400, "endpoint is required");
  await env.DB.prepare("DELETE FROM push_subs WHERE id = ? AND user_id = ?").bind(await endpointId(b.endpoint), s.user.id).run();
  return { ok: true, subscribed: false };
}

/** POST /push/test: a sample notification to this person's devices. */
export async function pushTest(env, s, fetchImpl) {
  if (!pushReady(env)) throw new HttpError(503, "Notifications aren’t set up on the server yet");
  const subs = (await env.DB.prepare("SELECT * FROM push_subs WHERE user_id = ? AND household_id = ?").bind(s.user.id, s.householdId).all()).results || [];
  const sent = await sendAll(env, subs.map((sub) => [sub, {
    type: "bank-tx", count: 0, tag: "tz-test",
    title: "Notifications are on", body: "You’ll get one for each new bank transaction.", url: appUrl(env) + "#transactions",
  }]), fetchImpl);
  return { ok: true, sent };
}

function appUrl(env) {
  return String(env.APP_URL || "https://michaelmatusikjr.github.io/ToozBudgeting/").replace(/#.*$/, "");
}

/** YYYY-MM-DD for `days` days before `at` (UTC; Plaid dates are bank-local, a day either way doesn't matter here). */
function dayKey(at, days) {
  return new Date(at - days * 86400000).toISOString().slice(0, 10);
}

/**
 * The transactions in a sync worth a notification: new, posted, and recent. Pending ones are skipped so each charge
 * notifies once, when it posts (a posted one that replaces a pending one included).
 */
export function notifiable(added, at = now()) {
  const since = dayKey(at, RECENT_DAYS);
  return (added || []).filter((t) => t && !t.pending && t.transaction_id && String(t.date || "") >= since);
}

function money(amount, currency) {
  const v = Number(amount) || 0;
  let s;
  try { s = new Intl.NumberFormat("en-US", { style: "currency", currency: currency || "USD" }).format(Math.abs(v)); }
  catch { s = "$" + Math.abs(v).toFixed(2); }
  // Plaid: positive = money out.
  return v > 0 ? "−" + s : "+" + s;
}

/** The notification for one transaction. */
export function txMessage(t, accounts, env) {
  const acct = (accounts || []).find((a) => a.account_id === t.account_id);
  const where = acct ? [acct.name, acct.mask ? "···" + acct.mask : ""].filter(Boolean).join(" ") : "";
  return {
    type: "bank-tx", count: 1, tag: "tx:" + String(t.transaction_id).slice(0, 80),
    title: String(t.merchant_name || t.name || "New transaction").slice(0, 80),
    body: [money(t.amount, t.iso_currency_code), where].filter(Boolean).join(" · ").slice(0, 160),
    url: appUrl(env) + "#transactions",
  };
}

function summaryMessage(n, env) {
  return {
    type: "bank-tx", count: n, tag: "tx-more:" + now(),
    title: `${n} more new transaction${n === 1 ? "" : "s"}`, body: "Open Transactions to review them.",
    url: appUrl(env) + "#transactions",
  };
}

/**
 * Who may see a transaction on this Plaid account: household Owners always; anyone with access to a budget the
 * account is linked to. Accounts not linked to a budget reach Owners only.
 */
export function maySee(member, access, budgetIds) {
  if (member.role === "owner") return true;
  return (budgetIds || []).some((b) => !!access?.[b]);
}

/** Send [sub, payload] pairs. Dead devices are removed; failing ones counted. Returns how many were accepted. */
async function sendAll(env, pairs, fetchImpl) {
  if (!pairs.length) return 0;
  const vapid = await importVapidKeys(String(env.VAPID_PUBLIC_KEY), String(env.VAPID_PRIVATE_KEY));
  const subject = String(env.VAPID_SUBJECT || appUrl(env));
  const authCache = new Map();
  const results = await Promise.all(pairs.map(async ([sub, payload]) => {
    try {
      return [sub, await sendPush({ endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth }, payload,
        { vapid, subject, authCache, ttl: 86400, urgency: "normal", fetchImpl: fetchImpl || env.PUSH_FETCH || ((...a) => fetch(...a)) })];
    } catch { return [sub, { ok: false, gone: false }]; }
  }));
  const gone = new Set(), failed = new Set(), ok = new Set();
  let sent = 0;
  for (const [sub, r] of results) {
    if (r.ok) { sent++; ok.add(sub.id); } else if (r.gone) gone.add(sub.id); else failed.add(sub.id);
  }
  const stmts = [];
  for (const id of gone) stmts.push(env.DB.prepare("DELETE FROM push_subs WHERE id = ?").bind(id));
  for (const id of failed) if (!ok.has(id) && !gone.has(id)) stmts.push(env.DB.prepare("UPDATE push_subs SET fails = fails + 1 WHERE id = ?").bind(id));
  for (const id of ok) if (!gone.has(id)) stmts.push(env.DB.prepare("UPDATE push_subs SET fails = 0, last_ok_at = ? WHERE id = ? AND fails != 0").bind(now(), id));
  if (failed.size) stmts.push(env.DB.prepare("DELETE FROM push_subs WHERE fails >= ?").bind(MAX_FAILS));
  if (stmts.length) await env.DB.batch(stmts);
  return sent;
}

/**
 * After a sync delivered new transactions: notify the household's subscribed devices. Never throws (a notification
 * problem must not undo or repeat a sync). `accountIndex(householdId)` → { mapped: Map(plaidId → Set(budgetId)) }.
 * Reads nothing more than the push_subs rows unless there is something to send.
 */
export async function notifyNewTransactions(env, itemRow, payload, { accountIndex, fetchImpl } = {}) {
  try {
    if (!pushReady(env) || !itemRow?.household_id) return { sent: 0 };
    const txs = notifiable(payload.added);
    if (!txs.length) return { sent: 0 };
    const hid = itemRow.household_id;
    const subs = (await env.DB.prepare(`SELECT p.*, m.role FROM push_subs p
        JOIN memberships m ON m.household_id = p.household_id AND m.user_id = p.user_id
        WHERE p.household_id = ?
          AND EXISTS (SELECT 1 FROM sessions x WHERE x.user_id = p.user_id AND x.household_id = p.household_id AND x.expires_at > ?)`)
      .bind(hid, now()).all()).results || [];
    if (!subs.length) return { sent: 0 };
    const prefs = await householdPrefs(env, hid);
    const needsAccess = subs.some((s) => s.role !== "owner");
    const access = new Map();
    let index = { mapped: new Map() };
    if (needsAccess || prefs.size) {
      for (const r of (await env.DB.prepare("SELECT user_id, budget_id, role FROM budget_access WHERE household_id = ?").bind(hid).all()).results || []) {
        if (!access.has(r.user_id)) access.set(r.user_id, {});
        access.get(r.user_id)[r.budget_id] = r.role;
      }
      if (accountIndex) index = await accountIndex(env, hid);
    }
    // Newest first, so the few shown one by one are the latest.
    txs.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const pairs = [];
    for (const sub of subs) {
      const mine = txs.filter((t) => {
        const budgets = [...(index.mapped.get(t.account_id) || [])];
        return maySee(sub, access.get(sub.user_id), budgets) && wantsPush(prefs.get(sub.user_id), budgets, now());
      });
      if (!mine.length) continue;
      const shown = mine.length > PER_SYNC ? mine.slice(0, PER_SYNC - 1) : mine;
      for (const t of shown) pairs.push([sub, txMessage(t, payload.accounts, env)]);
      if (mine.length > shown.length) pairs.push([sub, summaryMessage(mine.length - shown.length, env)]);
    }
    return { sent: await sendAll(env, pairs, fetchImpl) };
  } catch (e) {
    console.log("notify_error", String(e?.message || e).slice(0, 200));
    return { sent: 0, error: true };
  }
}
