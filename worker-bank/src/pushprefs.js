// Per-person push preferences: a pause, which kinds are off, and budgets whose bank syncs don't push. Stored in `meta`.
import { HttpError, readJson, setMeta } from "./http.js";

const prefKey = (hid, uid) => `pushprefs:${hid}:${uid}`;
const MAX_MUTED = 100;

export function cleanPrefs(raw) {
  let p = raw;
  if (typeof p === "string") { try { p = JSON.parse(p); } catch { p = null; } }
  const until = Number(p?.pausedUntil);
  const muted = Array.isArray(p?.muted) ? [...new Set(p.muted.filter((x) => typeof x === "string" && x.length <= 80))].slice(0, MAX_MUTED) : [];
  return { pausedUntil: Number.isFinite(until) && until > 0 ? Math.floor(until) : 0, muted, bank: p?.bank !== false, asks: p?.asks !== false };
}

/** POST /push/prefs: no fields reads; `pausedUntil` (ms, 0 = not paused) and/or `muted` (budget ids), `bank` and/or `asks` (on/off) change them. */
export async function pushPrefs(env, req, s) {
  const b = await readJson(req);
  const k = prefKey(s.householdId, s.user.id);
  const cur = cleanPrefs((await env.DB.prepare("SELECT v FROM meta WHERE k = ?").bind(k).first())?.v);
  if (b?.muted !== undefined && !Array.isArray(b.muted)) throw new HttpError(400, "muted must be a list");
  const given = (v, was) => (typeof v === "boolean" ? v : was);
  if (["pausedUntil", "muted", "bank", "asks"].every((f) => b?.[f] === undefined)) return cur;
  const next = cleanPrefs({ pausedUntil: b.pausedUntil ?? cur.pausedUntil, muted: b.muted ?? cur.muted, bank: given(b.bank, cur.bank), asks: given(b.asks, cur.asks) });
  await setMeta(env, k, JSON.stringify(next));
  return next;
}

/** Every person's prefs in a household: userId → prefs. One range read on meta's primary key. */
export async function householdPrefs(env, hid) {
  const lo = `pushprefs:${hid}:`;
  const rows = (await env.DB.prepare("SELECT k, v FROM meta WHERE k >= ? AND k < ?").bind(lo, lo + "\uffff").all()).results || [];
  return new Map(rows.map((r) => [r.k.slice(lo.length), cleanPrefs(r.v)]));
}

/** Does this person's bank-sync push for a transaction in these budgets get through? Unlinked accounts (no budgets) always do. */
export function wantsPush(prefs, budgetIds, at) {
  if (!prefs) return true;
  if (prefs.bank === false || prefs.pausedUntil > at) return false;
  if (!budgetIds.length || !prefs.muted.length) return true;
  return budgetIds.some((b) => !prefs.muted.includes(b));
}
