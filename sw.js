const CACHE = "tooz-shell-v38";
// On a weak signal, wait this long for the network before opening from the cache (the network copy still
// refreshes the cache when it arrives).
const NETWORK_WAIT_MS = 3500;
const SHELL = [
  "./",
  "./index.html",
  "./css/styles.css",
  "./manifest.webmanifest",
  "./js/account.js",
  "./js/activityfmt.js",
  "./js/app.js",
  "./js/bankmap.js",
  "./js/banksync.js",
  "./js/calc.js",
  "./js/csv.js",
  "./js/mutate.js",
  "./js/net.js",
  "./js/netui.js",
  "./js/notify.js",
  "./js/op.js",
  "./js/oauth.js",
  "./js/payees.js",
  "./js/push.js",
  "./js/pwa.js",
  "./js/store.js",
  "./js/swipe.js",
  "./js/actionMenu.js",
  "./js/arc.js",
  "./js/changeLabel.js",
  "./js/sync.js",
  "./js/syncmerge.js",
  "./js/ui.js",
  "./js/util.js",
  "./js/theme.js",
  "./js/time.js",
  "./js/whatsnew.js",
  "./js/views/access.js",
  "./js/views/accounts.js",
  "./js/views/activity.js",
  "./js/views/bank.js",
  "./js/views/budget.js",
  "./js/views/gate.js",
  "./js/views/household.js",
  "./js/views/payees.js",
  "./js/views/settings.js",
  "./js/views/transactions.js",
  "./js/views/txDetails.js",
  "./js/txInfo.js",
  "./fonts/fraunces-600.woff2",
  "./fonts/source-sans-400.woff2",
  "./fonts/source-sans-600.woff2",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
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
  event.respondWith(networkFirst(req, event));
});

async function networkFirst(req, event) {
  const cache = await caches.open(CACHE);
  const cleanUrl = new URL(req.url);
  cleanUrl.search = "";
  const clean = new Request(cleanUrl.toString());
  const fromCache = async () => {
    const hit = (await cache.match(req)) || (await cache.match(clean));
    if (hit) return hit;
    if (req.mode === "navigate") return (await cache.match("./index.html")) || (await cache.match("./"));
    return null;
  };
  const network = fetch(new Request(req, { cache: "no-cache" })).then((res) => {
    if (res && res.ok) {
      cache.put(req, res.clone());
      cache.put(clean, res.clone());
    }
    return res;
  });
  // Offline or a dead signal: open from the cache instead of waiting. A cached copy only stands in after
  // NETWORK_WAIT_MS; with nothing cached, keep waiting for the network.
  let timer = null;
  const slow = new Promise((resolve) => { timer = setTimeout(resolve, NETWORK_WAIT_MS, "slow"); });
  try {
    const first = await Promise.race([network, slow]);
    if (first !== "slow") return first;
    const hit = await fromCache();
    // Let the slow download finish and refresh the cache after the cached copy is shown.
    if (hit) { event?.waitUntil?.(network.catch(() => {})); return hit; }
    return await network;
  } catch {
    const hit = await fromCache();
    if (hit) return hit;
    return new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
  } finally {
    clearTimeout(timer);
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
  // An open app fetches the new transactions right away.
  for (const c of clients) { try { c.postMessage({ type: "bank-tx" }); } catch { /* ignore */ } }
  await self.registration.showNotification(String(data.title || "New transaction").slice(0, 120), {
    body: String(data.body || "").slice(0, 240),
    tag: String(data.tag || "bank-tx").slice(0, 128),
    data: { url: safeUrl(data.url || "./#transactions"), kind: "bank-tx" },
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
  event.waitUntil((async () => {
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
