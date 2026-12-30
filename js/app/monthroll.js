// A new month while the app is open: the view moves along if it was on the current month.
import { monthKey } from "../util.js";

const KEY = "toozbudgeting:month";
const saved = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
let seen = saved() || monthKey();

/** Called before each paint. A month opened on purpose stays, and an open sheet keeps the month it was opened for. */
export function rollMonth(ctx) {
  const now = monthKey();
  if (seen === now && saved() === now) return;
  if (seen !== now && document.querySelector(".scrim")) return;
  if (ctx.month === seen && seen < now) {
    ctx.month = now;
    if (location.hash.startsWith(`#budget/${seen}`)) history.replaceState(null, "", `#budget/${now}`);
  }
  seen = now;
  try { sessionStorage.setItem(KEY, now); } catch { /* storage blocked */ }
}

/** Repaints when the month turns, whether the app sat open or comes back to the front. */
export function watchMonth(repaint) {
  const look = () => { if (document.visibilityState === "visible" && monthKey() !== seen) repaint(); };
  document.addEventListener("visibilitychange", look);
  setInterval(look, 30000);
}
