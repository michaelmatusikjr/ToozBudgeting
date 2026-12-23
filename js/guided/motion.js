// Guided tab motion: cards are already in place before anything moves, so a skipped animation loses nothing.
const EASE = "cubic-bezier(.2,.75,.2,1)";
const still = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const go = (el, frames, o) => { if (el?.animate && !still()) el.animate(frames, { easing: EASE, fill: "backwards", ...o }); };

function deal(scene, wait) {
  scene.querySelectorAll(".gd-pick, .gd-row").forEach((c, i) => go(c, [{ opacity: 0, transform: "translateY(26px) rotate(.8deg) scale(.98)" }, { opacity: 1, transform: "none" }], { duration: 440, delay: wait + Math.min(i, 8) * 40 }));
}

/** how: "open" (from the tapped card's box), "back", or "rise". */
export function arrive(stage, scene, how, from) {
  const lead = scene.querySelector(".gd-lead");
  if (how === "back") {
    go(scene, [{ opacity: 0, transform: "translateY(-14px) scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 380 });
    return;
  }
  if (how === "open" && from && lead && !still()) {
    const base = stage.getBoundingClientRect();
    const px = (r, color) => ({ left: `${r.left - base.left}px`, top: `${r.top - base.top}px`, width: `${r.width}px`, height: `${r.height}px`, backgroundColor: color });
    const ghost = Object.assign(document.createElement("div"), { className: "gd-ghost" });
    ghost.setAttribute("aria-hidden", "true");
    stage.append(ghost);
    const done = () => ghost.remove();
    ghost.animate([px(from, getComputedStyle(stage).getPropertyValue("--gd-choice")), px(lead.getBoundingClientRect(), getComputedStyle(lead).backgroundColor)], { duration: 420, easing: "cubic-bezier(.35,.1,.1,1)", fill: "both" }).finished.then(done, done);
    setTimeout(done, 800);
    go(lead, [{ opacity: 0 }, { opacity: 0, offset: .7 }, { opacity: 1 }], { duration: 500, easing: "linear" });
    deal(scene, 230);
    return;
  }
  go(lead, [{ opacity: 0, transform: "translateY(22px)" }, { opacity: 1, transform: "none" }], { duration: 480 });
  deal(scene, 130);
}
