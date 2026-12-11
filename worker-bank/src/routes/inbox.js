// Bank Worker: sync-now, the encrypted inbox and acks.
import { sealToken, openToken } from "../crypto.js";
import { now, readJson } from "../http.js";
import { requireAction } from "../auth.js";
import { canTakeBankBatch } from "../roles.js";
import { CHUNK, CLAIM_MS, MAX_ACK_BYTES, SYNC_NOW_GAP_MS, batchTargets, ensureWebhook, householdItem, inboxAad, plaidAccountIndex, webhookUrl } from "./config.js";
import { syncItem } from "./sync.js";

export async function syncNow(env, req, plaid, session) {
  requireAction(session, "bank.apply", "You have view-only access");
  const body = await readJson(req);
  const rows = body.itemId
    ? [await householdItem(env, session, body.itemId)]
    : ((await env.DB.prepare("SELECT * FROM items WHERE household_id = ? AND status != 'removed'").bind(session.householdId).all()).results || []);
  const results = [];
  for (const row of rows) {
    await ensureWebhook(env, plaid, row, webhookUrl(env, req));
    if (row.last_sync_at && now() - row.last_sync_at < SYNC_NOW_GAP_MS) { results.push({ itemId: row.item_id, skipped: "recent" }); continue; }
    results.push(await syncItem(env, plaid, row.item_id));
  }
  return { results };
}

/**
 * GET /bank/inbox: claim up to 20 waiting batches for this session for 2 minutes, so two devices don't
 * apply the same bank transactions at once. Batches come back decrypted, over TLS, to a signed-in member.
 */
export async function inbox(env, session) {
  requireAction(session, "bank.apply", "You have view-only access");
  const hid = session.householdId;
  const sid = session.sessionId;
  const index = await plaidAccountIndex(env, hid);
  const batches = [];
  const skip = []; // batches this person can't take: left for someone who can
  // Claim in pages so batches this person can't take never hide the rest.
  for (let page = 0; page < 10 && batches.length < 20; page++) {
    await env.DB.prepare(`UPDATE bank_inbox SET claimed_by = ?, claim_until = ? WHERE id IN (
        SELECT id FROM bank_inbox WHERE household_id = ? AND (claim_until IS NULL OR claim_until < ? OR claimed_by = ?)
          AND id NOT IN (SELECT value FROM json_each(?)) ORDER BY id LIMIT ?)`)
      .bind(sid, now() + CLAIM_MS, hid, now(), sid, JSON.stringify(skip), 20 - batches.length).run();
    const rows = (await env.DB.prepare(`SELECT id, item_id, created_at, enc, held FROM bank_inbox
        WHERE household_id = ? AND claimed_by = ? AND claim_until > ? AND id NOT IN (SELECT value FROM json_each(?)) ORDER BY id`)
      .bind(hid, sid, now(), JSON.stringify([...skip, ...batches.map((b) => b.id)])).all()).results || [];
    if (!rows.length) break;
    const release = [];
    for (const r of rows) {
      let batch;
      try { batch = JSON.parse(await openToken(env.TOKEN_ENC_KEY, inboxAad(hid), r.enc)); }
      catch { await env.DB.prepare("DELETE FROM bank_inbox WHERE id = ?").bind(r.id).run(); continue; }
      const { budgetIds, unmapped } = batchTargets(batch, index);
      if (canTakeBankBatch(session, budgetIds, unmapped)) batches.push({ id: r.id, itemId: r.item_id, createdAt: r.created_at, held: !!r.held, batch });
      else { release.push(r.id); skip.push(r.id); }
    }
    if (release.length) {
      await env.DB.prepare("UPDATE bank_inbox SET claimed_by = NULL, claim_until = NULL WHERE household_id = ? AND claimed_by = ? AND id IN (SELECT value FROM json_each(?))")
        .bind(hid, sid, JSON.stringify(release)).run();
    }
  }
  const waiting = (await env.DB.prepare("SELECT COUNT(*) AS n FROM bank_inbox WHERE household_id = ? AND id NOT IN (SELECT value FROM json_each(?))")
    .bind(hid, JSON.stringify(skip)).first())?.n || 0;
  return { batches, more: waiting > batches.length };
}

/**
 * POST /bank/ack { ids, release, held }. Held batches (accounts with no home yet) go back to the household inbox.
 * Only batches this session claimed count, and a held batch is rebuilt from their own transactions, so a
 * device can hold back part of what it was given but never add to it.
 */
