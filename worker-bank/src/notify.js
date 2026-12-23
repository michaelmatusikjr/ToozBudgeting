/**
 * Closed-app notifications for bank syncs (Web Push, VAPID + aes128gcm, see webpush.js).
 *
 * Each person turns it on per device (Settings › Alerts). After a bank sync puts changes in the household's
 * inbox, everyone subscribed gets ONE notification per budget they may see: how many transactions it added and how
 * many it updated. Who may see a budget follows the roles: household Owners see every budget; other people only
 * budgets they have access to.
 */
import { HttpError, now, readJson } from "./http.js";
import { b64urlDecode } from "./b64.js";
import { importVapidKeys, sendPush } from "./webpush.js";
import { householdPrefs, wantsPush } from "./pushprefs.js";

const PUSH_HOSTS = ["fcm.googleapis.com", "updates.push.services.mozilla.com"];
const PUSH_SUFFIXES = [".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com"];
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

/** A notification to one person's signed-in devices, unless they paused them. Never throws. */
export async function notifyPerson(env, hid, userId, { hash, ...payload }, fetchImpl) {
  try {
    if (!pushReady(env)) return 0;
    const prefs = (await householdPrefs(env, hid)).get(userId);
    if (prefs?.asks === false || prefs?.pausedUntil > now()) return 0;
    const subs = (await env.DB.prepare(`SELECT * FROM push_subs p WHERE p.user_id = ? AND p.household_id = ?
        AND EXISTS (SELECT 1 FROM sessions x WHERE x.user_id = p.user_id AND x.household_id = p.household_id AND x.expires_at > ?)`)
      .bind(userId, hid, now()).all()).results || [];
    return await sendAll(env, subs.map((sub) => [sub, { ...payload, url: appUrl(env) + hash }]), fetchImpl);
  } catch (e) {
    console.log("notify_error", String(e?.message || e).slice(0, 200));
    return 0;
  }
}

const SERVICES = [["apple", ".apple.com"], ["windows", ".windows.com"], ["mozilla", "mozilla.com"], ["google", "googleapis.com"]];
const serviceOf = (endpoint) => { const host = new URL(endpoint).hostname; return SERVICES.find(([, end]) => host.endsWith(end))?.[0] || "other"; };

/** POST /push/test { endpoint? }: a sample notification to this person's devices; says which were accepted. */
export async function pushTest(env, req, s, fetchImpl) {
  if (!pushReady(env)) throw new HttpError(503, "Notifications aren’t set up on the server yet");
  const subs = (await env.DB.prepare("SELECT * FROM push_subs WHERE user_id = ? AND household_id = ?").bind(s.user.id, s.householdId).all()).results || [];
  const b = await readJson(req).catch(() => null);
  const here = isStr(b?.endpoint, 1024, 10) ? await endpointId(b.endpoint) : "";
  const accepted = new Set();
  // A new tag each time: a repeated one silently replaces the earlier notice, with no pop-up.
  const sent = await sendAll(env, subs.map((sub) => [sub, {
    type: "bank-sync", count: 0, tag: `tz-test:${now()}`,
    title: "Notifications are on", body: "This device can receive them.", url: appUrl(env) + "#transactions",
  }]), fetchImpl, accepted);
  return { ok: true, sent, devices: subs.map((x) => ({ service: serviceOf(x.endpoint), ok: accepted.has(x.id), here: x.id === here })) };
}

