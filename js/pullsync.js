// Sync household and bank: pull down (touch) or the header ↻ (computer).
import { h, toast } from "./ui.js";
import { syncNow } from "./sync.js";
import { bankAccess, requestSync, pullBank, plainBankError } from "./banksync.js";
import { friendlyError } from "./friendly.js";
import { bindSearchGesture } from "./search/gesture.js";
import { pullStep, syncThread } from "./syncthread.js";

let busy = null;
/** One run at a time; resolves with a line to show and whether all of it worked. */
export function syncEverything(ctx) {
  if (!busy) busy = syncInner(ctx).finally(() => { busy = null; });
  return busy;
}

async function syncInner(ctx) {
  if (navigator.onLine === false) return { ok: false, text: "You're offline. Changes sync once you're back online." };
  const lines = [];
  let ok = true;
  try {
    const r = await syncNow(ctx);
    if (r?.changed) lines.push("Updates from your household are in.");
  } catch (e) { ok = false; lines.push(friendlyError(e, "Couldn’t sync with your household.")); }
  if ((await bankAccess()).canApply && ctx.budget()) {
    try {
      const res = await requestSync();
      const errs = (res.results || []).filter((x) => x.error).length;
      const out = await pullBank(ctx);
      if (out.text) lines.push(`Bank: ${out.text}.`);
      if (errs) ok = false;
      if (errs) lines.push(`${errs} bank${errs === 1 ? " needs" : "s need"} attention in Bank sync.`);
    } catch (e) { ok = false; lines.push(`Bank sync: ${plainBankError(e)}`); }
  }
  return { ok, text: lines.join(" ") || "Up to date" };
}

async function runAndShow(ctx, thread) {
  thread.sync();
  const result = await syncEverything(ctx).catch((e) => ({ ok: false, text: friendlyError(e, "Couldn’t sync.") }));
  thread.done(result);
  toast(""); // the "what changed" bubble, if a balance moved
  ctx.render();
}

/** CSS shows it only with a mouse or trackpad. */
export function refreshButton(ctx) {
  if (!ctx.account?.token) return null;
  const b = h("button", {
    type: "button", class: `hdr-sync${busy ? " spin" : ""}`, "aria-label": "Sync now", title: "Sync now: household and bank",
    onclick: async () => {
      b.classList.add("spin");
      b.disabled = true;
      await runAndShow(ctx, syncThread());
      b.classList.remove("spin");
      b.disabled = false;
    },
  }, h("span", { class: "hdr-sync-ico", text: "↻" }));
  return b;
}

// Elements with their own drag (touch-action: none) never pull.
function ownsDrag(el) {
  for (let i = 0; el && el !== document.body && i < 8; i++, el = el.parentElement) {
    if (getComputedStyle(el).touchAction === "none") return true;
  }
  return false;
}

// The Guide scrolls inside its own box.
function scrolledDown(el) {
  if ([...document.querySelectorAll(".gd-scene, .gd-scene.inner > .gd-lead")].some((n) => n.scrollTop > 0)) return true;
  for (; el && el !== document.body; el = el.parentElement) if (el.scrollTop > 0) return true;
  return false;
}

let bound = false;
export function bindPullSync(ctx) {
  if (bound) return;
  bound = true;
  bindSearchGesture(ctx); // two fingers
  let y0 = 0, x0 = 0, lock = null, armed = false, thread = null;
  const vib = (p) => { try { navigator.vibrate?.(p); } catch { /* not supported */ } };
  const reset = () => { lock = null; armed = false; };
  // Listen on the touched element: once a re-render replaces it, its events no longer reach document.
  let held = null;
  const release = () => {
    held?.removeEventListener("touchmove", move);
    held?.removeEventListener("touchend", end);
    held?.removeEventListener("touchcancel", stop);
    held = null;
  };
  const move = (e) => {
    if (lock === "no") return;
    const dy = e.touches[0].clientY - y0;
    const dx = e.touches[0].clientX - x0;
    if (lock === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      lock = dy > 0 && dy > Math.abs(dx) * 1.2 && window.scrollY <= 0 ? "pull" : "no";
      if (lock !== "pull") return;
      thread = syncThread();
    }
    const step = pullStep(dy);
    thread.pull(step);
    if (step.armed !== armed) { armed = step.armed; vib(armed ? 14 : 6); }
  };
  const end = async () => {
    release();
    const t = thread;
    const go = lock === "pull" && armed;
    reset();
    if (!t) return;
    if (!go) { thread = null; t.cancel(); return; }
    await runAndShow(ctx, t);
    thread = null;
  };
  const stop = () => {
    release();
    if (thread && !busy) { thread.cancel(); thread = null; reset(); }
  };
  document.addEventListener("touchstart", (e) => {
    lock = "no";
    if (e.touches.length !== 1) return;
    if (thread && !busy) { thread.cancel(); thread = null; armed = false; }
    release();
    if (window.scrollY > 0 || busy || thread) return;
    if (!ctx.account?.token || !ctx.budget() || ctx.ui.reorderMode) return;
    if (document.body.classList.contains("modal-open") || document.querySelector(".scrim, .ctx-scrim, .notif-overlay, .srch")) return;
    if (ownsDrag(e.target) || scrolledDown(e.target)) return;
    y0 = e.touches[0].clientY; x0 = e.touches[0].clientX;
    lock = null;
    held = e.target;
    held.addEventListener("touchmove", move, { passive: true });
    held.addEventListener("touchend", end, { passive: true });
    held.addEventListener("touchcancel", stop, { passive: true });
  }, { passive: true });
}