export async function ack(env, req, session) {
  requireAction(session, "bank.apply", "You have view-only access");
  const body = await readJson(req, MAX_ACK_BYTES);
  const hid = session.householdId;
  const sid = session.sessionId;
  const nums = (a) => (Array.isArray(a) ? a : []).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 200);
  const ids = nums(body.ids);
  const release = nums(body.release);
  const heldIn = (Array.isArray(body.held) ? body.held : []).slice(0, 50);
  const owned = ids.length
    ? (await env.DB.prepare("SELECT id, item_id, enc FROM bank_inbox WHERE household_id = ? AND claimed_by = ? AND id IN (SELECT value FROM json_each(?))")
      .bind(hid, sid, JSON.stringify(ids)).all()).results || []
    : [];
  const ownedIds = owned.map((r) => r.id);
  // What the acked batches contained, per item: the only things a held batch may carry.
  const given = new Map();
  for (const r of owned) {
    let batch;
    try { batch = JSON.parse(await openToken(env.TOKEN_ENC_KEY, inboxAad(hid), r.enc)); } catch { continue; }
    const key = String(batch.itemId ?? r.item_id ?? "");
    const g = given.get(key) || { itemId: batch.itemId ?? r.item_id ?? null, institution: batch.institution, accounts: batch.accounts, added: new Map(), modified: new Map(), removed: new Map() };
    for (const k of ["added", "modified", "removed"]) for (const t of batch[k] || []) if (t?.transaction_id) g[k].set(String(t.transaction_id), t);
    given.set(key, g);
  }
  const held = [];
  for (const b of heldIn) {
    if (!b || typeof b !== "object") continue;
    const g = given.get(String(b.itemId ?? ""));
    if (!g) continue;
    const pick = (k) => (Array.isArray(b[k]) ? b[k] : []).map((t) => g[k].get(String(t?.transaction_id))).filter(Boolean);
    const out = { v: 1, itemId: g.itemId, institution: g.institution, accounts: g.accounts, added: pick("added"), modified: pick("modified"), removed: pick("removed"), at: now() };
    if (out.added.length || out.modified.length || out.removed.length) held.push(out);
  }
  const stmts = [];
  if (ownedIds.length) stmts.push(env.DB.prepare("DELETE FROM bank_inbox WHERE household_id = ? AND claimed_by = ? AND id IN (SELECT value FROM json_each(?))").bind(hid, sid, JSON.stringify(ownedIds)));
  if (release.length) stmts.push(env.DB.prepare("UPDATE bank_inbox SET claimed_by = NULL, claim_until = NULL WHERE household_id = ? AND claimed_by = ? AND id IN (SELECT value FROM json_each(?))").bind(hid, sid, JSON.stringify(release)));
  for (const b of held) {
    stmts.push(env.DB.prepare("INSERT INTO bank_inbox (household_id, item_id, created_at, enc, held) VALUES (?, ?, ?, ?, 1)")
      .bind(hid, b.itemId ? String(b.itemId) : null, now(), await sealToken(env.TOKEN_ENC_KEY, inboxAad(hid), JSON.stringify(b))));
  }
  if (stmts.length) await env.DB.batch(stmts);
  return { ok: true, acked: ownedIds.length, released: release.length, held: held.length };
}

export async function deliver(env, itemRow, payload) {
  const hid = itemRow.household_id;
  if (!hid) return 0;
  const all = [
    ...payload.added.map((t) => ["added", t]),
    ...payload.modified.map((t) => ["modified", t]),
    ...payload.removed.map((t) => ["removed", t]),
  ];
  const stmts = [];
  for (let i = 0; i < Math.max(1, all.length); i += CHUNK) {
    const part = all.slice(i, i + CHUNK);
    const chunk = {
      v: 1,
      itemId: itemRow.item_id,
      institution: itemRow.institution_name,
      accounts: payload.accounts,
      added: part.filter((x) => x[0] === "added").map((x) => x[1]),
      modified: part.filter((x) => x[0] === "modified").map((x) => x[1]),
      removed: part.filter((x) => x[0] === "removed").map((x) => x[1]),
      at: now(),
    };
    stmts.push(env.DB.prepare("INSERT INTO bank_inbox (household_id, item_id, created_at, enc, held) VALUES (?, ?, ?, ?, 0)")
      .bind(hid, itemRow.item_id, now(), await sealToken(env.TOKEN_ENC_KEY, inboxAad(hid), JSON.stringify(chunk))));
  }
  await env.DB.batch(stmts);
  return 1;
}
