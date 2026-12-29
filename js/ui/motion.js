// The shared pop-in (css/motion.css) for sheets, toasts and menus. Screens and their rows no longer pop (Mick, Dec 16).

const STEP = 38; // css --pop-step
const MAX_I = 8;

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** `small` grows from 60% like the + menu; `elapsed` ms skips ahead (a repaint mid-way), or waits when negative. */
export function popIn(els, { elapsed = 0, small = false } = {}) {
  if (reduced()) return;
  els.forEach((el, i) => {
    el.style.setProperty("--pop-i", String(Math.min(i, MAX_I) - elapsed / STEP));
    el.classList.add("pop-in");
    if (!small) el.classList.add("pop-row");
    // A held animation would override a swiped row's transform, so the class comes off after the movement ends.
    const end = (e) => { if (e.target === el && e.animationName === "pop-move") done(); };
    const done = () => {
      el.removeEventListener("animationend", end);
      el.classList.remove("pop-in", "pop-row");
      el.style.removeProperty("--pop-i");
    };
    el.addEventListener("animationend", end);
    setTimeout(done, 1200);
  });
}

// A sheet opened by tapping a row grows out of that row (a short move, only on a tap; nothing else moves).
let tap = null;
export const rememberTap = (row) => { tap = row ? { rect: row.getBoundingClientRect(), at: performance.now() } : null; };
if (typeof document !== "undefined") document.addEventListener("click", (e) => rememberTap(e.target.closest?.(".tx, .bud-cat, .acc-row, .pay-row")), true);

/** Returns true when it animated; false means the caller should use the plain pop. */
export function growFromTap(el, now = performance.now()) {
  const from = tap;
  tap = null;
  if (!from || now - from.at > 600 || reduced() || !el.animate) return false;
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height || !from.rect.width) return false;
  const sx = Math.min(1, from.rect.width / r.width), sy = Math.max(0.04, Math.min(1, from.rect.height / r.height));
  const dx = from.rect.left + from.rect.width / 2 - (r.left + r.width / 2), dy = from.rect.top + from.rect.height / 2 - (r.top + r.height / 2);
  el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, opacity: 0.35 }, { transform: "none", opacity: 1 }], { id: "arrive", duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" });
  return true;
}
