/**
 * toozbudgeting-bank: household accounts, shared budget sync, and Plaid bank sync for ToozBudget.
 *
 * People sign in with Google (see auth.js). Each person is a member of one household with a role
 * (owner or member; see roles.js). The household's budget is stored as records and synced with
 * last-write-wins per record (see sync.js).
 *
 * Bank sync: this Worker holds the Plaid access tokens (encrypted with TOKEN_ENC_KEY), follows Plaid's
 * /transactions/sync cursor for each bank login, and drops new transactions into the household's bank inbox
 * (encrypted at rest with TOKEN_ENC_KEY). One signed-in device claims a batch, applies it to the shared
 * budget, pushes the result, and acks. Only owners can connect, reconnect, or remove banks.
 */
import { plaidClient, PlaidError } from "./plaid.js";
import { HttpError, corsHeaders, json } from "./http.js";
import { peekInvite } from "./auth.js";
import { authSession, signInGoogle, signInRedirect, redeemCode, signOut, meView, updateMe, listMembers, listHouseholdLog, createInvite, revokeInvite, updateMember, removeMember, renameHousehold, signInStart, inviteInfo, listBudgetAccess, setBudgetAccess, isDbLimit, dbLimitError } from "./auth.js";
import { push, pull } from "./sync.js";
import { askable } from "./asks.js";
import { listActivity, activityCsv, listDeletedBudgets } from "./activity.js";
import { getSeen, markSeen } from "./seen.js";
import { pushPrefs } from "./pushprefs.js";
import { PUSH_CRON, pushKey, pushStatus, pushSubscribe, pushUnsubscribe, pushTest } from "./notify.js";
import { sweepQuiet } from "./pushquiet.js";
import { authConfig, health } from "./routes/config.js";
import { exchange, linkEvent, linkStatus, linkToken, listItems, pendingLink, removeItem, repaired } from "./routes/link.js";
import { ack, inbox, syncNow } from "./routes/inbox.js";
import { runScheduled, sendWaitingPushes, webhook } from "./routes/sync.js";

// Old apps still call these; answer clearly instead of "Not found".
const GONE_PASSWORD = /^\/(auth\/password(\/salt)?|auth\/join|me\/login|household\/members\/[^/]+\/reset-link)$/;

/* ---------- router ---------- */

