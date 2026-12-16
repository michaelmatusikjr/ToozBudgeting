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
