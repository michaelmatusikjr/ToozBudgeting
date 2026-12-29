/**
 * Swipe actions on a list row, a "lift-out" (the same gesture as Daily Tracker's rows): swiping lifts the row out of its
 * slot and slides it to the side; that side's actions (inner, outer) rise in the slot, outer first.
 * A partial swipe holds them open to tap; swiping all the way through runs the outermost one.
 */
import { h } from "./ui.js";

const SLOT_W = 74;      // one action well
const GAP = 6;          // between wells
const POP_PX = 28;      // the row has popped out after this much movement
const LIFT = 0.04;      // ...to 1.04x size
const START = 8;        // px before a touch counts as a swipe (or a scroll)
const OPEN_AT = 40;     // px: letting go beyond this keeps the buttons open
let openRow = null;     // { el, close(animate) }

export const closeOpenRow = () => openRow?.close(true);
export const swipeOpen = () => !!openRow;

const ICONS = {
  check: '<path d="m5 12 5 5L20 7"/>',
  uncheck: '<circle cx="12" cy="12" r="8"/><path d="M8.5 8.5l7 7"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  select: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
};
export function swIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "sw-ico");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = ICONS[name] || "";
  return svg;
}

function vibrate(ms) {
  try { navigator.vibrate?.(ms); } catch { /* not supported */ }
}

/**
 * Make `el` swipeable. actionsFor(side) → [inner, outer] of { name, label, icon, run } for "right" / "left"
 * ([] = nothing that way). Touch only: the gesture locks to horizontal after a few pixels, vertical scrolling is left alone.
 */
