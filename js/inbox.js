// Bank-transaction push inbox: sw.js stores each push in IndexedDB (toozbudgeting-push › kv › inbox); the app reads and marks them read.
const DB = "toozbudgeting-push";
const KEEP = 100; // newest kept
const KEEP_READ_MS = 30 * 864e5;

let items = [];
let loaded = false; // the bell waits for this so its count never flashes the alerts alone
let onChange = () => {};

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains("kv")) req.result.createObjectStore("kv"); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Read-modify-write in one IndexedDB transaction so it can't interleave with the service worker's write. */
async function update(fn) {
  if (typeof indexedDB === "undefined") return;
  const db = await openDb();
  try {
    await new Promise((resolve) => {
      const tx = db.transaction("kv", "readwrite");
      const store = tx.objectStore("kv");
      const req = store.get("inbox");
      req.onsuccess = () => {
        const next = fn(Array.isArray(req.result) ? req.result : []);
        items = next;
        store.put(next, "inbox");
      };
      tx.oncomplete = resolve; tx.onerror = resolve; tx.onabort = resolve;
    });
  } finally { db.close(); }
}

export const inboxItems = () => items;
export const unreadItems = () => items.filter((i) => !i.read);
export const inboxLoaded = () => loaded;
export const unreadCount = () => unreadItems().length;
export const setInboxListener = (fn) => { onChange = fn; };

export function pruneInbox(list, now = Date.now()) {
  return list.filter((i) => !i.read || now - i.ts < KEEP_READ_MS).slice(0, KEEP);
}

/** Transactions the app itself imported, so the bell lists them even when no push arrived (paused, offline, pending-then-posted). Same id as a push ("tx:<bank id>") so nothing doubles. */
export async function addImported(entries) {
  if (!entries.length) return;
  await update((l) => {
    const have = new Set(l.map((i) => i.id));
    const add = entries.filter((e) => !have.has(e.id));
    return add.length ? pruneInbox([...add, ...l]) : l;
  });
  onChange();
}

/** Load from storage; calls the listener when something changed. */
export async function refreshInbox() {
  const before = JSON.stringify(items);
  const first = !loaded;
  try { await update((l) => pruneInbox(l)); } catch { /* count without the inbox */ }
  loaded = true;
  if (first || JSON.stringify(items) !== before) onChange();
}

/** ids: array of inbox ids, or "all". */
export async function markRead(ids) {
  const all = ids === "all";
  const set = new Set(all ? [] : ids);
  await update((l) => l.map((i) => (all || set.has(i.id) ? { ...i, read: true } : i)));
  onChange();
}

/** Wire the inbox to the app: load now, and again when the app is shown or the service worker stores a push. */
export function startInbox(listener) {
  onChange = listener;
  refreshInbox();
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refreshInbox(); });
  navigator.serviceWorker?.addEventListener?.("message", (e) => { if (e.data?.type === "bank-tx") refreshInbox(); });
}
