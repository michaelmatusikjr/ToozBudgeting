// Guided tab motion, one style per look: cards are in place before anything moves, so a skipped animation loses nothing.
const EASE = "cubic-bezier(.2,.8,.2,1)";
const SPRING = "cubic-bezier(.3,1.5,.5,1)";
const still = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const go = (el, frames, o) => { if (el?.animate && !still()) el.animate(frames, { easing: EASE, fill: "backwards", ...o }); };
const from = (el, transform, o, extra) => go(el, [{ opacity: 0, transform, ...extra }, { opacity: 1, transform: "none", ...(extra?.filter ? { filter: "none" } : {}) }], o);
const wipe = (el, clip, o, transform) => go(el, [{ clipPath: clip, ...(transform ? { transform } : {}) }, { clipPath: "inset(0 0 0 0)", ...(transform ? { transform: "none" } : {}) }], o);

// Past this many, the rest arrive together, so a long list never keeps anyone waiting.
const STAGGER = 8;
const each = (els, transform, base, gap, duration, extra) => els.forEach((c, i) => from(c, transform, { delay: base + Math.min(i, STAGGER) * gap, duration, ...extra }));

function typing(scene, ms) {
  if (still()) return;
  const dots = Object.assign(document.createElement("div"), { className: "gd-dots" });
  dots.setAttribute("aria-hidden", "true");
  dots.append(...[0, 1, 2].map((i) => {
    const b = document.createElement("b");
    b.animate([{ transform: "none" }, { transform: "translateY(-5px)" }, { transform: "none" }], { duration: 300, delay: i * 90 });
    return b;
  }));
  scene.append(dots);
  setTimeout(() => dots.remove(), ms);
}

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
  editorial(lead, items, back, scene) {
    wipe(scene.querySelector(".gd-lead h1"), "inset(0 0 100% 0)", { duration: 650 }, "translateY(100%)");
    each(items, "translateY(18px)", 260, 60, 480);
  },
  bento(lead, items) {
    from(lead, "scale(.8)", { duration: 520, easing: SPRING });
    each(items, "scale(.5)", 80, 55, 520, { easing: SPRING });
  },
  instrument(lead, items, back, scene) {
    wipe(scene.querySelector(".gd-lead h1"), "inset(0 100% 0 0)", { duration: 500, easing: "steps(14)" });
    each(items, "translateY(14px) scale(.94)", 60, 45, 330, { easing: SPRING });
  },
  stack(lead, items) {
    from(lead, "translateY(14px)", { duration: 400 });
    each(items, "translateY(420px)", 0, 60, 620);
  },
  chat(lead, items, back, scene) {
    const wait = back ? 0 : 360;
    if (wait) typing(scene, wait);
    if (lead) lead.style.transformOrigin = "0 100%";
    from(lead, "scale(.6)", { delay: wait, duration: 400, easing: SPRING });
    each(items, "translateY(20px) scale(.7)", wait + 160, 60, 400, { easing: SPRING });
  },
  orbit(lead, items, back, scene) {
    from(lead, "scale(.94)", { duration: 450 });
    const ring = scene.querySelector(".gd-picks.orbit");
    if (!ring) { each(items, "translateY(30px) scale(.8)", 100, 55, 500, { easing: SPRING }); return; }
    items.forEach((c, i) => {
      const x = ring.clientWidth / 2 - (c.offsetLeft + c.offsetWidth / 2);
      const y = ring.clientHeight / 2 - (c.offsetTop + c.offsetHeight / 2);
      from(c, `translate(${x}px,${y}px) scale(.2) rotate(-90deg)`, { delay: i * 60, duration: 800, easing: SPRING });
    });
  },
  color(lead, items, back) {
    from(lead, back ? "translateY(-20px)" : "translateY(24px)", { duration: 360 });
    each(items, "translateY(120px)", 40, 45, 480);
  },
};

/** how: "open", "back" or "rise". */
export function arrive(look, scene, how) {
  const lead = scene.querySelector(".gd-lead");
  const items = [...scene.querySelectorAll(".gd-pick, .gd-row, .gd-day, .gd-fact")];
  (ARRIVE[look] || ARRIVE.atelier)(lead, items, how === "back", scene);
}

/** What the tapped card does before the next screen. Calls `next` once, then cleans up. */
export function leave(look, page, button, next) {
  if (still() || !button.animate || !button.classList.contains("gd-pick")) { next(); return; }
  if (look === "stack") {
    page.inert = true;
    const a = button.animate([{ transform: "none" }, { transform: "translateY(-34px) scale(1.04)" }], { duration: 220, easing: "ease-out", fill: "forwards" });
    const done = () => { page.inert = false; next(); };
    a.finished.then(done, done);
    return;
  }
  if (look === "color") {
    const box = page.getBoundingClientRect();
    const r = button.getBoundingClientRect();
    const flood = Object.assign(document.createElement("div"), { className: "gd-flood" });
    flood.setAttribute("aria-hidden", "true");
    flood.style.background = getComputedStyle(button).backgroundColor;
    page.append(flood);
    const grow = flood.animate([
      { left: `${r.left - box.left}px`, top: `${r.top - box.top}px`, width: `${r.width}px`, height: `${r.height}px` },
      { left: "0px", top: "0px", width: "100%", height: "100%" },
    ], { duration: 300, easing: "cubic-bezier(.5,0,.2,1)", fill: "forwards" });
    const done = () => {
      next();
      const out = flood.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, fill: "forwards" });
      out.finished.then(() => flood.remove(), () => flood.remove());
    };
    grow.finished.then(done, done);
    return;
  }
  next();
}
