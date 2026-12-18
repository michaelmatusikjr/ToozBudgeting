const CACHE = "tooz-shell-v1607";
const SHELL = [
  "./",
  "./index.html",
  "./css/1-base.css",
  "./css/2-ledger.css",
  "./css/3-budget.css",
  "./css/4-sheets.css",
  "./css/5-screens.css",
  "./css/6-panels.css",
  "./css/7-later.css",
  "./css/motion.css",
  "./css/type.css",
  "./css/picker.css",
  "./css/polish.css",
  "./css/insights.css",
  "./css/search.css",
  "./manifest.webmanifest",
  "./js/account.js",
  "./js/login.js",
  "./js/activityfmt.js",
  "./js/goalbadge.js",
  "./js/goalnotes.js",
  "./js/goalhistory.js",
  "./js/fundone.js",
  "./js/app.js",
  "./js/app/layout.js",
  "./js/app/budgetmenu.js",
  "./js/app/unlock.js",
  "./js/hideamounts.js",
  "./js/amounttext.js",
  "./js/app/panels.js",
  "./js/bankmap.js",
  "./js/bankmerge.js",
  "./js/banksync.js",
  "./js/calc.js",
  "./js/csv.js",
  "./js/mutate.js",
  "./js/mutate/accounts.js",
  "./js/mutate/assign.js",
  "./js/mutate/categories.js",
  "./js/mutate/ledgerIncome.js",
  "./js/mutate/lifecycle.js",
  "./js/mutate/normalize.js",
  "./js/mutate/transactions.js",
  "./js/notify.js",
  "./js/overrun.js",
  "./js/op.js",
  "./js/oauth.js",
  "./js/payees.js",
  "./js/pickbudget.js",
  "./js/push.js",
  "./js/inbox.js",
  "./js/app/inboxpanel.js",
  "./js/pullsync.js",
  "./js/demo.js",
  "./js/demo/data.js",
  "./js/search/find.js",
  "./js/search/gesture.js",
  "./js/search/screen.js",
  "./js/netline.js",
  "./js/pwa.js",
  "./js/spender.js",
  "./js/store.js",
  "./js/swipe.js",
  "./js/rowacts.js",
  "./js/actionMenu.js",
  "./js/budgetlook.js",
  "./js/changeLabel.js",
  "./js/sync.js",
  "./js/syncmerge.js",
  "./js/ui.js",
  "./js/ui/searchsel.js",
  "./js/ui/picker.js",
  "./js/ui/motion.js",
  "./js/util.js",
  "./js/theme.js",
  "./js/time.js",
  "./js/whatsnew.js",
  "./js/art.js",
  "./js/views/access.js",
  "./js/views/accounts.js",
  "./js/views/accounts/balance.js",
  "./js/views/accounts/list.js",
  "./js/views/accounts/reconcile.js",
  "./js/views/activity.js",
  "./js/activitydiff.js",
  "./js/views/activitydetail.js",
  "./js/bankpills.js",
  "./js/views/banksyncdetail.js",
  "./js/views/bank.js",
  "./js/views/budget.js",
  "./js/views/budget/assign.js",
  "./js/views/budget/category.js",
  "./js/views/budget/history.js",
  "./js/views/budget/move.js",
  "./js/views/budget/overrun.js",
  "./js/views/budget/render.js",
  "./js/views/budget/shared.js",
  "./js/views/budget/sheets.js",
  "./js/views/budget/catsheet.js",
  "./js/views/budget/fundone.js",
  "./js/views/budget/emptyrow.js",
  "./js/views/insights.js",
  "./js/insights.js",
  "./js/views/budget/monthcard.js",
  "./js/views/transactions/dayheads.js",
  "./js/views/budget/cathistory.js",
  "./js/views/budget/firststeps.js",
  "./js/firststeps.js",
  "./js/movelog.js",
  "./js/views/transactions/filtersheet.js",
  "./js/views/budget/allocate.js",
  "./js/views/gate.js",
  "./js/views/gate/identity.js",
  "./js/views/gate/join.js",
  "./js/views/gate/picker.js",
  "./js/views/gate/wizard.js",
  "./js/views/household.js",
  "./js/views/login.js",
  "./js/views/payees.js",
  "./js/views/payees/list.js",
  "./js/views/payees/payeesheet.js",
  "./js/views/payees/status.js",
  "./js/views/payees/resets.js",
  "./js/views/payees/settings.js",
  "./js/views/payees/sheets.js",
  "./js/views/settings.js",
  "./js/views/settings/appearance.js",
  "./js/views/settings/data.js",
  "./js/views/settings/pushprefs.js",
  "./js/views/settings/page.js",
  "./js/views/transactions.js",
  "./js/views/transactions/edit.js",
  "./js/views/transactions/mergelink.js",
  "./js/views/transactions/fields.js",
  "./js/views/transactions/filters.js",
  "./js/views/transactions/fix.js",
  "./js/views/transactions/import.js",
  "./js/views/transactions/list.js",
  "./js/views/transactions/askaccount.js",
  "./js/views/transactions/wrongacct.js",
  "./js/views/transactions/selbar.js",
  "./js/views/txDetails.js",
  "./js/friendly.js",
  "./js/txInfo.js",
  "./fonts/fraunces-600.woff2",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
];

