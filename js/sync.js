/**
 * Household budget sync engine.
 *
 * Every change is already saved on this device first, so the app works offline. When signed in, this
 * pushes changed records to the household server and pulls everyone else's, on open, when the app comes
 * back to the front, a moment after each change, and every minute while it's open.
 * Conflicts are last-write-wins per record (one transaction, one category, one month's amount for one
 * category), so two people editing different things never collide.
 */
import { account, api, patchAccount, refreshMe, onAccountChange } from "./account.js?v=1120";
import { pendingRecords, pendingSummary, markPushed, markRefused, refusedCount, applyRemote, reloadState, markAllDirty, clearSharedRecords, purgeBudgetsNotInAccess, exportData, deviceSet, deviceGet } from "./store.js?v=1120";

const PUSH_BYTES = 350 * 1024;
const PUSH_MAX = 800;
const EVERY_MS = 60000;
const AFTER_EDIT_MS = 1500;

const status = { busy: false, lastSyncAt: null, error: null, uploaded: 0, total: 0, refused: 0, pending: 0, pendingIds: new Set() };
const listeners = new Set();
export const syncStatus = () => ({ ...status });

/**
 * Count what's saved here but not on the server yet (signed in only: a guest's budget never syncs).
 * Shown in the offline banner and as a mark on transactions that haven't synced.
 */
let pendTimer = null;
let pendRun = null;
export function refreshPending({ now = false } = {}) {
  clearTimeout(pendTimer);
  const run = async () => {
    const signedIn = !!(await account())?.token;
    const sum = signedIn ? await pendingSummary() : { ids: new Set(), refused: 0 };
    const same = sum.ids.size === status.pendingIds.size && [...sum.ids].every((id) => status.pendingIds.has(id));
    status.pending = sum.ids.size;
    status.pendingIds = sum.ids;
    status.refused = sum.refused;
    if (!same) emit();
  };
  if (now) { pendRun = run(); return pendRun; }
  pendTimer = setTimeout(() => { pendRun = run(); }, 400);
  return null;
}
/** Is this record (e.g. "tx:<id>") changed here and not yet on the server? */
export const isPending = (recordId) => status.pendingIds.has(recordId);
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
    } finally { running = null; }
  })();
  return running;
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
    if (local && me.role !== "viewer") await markAllDirty();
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
  if (typeof navigator !== "undefined" && navigator.onLine === false) return { skipped: "offline" };
  status.busy = true; status.error = null; emit();
  try {
    if (!a.linked) { await firstLink(ctx, a); a = await account(); }
    const role = a.me?.role;
    const fromPush = [];
    let pushed = 0;
    let refused = 0;
    let cursor = a.cursor || 0;
    if (role && role !== "viewer") {
      const pend = await pendingRecords();
      status.total = pend.length; status.uploaded = 0; emit();
      for (const part of chunks(pend)) {
        const res = await api("POST", "/sync/push", { records: part });
        // Records the server refused stay pending here (and are counted), so a change is never shown as saved when it wasn't.
        const no = new Set([...(res.denied || []), ...(res.invalidIds || [])]);
        // The server's copy replaces a refused record only when it is the same thing (same kind, same budget).
        // A copy from another budget (an id that clashes) must never overwrite this budget's record.
        const sentById = new Map(part.map((r) => [r.id, r]));
        const same = (r) => { const s = sentById.get(r.id); return !s || (s.kind === r.kind && (s.budgetId ?? null) === (r.budgetId ?? null)); };
        const current = (res.current || []).filter(same);
        const back = new Set(current.map((r) => r.id));
        refused += [...no].filter((id) => !back.has(id)).length;
        await markPushed(part.filter((r) => !no.has(r.id) || back.has(r.id)));
        await markRefused(part.filter((r) => no.has(r.id) && !back.has(r.id)));
        fromPush.push(...current);
        pushed += res.applied || 0;
        // Nobody else wrote since our last pull: skip pulling our own records back.
        if (res.from === cursor) cursor = res.seq;
        status.uploaded += part.length; emit();
      }
    }
    // Includes records still waiting after an earlier refusal, so the count doesn't drop to 0 while they wait.
    status.refused = Math.max(refused, await refusedCount());
    let accessRev = a.accessRev;
    let changed = await applyRemote(fromPush);
    let pulled = 0;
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
      changed += await applyRemote(res.records || []);
      pulled += (res.records || []).length;
      cursor = res.seq;
      if (!res.more) break;
    }
    if (role !== a.me?.role || accessRev !== a.accessRev) await refreshMe().catch(() => {});
    await patchAccount({ cursor, accessRev, lastSyncAt: Date.now(), syncError: null });
    if (changed) ctx.applyRemoteState?.(await reloadState());
    status.lastSyncAt = Date.now();
    await refreshPending({ now: true });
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
  const run = () => syncNow(ctx).catch(() => { /* shown in Settings */ });
  refreshPending({ now: true });
  run();
  if (started) return;
  started = true;
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") run(); });
  window.addEventListener("online", run);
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
  refreshPending();
  clearTimeout(editTimer);
  editTimer = setTimeout(async () => { if ((await account())?.token) syncNow(ctx).catch(() => {}); }, AFTER_EDIT_MS);
}

export async function preSyncBackup() { return deviceGet("preSyncBackup"); }
