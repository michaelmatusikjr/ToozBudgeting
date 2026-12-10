/**
 * The budget page's action menu. Swipe sideways anywhere on the page: the menu opens in the same place every time
 * (middle of the screen, on the side picked in Settings) as a wheel of evenly spaced actions with an empty slot in the
 * middle. Keep holding and move the thumb up or down: the wheel turns, the action in the middle lights up, and
 * letting go runs it. Letting go while the middle is empty leaves the menu open; then tap an action, or tap outside
 * to close.
 */
import { h, artLabel } from "./ui.js?v=1132";
import { OPEN_AT, START, DISMISS_AT, neutralIndex, slotOf, wheelPos, wheelFrom, selectedAt, slotPlace } from "./arc.js?v=1132";

/** Default: swipe right, and the menu opens on the left. */
export const DEFAULT_SIDE = "left";

let current = null; // the open menu, if any

export function closeActionMenu() { current?.close(); }
export const actionMenuOpen = () => !!current;

function buzz(ms) { try { navigator.vibrate?.(ms); } catch { /* not supported */ } }

/** Open the menu. side: "left" | "right"; items: [{ icon, label, run, tone }] top to bottom. */
export function openActionMenu({ side = DEFAULT_SIDE, items }) {
  current?.close(true);
  if (!items?.length) return null;
  const n = items.length;
  let pos = neutralIndex(n), picked = -1, tapMode = false;
  const cells = items.map((it, i) => h("button", {
    type: "button",
    class: `am-item${it.tone ? ` tone-${it.tone}` : ""}`,
    onclick: (e) => { e.stopPropagation(); if (tapMode) run(i); },
  }, h("span", { class: "am-ico" }, ...artLabel(it.icon || "").filter((x) => x !== "")), h("span", { class: "am-label", text: it.label })));
  // The empty middle slot is a "Close" pill, the same size and shape as the actions around it.
  const hub = h("button", { type: "button", class: "am-item am-hub", "aria-label": "Close menu", onclick: (e) => { e.stopPropagation(); close(); } },
    h("span", { class: "am-ico", text: "✕" }), h("span", { class: "am-label", text: "Close" }));
  const fan = h("div", { class: `am-fan side-${side}` }, hub, ...cells);
  const scrim = h("div", { class: "am-scrim", onclick: () => close() });
  const wrap = h("div", { class: "am-wrap", role: "menu", "aria-label": "Budget actions" }, scrim, fan);
  const place = () => {
    const open = wrap.classList.contains("open");
    cells.forEach((c, i) => {
      const p = slotPlace(slotOf(i, n), pos);
      c.style.setProperty("--y", `${p.y.toFixed(1)}px`);
      c.style.setProperty("--inset", `${p.inset.toFixed(1)}px`);
      c.style.opacity = open ? p.opacity.toFixed(2) : "";
    });
    const hp = slotPlace(neutralIndex(n), pos);
    hub.style.setProperty("--y", `${hp.y.toFixed(1)}px`);
    hub.style.setProperty("--inset", `${hp.inset.toFixed(1)}px`);
  };
  document.body.append(wrap);
  place();
  requestAnimationFrame(() => { wrap.classList.add("open"); place(); });
  const onKey = (e) => { if (e.key === "Escape") close(); };
  window.addEventListener("keydown", onKey);

  // While open: dragging up or down anywhere turns the menu (the page behind never scrolls); swiping back toward
  // the menu's edge puts it away; a mouse wheel turns it too.
  let tx0 = 0, ty0 = 0, tlock = null, tStart = 0;
  wrap.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) return;
    tx0 = e.touches[0].clientX; ty0 = e.touches[0].clientY; tlock = null; tStart = pos;
  }, { passive: true });
  wrap.addEventListener("touchmove", (e) => {
    if (e.cancelable) e.preventDefault();
    const t = e.touches[0];
    const dx = t.clientX - tx0, dy = t.clientY - ty0;
    if (!tlock) {
      if (Math.abs(dx) < START && Math.abs(dy) < START) return;
      tlock = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
    }
    if (tlock === "h") {
      if ((side === "left" ? -dx : dx) >= DISMISS_AT) close();
      return;
    }
    turnTo(wheelFrom(n, tStart, dy));
  }, { passive: false });
  wrap.addEventListener("touchend", () => { if (tlock === "v") settle(); tlock = null; });
  wrap.addEventListener("wheel", (e) => {
    e.preventDefault();
    turnTo(wheelFrom(n, pos, e.deltaY * 0.6));
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(settle, 140);
  }, { passive: false });
  let wheelTimer = 0;
  function turnTo(p) {
    pos = p;
    wrap.classList.add("turning");
    place();
    highlight(selectedAt(n, pos));
  }
  function settle() {
    wrap.classList.remove("turning");
    pos = Math.round(pos);
    place();
  }

  function highlight(i) {
    if (i === picked) return;
    picked = i;
    cells.forEach((c, k) => c.classList.toggle("hot", k === i));
    buzz(i >= 0 ? 8 : 4);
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
    /** dy: thumb travel since the menu opened (negative = up). */
    turn: (dy) => turnTo(wheelPos(n, dy)),
    release: () => {
      wrap.classList.remove("turning");
      if (picked >= 0) { run(picked); return; }
      // Nothing in the middle: settle back to the empty slot and wait for a tap.
      pos = neutralIndex(n);
      place();
      tapMode = true;
      wrap.classList.add("tap");
    },
  };
  return current;
}

/**
 * Open the menu with a sideways swipe anywhere on the page. getSide() → "left" | "right" (the menu's side; swiping
 * away from that side opens it). blocked(target) → true to ignore a touch.
 */
export function bindActionMenu(target, { getSide, getItems, blocked = () => false }) {
  let x0 = 0, y0 = 0, lock = null, active = false, menu = null, openY = 0, far = 0;
  target.addEventListener("touchstart", (e) => {
    active = false; lock = null; menu = null;
    if (e.touches.length !== 1 || current || blocked(e.target)) return;
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; active = true;
  }, { passive: true });
  target.addEventListener("touchmove", (e) => {
    if (!active) return;
    const t = e.touches[0];
    const dx = t.clientX - x0, dy = t.clientY - y0;
    if (!lock) {
      if (Math.abs(dx) < START && Math.abs(dy) < START) return;
      const toward = getSide() === "right" ? dx < 0 : dx > 0;
      if (Math.abs(dx) > Math.abs(dy) * 1.3 && toward) lock = "h"; else { lock = "v"; active = false; return; }
    }
    if (e.cancelable) e.preventDefault();
    if (!menu) {
      if (Math.abs(dx) < OPEN_AT) return;
      const items = getItems();
      if (!items.length) { active = false; return; }
      menu = openActionMenu({ side: getSide(), items });
      openY = t.clientY; far = t.clientX;
      buzz(10);
      return;
    }
    // Swiping back toward the menu's edge (by DISMISS_AT past the furthest point) puts it away.
    const side = getSide();
    far = side === "left" ? Math.max(far, t.clientX) : Math.min(far, t.clientX);
    if (Math.abs(far - t.clientX) >= DISMISS_AT && Math.abs(t.clientX - far) > Math.abs(t.clientY - openY) * 0.8) {
      menu.close();
      menu = null; active = false;
      return;
    }
    menu.turn(t.clientY - openY);
  }, { passive: false });
  const end = () => {
    if (!active) return;
    active = false;
    menu?.release();
    menu = null;
  };
  target.addEventListener("touchend", end);
  target.addEventListener("touchcancel", () => { if (active) menu?.release(); active = false; menu = null; });
}