// A slow or half-working connection (one bar, Wi-Fi with no internet) can hold a request for a minute or more.
// After NET_WAIT_MS the app opens from this device's copy instead, and that whole page load keeps using it, so a
// page never mixes files from two versions.
const NET_WAIT_MS = 3000;
const fromCache = new Set();

self.addEventListener("install", (event) => {
  // "reload" skips the browser's HTTP cache, so the saved copy is one version throughout.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // The bank-return and Safari connect pages always come straight from the network, never from this cache.
  if (/\/(oauth|connect)\.html$/.test(url.pathname)) return;
  event.respondWith(respond(event));
});

async function cachedCopy(cache, req) {
  const clean = new URL(req.url);
  clean.search = "";
  const hit = (await cache.match(req, { ignoreVary: true })) || (await cache.match(clean.toString(), { ignoreVary: true }));
  if (hit || req.mode !== "navigate") return hit;
  return (await cache.match("./index.html")) || (await cache.match("./"));
}

// Safari won't open a page from a redirected response, so a navigation keeps only the final page.
async function plain(res) {
  if (!res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}

async function respond(event) {
  const req = event.request;
  const cache = await caches.open(CACHE);
  const nav = req.mode === "navigate";
  if (!nav && fromCache.has(event.clientId)) {
    const hit = await cachedCopy(cache, req);
    if (hit) return hit;
  }
  const page = event.resultingClientId;
  if (nav) fromCache.delete(page);
  const clean = new URL(req.url);
  clean.search = "";
  // A navigation Request can't be copied with new options, so it is fetched by its address.
  const net = (nav ? fetch(req.url, { cache: "no-cache", credentials: "same-origin" }) : fetch(new Request(req, { cache: "no-cache" })))
    .then((res) => (nav ? plain(res) : res))
    .then((res) => {
      if (res && res.ok && res.type !== "opaque") {
        cache.put(clean.toString(), res.clone());
        if (req.url !== clean.toString()) cache.put(req.url, res.clone());
      }
      return res;
    });
  event.waitUntil(net.catch(() => {}));
  const SLOW = {};
  let timer;
  const wait = new Promise((ok) => { timer = setTimeout(() => ok(SLOW), NET_WAIT_MS); });
  const saved = async () => {
    const hit = await cachedCopy(cache, req);
    if (hit && nav && page) fromCache.add(page);
    return hit;
  };
  try {
    const first = await Promise.race([net, wait]);
    if (first !== SLOW) { clearTimeout(timer); return first; }
    return (await saved()) || (await net);
  } catch {
    clearTimeout(timer);
    return (await saved()) || new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
  }
}

function b64urlToBytes(s) {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + pad;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function openKeyDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("toozbudgeting-push", 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains("kv")) req.result.createObjectStore("kv");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function reminderKey() {
  const db = await openKeyDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("kv", "readonly");
      const req = tx.objectStore("kv").get("reminder");
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } finally { db.close(); }
}

async function decrypt(ruleId, enc) {
  if (typeof enc !== "string" || enc.length < 12) return null;
  const rec = await reminderKey();
  const kid = enc.slice(0, 11);
  if (!rec?.key || rec.kid !== kid) return null;
  const bytes = b64urlToBytes(enc.slice(11));
  if (bytes.length < 13) return null;
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: new TextEncoder().encode(ruleId) },
    rec.key,
    bytes.slice(12),
  );
  return JSON.parse(new TextDecoder().decode(pt));
}

function safeUrl(url) {
  try {
    const u = new URL(url || "./", self.registration.scope);
    if (u.origin !== self.location.origin) return self.registration.scope;
    return u.href;
  } catch { return self.registration.scope; }
}

