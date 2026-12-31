// Bank Worker: pulling transactions from Plaid, webhooks and the scheduled run.
import { openToken, verifyEs256, jwtHeader, sha256Hex, safeEqual } from "../crypto.js";
import { PlaidError, LOGIN_CODES, slimTx, slimAccount } from "../plaid.js";
import { HttpError, now, meta, setMeta } from "../http.js";
import { purgeDeletedBudgets } from "../activity.js";
import { flushSyncPushes, queueSyncPush } from "../notify.js";
import { recordBalances, purgeBalances } from "../balance-history.js";
import { INBOX_KEEP_DAYS, SYNC_LOCK_MS, ensureWebhook, plaidAccountIndex, webhookUrl } from "./config.js";
import { deliver } from "./inbox.js";

/**
 * Every account at the bank. /transactions/sync lists only those with activity in its response, so saving its list
 * would drop the quiet accounts and their balances. If /accounts/get fails, lay the active ones over the saved list.
 */
async function allAccounts(plaid, accessToken, saved, active) {
  try {
    const res = await plaid("/accounts/get", { access_token: accessToken });
    if (res.accounts?.length) return { accounts: res.accounts.map(slimAccount), fresh: true };
  } catch { /* the transactions still go through */ }
  const byId = new Map(JSON.parse(saved || "[]").map((a) => [a.account_id, a]));
  for (const a of active) byId.set(a.account_id, slimAccount(a));
  return { accounts: [...byId.values()], fresh: false };
}

/**
 * Follow /transactions/sync from the saved cursor and deliver every change to the household's bank inbox.
 * The cursor only moves after the changes are in the inbox, so a failure re-sends instead of losing.
 */
export async function syncItem(env, plaid, itemId) {
  const lockUntil = now() + SYNC_LOCK_MS;
  const got = await env.DB.prepare("UPDATE items SET sync_lock = ? WHERE item_id = ? AND status != 'removed' AND (sync_lock IS NULL OR sync_lock < ?)").bind(lockUntil, itemId, now()).run();
  if (!got?.meta?.changes) return { itemId, skipped: "busy" };
  const row = await env.DB.prepare("SELECT * FROM items WHERE item_id = ?").bind(itemId).first();
  try {
    const accessToken = await openToken(env.TOKEN_ENC_KEY, row.item_id, row.access_enc);
    const start = row.cursor || "";
    let tries = 0;
    for (;;) {
      let cursor = start;
      const added = []; const modified = []; const removed = [];
      let active = [];
      try {
        for (let page = 0; page < 60; page++) {
          const res = await plaid("/transactions/sync", { access_token: accessToken, cursor: cursor || undefined, count: 500 });
          added.push(...(res.added || []).map(slimTx));
          modified.push(...(res.modified || []).map(slimTx));
          removed.push(...(res.removed || []).map((r) => ({ transaction_id: r.transaction_id, account_id: r.account_id || null })));
          if (res.accounts?.length) active = res.accounts;
          cursor = res.next_cursor;
          if (!res.has_more) break;
        }
      } catch (e) {
        if (e instanceof PlaidError && e.code === "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION" && tries++ < 3) continue;
        throw e;
      }
      const { accounts, fresh } = await allAccounts(plaid, accessToken, row.accounts, active);
      if (fresh) await recordBalances(env, itemId, accounts);
      const changes = added.length + modified.length + removed.length;
      let delivered = 1;
      const payload = { accounts, added, modified, removed };
      if (changes) delivered = await deliver(env, row, payload);
      const nextCursor = delivered ? cursor : start;
      await env.DB.prepare(`UPDATE items SET cursor = ?, last_sync_at = ?, accounts = ?,
          status = CASE WHEN status IN ('login_required', 'error') THEN 'ok' ELSE status END,
          error = CASE WHEN status IN ('login_required', 'error') THEN NULL ELSE error END, sync_lock = NULL WHERE item_id = ?`)
        .bind(nextCursor || "", now(), JSON.stringify(accounts), itemId).run();
      // A first sync (no cursor yet) is the account's history: no notifications for it.
      const queued = delivered && (added.length || modified.length) && start ? await queueSyncPush(env, row, payload) : false;
      return { itemId, added: added.length, modified: modified.length, removed: removed.length, delivered: !!delivered, queued };
    }
  } catch (e) {
    const code = e instanceof PlaidError ? e.code : "ERROR";
    const status = LOGIN_CODES.has(code) ? "login_required" : "error";
    await env.DB.prepare("UPDATE items SET status = ?, error = ?, sync_lock = NULL WHERE item_id = ?").bind(status, `${code}: ${String(e.message).slice(0, 200)}`, itemId).run();
    return { itemId, error: code };
  }
}

/* ---------- webhooks ---------- */

async function verificationKey(env, plaid, kid) {
  const cached = await meta(env, "wh_key:" + kid);
  if (cached) {
    const k = JSON.parse(cached);
    if (!k.expired_at) return k;
  }
  const res = await plaid("/webhook_verification_key/get", { key_id: kid });
  await setMeta(env, "wh_key:" + kid, JSON.stringify(res.key));
  return res.key;
}