export function makeSwipeable(el, actionsFor) {
  el.classList.add("swipe-row");
  let sx = 0, sy = 0, base = 0, active = false, lock = null, dx = 0, side = null, acts = [], layer = null, dragged = false, wasOpen = false, lastMx = 0, raf = 0;
  const reduced = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const back = (t) => { const c = 1.9; t -= 1; return 1 + t * t * ((c + 1) * t + c); }; // ease out with a small overshoot
  const outset = () => (layer ? Math.max(0, (layer.el.offsetWidth - el.offsetWidth) / 2) : 0);
  const cardOut = () => -parseFloat(getComputedStyle(el, "::after").left) || 0;
  const openW = () => acts.length * SLOT_W + (acts.length - 1) * GAP + 2 * GAP + cardOut() - outset();

  const rise = (w, e, x, wd) => {
    if (!w) return;
    w.shaft.style.left = `${x}px`; w.shaft.style.width = `${wd}px`;
    w.shaft.style.opacity = e > 0 ? clamp01(e * 4).toFixed(3) : "0";
    w.shaft.style.pointerEvents = e >= 0.9 ? "auto" : "none";
    const k = e <= 0 ? 0 : back(clamp01(e));
    w.cell.style.transform = `scale(${(0.5 + 0.5 * k).toFixed(3)})`;
    w.dim.style.opacity = (0.55 * (1 - clamp01(k))).toFixed(3);
  };
  /** v = signed offset of the row (negative = moved left). */
  const render = (v) => {
    dx = v;
    if (!layer) return;
    const W = el.offsetWidth, LW = layer.el.offsetWidth || W, r = Math.abs(v), dir = v < 0 ? 1 : -1;
    const calm = reduced();
    const outerW = layer.wells[layer.wells.length - 1], innerW = layer.wells.length > 1 ? layer.wells[0] : null;
    const commit = r > W * 0.55;
    const pos = (i) => (dir === 1 ? LW - GAP - (i + 1) * SLOT_W - i * GAP : GAP + i * (SLOT_W + GAP));
    const pop = calm ? 0 : clamp01(r / POP_PX);
    const scale = 1 + LIFT * pop;
    el.style.transform = v ? `translateX(${v.toFixed(1)}px)${pop ? ` scale(${scale.toFixed(3)})` : ""}` : "";
    // The slot and wells live inside the row but are counter-transformed so they stay put while it moves.
    layer.el.style.transform = v ? `${pop ? `scale(${(1 / scale).toFixed(4)}) ` : ""}translateX(${(-v).toFixed(1)}px)` : "";
    layer.lift.style.transform = `translateX(${v.toFixed(1)}px) scale(${scale.toFixed(3)})`;
    layer.lift.style.opacity = pop.toFixed(3);
    layer.slot.style.opacity = calm ? "1" : pop.toFixed(3);
    for (const w of layer.wells) rise(w, 0, 0, 0);
    if (calm) {
      rise(innerW, commit ? 0 : 1, pos(1), SLOT_W);
      if (commit) rise(outerW, 1, dir === 1 ? LW - r : 0, r); else rise(outerW, 1, pos(0), SLOT_W);
      return;
    }
    const eOut = (r - 14) / (SLOT_W * 0.9), eIn = (r - SLOT_W - GAP - 8) / (SLOT_W * 0.9);
    rise(innerW, commit ? 0 : eIn, pos(1), SLOT_W);
    if (commit) rise(outerW, 1, dir === 1 ? LW - r : 0, r); else rise(outerW, eOut, pos(0), SLOT_W);
  };
  const tweenTo = (to, ms, done) => {
    cancelAnimationFrame(raf);
    const from = dx, t0 = performance.now();
    if (!el.isConnected || from === to) { render(to); done?.(); return; }
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms), e = 1 - (1 - k) ** 3;
      render(from + (to - from) * e);
      if (k < 1) raf = requestAnimationFrame(step); else done?.();
    };
    raf = requestAnimationFrame(step);
  };
  const dropLayer = () => {
    cancelAnimationFrame(raf);
    layer?.el.remove(); layer = null;
    el.classList.remove("swiping");
    el.style.transform = "";
    for (const p of ["--sw-bg", "--sw-radius"]) el.style.removeProperty(p);
  };
  const buildLayer = (s) => {
    dropLayer();
    side = s; acts = actionsFor(s) || [];
    if (!acts.length) return false;
    const cs = getComputedStyle(el);
    const bg = cs.backgroundColor === "rgba(0, 0, 0, 0)" || cs.backgroundColor === "transparent"
      ? getComputedStyle(document.body).backgroundColor : cs.backgroundColor;
    el.style.setProperty("--sw-bg", bg);
    el.style.setProperty("--sw-radius", "12px");
    const slot = h("div", { class: "sw-slot" }), lift = h("div", { class: "sw-lift" });
    const wells = acts.map((a, i) => {
      const dim = h("span", { class: "sw-dim" });
      const cell = h("button", {
        type: "button",
        class: `sw-btn sw-${a.name}${i === acts.length - 1 ? " sw-outer" : ""}`,
        "aria-label": a.label,
        onclick: (e) => { e.stopPropagation(); finish(a); },
      }, swIcon(a.icon), h("span", { text: a.label }), dim);
      return { shaft: h("div", { class: "sw-shaft" }, cell), cell, dim, act: a };
    });
    // DOM order = left-to-right order on screen (outermost at the row's far edge)
    const layerEl = h("div", { class: `swipe-under side-${s}` }, slot, lift, ...(s === "left" ? wells : [...wells].reverse()).map((w) => w.shaft));
    layer = { el: layerEl, slot, lift, wells };
    el.classList.add("swiping");
    el.append(layerEl);
    return true;
  };
  const finish = (a) => {
    close(false);
    a.run();
  };
  function close(animate) {
    if (openRow?.el === el) openRow = null;
    document.removeEventListener("touchstart", outside, true);
    window.removeEventListener("scroll", onScroll);
    base = 0;
    if (!el.isConnected || !animate || !layer) { cancelAnimationFrame(raf); dx = 0; dropLayer(); return; }
    tweenTo(0, 240, () => { if (dx === 0) dropLayer(); });
  }
  const outside = (e) => { if (!el.contains(e.target)) close(true); };
  const onScroll = () => close(true);
  const settleOpen = () => {
    const w = openW() * (dx < 0 ? -1 : 1);
    tweenTo(w, 240); base = w;
    openRow = { el, close };
    document.addEventListener("touchstart", outside, { capture: true, passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
  };

  let swipedAt = 0;
  el.addEventListener("touchstart", (e) => {
    active = false; lock = null; dragged = false; swipedAt = 0;
    if (e.touches.length !== 1 || el.classList.contains("selecting")) return;
    if (e.target.closest("input, textarea, select, .swipe-under")) return;
    if (openRow && openRow.el !== el) openRow.close(true);
    wasOpen = openRow?.el === el; lastMx = 0;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; active = true;
    if (!wasOpen) base = 0;
    cancelAnimationFrame(raf);
  }, { passive: true });

  el.addEventListener("touchmove", (e) => {
    if (!active) return;
    const t = e.touches[0];
    const mx = t.clientX - sx, my = t.clientY - sy;
    lastMx = mx;
    if (lock === null) {
      if (Math.abs(mx) < START && Math.abs(my) < START) return;
      if (Math.abs(mx) > Math.abs(my) * 1.3) lock = "h"; else { lock = "v"; active = false; return; }
    }
    const want = base + mx;
    const s = want > 0 ? "right" : want < 0 ? "left" : side;
    if (s !== side || !layer) {
      if (!s || !buildLayer(s)) { dx = 0; dropLayer(); side = null; return; }
    }
    dragged = true;
    if (e.cancelable) e.preventDefault();
    const max = el.offsetWidth - 4;
    render(Math.max(-max, Math.min(max, want)));
  }, { passive: false });

  const end = () => {
    if (!active || lock !== "h" || !dragged || !layer) { active = false; return; }
    active = false;
    if (wasOpen && ((side === "right" && lastMx < -START) || (side === "left" && lastMx > START))) { close(true); return; }
    const abs = Math.abs(dx);
    const w = el.offsetWidth;
    const full = abs >= Math.max(openW() + 24, w * 0.5);
    if (full) {
      const a = acts[acts.length - 1];
      vibrate(12);
      tweenTo(dx < 0 ? -w : w, 220, () => finish(a));
    } else if (abs >= OPEN_AT) settleOpen();
    else close(true);
  };
  el.addEventListener("touchend", end);
  el.addEventListener("touchcancel", () => { if (active && lock === "h") { active = false; close(true); } else active = false; });
  // The click that can follow a swipe must not act on the row; while open, a tap on the row only closes it.
  el.addEventListener("touchend", () => { if (dragged) swipedAt = Date.now(); });
  el.addEventListener("click", (e) => {
    if (e.target.closest(".swipe-under")) return;
    if (Date.now() - swipedAt < 350) { e.preventDefault(); e.stopPropagation(); return; }
    if (openRow?.el === el) { e.preventDefault(); e.stopPropagation(); close(true); }
  }, true);
  return el;
}
