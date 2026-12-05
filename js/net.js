/**
 * Is the server reachable right now? Everything in the budget is saved on this device first and works offline;
 * this only tells the screens which parts need the server (sign-in, People, sharing, Activity, bank sync,
 * notifications) and which changes are still waiting to sync.
 *
 * Two ways to be "offline":
 * - the device says it has no network (navigator.onLine is false), or
 * - the device thinks it's online but the server can't be reached (a request failed with no answer:
 *   airplane Wi‑Fi, a captive portal, a dead signal). Any answer from the server clears it.
 */

const listeners = new Set();
const nav = () => (typeof navigator !== "undefined" ? navigator : null);
let reachable = true;
let since = null;

export function netState() {
  const deviceOnline = nav()?.onLine !== false;
  const offline = !deviceOnline || !reachable;
  return { offline, deviceOnline, reachable, since: offline ? since : null };
}
export const isOffline = () => netState().offline;
/** The device itself has no network (not just an unreachable server). */
export const deviceOffline = () => nav()?.onLine === false;

export function onNetChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

let last = null;
function emit() {
  const st = netState();
  if (st.offline && !since) since = Date.now();
  if (!st.offline) since = null;
  const key = `${st.deviceOnline}|${st.reachable}`;
  if (key === last) return;
  last = key;
  const out = netState();
  listeners.forEach((fn) => { try { fn(out); } catch { /* ignore */ } });
}

/** Called by the API helper after every request: ok = the server answered (any status), false = no answer. */
export function reportNet(ok) {
  if (reachable === !!ok) return;
  reachable = !!ok;
  emit();
}

/** For tests. */
export function resetNet() { reachable = true; since = null; last = null; listeners.clear(); }

if (typeof window !== "undefined" && window.addEventListener) {
  // Back on the network: assume the server is reachable until a request says otherwise.
  window.addEventListener("online", () => { reachable = true; emit(); });
  window.addEventListener("offline", emit);
}

/** How long a request may take before it counts as "no answer". Bad signal can otherwise hang for minutes. */
export const REQUEST_TIMEOUT_MS = 25000;

/** fetch with a time limit. A timeout throws like a network failure. */
export async function fetchWithTimeout(url, init = {}, ms = REQUEST_TIMEOUT_MS) {
  if (typeof AbortController !== "function") return fetch(url, init);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...init, signal: ctl.signal }); }
  finally { clearTimeout(timer); }
}

/** Short words for the banner and the per-feature labels. */
export const OFFLINE_TEXT = {
  needsNet: "Needs a connection",
  savedHere: "Saved on this device. Syncs when you’re back online.",
};

/**
 * The banner line: what works and what's waiting. pending = changes not yet on the server (signed in only).
 * Returns null when there's nothing to say.
 */
export function bannerText({ offline, deviceOnline, signedIn, pending = 0, refused = 0 }) {
  const waiting = Math.max(0, pending - refused);
  const n = waiting === 1 ? "1 change" : `${waiting} changes`;
  if (offline) {
    const head = deviceOnline ? "Can’t reach the server" : "Offline";
    // A guest's budget never syncs: the server being down changes nothing for them, so only a lost network is worth a word.
    if (!signedIn) return deviceOnline ? null : { tone: "offline", head, body: "Everything still works. Your budget is saved on this device." };
    return {
      tone: "offline",
      head,
      body: waiting
        ? `Keep going: ${n} saved on this device, waiting to sync.`
        : "Keep going: changes are saved on this device and sync when you’re back online.",
    };
  }
  return null;
}
