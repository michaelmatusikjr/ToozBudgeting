/**
 * Closed-app notifications. The bank server (worker-bank, /push/*) sends Web Push to each device that turned this on;
 * sw.js shows it and counts bank syncs on the app icon's badge, which the app clears when opened.
 *
 * Also: a one-time clean-up of the old reminder push server (retired), which unsubscribed devices that used it.
 */
import { deviceGet, deviceSet } from "./store.js";
import { b64urlToBytes } from "./util.js";
import { isIOS, isStandalone } from "./pwa.js";
import { api, account } from "./account.js";
import { friendlyError } from "./friendly.js";

/** The retired reminder push server; only used to unregister old devices. */
const OLD_SERVER = "https://toozbudgeting-push.michael-matusik-jr.workers.dev";
const BADGE_DB = "toozbudgeting-push"; // shared with sw.js: store "kv", key "badge"

export const pushSupported = () => typeof navigator !== "undefined" && "serviceWorker" in navigator
  && typeof window !== "undefined" && "PushManager" in window && "Notification" in window;

async function swRegistration() {
  try { return await navigator.serviceWorker?.getRegistration?.(); } catch { return null; }
}

/**
 * State of notifications on this device:
 * { kind: "on" | "off" | "ios" | "unsupported" | "blocked" | "signed-out" | "error", text }
 */
export async function bankPushStatus() {
  if (!(await account())?.token) return { kind: "signed-out", text: "Sign in to get bank syncs and household requests." };
  if (isIOS() && !isStandalone()) return { kind: "ios", text: "On iPhone, add ToozBudget to the Home Screen first (iOS 16.4 or later)." };
  if (!pushSupported()) return { kind: "unsupported", text: "This browser can’t receive notifications when the app is closed." };
  if (Notification.permission === "denied") return { kind: "blocked", text: "Notifications are blocked for this app. Allow them in system settings." };
  const on = !!(await deviceGet("bankPush"))?.on;
  if (!on) return { kind: "off", text: "Off. Turn on to get notifications, even with the app closed." };
  const sub = await (await swRegistration())?.pushManager?.getSubscription?.();
  if (!sub) return { kind: "error", text: "This device lost its notification sign-up. Turn it off and on again." };
  return { kind: "on", text: "On for this phone." };
}

function plain(e) {
  const m = String(e?.message || e || "");
  if (e?.status === 0) return navigator.onLine ? "Can’t reach the server" : "You’re offline";
  if (e?.status === 503) return "Notifications aren’t set up on the server yet. Try again later.";
  return friendlyError(e);
}

/** Turn on: permission, a push subscription with the server's key, and the server sign-up. */
export async function enableBankPush() {
  if (isIOS() && !isStandalone()) return { ok: false, message: "Add ToozBudget to your Home Screen first (iOS 16.4 or later)." };
  if (!pushSupported()) return { ok: false, message: "This browser can’t receive notifications when the app is closed." };
  let perm = Notification.permission;
  if (perm === "default") perm = await Notification.requestPermission();
  if (perm !== "granted") return { ok: false, message: "Notification permission was not granted." };
  try {
    const { publicKey } = await api("GET", "/push/key", undefined, { auth: false });
    if (!publicKey) return { ok: false, message: "Notifications aren’t set up on the server yet. Try again later." };
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    const want = b64urlToBytes(publicKey);
    const have = sub?.options?.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
    if (sub && have && (have.length !== want.length || have.some((b, i) => b !== want[i]))) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
    await api("POST", "/push/subscribe", { subscription: sub.toJSON() });
    await deviceSet("bankPush", { on: true, at: Date.now() });
    return { ok: true };
  } catch (e) {
    return { ok: false, message: plain(e) };
  }
}

/** Turn off on this device (server row and the browser subscription). */
export async function disableBankPush({ server = true } = {}) {
  let sub = null;
  try { sub = await (await swRegistration())?.pushManager?.getSubscription?.(); } catch { /* ignore */ }
  if (server && sub) { try { await api("POST", "/push/unsubscribe", { endpoint: sub.endpoint }); } catch { /* signed out or offline */ } }
  try { await sub?.unsubscribe(); } catch { /* ignore */ }
  await deviceSet("bankPush", { on: false, at: Date.now() });
  await clearBadge();
  return { ok: true };
}

const ARRIVE_MS = 10000;

/** Resolves true when this device's service worker reports the test arrived, false after ARRIVE_MS. */
function testArrival() {
  const sw = navigator.serviceWorker;
  let done;
  const promise = new Promise((resolve) => {
    const on = (e) => { if (e.data?.type === "push-test") done(true); };
    const timer = setTimeout(() => done(false), ARRIVE_MS);
    done = (v) => { clearTimeout(timer); sw?.removeEventListener("message", on); resolve(v); };
    sw?.addEventListener("message", on);
    sw?.startMessages?.();
  });
  return { promise, cancel: () => done(false) };
}

