// The drag bar under a split line, for the sheet and the Guide.
import { h } from "../../ui.js";

export function splitBar({ total, value, label, onDrag }) {
  const el = h("input", { type: "range", class: "split-bar", min: "0", step: "any", "aria-label": `Amount for ${label}` });
  el.set = (amount, of) => {
    el.max = String(of);
    el.value = String(amount);
    el.style.setProperty("--p", `${of > 0 ? Math.min(100, (amount / of) * 100) : 0}%`);
  };
  el.set(value, total);
  el.addEventListener("input", () => onDrag(Number(el.value) || 0));
  // The page's own drags (search, pull to sync) must not see this one.
  for (const type of ["touchstart", "touchmove"]) el.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  return el;
}
