// Guide motion, per look.
// Content is in place first, so a skipped animation loses nothing.
const EASE = "cubic-bezier(.2,.8,.2,1)";
const SPRING = "cubic-bezier(.3,1.5,.5,1)";
const still = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const go = (el, frames, o) => { if (el?.animate && !still()) el.animate(frames, { easing: EASE, fill: "backwards", id: "arrive", ...o }); };
const from = (el, transform, o, extra) => go(el, [{ opacity: 0, transform, ...extra }, { opacity: 1, transform: "none", ...(extra?.filter ? { filter: "none" } : {}) }], o);
const wipe = (el, clip, o) => go(el, [{ clipPath: clip }, { clipPath: "inset(0 0 0 0)" }], o);

// Past this many, the rest arrive together, so a long list never keeps anyone waiting.
const STAGGER = 8;
const each = (els, transform, base, gap, duration, extra) => els.forEach((c, i) => from(c, transform, { delay: base + Math.min(i, STAGGER) * gap, duration, ...extra }));

const ARRIVE = {
  atelier(lead, items, back) {
    from(lead, back ? "translateY(-16px)" : "translateY(30px)", { duration: 520 });
    each(items, "translate(30px,30px) rotate(3deg)", 160, 70, 520);
  },
  glass(lead, items) {
    from(lead, "scale(.9)", { duration: 620 }, { filter: "blur(14px)" });
    each(items, "scale(.86)", 100, 55, 620, { easing: SPRING });
  },
  bank(lead, items) {
    from(lead, "translateY(8px)", { duration: 900 });
    each(items, "translateY(10px)", 200, 90, 700);
    items.forEach((c, i) => wipe(c, "inset(0 100% 0 0)", { delay: 200 + Math.min(i, STAGGER) * 90, duration: 800 }));
  },
  instrument(lead, items, back, scene) {
    wipe(scene.querySelector(".gd-lead h1"), "inset(0 100% 0 0)", { duration: 500, easing: "steps(14)" });
    each(items, "translateY(14px) scale(.94)", 60, 45, 330, { easing: SPRING });
  },
  stack(lead, items) {
    from(lead, "translateY(14px)", { duration: 400 });
    each(items, "translateY(420px)", 0, 60, 620);
  },
};

// Once per launch: later screens keep only the steady drift.
let entered = false;
function enterBackground(root) {
  if (entered || !root) return;
  entered = true;
  root.classList.add("bg-in");
  // Removed so a change of look doesn't play the next one's entrance.
  setTimeout(() => root.classList.remove("bg-in"), 2500);
}

/** how: "open", "back" or "rise". */
export function arrive(look, scene, how) {
  enterBackground(scene.closest(".gd"));
  const lead = scene.querySelector(".gd-lead");
  const items = [...scene.querySelectorAll(".gd-pick, .gd-short, .gd-row, .gd-day, .gd-fact")];
  (ARRIVE[look] || ARRIVE.atelier)(lead, items, how === "back", scene);
}

/** What the tapped card does before the next screen. Calls `next` once, then cleans up. */
export function leave(look, page, button, next) {
  if (still() || !button.animate || !button.classList.contains("gd-pick")) { next(); return; }
  if (look === "stack") {
    page.inert = true;
    button.style.zIndex = "1";
    const a = button.animate([{ transform: "none" }, { transform: "translateY(-34px) scale(1.04)" }], { duration: 220, easing: "ease-out", fill: "forwards" });
    const done = () => { page.inert = false; next(); };
    a.finished.then(done, done);
    return;
  }
  next();
}
