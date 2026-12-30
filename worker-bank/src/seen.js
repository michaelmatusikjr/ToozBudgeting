// Per owner and budget: the alert switch, and how far they've been told (bubble put away) and have seen (on screen).
import { HttpError, now, readJson } from "./http.js";
import { budgetRole } from "./roles.js";

const MAX_BUDGETS = 20;
const id = (v) => Math.max(0, Math.floor(Number(v) || 0));

async function rowFor(env, hid, uid, bid) {
  const get = () => env.DB.prepare("SELECT seen_id, told_id, notify FROM activity_seen WHERE household_id = ? AND user_id = ? AND budget_id = ?").bind(hid, uid, bid).first();
  const row = await get();
  if (row) return row;
  await env.DB.prepare(
    `INSERT OR IGNORE INTO activity_seen (household_id, user_id, budget_id, seen_id, told_id, updated_at)
     SELECT ?1, ?2, ?3, top, top, ?4 FROM (SELECT COALESCE(MAX(id), 0) AS top FROM activity WHERE household_id = ?1 AND budget_id = ?3)`
  ).bind(hid, uid, bid, now()).run();
  return get();
}

async function countAfter(env, hid, uid, bid, mark) {
  const r = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM activity WHERE household_id = ? AND budget_id = ? AND id > ? AND source != 'bank' AND user_id != ?"
  ).bind(hid, bid, mark, uid).first();
  return Number(r?.n || 0);
}

export async function getSeen(env, url, session) {
  const asked = String(url.searchParams.get("budgets") || "").split(",").filter(Boolean).slice(0, MAX_BUDGETS);
  const hid = session.householdId, uid = session.user.id;
  const budgets = {};
  for (const bid of asked.filter((b) => budgetRole(session, b) === "owner")) {
    const row = await rowFor(env, hid, uid, bid);
    // Alerts off: nothing shows a count, so none is read (D1 daily read limit).
    const unseen = row.notify ? await countAfter(env, hid, uid, bid, row.seen_id) : 0;
    const untold = unseen && row.told_id > row.seen_id ? await countAfter(env, hid, uid, bid, row.told_id) : unseen;
    budgets[bid] = { seen: row.seen_id, told: row.told_id, unseen, untold, notify: !!row.notify };
  }
  return { budgets };
}

export async function markSeen(env, req, session) {
  const body = await readJson(req);
  const bid = String(body?.budget || "");
  if (!bid || budgetRole(session, bid) !== "owner") throw new HttpError(404, "Not found", { code: "NOT_FOUND" });
  const hid = session.householdId, uid = session.user.id;
  await rowFor(env, hid, uid, bid);
  await env.DB.prepare(
    "UPDATE activity_seen SET seen_id = MAX(seen_id, ?), told_id = MAX(told_id, ?), updated_at = ? WHERE household_id = ? AND user_id = ? AND budget_id = ?"
  ).bind(id(body.seen), Math.max(id(body.told), id(body.seen)), now(), hid, uid, bid).run();
  if (typeof body.notify === "boolean") {
    // Turning it on starts from now, so older changes don't pop up.
    await env.DB.prepare(
      `UPDATE activity_seen SET told_id = CASE WHEN ?1 = 1 AND notify = 0 THEN
         MAX(told_id, (SELECT COALESCE(MAX(id), 0) FROM activity WHERE household_id = ?2 AND budget_id = ?4)) ELSE told_id END,
       notify = ?1 WHERE household_id = ?2 AND user_id = ?3 AND budget_id = ?4`
    ).bind(body.notify ? 1 : 0, hid, uid, bid).run();
  }
  return { ok: true };
}