/** Verify Plaid's signed webhook: ES256 JWT, fresh iat, and a SHA-256 of the exact body. */
export async function verifyWebhook(env, plaid, rawBody, jwt) {
  if (!jwt) throw new HttpError(401, "Missing Plaid-Verification");
  let header;
  try { header = jwtHeader(jwt); } catch { throw new HttpError(401, "Bad Plaid-Verification"); }
  if (header.alg !== "ES256" || !header.kid) throw new HttpError(401, "Bad Plaid-Verification");
  const key = await verificationKey(env, plaid, header.kid);
  if (key.expired_at) throw new HttpError(401, "Expired webhook key");
  let payload;
  try { payload = await verifyEs256(jwt, key); } catch { throw new HttpError(401, "Bad webhook signature"); }
  if (!payload.iat || Math.abs(now() / 1000 - payload.iat) > 300) throw new HttpError(401, "Stale webhook");
  if (!(await safeEqual(payload.request_body_sha256, await sha256Hex(rawBody)))) throw new HttpError(401, "Webhook body mismatch");
  return true;
}

export async function webhook(env, req, plaid, ctx) {
  const raw = await req.text();
  await verifyWebhook(env, plaid, raw, req.headers.get("Plaid-Verification"));
  let body;
  try { body = JSON.parse(raw); } catch { throw new HttpError(400, "Body must be JSON"); }
  const itemId = String(body.item_id || "");
  const row = itemId ? await env.DB.prepare("SELECT * FROM items WHERE item_id = ? AND status != 'removed'").bind(itemId).first() : null;
  if (!row) return { ok: true, ignored: true };
  const type = body.webhook_type; const code = body.webhook_code;
  await env.DB.prepare("UPDATE items SET last_webhook_at = ?, last_webhook_code = ? WHERE item_id = ?").bind(now(), `${type || "?"}:${code || "?"}`.slice(0, 60), itemId).run();
  await setMeta(env, "last_webhook_at", now());
  let action = "none";
  if (type === "TRANSACTIONS" && (code === "SYNC_UPDATES_AVAILABLE" || code === "INITIAL_UPDATE" || code === "HISTORICAL_UPDATE" || code === "DEFAULT_UPDATE")) {
    action = "sync";
    ctx?.waitUntil?.(syncItem(env, plaid, itemId).catch(() => {}));
  } else if (type === "ITEM") {
    if (code === "ERROR") {
      const ec = body.error?.error_code || "ERROR";
      await env.DB.prepare("UPDATE items SET status = ?, error = ? WHERE item_id = ?")
        .bind(LOGIN_CODES.has(ec) ? "login_required" : "error", `${ec}: ${String(body.error?.error_message || "").slice(0, 200)}`, itemId).run();
      action = "flagged";
    } else if (code === "WEBHOOK_UPDATE_ACKNOWLEDGED") {
      if (body.new_webhook_url) await env.DB.prepare("UPDATE items SET webhook_url = ? WHERE item_id = ?").bind(String(body.new_webhook_url), itemId).run();
      action = "noted";
    } else if (code === "PENDING_EXPIRATION" || code === "PENDING_DISCONNECT") {
      await env.DB.prepare("UPDATE items SET status = 'expiring', consent_expires_at = ?, error = ? WHERE item_id = ?")
        .bind(body.consent_expiration_time || null, code, itemId).run();
      action = "flagged";
    } else if (code === "USER_PERMISSION_REVOKED" || code === "USER_ACCOUNT_REVOKED") {
      await env.DB.prepare("UPDATE items SET status = 'login_required', error = ? WHERE item_id = ?").bind(code, itemId).run();
      action = "flagged";
    } else if (code === "LOGIN_REPAIRED") {
      await env.DB.prepare("UPDATE items SET status = 'ok', error = NULL, consent_expires_at = NULL WHERE item_id = ?").bind(itemId).run();
      action = "sync";
      ctx?.waitUntil?.(syncItem(env, plaid, itemId).catch(() => {}));
    } else if (code === "NEW_ACCOUNTS_AVAILABLE") {
      await env.DB.prepare("UPDATE items SET new_accounts = 1 WHERE item_id = ?").bind(itemId).run();
      action = "flagged";
    }
  }
  return { ok: true, action };
}

/* ---------- scheduled ---------- */

export const sendWaitingPushes = (env) => flushSyncPushes(env, { accountIndex: plaidAccountIndex });

export async function runScheduled(env, plaid) {
  try {
    const url = webhookUrl(env, null);
    if (url) {
      const all = (await env.DB.prepare("SELECT * FROM items WHERE status != 'removed' AND (webhook_url IS NULL OR webhook_url != ?)").bind(url).all()).results || [];
      for (const r of all) await ensureWebhook(env, plaid, r, url);
    }
    // Backup to webhooks: catch anything a missed webhook would have brought.
    const rows = (await env.DB.prepare("SELECT item_id FROM items WHERE status IN ('ok', 'expiring', 'error')").all()).results || [];
    for (const r of rows) await syncItem(env, plaid, r.item_id);
    await env.DB.prepare("DELETE FROM bank_inbox WHERE created_at < ? AND held = 0").bind(now() - INBOX_KEEP_DAYS * 86400000).run();
    await env.DB.prepare("DELETE FROM attempts WHERE at < ?").bind(now() - 86400000).run();
    await env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now()).run();
    await env.DB.prepare("DELETE FROM login_codes WHERE expires_at < ?").bind(now()).run();
    await env.DB.prepare("DELETE FROM link_sessions WHERE expires_at < ?").bind(now() - 86400000).run();
    await purgeDeletedBudgets(env);
    await purgeBalances(env);
    await setMeta(env, "last_cron_at", now());
    await setMeta(env, "last_cron_error", null);
  } catch (e) {
    await setMeta(env, "last_cron_error", String(e?.message || e).slice(0, 200));
  }
}
