/**
 * Household budget sync engine.
 *
 * Every change is already saved on this device first, so the app works offline. When signed in, this
 * pulls everyone else's changes from the household server and pushes this device's, on open, when the app comes
 * back to the front, a moment after each change, and every minute while it's open.
 * Two people editing different things never collide. The same record changed on both: syncjoin.js keeps both changes
 * where it can (moved money, names, notes, bank links); otherwise the later one wins.
 */
import { adoptPlaces, syncStart } from "./placesmigrate.js";
import { account, api, patchAccount, refreshMe, onAccountChange } from "./account.js";
import { pendingRecords, pendingCount, markPushed, markRefused, refusedCount, applyRemote, tidyHalves, holdStrays, reloadState, markAllDirty, clearSharedRecords, purgeBudgetsNotInAccess, exportData, deviceSet, deviceGet } from "./store.js";

const PUSH_BYTES = 350 * 1024;
const PUSH_MAX = 800;
const EVERY_MS = 60000;
const AFTER_EDIT_MS = 1500;

const status = { busy: false, lastSyncAt: null, error: null, uploaded: 0, total: 0, refused: 0, pending: 0, offline: false };
const listeners = new Set();
export const syncStatus = () => ({ ...status });
export function onSyncChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const emit = () => listeners.forEach((fn) => { try { fn(syncStatus()); } catch { /* ignore */ } });

let running = null;
let again = false;

/** Run a sync now (or right after the one in progress). Resolves with { pushed, pulled } or { skipped }. */
export function syncNow(ctx) {
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      let out;
      do { again = false; out = await syncInner(ctx); } while (again);
      return out;
    } finally { running = null; refreshPending(); }
  })();
  return running;
}

const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;
let pendTimer = null;
/** How many changes on this device the server doesn't have yet, and whether the device is offline (the header line). */
export function refreshPending() {
  clearTimeout(pendTimer);
  pendTimer = setTimeout(async () => {
    const n = (await account())?.token ? await pendingCount() : 0;
    const offline = isOffline();
    if (n !== status.pending || offline !== status.offline) { status.pending = n; status.offline = offline; emit(); }
  }, 250);
}

// Right after the connection returns the network often isn't usable yet, so a sync that couldn't reach the server
// is tried again soon rather than only at the next minute tick. Callers joining one run share one retry plan.
const RETRY_S = [4, 12, 30];
let retryN = 0;
let retryTimer = null;
let watched = null;
let watchedOut = null;
function attempt(ctx) {
  const run = syncNow(ctx);
  if (run === watched) return watchedOut;
  watched = run;
  return (watchedOut = run.then((out) => { retryN = 0; return out; }, (e) => {
    if (e?.status === 0 && !isOffline() && retryN < RETRY_S.length) {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => attempt(ctx), RETRY_S[retryN++] * 1000);
    }
  }));
}

function chunks(list) {
  const out = []; let cur = []; let bytes = 0;
  for (const r of list) {
    const n = JSON.stringify(r).length + 1;
    if (cur.length && (bytes + n > PUSH_BYTES || cur.length >= PUSH_MAX)) { out.push(cur); cur = []; bytes = 0; }
    cur.push(r); bytes += n;
  }
  if (cur.length) out.push(cur);
  return out;
}

/**
 * The first time this device syncs with a household:
 * - empty household: upload this device's budget (it becomes the household's),
 * - household already has a budget: keep a backup of this device's budget, then use the household's.
 */
async function firstLink(ctx, a) {
  const fresh = await refreshMe();
  const me = fresh?.me || a.me;
  const local = (ctx.state?.budgets || []).length > 0;
  if (!me.household.records) {
    if (local) await markAllDirty();
    await patchAccount({ linked: true, cursor: 0, accessRev: me.accessRev, firstLink: local ? "uploaded" : "empty" });
    return;
  }
  if (local) await deviceSet("preSyncBackup", { at: Date.now(), data: exportData(ctx.state) });
  // Always start clean, so nothing left on this device (old edits, deletions) overwrites the household.
  await clearSharedRecords();
  await patchAccount({ linked: true, cursor: 0, accessRev: me.accessRev, firstLink: local ? "replaced" : "joined" });
}

