/** Install prompt, platform detection, service worker updates. */

export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

let deferred = null;
const waiters = new Set();

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferred = e;
  waiters.forEach((fn) => fn(true));
});

export function onInstallable(fn) { waiters.add(fn); return () => waiters.delete(fn); }
export const canInstall = () => !!deferred;

export async function promptInstall() {
  if (!deferred) return { ok: false, reason: isIOS() ? "ios" : "unavailable" };
  deferred.prompt();
  const choice = await deferred.userChoice;
  deferred = null;
  return { ok: choice?.outcome === "accepted" };
}

/* ---------- Updates: installed and reloaded automatically, never while the person is busy ---------- */

let busyCheck = () => false;
/** The app tells us what "busy" means (open sheet or pad, typed text, a sync running...). */
export function setBusyCheck(fn) { busyCheck = fn; }

let idleWait = null;
/** Run fn now if the person isn't busy, else as soon as they aren't (checked every second and when a field loses focus). */
export function whenIdle(fn) {
  if (!busyCheck()) { fn(); return; }
  if (idleWait) { idleWait.fns.push(fn); return; }
  const run = () => {
    if (!idleWait || busyCheck()) return;
    const { fns, t } = idleWait;
    clearInterval(t); document.removeEventListener("focusout", onOut); idleWait = null;
    fns.forEach((f) => f());
  };
  const onOut = () => setTimeout(run, 50);
  idleWait = { fns: [fn], t: setInterval(run, 1000) };
  document.addEventListener("focusout", onOut);
}

/**
 * Registers the service worker. A newly installed version is switched to automatically once the person isn't busy
 * (no Reload button), and the page then reloads into it. Updates are also checked when the app comes back to the front.
 */
export async function registerSW() {
  if (!("serviceWorker" in navigator)) return null;
  const hadController = !!navigator.serviceWorker.controller;
  const reg = await navigator.serviceWorker.register("./sw.js?v=1132");
  const activate = () => whenIdle(() => reg.waiting?.postMessage({ type: "SKIP_WAITING" }));
  if (reg.waiting && navigator.serviceWorker.controller) activate();
  reg.addEventListener("updatefound", () => {
    const nw = reg.installing;
    nw?.addEventListener("statechange", () => { if (nw.state === "installed" && navigator.serviceWorker.controller) activate(); });
  });
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading || !hadController) return;
    reloading = true;
    whenIdle(() => location.reload());
  });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
  return reg;
}
