// Messages: swipe one away, and room for the small ones.
const FAR = 56;

export function swipeAway(el, done) {
  let at = null, dx = 0, dy = 0;
  const paint = (x, y) => { el.style.transform = x || y ? `translate(${x}px, ${y}px)` : ""; el.style.opacity = x || y ? String(Math.max(0.3, 1 - (Math.abs(x) + y) / 240)) : ""; };
  const end = (cancelled) => {
    if (!at) return;
    at = null;
    if (!cancelled && (Math.abs(dx) > FAR || dy > FAR)) done(); else paint(0, 0);
  };
  // Search and pull to sync must not see this drag.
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

/** Stays until its ✕ or a swipe; later ones stack with it. */
export function keepUp(el) {
  const x = document.createElement("button");
  Object.assign(x, { className: "toast-x", type: "button", textContent: "✕", onclick: () => el.remove() });
  x.setAttribute("aria-label", "Dismiss");
  el.classList.add("sticky");
  el.append(x);
}

const shown = (sel) => [...document.querySelectorAll(sel)].reverse().find((el) => el.getClientRects().length);
function bottomBar() {
  const pad = shown(".dock-pad");
  if (pad) return pad.offsetHeight;
  const sheet = shown(".scrim, .notif-overlay");
  if (sheet) {
    const close = document.body.dataset.look && sheet.querySelector(".sheet-close");
    const cs = close && getComputedStyle(close);
    return Math.max(parseFloat(document.documentElement.style.getPropertyValue("--kb")) || 0, cs?.position === "fixed" ? parseFloat(cs.bottom) + close.offsetHeight : 0);
  }
  const bulk = shown(".bulk");
  if (bulk && getComputedStyle(bulk).position === "fixed") return bulk.offsetHeight;
  return shown(".gd-pills, .tabs")?.offsetHeight || 0;
}

let watching = null;
/** The page gives up `--note` px above its bottom bar for a pill. */
export function giveRoom(host) {
  const css = document.documentElement.style;
  const set = (name, px) => { if (css.getPropertyValue(name) !== `${px}px`) css.setProperty(name, `${px}px`); };
  const place = () => {
    if (!host.childElementCount) { watching?.disconnect(); watching = null; set("--note", 0); return; }
    set("--note-at", bottomBar());
    set("--note", host.offsetHeight);
  };
  place();
  if (watching) return;
  let due = 0;
  watching = new MutationObserver(() => { due ||= requestAnimationFrame(() => { due = 0; place(); }); });
  watching.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "hidden"] });
}
