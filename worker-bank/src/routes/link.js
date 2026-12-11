// Bank Worker: Plaid Link sessions, token exchange, listing, removing and repairing bank connections.
import { sealToken, openToken, randomToken } from "../crypto.js";
import { PlaidError, slimAccount } from "../plaid.js";
import { HttpError, now, readJson, meta, setMeta } from "../http.js";
import { requireAction } from "../auth.js";
import { householdRole, budgetRole } from "../roles.js";
import { DEFAULT_CAP, LINK_SESSION_MS, householdItem, itemView, plaidAccountIndex, webhookUrl } from "./config.js";
import { syncItem } from "./sync.js";

export async function linkToken(env, req, plaid, session) {
  requireAction(session, "bank.manage", "Only a household owner can connect banks");
  const body = await readJson(req);
  const cap = Number(env.ITEM_CAP || DEFAULT_CAP);
  const request = {
    client_name: "ToozBudgeting",
    language: "en",
    country_codes: ["US"],
    user: { client_user_id: session.householdId },
    webhook: webhookUrl(env, req),
  };
  let mode = "create";
  if (body.itemId) {
    const row = await householdItem(env, session, body.itemId);
    request.access_token = await openToken(env.TOKEN_ENC_KEY, row.item_id, row.access_enc);
    if (row.new_accounts || body.accountSelection) request.update = { account_selection_enabled: true };
    mode = "update";
  } else {
    const used = Number(await meta(env, "items_created") || 0);
    if (used >= cap) throw new HttpError(409, `All ${cap} free bank logins are used. Use Reconnect on an existing bank instead.`, { used, cap });
    request.products = ["transactions"];
    request.transactions = { days_requested: Math.max(1, Math.min(730, Number(env.DAYS_REQUESTED || 30))) };
  }
  if (env.REDIRECT_URI) request.redirect_uri = env.REDIRECT_URI;
  let res; let oauthRedirect = !!request.redirect_uri; let warning = null;
  try {
    res = await plaid("/link/token/create", request);
  } catch (e) {
    if (request.redirect_uri && e instanceof PlaidError && /redirect/i.test(e.message)) {
      delete request.redirect_uri;
      oauthRedirect = false;
      warning = "The OAuth redirect URI isn’t registered in the Plaid dashboard yet, so banks that sign in on their own site may not finish on a phone.";
      res = await plaid("/link/token/create", request);
    } else throw e;
  }
  // Keep the session server-side: a bank's sign-in (Chase OAuth) can return in another browser (the iPhone
  // home-screen app's return opens in Safari), which needs the same link token to finish.
  const id = "l_" + randomToken(12);
  await env.DB.prepare(`INSERT INTO link_sessions (id, household_id, user_id, link_token_enc, mode, item_id, status, oauth_redirect, created_at, updated_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?)`)
    .bind(id, session.householdId, session.user.id, await sealToken(env.TOKEN_ENC_KEY, "link:" + id, res.link_token), mode, body.itemId ? String(body.itemId) : null,
      oauthRedirect ? 1 : 0, now(), now(), now() + LINK_SESSION_MS).run();
  console.log("link_token", JSON.stringify({ mode, oauthRedirect, linkSession: id }));
  return { linkToken: res.link_token, expiration: res.expiration, mode, oauthRedirect, warning, linkSessionId: id };
}

function linkSessionView(row) {
  let result = null;
  try { result = row.result ? JSON.parse(row.result) : null; } catch { result = null; }
  return { id: row.id, mode: row.mode, itemId: row.item_id || null, status: row.status, result, createdAt: row.created_at, expiresAt: row.expires_at };
}

/** GET /bank/link/pending: the household's latest unfinished Link session, with its link token, to resume after a bank OAuth return. */
export async function pendingLink(env, session) {
  requireAction(session, "bank.manage", "Only a household owner can connect banks");
  const row = await env.DB.prepare("SELECT * FROM link_sessions WHERE household_id = ? AND status IN ('open', 'oauth') AND expires_at > ? ORDER BY created_at DESC LIMIT 1")
    .bind(session.householdId, now()).first();
  if (!row) throw new HttpError(404, "There’s no bank connection waiting to finish. Start again from Settings › Bank sync.", { code: "LINK_NOT_FOUND" });
  return { link: { ...linkSessionView(row), linkToken: await openToken(env.TOKEN_ENC_KEY, "link:" + row.id, row.link_token_enc) } };
}

