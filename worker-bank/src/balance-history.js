// Silent trial (Dec 22): keeps what each bank reported, by date, for tools/balance-trial.mjs. Remove when the trial ends.
import { now } from "./http.js";

const PREFIX = "balhist:";
const KEEP_DAYS = 45;
const MAX_PER_DAY = 24;
const day = (ms) => new Date(ms).toISOString().slice(0, 10);

/** One meta row per bank login per UTC day; a reading is added only when a balance changed. Never fails a sync. */
export async function recordBalances(env, itemId, accounts) {
  try {
    const at = now();
    const b = {};
    for (const a of accounts || []) if (a.balances?.current != null) b[a.account_id] = [a.balances.current, a.balances.available ?? null];
    if (!Object.keys(b).length) return;
    const k = `${PREFIX}${day(at)}:${itemId}`;
    const list = JSON.parse((await env.DB.prepare("SELECT v FROM meta WHERE k = ?").bind(k).first())?.v || "[]");
    if (list.length >= MAX_PER_DAY || JSON.stringify(list.at(-1)?.b) === JSON.stringify(b)) return;
    list.push({ at, b });
    await env.DB.prepare("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, JSON.stringify(list)).run();
  } catch { /* the trial must not get in the way of bank sync */ }
}

export async function purgeBalances(env) {
  await env.DB.prepare("DELETE FROM meta WHERE k >= ? AND k < ?").bind(PREFIX, PREFIX + day(now() - KEEP_DAYS * 86400000)).run();
}
