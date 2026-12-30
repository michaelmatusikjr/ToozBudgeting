// A slider in a linked pair of lists (coverlink.js), used by both cover screens.
import { h } from "../ui.js";
import { fmt } from "../util.js";
import { reach, slideTo, snap } from "../coverlink.js";

/** Moves `own[k]` and with it `other`; `paint` redraws every row and calls each slider's `show`. */
export function linkSlider({ name, cls = "", own, other, k, paint }) {
  const row = own[k];
  // The amounts when the finger came down. Each step starts from them, so sliding back undoes it exactly.
  let start = null;
  const el = h("input", { type: "range", class: `slide-link ${cls}`, min: "0", step: "any", "aria-label": name });
  const set = (n) => {
    start?.forEach(([r, was]) => { r.n = was; });
    slideTo(own, other, k, n);
    paint();
  };
  el.addEventListener("pointerdown", () => {
    start = [...own, ...other].map((r) => [r, r.n]);
    // Holds back a repaint from a sync while the finger is down (Safari doesn't focus a slider by itself).
    el.focus({ preventScroll: true });
  });
  for (const end of ["pointerup", "change"]) {
    el.addEventListener(end, (e) => { if (!start) return; start = null; paint(); if (e.pointerType === "touch") el.blur(); });
  }
  el.addEventListener("input", () => set(snap(Number(el.value) || 0, row.max)));
  el.addEventListener("keydown", (e) => {
    const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10, Home: -Infinity, End: Infinity }[e.key];
    if (!by) return;
    e.preventDefault();
    start = null;
    set(by > 0 ? Math.floor(row.n + 0.001) + by : Math.ceil(row.n - 0.001) + by);
  });
  const show = () => {
    el.max = String(row.max);
    el.value = String(row.n);
    el.disabled = !start && row.n < 0.005 && reach(own, other, k) < 0.005;
    el.setAttribute("aria-valuetext", fmt(row.n));
  };
  return { el, show, set: (n) => { start = null; set(n); }, most: () => reach(own, other, k) };
}
