// The shared pop-in (css/motion.css) app-wide; only first appearance animates, never a repaint of the same screen.

const STEP = 38; // css --pop-step
const MAX_I = 8;
const WINDOW = 700;
const BLOCK = 160;
const MAX_ITEMS = 40;

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function targets(root) {
  const out = [];
  const walk = (el) => {
    for (const kid of el.children) {
      if (out.length >= MAX_ITEMS) return;
      const r = kid.getBoundingClientRect();
      if (!r.height || !r.width) continue;
      if (r.top > innerHeight) return;
      if (r.bottom < 0) continue;
      if (r.height > BLOCK && kid.children.length) walk(kid);
      else if (getComputedStyle(kid).position !== "fixed") out.push(kid);
    }
  };
  walk(root);
  return out;
}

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

export function popChildren(root, opts) {
  if (root && !reduced()) popIn(targets(root), opts);
}

let shownKey = null;
let shownAt = 0;
let panelShown = false;
/** After each app paint; `page` names the screen (nav and month). The alerts panel is rebuilt by every paint. */
export function popScreen(appRoot, page) {
  const view = appRoot.querySelector("#view");
  const root = view || appRoot.firstElementChild;
  const key = view ? page : `${root?.className}|${root?.firstElementChild?.className}`;
  const now = performance.now();
  if (key !== shownKey) { shownKey = key; shownAt = now; }
  const elapsed = now - shownAt;
  if (elapsed < WINDOW) popChildren(root, { elapsed });
  const panel = appRoot.querySelector(".notif-modal");
  if (panel && !panelShown) {
    panel.parentElement.classList.add("pop-in");
    popIn([panel]);
    popChildren(panel, { elapsed: -STEP });
  }
  panelShown = !!panel;
}
