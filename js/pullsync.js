// Pull down from the top of any page (touch) or the header's ↻ (computer) to sync the household budget and the bank.
import { h, toast } from "./ui.js";
import { syncNow } from "./sync.js";
import { bankAccess, requestSync, pullBank, plainBankError } from "./banksync.js";
import { friendlyError } from "./friendly.js";
import { bindSearchGesture } from "./search/gesture.js";

const ARM = 64; // px, after resistance
const MAX = 96;

let busy = null;
/** One run at a time; resolves with a line to show. */
export function syncEverything(ctx) {
  if (!busy) busy = syncInner(ctx).finally(() => { busy = null; });
  return busy;
}

async function syncInner(ctx) {
  if (navigator.onLine === false) return "You're offline. Changes sync once you're back online.";
  const lines = [];
  try {
    const r = await syncNow(ctx);
    if (r?.changed) lines.push("Updates from your household are in.");
  } catch (e) { lines.push(friendlyError(e, "Couldn’t sync with your household.")); }
  if ((await bankAccess()).canApply && ctx.budget()) {
    try {
      const res = await requestSync();
      const errs = (res.results || []).filter((x) => x.error).length;
      const out = await pullBank(ctx);
      if (out.text) lines.push(`Bank: ${out.text}.`);
      if (errs) lines.push(`${errs} bank${errs === 1 ? " needs" : "s need"} attention in Bank sync.`);
    } catch (e) { lines.push(`Bank sync: ${plainBankError(e)}`); }
  }
  return lines.join(" ") || "Up to date";
}

async function runAndShow(ctx) {
  const msg = await syncEverything(ctx);
  toast(msg);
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
      await runAndShow(ctx);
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

// The Guide scrolls inside its own box, so the window always reads as at the top there.
function scrolledDown(el) {
  if (document.querySelector(".gd-scene")?.scrollTop > 0) return true;
  for (; el && el !== document.body; el = el.parentElement) if (el.scrollTop > 0) return true;
  return false;
}

let bound = false;
export function bindPullSync(ctx) {
  if (bound) return;
  bound = true;
  bindSearchGesture(ctx); // two fingers down is search; one finger is sync
  let y0 = 0, x0 = 0, lock = null, armed = false, chip = null, dist = 0;
  const vib = (p) => { try { navigator.vibrate?.(p); } catch { /* not supported */ } };
  const reset = () => { lock = null; armed = false; dist = 0; };
  const drop = (el) => {
    el.classList.add("pop-out");
    setTimeout(() => el.remove(), 200);
  };
  document.addEventListener("touchstart", (e) => {
    lock = "no";
    if (e.touches.length !== 1 || window.scrollY > 0 || busy || chip) return;
    if (!ctx.account?.token || !ctx.budget() || ctx.ui.reorderMode) return;
    if (document.body.classList.contains("modal-open") || document.querySelector(".scrim, .ctx-scrim, .notif-overlay, .srch")) return;
    if (ownsDrag(e.target) || scrolledDown(e.target)) return;
    y0 = e.touches[0].clientY; x0 = e.touches[0].clientX;
    lock = null;
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (lock === "no") return;
    const dy = e.touches[0].clientY - y0;
    const dx = e.touches[0].clientX - x0;
    if (lock === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      lock = dy > 0 && dy > Math.abs(dx) * 1.2 && window.scrollY <= 0 ? "pull" : "no";
      if (lock !== "pull") return;
      chip = h("div", { class: "pull-sync", "aria-hidden": "true" }, h("span", { class: "pull-sync-ico", text: "↻" }));
      document.body.append(chip);
    }
    dist = Math.max(0, Math.min(MAX, dy * 0.5));
    chip.style.setProperty("--d", `${dist}px`);
    chip.style.setProperty("--p", String(Math.min(1, dist / ARM)));
    chip.style.setProperty("--r", `${dist * 4}deg`);
    const now = dist >= ARM;
    if (now !== armed) { armed = now; chip.classList.toggle("armed", armed); vib(armed ? 14 : 6); }
  }, { passive: true });
  const end = async () => {
    const el = chip;
    const go = lock === "pull" && armed;
    reset();
    if (!el) return;
    if (!go) { chip = null; drop(el); return; }
    el.classList.add("spin");
    el.style.setProperty("--d", `${ARM}px`);
    await runAndShow(ctx);
    chip = null;
    drop(el);
  };
  document.addEventListener("touchend", end, { passive: true });
  document.addEventListener("touchcancel", () => { if (chip && !chip.classList.contains("spin")) { const el = chip; chip = null; reset(); drop(el); } }, { passive: true });
}
