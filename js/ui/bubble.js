// The Guide's money bubble has the screen to itself: a tap anywhere else only closes it.
const EARLY_MS = 333;

export function guardBubble(el) {
  const shade = Object.assign(document.createElement("div"), { className: "bubble-shade" });
  const at = performance.now();
  let pressed = false;
  // A tap already on its way when the bubble came must not undo what was just saved.
  el.addEventListener("click", (e) => {
    if (e.target.closest(".toast-action:not(.chg-see)") && performance.now() - at < EARLY_MS) e.stopImmediatePropagation();
  }, true);
  const close = () => el.remove();
  // While the bubble still moves in, a tap where it is going to be is a tap on it.
  const onBubble = (e) => {
    const host = el.offsetParent?.getBoundingClientRect(), x = e.clientX - (host?.left || 0) - el.offsetLeft, y = e.clientY - (host?.top || 0) - el.offsetTop;
    return x >= 0 && y >= 0 && x <= el.offsetWidth && y <= el.offsetHeight;
  };
  const key = (e) => {
    if (e.key !== "Escape" && (el.contains(e.target) || !["Enter", " "].includes(e.key))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    close();
  };
  shade.addEventListener("pointerdown", () => { pressed = true; });
  shade.addEventListener("pointerup", (e) => { if (!onBubble(e)) close(); });
  shade.addEventListener("pointercancel", close);
  shade.addEventListener("click", () => { if (!el.isConnected) shade.remove(); });
  shade.addEventListener("wheel", close, { passive: true });
  addEventListener("keydown", key, true);
  el.before(shade);
  // However the bubble goes, the shade stays until the finger's own click has landed on it.
  const gone = new MutationObserver(() => {
    if (el.isConnected) return;
    gone.disconnect();
    removeEventListener("keydown", key, true);
    setTimeout(() => shade.remove(), pressed ? 400 : 0);
  });
  gone.observe(el.parentNode, { childList: true });
}
