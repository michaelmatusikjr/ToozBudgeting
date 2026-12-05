import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { bannerText, netState, isOffline, reportNet, onNetChange, resetNet, fetchWithTimeout } from "../js/net.js?v=1120";
import { api, isNoConnection } from "../js/account.js?v=1120";

test("offline banner: what still works, and how many changes are waiting", () => {
  assert.equal(bannerText({ offline: false, deviceOnline: true, signedIn: true, pending: 4 }), null);
  const guest = bannerText({ offline: true, deviceOnline: false, signedIn: false });
  assert.equal(guest.head, "Offline");
  assert.match(guest.body, /Everything still works/);
  const none = bannerText({ offline: true, deviceOnline: false, signedIn: true, pending: 0 });
  assert.match(none.body, /sync when you’re back online/);
  assert.match(bannerText({ offline: true, deviceOnline: false, signedIn: true, pending: 1 }).body, /1 change saved on this device, waiting to sync/);
  // Changes the server refused aren't "waiting for a connection": they aren't counted here.
  assert.match(bannerText({ offline: true, deviceOnline: false, signedIn: true, pending: 5, refused: 2 }).body, /3 changes saved/);
  // The phone says it's online, but the server can't be reached.
  assert.equal(bannerText({ offline: true, deviceOnline: true, signedIn: true, pending: 0 }).head, "Can’t reach the server");
  // A guest never syncs, so a server that's down isn't worth a banner.
  assert.equal(bannerText({ offline: true, deviceOnline: true, signedIn: false }), null);
});

test("a request with no answer marks the server unreachable; any answer clears it", async () => {
  resetNet();
  const seen = [];
  onNetChange((st) => seen.push(st.offline));
  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
    await assert.rejects(api("GET", "/auth/config", undefined, { auth: false }), (e) => isNoConnection(e) && e.status === 0);
    assert.equal(isOffline(), true);
    assert.equal(netState().reachable, false);
    assert.ok(netState().since > 0);
    globalThis.fetch = async () => new Response(JSON.stringify({ error: "nope" }), { status: 500 });
    await assert.rejects(api("GET", "/auth/config", undefined, { auth: false }), (e) => e.status === 500 && !isNoConnection(e));
    assert.equal(isOffline(), false, "a server error is still an answer");
    assert.deepEqual(seen, [true, false]);
  } finally {
    globalThis.fetch = realFetch;
    resetNet();
  }
});

test("a request that hangs counts as no answer", async () => {
  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = (url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted"))));
    await assert.rejects(fetchWithTimeout("https://example.test", {}, 20), /aborted/);
  } finally { globalThis.fetch = realFetch; }
});

/** Run sw.js's fetch handler against a fake cache and network. */
function loadSw({ cached = {}, network }) {
  const store = new Map(Object.entries(cached));
  const keyOf = (r) => (typeof r === "string" ? new URL(r, "https://app.test/").href : r.url);
  const cache = {
    match: async (r) => store.get(keyOf(r)) || undefined,
    put: async (r, res) => { store.set(keyOf(r), res); },
    addAll: async () => {},
  };
  const handlers = {};
  const self = {
    location: new URL("https://app.test/"),
    registration: { scope: "https://app.test/" },
    addEventListener: (type, fn) => { handlers[type] = fn; },
    clients: { claim: async () => {}, matchAll: async () => [] },
    skipWaiting: () => {},
  };
  const context = vm.createContext({
    self, caches: { open: async () => cache, keys: async () => [], delete: async () => true },
    fetch: network, Request, Response, URL, setTimeout, clearTimeout, Promise, console, atob, TextEncoder, TextDecoder,
  });
  vm.runInContext(readFileSync(new URL("../sw.js", import.meta.url), "utf8"), context);
  const fetchPage = (url, mode = "navigate") => new Promise((resolve, reject) => {
    const request = new Request(new URL(url, "https://app.test/"));
    Object.defineProperty(request, "mode", { value: mode });
    handlers.fetch({ request, respondWith: (p) => Promise.resolve(p).then(resolve, reject), waitUntil: () => {} });
  });
  return { fetchPage, store };
}

test("service worker: offline opens the app from the cache", async () => {
  const { fetchPage } = loadSw({
    cached: { "https://app.test/index.html": new Response("cached home") },
    network: async () => { throw new TypeError("offline"); },
  });
  const res = await fetchPage("https://app.test/");
  assert.equal(await res.text(), "cached home");
});

test("service worker: a dead signal falls back to the cache instead of hanging", async () => {
  const { fetchPage } = loadSw({
    cached: { "https://app.test/js/app.js": new Response("cached app") },
    network: () => new Promise(() => {}),
  });
  const started = Date.now();
  const res = await fetchPage("https://app.test/js/app.js?v=1120", "no-cors");
  assert.equal(await res.text(), "cached app");
  assert.ok(Date.now() - started < 6000);
});

test("service worker: online gets the network copy and refreshes the cache", async () => {
  const { fetchPage, store } = loadSw({
    cached: { "https://app.test/js/app.js": new Response("old") },
    network: async () => new Response("new"),
  });
  const res = await fetchPage("https://app.test/js/app.js", "no-cors");
  assert.equal(await res.text(), "new");
  assert.ok(store.has("https://app.test/js/app.js"));
});
