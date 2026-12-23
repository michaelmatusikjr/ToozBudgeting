// Bank Worker: settings, item views, health and auth config.
import { openToken } from "../crypto.js";
import { HttpError, now, meta } from "../http.js";
import { authSession, signInReady, ownerEmailCount, lastSignInError } from "../auth.js";
import { householdRole } from "../roles.js";

const VERSION = "2.11.0";
export const DEFAULT_CAP = 10;
export const CHUNK = 400;
export const SYNC_LOCK_MS = 5 * 60000;
export const SYNC_NOW_GAP_MS = 30000;
export const INBOX_KEEP_DAYS = 45;
export const CLAIM_MS = 2 * 60000;
export const MAX_ACK_BYTES = 1500 * 1024;
export const LINK_SESSION_MS = 30 * 60000;
 // Plaid link tokens last 4 hours; a bank sign-in should finish well within 30 minutes

function serverBase(env, req) {
  return String(env.PUBLIC_URL || (req ? new URL(req.url).origin : "")).replace(/\/+$/, "");
}

/** Plaid's webhook URL. Needs PUBLIC_URL when there's no request (the cron). */
export const webhookUrl = (env, req) => { const b = serverBase(env, req); return b ? b + "/plaid/webhook" : null; };

/** Point an existing Item at the current webhook URL if it was registered with another one. */
export async function ensureWebhook(env, plaid, row, url) {
  if (!url || !row || row.webhook_url === url || row.status === "removed") return false;
  try {
    const accessToken = await openToken(env.TOKEN_ENC_KEY, row.item_id, row.access_enc);
    await plaid("/item/webhook/update", { access_token: accessToken, webhook: url });
    await env.DB.prepare("UPDATE items SET webhook_url = ? WHERE item_id = ?").bind(url, row.item_id).run();
    return true;
  } catch { return false; }
}

export const inboxAad = (householdId) => "inbox:" + householdId;

export function itemView(row) {
  let accounts = [];
  try { accounts = JSON.parse(row.accounts || "[]"); } catch { /* ignore */ }
  return {
    itemId: row.item_id,
    institutionId: row.institution_id,
    institution: row.institution_name,
    status: row.status,
    error: row.error || null,
    newAccounts: !!row.new_accounts,
    consentExpiresAt: row.consent_expires_at || null,
    createdAt: row.created_at,
    lastSyncAt: row.last_sync_at || null,
    lastWebhookAt: row.last_webhook_at || null,
    lastWebhook: row.last_webhook_code || null,
    accounts: accounts.map((a) => ({ id: a.account_id, name: a.name, officialName: a.official_name, mask: a.mask, type: a.type, subtype: a.subtype, balance: a.balances?.current ?? null })),
  };
}

/** Plaid account id -> budget ids, from live budget header bankLinks. */
export async function plaidAccountIndex(env, householdId) {
  const rows = (await env.DB.prepare(
    "SELECT id, budget_id, body FROM records WHERE household_id = ? AND kind = 'budget' AND deleted = 0"
  ).bind(householdId).all()).results || [];
  const mapped = new Map(); // plaidId -> budgetIds with a real target
  const mentioned = new Map(); // plaidId -> budgetIds listing it at all
  const names = new Map();
  for (const row of rows) {
    let body = {};
    try { body = JSON.parse(row.body || "{}") || {}; } catch { body = {}; }
    const bid = row.budget_id || body.id || (String(row.id).startsWith("budget:") ? row.id.slice(7) : row.id);
    if (typeof body.name === "string") names.set(bid, body.name.slice(0, 60));
    const accounts = body.bankLinks?.accounts || {};
    for (const [plaidId, link] of Object.entries(accounts)) {
      if (!plaidId) continue;
      if (!mentioned.has(plaidId)) mentioned.set(plaidId, new Set());
      mentioned.get(plaidId).add(bid);
      const target = link && typeof link === "object" ? link.target : link;
      if (target && target !== "skip") {
        if (!mapped.has(plaidId)) mapped.set(plaidId, new Set());
        mapped.get(plaidId).add(bid);
      }
    }
  }
  return { mapped, mentioned, names };
}

function plaidIdsInBatch(batch) {
  const ids = new Set();
  for (const t of [...(batch?.added || []), ...(batch?.modified || []), ...(batch?.removed || [])]) {
    const id = t?.account_id || t?.accountId;
    if (id) ids.add(id);
  }
  return ids;
}

export function batchTargets(batch, index) {
  const plaidIds = plaidIdsInBatch(batch);
  const budgetIds = new Set();
  let unmapped = !plaidIds.size;
  for (const id of plaidIds) {
    const hits = index.mapped.get(id);
    if (!hits || !hits.size) unmapped = true;
    else for (const b of hits) budgetIds.add(b);
  }
  return { budgetIds: [...budgetIds], unmapped };
}

/** Public: whether the server is up. Counts, cron, webhook and sign-in details only for an Owner. */
export async function health(env, req) {
  const pub = { ok: false, version: VERSION, time: now(), db: false, plaidEnv: env.PLAID_ENV || "production", googleSignIn: signInReady(env) };
  let owner = false;
  if (req.headers.get("Authorization")) {
    try { owner = householdRole(await authSession(env, req)) === "owner"; } catch { owner = false; }
  }
  const full = await healthDetail(env);
  pub.ok = full.ok; pub.db = full.db;
  return owner ? full : pub;
}

async function healthDetail(env) {
  let db = false; let items = 0; let households = 0; let users = 0;
  try {
    items = (await env.DB.prepare("SELECT COUNT(*) AS n FROM items WHERE status != 'removed'").first())?.n || 0;
    households = (await env.DB.prepare("SELECT COUNT(*) AS n FROM households").first())?.n || 0;
    users = (await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first())?.n || 0;
    db = true;
  } catch { db = false; }
  return {
    ok: db && !!env.PLAID_CLIENT_ID && !!env.PLAID_SECRET && !!env.TOKEN_ENC_KEY && signInReady(env),
    version: VERSION,
    time: now(),
    db,
    plaidEnv: env.PLAID_ENV || "production",
    plaidKeys: !!env.PLAID_CLIENT_ID && !!env.PLAID_SECRET,
    tokenKey: !!env.TOKEN_ENC_KEY,
    googleSignIn: signInReady(env),
    ownerEmails: ownerEmailCount(env) > 0,
    redirectUri: env.REDIRECT_URI || null,
    items, households, users,
    itemsCreated: db ? Number(await meta(env, "items_created") || 0) : null,
    itemCap: Number(env.ITEM_CAP || DEFAULT_CAP),
    lastCronAt: db ? Number(await meta(env, "last_cron_at") || 0) || null : null,
    lastCronError: db ? await meta(env, "last_cron_error") : null,
    lastSignInError: db ? await lastSignInError(env) : null,
    lastWebhookAt: db ? Number(await meta(env, "last_webhook_at") || 0) || null : null,
  };
}

/** Public settings for before sign-in (the Google client ID is not a secret). */
export function authConfig(env) {
  const id = String(env.GOOGLE_CLIENT_ID || "").split(",").map((s) => s.trim()).filter(Boolean)[0] || null;
  return { googleClientId: id, ready: !!id };
}

export async function householdItem(env, session, itemId) {
  const row = await env.DB.prepare("SELECT * FROM items WHERE item_id = ? AND household_id = ? AND status != 'removed'").bind(String(itemId), session.householdId).first();
  if (!row) throw new HttpError(404, "That bank isn’t connected");
  return row;
}