/** GET /bank/link/<id>: status only (the app polls it while Link waits on a bank sign-in elsewhere). */
export async function linkStatus(env, session, id) {
  requireAction(session, "bank.view");
  const row = await env.DB.prepare("SELECT * FROM link_sessions WHERE id = ? AND household_id = ?").bind(String(id), session.householdId).first();
  if (!row) throw new HttpError(404, "Unknown bank connection", { code: "LINK_NOT_FOUND" });
  return { link: linkSessionView(row) };
}

/** POST /bank/link/<id>/event { status: "oauth" | "exited", reason }: Link's progress, for status checks and logs. */
export async function linkEvent(env, req, session, id) {
  requireAction(session, "bank.manage", "Only a household owner can connect banks");
  const body = await readJson(req);
  const status = ["oauth", "exited"].includes(body.status) ? body.status : null;
  if (!status) throw new HttpError(400, "status must be oauth or exited");
  await env.DB.prepare("UPDATE link_sessions SET status = ?, result = COALESCE(?, result), updated_at = ? WHERE id = ? AND household_id = ? AND status IN ('open', 'oauth')")
    .bind(status, body.reason ? JSON.stringify({ reason: String(body.reason).slice(0, 120) }) : null, now(), String(id), session.householdId).run();
  console.log("link_event", JSON.stringify({ id, status, reason: body.reason || null }));
  return linkStatus(env, session, id);
}

async function finishLinkSession(env, session, id, result) {
  if (!id) return;
  await env.DB.prepare("UPDATE link_sessions SET status = 'done', result = ?, updated_at = ? WHERE id = ? AND household_id = ?")
    .bind(JSON.stringify(result), now(), String(id), session.householdId).run();
}

export async function exchange(env, req, plaid, ctx, session) {
  requireAction(session, "bank.manage", "Only a household owner can connect banks");
  const body = await readJson(req);
  const publicToken = String(body.publicToken || "");
  if (!publicToken) throw new HttpError(400, "publicToken is required");
  const inst = body.institution || {};
  const ex = await plaid("/item/public_token/exchange", { public_token: publicToken });
  const itemId = ex.item_id;
  const accessToken = ex.access_token;
  const prior = await env.DB.prepare("SELECT item_id, household_id FROM items WHERE item_id = ?").bind(itemId).first();
  if (prior && prior.household_id && prior.household_id !== session.householdId) throw new HttpError(409, "That bank login belongs to another household");
  if (!prior) await setMeta(env, "items_created", Number(await meta(env, "items_created") || 0) + 1);
  const dupe = inst.institution_id
    ? await env.DB.prepare("SELECT item_id, institution_name FROM items WHERE institution_id = ? AND household_id = ? AND status != 'removed' AND item_id != ?").bind(String(inst.institution_id), session.householdId, itemId).first()
    : null;
  if (dupe) {
    try { await plaid("/item/remove", { access_token: accessToken }); } catch { /* best effort */ }
    throw new HttpError(409, `${dupe.institution_name || "That bank"} is already connected. Use Reconnect on it instead.`, { itemId: dupe.item_id });
  }
  let accounts = [];
  try { accounts = (await plaid("/accounts/get", { access_token: accessToken })).accounts || []; }
  catch { accounts = Array.isArray(body.accounts) ? body.accounts.map((a) => ({ account_id: a.id, name: a.name, mask: a.mask, type: a.type, subtype: a.subtype })) : []; }
  const sealed = await sealToken(env.TOKEN_ENC_KEY, itemId, accessToken);
  await env.DB.prepare(`INSERT INTO items (item_id, household_id, institution_id, institution_name, access_enc, cursor, status, accounts, created_at, added_by)
    VALUES (?, ?, ?, ?, ?, '', 'ok', ?, ?, ?)
    ON CONFLICT(item_id) DO UPDATE SET access_enc = excluded.access_enc, status = 'ok', error = NULL, accounts = excluded.accounts, household_id = excluded.household_id`)
    .bind(itemId, session.householdId, inst.institution_id ? String(inst.institution_id) : null, String(inst.name || "Bank").slice(0, 80), sealed, JSON.stringify(accounts.map(slimAccount)), now(), session.user.id).run();
  // Link set the webhook from the link token; record it so the cron doesn't re-register it.
  await env.DB.prepare("UPDATE items SET webhook_url = ? WHERE item_id = ?").bind(webhookUrl(env, req), itemId).run();
  const row = await env.DB.prepare("SELECT * FROM items WHERE item_id = ?").bind(itemId).first();
  ctx?.waitUntil?.(syncItem(env, plaid, itemId).catch(() => {}));
  await finishLinkSession(env, session, body.linkSessionId, { itemId, institution: row.institution_name });
  return { item: itemView(row) };
}

