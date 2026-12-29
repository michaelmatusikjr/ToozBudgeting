// Undo and Redo: buttons and tab bar swipe.
import { h, toast, confirmDialog } from "../ui.js";
import { art } from "../art.js";

/** The steps that swap the whole budget. */
export const WHOLE = { restore: "Restored a backup", erase: "Erased this device" };

/** Asked before Undo throws away a restored budget, or everything since an erase. */
export function askWhole(what, run) {
  confirmDialog({
    title: `Undo the ${what}?`,
    message: `${what === "restore" ? "The budget you restored" : "Everything in ToozBudget now"} goes away, and your budget from before the ${what} comes back.`,
    confirm: `Undo the ${what}`, cancel: "Keep this budget", danger: true, onConfirm: run,
  });
}

const pullText = (ctx, undo) => {
  const what = ctx.undoLabel(!undo);
  return `${undo ? "Undo" : "Redo"}${what ? ` · ${what}` : ""}`;
};
const UNDO_ARM = 96; // px of sideways drag before the button is "armed"

/** One step back (or forward), saying what changed. */
export function stepHistory(ctx, undo) {
  const what = ctx.undoLabel(!undo);
  const line = (w) => `${undo ? "↩ Undone" : "↪ Redone"}${w ? ` · ${w}` : ""}`;
  const say = () => toast(line(what), { short: line(what.split(" → ")[0]) });
  if (undo) ctx.undo(say); else { ctx.redo(); say(); }
}

/** The Guide's two buttons, over the same history. */
export function undoButtons(ctx) {
  const make = (undo) => h("button", { type: "button", class: "gd-find gd-undo", "aria-label": undo ? "Undo" : "Redo", onclick: () => stepHistory(ctx, undo) }, art(undo ? "undo" : "redo"));
  const back = make(true), forward = make(false);
  return {
    els: [back, forward],
    /** Greyed while something unsaved is open: stepping history under a draft could save stale values over it. */
    sync(busy) {
      for (const [el, undo] of [[back, true], [forward, false]]) el.disabled = busy || ctx.readOnly() || !ctx.canUndo(undo);
    },
  };
}

export function bindUndoSwipe(bar, ctx) {
  let x0 = 0, y0 = 0, tracking = false, lock = null, swiped = 0, pull = null, armed = false, dir = 0;
  const vib = (p) => { try { navigator.vibrate?.(p); } catch { /* not supported */ } };
  const available = (undo) => !ctx.readOnly() && ctx.canUndo(undo);
  const makePull = (undo) => {
    pull?.remove();
    const can = available(undo);
    pull = h("div", { class: `undo-pull ${undo ? "from-right" : "from-left"}${can ? "" : " none"}`, "aria-hidden": "true" },
      h("span", { class: "undo-pull-ico", text: undo ? "↩" : "↪" }),
      h("span", { class: "undo-pull-label", text: can ? pullText(ctx, undo) : (ctx.readOnly() ? "View only" : undo ? "Nothing to undo" : "Nothing to redo") }),
    );
    const r = bar.getBoundingClientRect();
    pull.style.bottom = `${Math.max(0, innerHeight - r.top) + 10}px`;
    document.body.append(pull);
    return can;
  };
  const paint = (dx) => {
    const undo = dx < 0;
    const d = undo ? -1 : 1;
    if (d !== dir) { dir = d; armed = false; makePull(undo); }
    const can = !pull.classList.contains("none");
    const p = Math.min(1, Math.abs(dx) / UNDO_ARM);
    pull.style.setProperty("--p", p.toFixed(3));
    const now = can && p >= 1;
    if (now !== armed) { armed = now; pull.classList.toggle("armed", armed); vib(armed ? 14 : 6); }
  };
  const reset = (animate) => {
    const el = pull;
    pull = null; armed = false; dir = 0;
    if (!el) return;
    el.classList.add("leaving");
    setTimeout(() => el.remove(), 200);
  };
  bar.addEventListener("touchstart", (e) => {
    tracking = e.touches.length === 1 && !e.target.closest?.(".am-add"); lock = null; swiped = 0;
    x0 = e.touches[0]?.clientX || 0;
    y0 = e.touches[0]?.clientY || 0;
  }, { passive: true });
  bar.addEventListener("touchmove", (e) => {
    if (!tracking) return;
    const dx = (e.touches[0]?.clientX || 0) - x0;
    const dy = (e.touches[0]?.clientY || 0) - y0;
    if (!lock) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      lock = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
      if (lock === "v") { tracking = false; return; }
    }
    if (e.cancelable) e.preventDefault();
    if (Math.abs(dx) < 4) { if (pull) pull.style.setProperty("--p", "0"); return; }
    paint(dx);
  }, { passive: false });
  bar.addEventListener("touchend", () => {
    if (!tracking) return;
    tracking = false;
    if (lock !== "h") { reset(false); return; }
    swiped = Date.now();
    const run = armed, undo = dir < 0;
    reset(true);
    if (!run) return;
    stepHistory(ctx, undo);
  });
  bar.addEventListener("touchcancel", () => { tracking = false; reset(true); });
  bar.addEventListener("click", (e) => {
    if (Date.now() - swiped < 400) { e.preventDefault(); e.stopPropagation(); }
  }, true);
}