async function kvGet(key) {
  const db = await openKeyDb();
  try {
    return await new Promise((resolve) => {
      const req = db.transaction("kv", "readonly").objectStore("kv").get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(undefined);
    });
  } finally { db.close(); }
}
async function kvSet(key, value) {
  const db = await openKeyDb();
  try {
    await new Promise((resolve) => {
      const tx = db.transaction("kv", "readwrite");
      tx.objectStore("kv").put(value, key);
      tx.oncomplete = resolve; tx.onerror = resolve;
    });
  } finally { db.close(); }
}

/** Keeps the app's notification inbox (js/inbox.js): newest first, read ones are pruned by the app. */
async function inboxAdd(entry) {
  const db = await openKeyDb();
  try {
    await new Promise((resolve) => {
      const tx = db.transaction("kv", "readwrite");
      const store = tx.objectStore("kv");
      const req = store.get("inbox");
      req.onsuccess = () => {
        const list = (Array.isArray(req.result) ? req.result : []).filter((i) => i.id !== entry.id);
        store.put([entry, ...list].slice(0, 100), "inbox");
      };
      tx.oncomplete = resolve; tx.onerror = resolve; tx.onabort = resolve;
    });
  } finally { db.close(); }
}
async function inboxRead(id) {
  const db = await openKeyDb();
  try {
    await new Promise((resolve) => {
      const tx = db.transaction("kv", "readwrite");
      const store = tx.objectStore("kv");
      const req = store.get("inbox");
      req.onsuccess = () => {
        if (Array.isArray(req.result)) store.put(req.result.map((i) => (i.id === id ? { ...i, read: true } : i)), "inbox");
      };
      tx.oncomplete = resolve; tx.onerror = resolve; tx.onabort = resolve;
    });
  } finally { db.close(); }
}

/** A new bank transaction (from the bank server): one notification each, counted on the app icon's badge. */
async function showBankTx(data) {
  const count = Math.max(0, Math.min(500, Number(data.count) || 0));
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const visible = clients.some((c) => c.visibilityState === "visible");
  if (count && !visible) {
    try {
      const n = (Number(await kvGet("badge")) || 0) + count;
      await kvSet("badge", n);
      await self.navigator.setAppBadge?.(n);
    } catch { /* badges not supported */ }
  }
  const tag = String(data.tag || "bank-tx").slice(0, 128);
  const plaidId = tag.startsWith("tx:") ? tag.slice(3) : "";
  const title = String(data.title || "New transaction").slice(0, 120);
  const body = String(data.body || "").slice(0, 240);
  if (count) {
    try { await inboxAdd({ id: tag, title, body, ts: Date.now(), plaidId, read: false }); } catch { /* inbox is optional */ }
  }
  // An open app fetches the new transactions right away.
  for (const c of clients) { try { c.postMessage({ type: "bank-tx" }); } catch { /* ignore */ } }
  await self.registration.showNotification(title, {
    body,
    tag,
    data: { url: safeUrl(plaidId ? "./#tx/" + encodeURIComponent(plaidId) + "/open" : data.url || "./#transactions"), kind: "bank-tx", inboxId: count ? tag : "" },
    icon: "./icons/icon-192.png",
    badge: "./icons/icon-192.png",
  });
}

self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    let data = {};
    try { data = event.data ? event.data.json() : {}; }
    catch { try { data = { body: event.data?.text() || "" }; } catch { data = {}; } }
    if (data.type === "bank-tx") { await showBankTx(data); return; }
    let title = "ToozBudgeting";
    let body = "Open your budget.";
    if (data.enc && data.id) {
      try {
        const plain = await decrypt(String(data.id), data.enc);
        if (plain?.title) title = String(plain.title).slice(0, 180);
        if (plain?.body) body = String(plain.body).slice(0, 400);
      } catch { /* generic copy */ }
    }
    await self.registration.showNotification(title, {
      body,
      tag: String(data.tag || data.id || "tooz").slice(0, 128),
      data: { url: safeUrl(data.url) },
      icon: "./icons/icon-192.png",
      badge: "./icons/icon-192.png",
    });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || self.registration.scope;
  const inboxId = event.notification.data?.inboxId;
  event.waitUntil((async () => {
    if (inboxId) { try { await inboxRead(inboxId); } catch { /* ignore */ } }
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of all) {
      if (!client.url.startsWith(self.registration.scope)) continue;
      await client.focus();
      if ("navigate" in client) { try { await client.navigate(url); } catch { /* ignore */ } }
      return;
    }
    await self.clients.openWindow(url);
  })());
});