export async function listItems(env, session) {
  requireAction(session, "bank.view");
  const rows = (await env.DB.prepare("SELECT * FROM items WHERE household_id = ? AND status != 'removed' ORDER BY created_at").bind(session.householdId).all()).results || [];
  let visible = rows;
  const index = householdRole(session) === "owner" ? null : await plaidAccountIndex(env, session.householdId);
  if (index) {
    visible = rows.filter((row) => {
      let accounts = [];
      try { accounts = JSON.parse(row.accounts || "[]"); } catch { accounts = []; }
      const ids = accounts.map((a) => a.account_id || a.id).filter(Boolean);
      if (row.item_id) ids.push(row.item_id);
      return ids.some((id) => {
        const budgets = index.mentioned.get(id);
        return budgets && [...budgets].some((b) => budgetRole(session, b) != null);
      });
    });
  }
  return {
    items: visible.map((row) => {
      const view = itemView(row);
      if (!index) return view;
      view.accounts = (view.accounts || []).filter((a) => {
        const budgets = index.mentioned.get(a.id);
        return budgets && [...budgets].some((b) => budgetRole(session, b) != null);
      });
      return view;
    }),
    used: Number(await meta(env, "items_created") || 0),
    cap: Number(env.ITEM_CAP || DEFAULT_CAP),
    canManage: householdRole(session) === "owner",
  };
}

export async function removeItem(env, plaid, session, itemId) {
  requireAction(session, "bank.manage", "Only a household owner can disconnect banks");
  const row = await householdItem(env, session, itemId);
  try {
    await plaid("/item/remove", { access_token: await openToken(env.TOKEN_ENC_KEY, row.item_id, row.access_enc) });
  } catch (e) {
    if (!(e instanceof PlaidError) || !/ITEM_NOT_FOUND|INVALID_ACCESS_TOKEN/.test(e.code)) throw e;
  }
  await env.DB.prepare("UPDATE items SET status = 'removed', access_enc = '', cursor = NULL WHERE item_id = ?").bind(itemId).run();
  return { ok: true };
}

/** After Reconnect (Link update mode) succeeds, clear the flags and pull anything that was waiting. */
export async function repaired(env, plaid, session, itemId, ctx, req) {
  requireAction(session, "bank.manage", "Only a household owner can reconnect banks");
  let body = {};
  try { body = req ? await readJson(req) : {}; } catch { body = {}; }
  const row = await householdItem(env, session, itemId);
  let accounts = null;
  try {
    const res = await plaid("/accounts/get", { access_token: await openToken(env.TOKEN_ENC_KEY, row.item_id, row.access_enc) });
    accounts = JSON.stringify((res.accounts || []).map(slimAccount));
  } catch { /* keep what we had */ }
  await env.DB.prepare("UPDATE items SET status = 'ok', error = NULL, new_accounts = 0, consent_expires_at = NULL, accounts = COALESCE(?, accounts) WHERE item_id = ?").bind(accounts, itemId).run();
  ctx?.waitUntil?.(syncItem(env, plaid, itemId).catch(() => {}));
  const next = await env.DB.prepare("SELECT * FROM items WHERE item_id = ?").bind(itemId).first();
  await finishLinkSession(env, session, body.linkSessionId, { itemId, institution: next.institution_name, repaired: true });
  return { item: itemView(next) };
}