/** Send a sample notification to this person's devices: { ok, devices, here, blocked, arrived }. */
export async function testBankPush() {
  const arrival = testArrival();
  try {
    const sub = await (await swRegistration())?.pushManager?.getSubscription?.();
    const r = await api("POST", "/push/test", { endpoint: sub?.endpoint });
    const devices = r?.devices || [];
    const here = devices.find((d) => d.here) || null;
    const blocked = typeof Notification !== "undefined" && Notification.permission === "denied";
    let arrived = false;
    if (here?.ok && !blocked) arrived = await arrival.promise; else arrival.cancel();
    return { ok: true, devices, here, blocked, arrived };
  } catch (e) {
    arrival.cancel();
    return { ok: false, message: plain(e) };
  }
}

// ---------- test report ----------
const NAMES = { apple: "Apple (iPhone, iPad or Mac)", google: "Chrome or similar", windows: "Edge", mozilla: "Firefox", other: "Other browser" };

/** Lines to show for testBankPush()'s answer. */
export function testReport({ devices = [], here, blocked, arrived }) {
  const lines = [];
  const counts = new Map();
  for (const d of devices.filter((x) => x.ok)) counts.set(d.service, (counts.get(d.service) || 0) + 1);
  lines.push(counts.size
    ? `Sent to: ${[...counts].map(([s, n]) => `${NAMES[s] || NAMES.other}${n > 1 ? ` × ${n}` : ""}`).join(", ")}.`
    : "No device accepted it.");
  const failed = devices.filter((x) => !x.ok).length;
  if (failed) lines.push(`${failed} sign-up${failed === 1 ? "" : "s"} didn’t accept it.`);
  if (blocked) lines.push("This device: notifications are blocked. Allow them for this site in the browser’s settings.");
  else if (!here) lines.push("This device: not signed up. Turn the Notifications switch off and on.");
  else if (!here.ok) lines.push("This device: the send failed. Turn the Notifications switch off and on, then try again.");
  else if (arrived) lines.push("This device: received it. If nothing popped up, check the computer or phone’s own settings: notifications allowed for this browser, and Do Not Disturb or Focus off.");
  else lines.push("This device: sent, but it hasn’t arrived. A work network or browser setting may be blocking push messages.");
  return lines;
}

/** Keep the server's copy of this device's subscription fresh (iOS can rotate it). Quiet on failure. */
export async function refreshBankPush() {
  try {
    if (!(await deviceGet("bankPush"))?.on || !(await account())?.token) return;
    const sub = await (await swRegistration())?.pushManager?.getSubscription?.();
    if (!sub) return;
    const st = await api("POST", "/push/status", { endpoint: sub.endpoint });
    if (!st?.subscribed) await api("POST", "/push/subscribe", { subscription: sub.toJSON() });
  } catch { /* try again next time */ }
}

function badgeDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(BADGE_DB, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains("kv")) req.result.createObjectStore("kv"); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function clearBadge() {
  try { await navigator.clearAppBadge?.(); } catch { /* not supported */ }
  try {
    if (typeof indexedDB === "undefined") return;
    const db = await badgeDb();
    await new Promise((resolve) => {
      const tx = db.transaction("kv", "readwrite");
      tx.objectStore("kv").put(0, "badge");
      tx.oncomplete = resolve; tx.onerror = resolve;
    });
    db.close();
  } catch { /* ignore */ }
}

/** One-time clean-up: unregister this device from the retired reminder push server. */
export async function pushCleanupOnce() {
  try {
    if (await deviceGet("pushRemoved")) return false;
    const s = (await deviceGet("pushState")) || {};
    if (!s.on && !s.token) { await deviceSet("pushRemoved", true); return false; }
    if (s.token) {
      try {
        await fetch(OLD_SERVER + "/api/device", { method: "DELETE", headers: { Authorization: "Bearer " + s.token, "X-Device": s.deviceId || "" }, mode: "cors" });
      } catch { /* already gone */ }
    }
    // Only drop the browser subscription if it isn't the new bank-transaction one.
    if (!(await deviceGet("bankPush"))?.on) {
      try { await (await (await swRegistration())?.pushManager?.getSubscription?.())?.unsubscribe(); } catch { /* ignore */ }
    }
    await deviceSet("pushState", { on: false });
    await deviceSet("pushConfig", null);
    await deviceSet("pushRemoved", true);
    return true;
  } catch {
    return false;
  }
}
