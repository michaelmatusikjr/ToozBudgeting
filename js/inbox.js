// Bank-transaction push inbox: sw.js stores pushes in IndexedDB (toozbudgeting-push › kv › inbox); the app reads them.
const DB = "toozbudgeting-push";
const KEEP = 100;
const KEEP_READ_MS = 30 * 864e5;

let items = [];
let loaded = false;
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

/** Imported transactions, listed even when no push arrived. Same id as a push so nothing doubles. */
export async function addImported(entries) {
  if (!entries.length) return;
  await update((l) => {
    const have = new Set(l.map((i) => i.id));
    const add = entries.filter((e) => !have.has(e.id));
    return add.length ? pruneInbox([...add, ...l]) : l;
  });
  onChange();
}

/** Load from storage; the bell waits for the first run. */
export async function refreshInbox() {
  const before = JSON.stringify(items);
  const first = !loaded;
  try { await update((l) => pruneInbox(l)); } catch { /* inbox is optional */ }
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
