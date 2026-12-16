// Two-finger swipe down: a Search bar follows the fingers.
import { h, artLabel } from "../ui.js";
import { openSearch, searchOpen } from "./screen.js";

const ARM = 70;
const MAX = 110;
const SPREAD = 0.3; // fingers this much farther or closer apart (as a share) make a pinch, not a swipe
let bound = false;

const mid = (t) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2, d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1 });
const blocked = (ctx, target) => document.body.classList.contains("modal-open") || !!document.querySelector(".scrim, .ctx-scrim, .notif-overlay, .am-wrap, .srch, .dock-host")
  || !ctx.budget() || !!ctx.ui.reorderMode || !!target?.closest?.("input, textarea, select, [contenteditable]");

export function bindSearchGesture(ctx) {
  if (bound) return;
  bound = true;
  let s = null; // { x, y, d, mode: "maybe" | "drag" | "no" }
  let bar = null;
  let armed = false;
  const vib = (p) => { try { navigator.vibrate?.(p); } catch { /* not supported */ } };
  const drop = () => { const el = bar; bar = null; armed = false; if (el) { el.style.transition = "transform .2s, opacity .2s"; el.style.setProperty("--d", "0px"); el.style.setProperty("--p", "0"); setTimeout(() => el.remove(), 220); } };

  document.addEventListener("touchstart", (e) => {
    if (e.touches.length === 2 && !s && !blocked(ctx, e.target)) { s = { ...mid(e.touches), mode: "maybe" }; return; }
    if (e.touches.length !== 2) { if (bar) drop(); s = e.touches.length > 2 ? { mode: "no" } : null; }
  }, { passive: true });

  // Not passive: the drag must not also scroll the page.
  document.addEventListener("touchmove", (e) => {
    if (!s || s.mode === "no" || e.touches.length !== 2) return;
    const n = mid(e.touches);
    const dy = n.y - s.y;
    if (s.mode === "maybe") {
      if (Math.abs(dy) < 10 && Math.abs(n.x - s.x) < 10) return;
      const swipe = dy > 0 && dy > Math.abs(n.x - s.x) * 1.5 && Math.abs(n.d - s.d) / s.d < SPREAD;
      if (!swipe) { s.mode = "no"; return; }
      s.mode = "drag";
      bar = h("div", { class: "srch-pull", "aria-hidden": "true" }, ...artLabel("🔍 Search"));
      document.body.append(bar);
    }
    if (Math.abs(n.d - s.d) / s.d >= SPREAD * 1.6) { s.mode = "no"; drop(); return; }
    if (e.cancelable) e.preventDefault();
    const dist = Math.max(0, Math.min(MAX, dy * 0.6));
    bar.style.setProperty("--d", `${dist}px`);
    bar.style.setProperty("--p", String(Math.min(1, dist / ARM)));
    const now = dist >= ARM;
    if (now !== armed) { armed = now; bar.classList.toggle("armed", armed); vib(armed ? 14 : 6); }
  }, { passive: false });

  const end = () => {
    const go = s?.mode === "drag" && armed;
    s = null;
    if (!bar) return;
    if (go) { const el = bar; bar = null; armed = false; el.remove(); if (!searchOpen()) openSearch(ctx, { instant: true }); } else drop();
  };
  document.addEventListener("touchend", (e) => { if (e.touches.length < 2) end(); }, { passive: true });
  document.addEventListener("touchcancel", () => { s = null; drop(); }, { passive: true });

  window.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && ctx.budget() && !searchOpen()) { e.preventDefault(); openSearch(ctx); }
  });
}