async function syncInner(ctx) {
  let a = await account();
  if (!a?.token) return { skipped: "signed-out" };
  if (isOffline()) return { skipped: "offline" };
  status.busy = true; status.error = null; emit();
  try {
    if (!a.linked) { await firstLink(ctx, a); a = await account(); }
    const role = a.me?.role;
    let pushed = 0, pulled = 0, changed = 0, refused = 0;
    let cursor = await syncStart(a.cursor || 0);
    let accessRev = a.accessRev;
    const mayFix = (bid) => !!bid && (a.me?.householdRole === "owner" || a.me?.access?.[bid] === "owner");
    const who = a.me?.user?.displayName || a.me?.user?.name || "";
    const pullAll = async () => {
      const arrived = new Set(), first = cursor === 0;
      for (let page = 0; page < 100; page++) {
        const res = await api("GET", `/sync/pull?since=${cursor}`);
        if (res.accessRev !== accessRev && cursor > 0) {
          // What this person may see changed. Drop budgets they lost, then pull from the start.
          accessRev = res.accessRev; cursor = 0;
          const next = await refreshMe().catch(() => null);
          // Only drop budgets on a fresh answer, and never for a household Owner (Owner of every budget).
          if (next?.me?.access && next.me.householdRole !== "owner") await purgeBudgetsNotInAccess(next.me.access);
          ctx.clearHistory?.();
          continue;
        }
        accessRev = res.accessRev;
        changed += await applyRemote(res.records || [], new Set(), who);
        if (!first) for (const r of res.records || []) arrived.add(r.id);
        pulled += (res.records || []).length;
        cursor = res.seq;
        if (!res.more) break;
      }
      changed += await tidyHalves();
      changed += await holdStrays(mayFix, arrived);
    };
    const pushAll = async () => {
      const pend = await pendingRecords();
      let more = false;
      status.total = pend.length; status.uploaded = 0; emit();
      for (const part of chunks(pend)) {
        const res = await api("POST", "/sync/push", { records: part });
        // Records the server refused stay pending here (and are counted), so a change is never shown as saved when it wasn't.
        const no = new Set([...(res.denied || []), ...(res.invalidIds || [])]);
        // The server's copy replaces a refused record only when it is the same thing (same kind, same budget).
        // A copy from another budget (an id that clashes) must never overwrite this budget's record.
        const sentById = new Map(part.map((r) => [r.id, r]));
        const isSame = (r) => { const s = sentById.get(r.id); return !s || (s.kind === r.kind && (s.budgetId ?? null) === (r.budgetId ?? null)); };
        const current = (res.current || []).filter(isSame);
        const back = new Set(current.map((r) => r.id));
        refused += [...no].filter((id) => !back.has(id)).length;
        await markPushed(part.filter((r) => !no.has(r.id) && !back.has(r.id)));
        await markRefused(part.filter((r) => no.has(r.id) && !back.has(r.id)));
        changed += await applyRemote(current, no, who);
        pushed += res.applied || 0;
        // Nobody else wrote since our last pull: skip pulling our own records back.
        if (res.from === cursor) cursor = res.seq; else more = true;
        if (current.length) more = true;
        status.uploaded += part.length; emit();
      }
      return more;
    };
    // Others' changes first, so an edit here is joined with theirs. Again when someone wrote in between.
    await pullAll();
    for (let round = 0; role && round < 4 && await pushAll(); round++) await pullAll();
    // Includes records still waiting after an earlier refusal, so the count doesn't drop to 0 while they wait.
    status.refused = Math.max(refused, await refusedCount());
    if (role !== a.me?.role || accessRev !== a.accessRev) await refreshMe().catch(() => {});
    await patchAccount({ cursor, accessRev, lastSyncAt: Date.now(), syncError: null });
    if (changed) ctx.applyRemoteState?.(await reloadState());
    if (role) await adoptPlaces(ctx);
    status.lastSyncAt = Date.now();
    return { pushed, pulled, changed };
  } catch (e) {
    status.error = e.message;
    try { await patchAccount({ syncError: e.message }); } catch { /* ignore */ }
    throw e;
  } finally {
    status.busy = false; emit();
  }
}

/** Kick off sync now, and keep syncing while the app is open. Safe to call more than once. */
let started = false;
let timer = null;
let editTimer = null;
export function startAutoSync(ctx) {
  const run = () => { retryN = 0; return attempt(ctx); };
  run();
  refreshPending();
  if (started) return;
  started = true;
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") run(); });
  window.addEventListener("online", () => { refreshPending(); run(); });
  window.addEventListener("offline", refreshPending);
  window.addEventListener("focus", run);
  timer = setInterval(() => { if (document.visibilityState === "visible") run(); }, EVERY_MS);
  // Sync when this device signs in (a new token), not on every account save: syncing itself saves the
  // account (cursor, lastSyncAt), and reacting to that kept the app syncing in a loop.
  let lastToken = null;
  account().then((x) => { lastToken = x?.token || null; });
  onAccountChange(async () => {
    const tok = (await account())?.token || null;
    const fresh = tok && tok !== lastToken;
    lastToken = tok;
    if (fresh) run();
  });
  void timer;
}

/** Called after every local change; pushes a moment later so quick edits go up together. */
export function syncSoon(ctx) {
  clearTimeout(editTimer);
  refreshPending();
  editTimer = setTimeout(async () => { if ((await account())?.token) attempt(ctx); }, AFTER_EDIT_MS);
}

export async function preSyncBackup() { return deviceGet("preSyncBackup"); }
