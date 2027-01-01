const CACHE = "tooz-shell-v2188";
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
  "./css/conflicts.css",
  "./css/type.css",
  "./css/picker.css",
  "./css/polish.css",
  "./css/insights.css",
  "./css/coming.css",
  "./css/search.css",
  "./css/guided.css",
  "./css/guide-looks.css",
  "./css/guide-sheets.css",
  "./css/guide-sync.css",
  "./css/guide-glass.css",
  "./css/guide-bg.css",
  "./css/guide-shortcuts.css",
  "./css/guide-pour.css",
  "./css/guide-activity.css",
  "./css/guide-layouts.css",
  "./manifest.webmanifest",
  "./js/account.js",
  "./js/accountorder.js",
  "./js/login.js",
  "./js/activityfmt.js",
  "./js/activitytext.js",
  "./js/activitybank.js",
  "./js/goalbadge.js",
  "./js/goalnotes.js",
  "./js/goalhistory.js",
  "./js/fundone.js",
  "./js/app.js",
  "./js/guided/actlines.js",
  "./js/guided/activity.js",
  "./js/guided/index.js",
  "./js/guided/push.js",
  "./js/guided/review.js",
  "./js/guided/reviewitems.js",
  "./js/guided/screens.js",
  "./js/guided/data.js",
  "./js/guided/entries.js",
  "./js/guided/cards.js",
  "./js/guided/history.js",
  "./js/guided/trends.js",
  "./js/guided/buffer.js",
  "./js/guided/settings.js",
  "./js/guided/purchase.js",
  "./js/guided/moneyin.js",
  "./js/guided/moveextra.js",
  "./js/guided/cover.js",
  "./js/guided/movecard.js",
  "./js/guided/moveplan.js",
  "./js/guided/coverplan.js",
  "./js/guided/goaldate.js",
  "./js/guided/split.js",
  "./js/splitshare.js",
  "./js/views/transactions/splitbar.js",
  "./js/guided/txlist.js",
  "./js/guided/txfix.js",
  "./js/guided/payee.js",
  "./js/guided/payeelist.js",
  "./js/guided/upkeep.js",
  "./js/guided/closeacct.js",
  "./js/guided/parts.js",
  "./js/guided/storelinks.js",
  "./js/guided/load.js",
  "./js/guided/people.js",
  "./js/guided/budgets.js",
  "./js/guided/csvimport.js",
  "./js/guided/banks.js",
  "./js/guided/bar.js",
  "./js/guided/coming.js",
  "./js/guided/year.js",
  "./js/guided/account.js",
  "./js/guided/reconcile.js",
  "./js/guided/categories.js",
  "./js/views/transactions/savetx.js",
  "./js/guided/motion.js",
  "./js/guided/opening.js",
  "./js/guided/looks.js",
  "./js/guided/layouts.js",
  "./js/app/layout.js",
  "./js/app/budgetmenu.js",
  "./js/app/backnav.js",
  "./js/app/unlock.js",
  "./js/app/undoswipe.js",
  "./js/app/monthroll.js",
  "./js/app/startup.js",
  "./js/hideamounts.js",
  "./js/amounttext.js",
  "./js/amountrange.js",
  "./js/changepill.js",
  "./js/others.js",
  "./js/seen.js",
  "./js/othersbubble.js",
  "./js/changes.js",
  "./js/coverlink.js",
  "./js/conflicts.js",
  "./js/conflictedits.js",
  "./js/conflicttext.js",
  "./js/conflictcard.js",
  "./js/app/panels.js",
  "./js/bankmap.js",
  "./js/bankmerge.js",
  "./js/banksync.js",
  "./js/calc.js",
  "./js/calccheck.js",
  "./js/cardextra.js",
  "./js/csv.js",
  "./js/csvtable.js",
  "./js/mutate.js",
  "./js/icons/library.js",
  "./js/icons/set1.js",
  "./js/icons/set2.js",
  "./js/icons/set3.js",
  "./js/icons/set4.js",
  "./js/icons/set5.js",
  "./js/icons/set6.js",
  "./js/icons/set7.js",
  "./js/icons/set8.js",
  "./js/icons/set9.js",
  "./js/icons/set10.js",
  "./js/icons/custom.js",
  "./js/ui/iconpicker.js",
  "./js/ui/iconfield.js",
  "./js/mutate/accounts.js",
  "./js/mutate/assign.js",
  "./js/mutate/categories.js",
  "./js/mutate/ledgerIncome.js",
  "./js/mutate/payeeDefaults.js",
  "./js/mutate/payeeEdit.js",
  "./js/mutate/lifecycle.js",
  "./js/mutate/normalize.js",
  "./js/mutate/transactions.js",
  "./js/notify.js",
  "./js/overrun.js",
  "./js/op.js",
  "./js/oauth.js",
  "./js/payees.js",
  "./js/places.js",
  "./js/placerecords.js",
  "./js/placesmigrate.js",
  "./js/spots.js",
  "./js/thememigrate.js",
  "./js/views/accounts/extra.js",
  "./js/views/accounts/page.js",
  "./js/pickbudget.js",
  "./js/push.js",
  "./js/asks.js",
  "./js/app/answer.js",
  "./js/views/asks.js",
  "./js/pullsync.js",
  "./js/syncthread.js",
  "./js/search/find.js",
  "./js/search/gesture.js",
  "./js/search/screen.js",
  "./js/netline.js",
  "./js/pwa.js",
  "./js/spender.js",
  "./js/store.js",
  "./js/swipe.js",
  "./js/rowacts.js",
  "./js/actionMenu.js", "./js/app/addbutton.js",
  "./js/budgetlook.js",
  "./js/changeLabel.js",
  "./js/sync.js",
  "./js/syncjoin.js",
  "./js/syncmerge.js",
  "./js/ui.js",
  "./js/ui/draghandle.js",
  "./js/ui/linkslider.js",
  "./js/ui/pad.js",
  "./js/ui/searchsel.js",
  "./js/ui/picker.js",
  "./js/ui/askdate.js",
  "./js/ui/bubble.js",
  "./js/ui/reveal.js",
  "./js/ui/motion.js",
  "./js/ui/swipeaway.js",
  "./js/ui/taps.js",
  "./js/util.js",
  "./js/theme.js",
  "./js/time.js",
  "./js/whatsnew.js", "./js/wrapwords.js",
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
  "./js/views/budget/fund.js",
  "./js/views/budget/arrange.js",
  "./js/views/budget/catsave.js",
  "./js/views/budget/category.js",
  "./js/views/budget/history.js",
  "./js/views/budget/move.js",
  "./js/views/budget/overrun.js",
  "./js/views/budget/render.js", "./js/views/budget/headline.js",
  "./js/views/budget/shared.js",
  "./js/views/budget/sheets.js",
  "./js/views/budget/catsheet.js",
  "./js/views/budget/emptyrow.js",
  "./js/views/insights.js",
  "./js/views/coming.js",
  "./js/views/yearcard.js",
  "./js/views/bufferlarge.js",
  "./js/insights.js",
  "./js/bills.js",
  "./js/year.js",
  "./js/views/budget/monthcard.js",
  "./js/views/transactions/dayheads.js",
  "./js/views/budget/cathistory.js",
  "./js/views/budget/firststeps.js",
  "./js/firststeps.js",
  "./js/movelog.js",
  "./js/views/transactions/filtersheet.js",
  "./js/views/budget/allocate.js",
  "./js/views/budget/coversheet.js",
  "./js/views/budget/movesheet.js",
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
  "./js/views/settings/alerts.js",
  "./js/views/settings/page.js",
  "./js/views/transactions.js",
  "./js/views/transactions/edit.js",
  "./js/views/transactions/mergelink.js",
  "./js/views/transactions/fields.js",
  "./js/views/transactions/filters.js",
  "./js/views/transactions/fix.js",
  "./js/views/transactions/review.js",
  "./js/views/transactions/reviewdraft.js",
  "./js/views/transactions/catorder.js",
  "./js/views/transactions/import.js",
  "./js/views/transactions/list.js",
  "./js/views/transactions/askaccount.js",
  "./js/views/transactions/waitmatch.js",
  "./js/views/transactions/bulk.js",
  "./js/views/transactions/wrongacct.js",
  "./js/views/transactions/selbar.js",
  "./js/views/txDetails.js",
  "./js/views/txHistory.js",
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

