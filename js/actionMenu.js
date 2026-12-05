/**
 * The budget page's action menu: swipe sideways across the page and a fan of actions opens in an arc on one side,
 * the page behind blurring out. Keep holding and slide the thumb up or down the arc to pick, then let go to run it;
 * or let go first and tap. The center of the arc is a neutral spot, so letting go right after the swipe never runs
 * anything by accident.
 */
import { h } from "./ui.js?v=1100";

import { arcAngles, pickIndex, RADIUS, OPEN_AT, START } from "./arc.js?v=1100";

let current = null; // the open menu, if any

export function closeActionMenu() { current?.close(); }

/**
 * Open the menu. side: "left" | "right" (which edge it fans from); y: the arc's center height on screen;
 * items: [{ icon, label, run, tone }].
 */
export function openActionMenu({ side = "right", y = innerHeight / 2, items }) {
  current?.close(true);
  if (!items?.length) return null;
  const angles = arcAngles(items.length);
  const cy = Math.max(RADIUS + 40, Math.min(innerHeight - RADIUS - 90, y));
  const cx = side === "right" ? innerWidth : 0;
  let picked = -1;
  const cells = items.map((it, i) => {
    const a = (angles[i] * Math.PI) / 180;
    const x = Math.cos(a) * RADIUS, yy = Math.sin(a) * RADIUS;
    const el = h("button", {
      type: "button",
      class: `am-item${it.tone ? ` tone-${it.tone}` : ""}`,
      style: `--x:${side === "right" ? -x : x}px;--y:${yy}px;--i:${i}`,
      onclick: (e) => { e.stopPropagation(); run(i); },
    }, h("span", { class: "am-ico", text: it.icon }), h("span", { class: "am-label", text: it.label }));
    return el;
  });
  const hub = h("span", { class: "am-hub", "aria-hidden": "true", text: "✕" });
  const fan = h("div", { class: `am-fan side-${side}`, style: `top:${cy}px` }, hub, ...cells);
  const scrim = h("div", { class: "am-scrim", onclick: () => close() });
  const wrap = h("div", { class: "am-wrap", role: "menu", "aria-label": "Budget actions" }, scrim, fan);
  document.body.append(wrap);
  requestAnimationFrame(() => wrap.classList.add("open"));
  const onKey = (e) => { if (e.key === "Escape") close(); };
  window.addEventListener("keydown", onKey);
  hub.addEventListener("click", () => close());

  function highlight(i) {
    if (i === picked) return;
    picked = i;
    cells.forEach((c, k) => c.classList.toggle("hot", k === i));
    if (i >= 0) { try { navigator.vibrate?.(8); } catch { /* not supported */ } }
  }
  function close(now) {
    if (current?.wrap !== wrap) return;
    current = null;
    window.removeEventListener("keydown", onKey);
    if (now) { wrap.remove(); return; }
    wrap.classList.remove("open");
    wrap.classList.add("closing");
    setTimeout(() => wrap.remove(), 220);
  }
  function run(i) {
    const it = items[i];
    close();
    if (it) setTimeout(() => it.run(), 60);
  }
  current = {
    wrap, close,
    track: (fx, fy) => highlight(pickIndex(angles, cx, cy, fx, fy)),
    release: () => { if (picked >= 0) run(picked); },
  };
  return current;
}

/**
 * Swipe sideways on `el` to open the menu. getSide() → "left" | "right" | "off"; getItems() → items.
 * Swiping toward the middle from the chosen side opens it (side "right": swipe left).
 */
export function bindActionMenu(el, { getSide, getItems, blocked = () => false }) {
  let x0 = 0, y0 = 0, lock = null, active = false, menu = null;
  el.addEventListener("touchstart", (e) => {
    active = false; lock = null; menu = null;
    if (e.touches.length !== 1 || blocked() || getSide() === "off") return;
    if (e.target.closest("input, textarea, select, .bud-reorder-handle, .sheet")) return;
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; active = true;
  }, { passive: true });
  el.addEventListener("touchmove", (e) => {
    if (!active) return;
    const t = e.touches[0];
    const dx = t.clientX - x0, dy = t.clientY - y0;
    if (!lock) {
      if (Math.abs(dx) < START && Math.abs(dy) < START) return;
      const side = getSide();
      const toward = side === "right" ? dx < 0 : dx > 0;
      if (Math.abs(dx) > Math.abs(dy) * 1.3 && toward) lock = "h"; else { lock = "v"; active = false; return; }
    }
    if (e.cancelable) e.preventDefault();
    if (!menu && Math.abs(dx) >= OPEN_AT) {
      menu = openActionMenu({ side: getSide(), y: y0, items: getItems() });
      try { navigator.vibrate?.(10); } catch { /* not supported */ }
    }
    menu?.track(t.clientX, t.clientY);
  }, { passive: false });
  const end = () => {
    if (!active) return;
    active = false;
    menu?.release();
    menu = null;
  };
  el.addEventListener("touchend", end);
  el.addEventListener("touchcancel", () => { active = false; menu = null; });
}