function appUrl(env) {
  return String(env.APP_URL || "https://michaelmatusikjr.github.io/ToozBudgeting/").replace(/#.*$/, "");
}

/**
 * What a sync did, per Plaid account: transactions new to the budget, and updated ones (changed by the bank, or a
 * posted charge that replaces a pending one). Removals aren't counted.
 */
export function syncChanges(payload) {
  const out = [];
  for (const t of payload.added || []) if (t?.transaction_id) out.push({ account: t.account_id, kind: t.pending_transaction_id ? "updated" : "new" });
  for (const t of payload.modified || []) if (t?.transaction_id) out.push({ account: t.account_id, kind: "updated" });
  return out;
}

const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** The one notification for a budget's share of a sync. Tapping it opens that sync's details over the Budget tab. */
export function syncMessage({ budgetId, name, nNew, nUpdated }, env) {
  return {
    type: "bank-sync", count: nNew + nUpdated, tag: `sync:${budgetId}:${now()}`,
    title: name ? `${name} · Bank sync` : "Bank sync",
    body: `${plural(nNew, "new transaction")} added · ${nUpdated} updated`,
    url: appUrl(env) + "#banksync/" + encodeURIComponent(budgetId),
  };
}

/**
 * Who may see a budget (or an unlinked account, budgetIds empty): household Owners always; anyone with access to a budget the
 * account is linked to. Accounts not linked to a budget reach Owners only.
 */
export function maySee(member, access, budgetIds) {
  if (member.role === "owner") return true;
  return (budgetIds || []).some((b) => !!access?.[b]);
}

/** Send [sub, payload] pairs. Dead devices are removed; failing ones counted. Returns how many were accepted. */
async function sendAll(env, pairs, fetchImpl, accepted) {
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
    if (r.ok) { sent++; ok.add(sub.id); accepted?.add(sub.id); } else if (r.gone) gone.add(sub.id); else failed.add(sub.id);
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
 * After a sync delivered changes: notify the household's subscribed devices. Never throws (a notification problem
 * must not undo or repeat a sync). `accountIndex(env, householdId)` → { mapped: Map(plaidId → Set(budgetId)), names }.
 * Reads nothing more than the push_subs rows unless there is something to send.
 */
export async function notifyNewTransactions(env, itemRow, payload, { accountIndex, fetchImpl } = {}) {
  try {
    if (!pushReady(env) || !itemRow?.household_id) return { sent: 0 };
    const changes = syncChanges(payload);
    if (!changes.length) return { sent: 0 };
    const hid = itemRow.household_id;
    const subs = (await env.DB.prepare(`SELECT p.*, m.role FROM push_subs p
        JOIN memberships m ON m.household_id = p.household_id AND m.user_id = p.user_id
        WHERE p.household_id = ?
          AND EXISTS (SELECT 1 FROM sessions x WHERE x.user_id = p.user_id AND x.household_id = p.household_id AND x.expires_at > ?)`)
      .bind(hid, now()).all()).results || [];
    if (!subs.length) return { sent: 0 };
    const prefs = await householdPrefs(env, hid);
    const access = new Map();
    let index = { mapped: new Map(), names: new Map() };
    for (const r of (await env.DB.prepare("SELECT user_id, budget_id, role FROM budget_access WHERE household_id = ?").bind(hid).all()).results || []) {
      if (!access.has(r.user_id)) access.set(r.user_id, {});
      access.get(r.user_id)[r.budget_id] = r.role;
    }
    if (accountIndex) index = await accountIndex(env, hid);
    // Per budget: what the sync did there. An account no budget uses counts under "" (owners only).
    const perBudget = new Map();
    for (const c of changes) {
      for (const b of [...(index.mapped.get(c.account) || [""])]) {
        const e = perBudget.get(b) || { nNew: 0, nUpdated: 0 };
        if (c.kind === "new") e.nNew++; else e.nUpdated++;
        perBudget.set(b, e);
      }
    }
    const pairs = [];
    for (const sub of subs) {
      for (const [budgetId, n] of perBudget) {
        const ids = budgetId ? [budgetId] : [];
        if (!maySee(sub, access.get(sub.user_id), ids) || !wantsPush(prefs.get(sub.user_id), ids, now())) continue;
        pairs.push([sub, syncMessage({ budgetId, name: index.names?.get(budgetId) || "", ...n }, env)]);
      }
    }
    return { sent: await sendAll(env, pairs, fetchImpl) };
  } catch (e) {
    console.log("notify_error", String(e?.message || e).slice(0, 200));
    return { sent: 0, error: true };
  }
}