/** A bank sync notice (from the bank server): the count goes on the app icon's badge. It stays in the notification list until tapped or cleared; the app never closes it. */
async function showBankSync(data) {
  const count = Math.max(0, Math.min(500, Number(data.count) || 0));
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const visible = clients.some((c) => c.visibilityState === "visible");
  if (count && !visible) {
    try {
      const n = (Number(await kvGet("badge")) || 0) + 1;
      await kvSet("badge", n);
      await self.navigator.setAppBadge?.(n);
    } catch { /* badges not supported */ }
  }
  // An open app pulls the sync right away.
  for (const c of clients) { try { c.postMessage({ type: "bank-tx" }); } catch { /* ignore */ } }
  await self.registration.showNotification(String(data.title || "Bank sync").slice(0, 120), {
    body: String(data.body || "").slice(0, 240),
    tag: String(data.tag || "bank-sync").slice(0, 128),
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
    if (data.type === "bank-sync" || data.type === "bank-tx") { await showBankSync(data); return; }
    if (data.type === "ask") {
      // An open app pulls the question right away.
      for (const c of await self.clients.matchAll({ type: "window", includeUncontrolled: true })) c.postMessage({ type: "ask" });
      // iOS doesn't reliably replace by tag, so clear an earlier copy first: one notice per request.
      const tag = String(data.tag || "ask").slice(0, 128);
      for (const old of (await self.registration.getNotifications?.({ tag })) || []) old.close();
      await self.registration.showNotification(String(data.title || "ToozBudget").slice(0, 120), {
        body: String(data.body || "").slice(0, 240),
        tag,
        data: { url: safeUrl(data.url) },
        icon: "./icons/icon-192.png",
        badge: "./icons/icon-192.png",
      });
      return;
    }
    let title = "ToozBudget";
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
  const plain = event.notification.data?.url || self.registration.scope;
  const url = plain.includes("#") ? `${plain}~n` : plain;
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
