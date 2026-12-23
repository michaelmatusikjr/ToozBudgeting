// Quiet sign-ups.
import { now, setMeta } from "./http.js";
import { appUrl, pushReady, sendAll } from "./notify.js";
import { householdPrefs } from "./pushprefs.js";

const DAY = 86400000;
const QUIET_MS = 60 * DAY;
const NOTICE_MS = 3 * DAY;
const PREFIX = "pushseen:";

const read = (v) => { try { return JSON.parse(v) || {}; } catch { return {}; } };

/** The app was opened on this device. Writes at most about once a day (D1's write limit). */
export async function markSeen(env, id) {
  const cur = read((await env.DB.prepare("SELECT v FROM meta WHERE k = ?").bind(PREFIX + id).first())?.v);
  if (!cur.warned && now() - cur.at < DAY - 3600000) return;
  await setMeta(env, PREFIX + id, JSON.stringify({ at: now() }));
}

/**
 * Run by the cron. Nothing is removed without its notice having been accepted NOTICE_MS earlier, except a signed-out
 * device, which gets no notifications anyway. A sign-up with no time yet starts counting now.
 */
export async function sweepQuiet(env, fetchImpl) {
  if (!pushReady(env)) return;
  const at = now();
  const subs = (await env.DB.prepare(`SELECT p.*, EXISTS (SELECT 1 FROM sessions x WHERE x.user_id = p.user_id
      AND x.household_id = p.household_id AND x.expires_at > ?) AS live FROM push_subs p LIMIT 500`).bind(at).all()).results || [];
  const seen = new Map(((await env.DB.prepare("SELECT k, v FROM meta WHERE k >= ? AND k < ?").bind(PREFIX, PREFIX + "\uffff").all()).results || [])
    .map((r) => [r.k.slice(PREFIX.length), read(r.v)]));
  // Notices go out on the evening run only, not at dawn.
  const evening = new Date(at).getUTCHours() >= 17;
  const prefs = new Map();
  for (const sub of subs) {
    const s = seen.get(sub.id);
    seen.delete(sub.id);
    if (!s?.at) { await setMeta(env, PREFIX + sub.id, JSON.stringify({ at })); continue; }
    const age = at - s.at;
    if (age < QUIET_MS - NOTICE_MS) continue;
    if (!prefs.has(sub.household_id)) prefs.set(sub.household_id, await householdPrefs(env, sub.household_id));
    if (prefs.get(sub.household_id).get(sub.user_id)?.pausedUntil > at) continue;
    if (age >= QUIET_MS && (!sub.live || (s.warned && at - s.warned >= NOTICE_MS))) {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM push_subs WHERE id = ?").bind(sub.id),
        env.DB.prepare("DELETE FROM meta WHERE k = ?").bind(PREFIX + sub.id),
      ]);
    } else if (sub.live && !s.warned && evening) {
      const sent = await sendAll(env, [[sub, {
        type: "bank-sync", count: 0, tag: "tz-quiet", url: appUrl(env),
        title: "Open ToozBudget to keep notifications",
        body: "It hasn’t been opened here in a while. In 3 days, notifications on this device stop until you open it.",
      }]], fetchImpl);
      if (sent) await setMeta(env, PREFIX + sub.id, JSON.stringify({ at: s.at, warned: at }));
    }
  }
  // Times left behind by sign-ups removed some other way.
  if (subs.length < 500) for (const id of seen.keys()) await env.DB.prepare("DELETE FROM meta WHERE k = ?").bind(PREFIX + id).run();
}