export function makeHandler({ fetchImpl } = {}) {
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  return async function handle(req, env, ctx) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const cors = corsHeaders(env, req);
    const origin = req.headers.get("Origin");
    const m = req.method;
    if (m === "OPTIONS") return new Response(null, { status: Object.keys(cors).length ? 204 : 403, headers: cors });
    try {
      const plaid = plaidClient(env, doFetch);
      if ((path === "/plaid/webhook" || path === "/bank/webhook") && m === "POST") return json(await webhook(env, req, plaid, ctx));
      if (path === "/auth/google/redirect" && m === "POST") return await signInRedirect(env, req, doFetch);
      if (path === "/auth/google/start" && m === "GET") return await signInStart(env, req);
      if (origin && !Object.keys(cors).length) throw new HttpError(403, "Origin not allowed");
      if ((path === "/" || path === "/health" || path === "/bank/health") && m === "GET") return json(await health(env, req), 200, cors);
      if (path === "/auth/config" && m === "GET") return json(authConfig(env), 200, cors);
      if (path === "/auth/google" && m === "POST") return json(await signInGoogle(env, req, doFetch), 200, cors);
      if (path === "/auth/redeem" && m === "POST") return json(await redeemCode(env, req), 200, cors);
      if (GONE_PASSWORD.test(path)) throw new HttpError(410, "Sign-in with a username and password was removed. Use Sign in with Google.", { code: "PASSWORDS_REMOVED" });
      if (path === "/auth/invite/peek" && m === "POST") return json(await peekInvite(env, req), 200, cors);
      if (/^\/auth\/invite\/[^/]+$/.test(path) && m === "GET") return json(await inviteInfo(env, decodeURIComponent(path.split("/")[3])), 200, cors);
      if (path === "/push/key" && m === "GET") return json(pushKey(env), 200, cors);
      if (path === "/bank/pair") throw new HttpError(410, "Pairing was replaced by Sign in with Google. Update the app.");
      const s = await authSession(env, req);
      let out;
      if (path === "/me" && m === "GET") out = await meView(env, s);
      else if (path === "/me" && m === "PATCH") out = await updateMe(env, req, s);
      else if (path === "/auth/logout" && m === "POST") out = await signOut(env, s, url.searchParams.get("all") === "1");
      else if (path === "/household" && m === "PATCH") out = await renameHousehold(env, req, s);
      else if (path === "/household/members" && m === "GET") out = await listMembers(env, s);
      else if (path === "/household/log" && m === "GET") out = await listHouseholdLog(env, s);
      else if (/^\/household\/members\/[^/]+$/.test(path) && m === "PATCH") out = await updateMember(env, req, s, decodeURIComponent(path.split("/")[3]));
      else if (/^\/household\/members\/[^/]+$/.test(path) && m === "DELETE") out = await removeMember(env, s, decodeURIComponent(path.split("/")[3]));
      else if (path === "/household/invites" && m === "POST") out = await createInvite(env, req, s);
      else if (/^\/household\/invites\/[^/]+$/.test(path) && m === "DELETE") out = await revokeInvite(env, s, decodeURIComponent(path.split("/")[3]));
      else if (path === "/budgets/deleted" && m === "GET") out = await listDeletedBudgets(env, s);
      else if (/^\/budgets\/[^/]+\/askable$/.test(path) && m === "GET") out = await askable(env, s, decodeURIComponent(path.split("/")[2]));
      else if (/^\/budgets\/[^/]+\/access$/.test(path) && m === "GET") out = await listBudgetAccess(env, s, decodeURIComponent(path.split("/")[2]));
      else if (/^\/budgets\/[^/]+\/access$/.test(path) && m === "PUT") out = await setBudgetAccess(env, req, s, decodeURIComponent(path.split("/")[2]));
      else if (/^\/budgets\/[^/]+\/activity\.csv$/.test(path) && m === "GET") {
        const csv = await activityCsv(env, url, s, decodeURIComponent(path.split("/")[2]));
        return new Response(csv.body, { status: 200, headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${csv.filename}"`, "Cache-Control": "no-store", ...cors } });
      }
      else if (/^\/budgets\/[^/]+\/activity$/.test(path) && m === "GET") out = await listActivity(env, url, s, decodeURIComponent(path.split("/")[2]));
      else if (path === "/activity/seen" && m === "GET") out = await getSeen(env, url, s);
      else if (path === "/activity/seen" && m === "POST") out = await markSeen(env, req, s);
      else if (path === "/sync/pull" && m === "GET") out = await pull(env, url, s);
      else if (path === "/sync/push" && m === "POST") out = await push(env, req, s);
      else if (path === "/bank/link-token" && m === "POST") out = await linkToken(env, req, plaid, s);
      else if (path === "/bank/exchange" && m === "POST") out = await exchange(env, req, plaid, ctx, s);
      else if (path === "/bank/items" && m === "GET") out = await listItems(env, s);
      else if (/^\/bank\/items\/[^/]+\/repaired$/.test(path) && m === "POST") out = await repaired(env, plaid, s, decodeURIComponent(path.split("/")[3]), ctx, req);
      else if (path.startsWith("/bank/items/") && m === "DELETE") out = await removeItem(env, plaid, s, decodeURIComponent(path.slice(12)));
      else if (path === "/bank/link/pending" && m === "GET") out = await pendingLink(env, s);
      else if (/^\/bank\/link\/l_[\w-]+$/.test(path) && m === "GET") out = await linkStatus(env, s, path.split("/")[3]);
      else if (/^\/bank\/link\/l_[\w-]+\/event$/.test(path) && m === "POST") out = await linkEvent(env, req, s, path.split("/")[3]);
      else if (path === "/bank/sync" && m === "POST") out = await syncNow(env, req, plaid, s);
      else if (path === "/bank/inbox" && m === "GET") out = await inbox(env, s);
      else if (path === "/bank/ack" && m === "POST") out = await ack(env, req, s);
      else if (path === "/push/status" && m === "POST") out = await pushStatus(env, req, s);
      else if (path === "/push/subscribe" && m === "POST") out = await pushSubscribe(env, req, s);
      else if (path === "/push/unsubscribe" && m === "POST") out = await pushUnsubscribe(env, req, s);
      else if (path === "/push/prefs" && m === "POST") out = await pushPrefs(env, req, s);
      else if (path === "/push/test" && m === "POST") out = await pushTest(env, s, env.PUSH_FETCH);
      else throw new HttpError(404, "Not found");
      return json(out, 200, cors);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, ...(e.extra || {}) }, e.status, cors);
      console.log("server_error", path, String(e?.stack || e).slice(0, 500));
      if (isDbLimit(e)) { const lim = dbLimitError(); return json({ error: lim.message, ...lim.extra }, lim.status, cors); }
      if (e instanceof PlaidError) return json({ error: e.message, code: e.code, requestId: e.requestId }, 502, cors);
      return json({ error: "Server error" }, 500, cors);
    }
  };
}

const handle = makeHandler();

export default {
  fetch: (req, env, ctx) => handle(req, env, ctx),
  scheduled: (event, env, ctx) => {
    if (event.cron === PUSH_CRON) { ctx.waitUntil(sendWaitingPushes(env)); return; }
    ctx.waitUntil(runScheduled(env, plaidClient(env)));
    ctx.waitUntil(sweepQuiet(env).catch((e) => console.log("quiet_error", String(e?.message || e).slice(0, 200))));
  },
};
export { webhookUrl, ensureWebhook } from "./routes/config.js";
export { syncItem, verifyWebhook, runScheduled } from "./routes/sync.js";
