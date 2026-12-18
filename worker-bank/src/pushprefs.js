// Per-person bank push preferences: a pause and budgets that don't push (the bell still lists them). Stored in `meta`.
import { HttpError, readJson, setMeta } from "./http.js";

const prefKey = (hid, uid) => `pushprefs:${hid}:${uid}`;
const MAX_MUTED = 100;

export function cleanPrefs(raw) {
  let p = raw;
  if (typeof p === "string") { try { p = JSON.parse(p); } catch { p = null; } }
  const until = Number(p?.pausedUntil);
  const muted = Array.isArray(p?.muted) ? [...new Set(p.muted.filter((x) => typeof x === "string" && x.length <= 80))].slice(0, MAX_MUTED) : [];
  return { pausedUntil: Number.isFinite(until) && until > 0 ? Math.floor(until) : 0, muted };
}

/** POST /push/prefs: no fields reads; `pausedUntil` (ms, 0 = not paused) and/or `muted` (budget ids) change them. */
export async function pushPrefs(env, req, s) {
  const b = await readJson(req);
  const k = prefKey(s.householdId, s.user.id);
  const cur = cleanPrefs((await env.DB.prepare("SELECT v FROM meta WHERE k = ?").bind(k).first())?.v);
  if (b?.muted !== undefined && !Array.isArray(b.muted)) throw new HttpError(400, "muted must be a list");
  if (b?.pausedUntil === undefined && b?.muted === undefined) return cur;
  const next = cleanPrefs({ pausedUntil: b.pausedUntil ?? cur.pausedUntil, muted: b.muted ?? cur.muted });
  await setMeta(env, k, JSON.stringify(next));
  return next;
}

/** Every person's prefs in a household: userId → prefs. One range read on meta's primary key. */
export async function householdPrefs(env, hid) {
  const lo = `pushprefs:${hid}:`;
  const rows = (await env.DB.prepare("SELECT k, v FROM meta WHERE k >= ? AND k < ?").bind(lo, lo + "\uffff").all()).results || [];
  return new Map(rows.map((r) => [r.k.slice(lo.length), cleanPrefs(r.v)]));
}

/** Does this person's push for a transaction in these budgets get through? Unlinked accounts (no budgets) always do. */
export function wantsPush(prefs, budgetIds, at) {
  if (!prefs) return true;
  if (prefs.pausedUntil > at) return false;
  if (!budgetIds.length || !prefs.muted.length) return true;
  return budgetIds.some((b) => !prefs.muted.includes(b));
}
