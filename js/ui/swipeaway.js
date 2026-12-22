// Swipe a toast sideways or down to dismiss it.
const FAR = 56;

export function swipeAway(el, done) {
  let at = null, dx = 0, dy = 0;
  const paint = (x, y) => { el.style.transform = x || y ? `translate(${x}px, ${y}px)` : ""; el.style.opacity = x || y ? String(Math.max(0.3, 1 - (Math.abs(x) + y) / 240)) : ""; };
  const end = (cancelled) => {
    if (!at) return;
    at = null;
    if (!cancelled && (Math.abs(dx) > FAR || dy > FAR)) done(); else paint(0, 0);
  };
  // The page's own gestures (search, pull to sync) must not see this drag.
  el.addEventListener("touchstart", (e) => e.stopPropagation(), { passive: true });
  el.addEventListener("pointerdown", (e) => { if (!e.target.closest("button")) { at = [e.clientX, e.clientY]; dx = dy = 0; el.setPointerCapture?.(e.pointerId); } });
  el.addEventListener("pointermove", (e) => {
    if (!at) return;
    const x = e.clientX - at[0], y = Math.max(0, e.clientY - at[1]);
    [dx, dy] = Math.abs(x) > y ? [x, 0] : [0, y];
    el.classList.remove("pop-in"); // its animation would override the drag
    paint(dx, dy);
  });
  el.addEventListener("pointerup", () => end(false));
  el.addEventListener("pointercancel", () => end(true));
}
