// The ⠿ handle that changes the order of a list on a cover screen: drag it, or use the arrow keys.
import { h } from "../ui.js";

const EDGE = 60;

function paneOf(el) {
  for (let p = el.parentElement; p; p = p.parentElement) if (p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  return null;
}

/** `rows()` gives every row of the list as its elements, top to bottom; `at` is this one's place. `move(to)` saves and repaints. */
export function dragHandle({ name, cls, at, rows, move }) {
  const el = h("span", { class: `drag-handle ${cls}`, role: "button", tabindex: "0", "aria-label": `Move ${name} up or down`, text: "⠿" });
  el.addEventListener("click", (e) => e.preventDefault()); // it may sit in a row's label
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    el.setPointerCapture?.(e.pointerId);
    const list = rows();
    const box = list.map((parts) => ({ top: parts[0].getBoundingClientRect().top, bottom: parts.at(-1).getBoundingClientRect().bottom }));
    const own = box[at];
    const pane = paneOf(el);
    const from = { y: e.clientY, scroll: pane?.scrollTop || 0 };
    let y = e.clientY, to = at, frame = 0;
    const place = () => {
      const by = Math.max(box[0].top - own.top, Math.min(box.at(-1).bottom - own.bottom, y - from.y + (pane ? pane.scrollTop - from.scroll : 0)));
      to = box.filter((b, i) => i !== at && (b.top + b.bottom) / 2 < (i < at ? own.top : own.bottom) + by).length;
      list.forEach((parts, i) => {
        const shift = i === at ? by : i > at && i <= to ? own.top - own.bottom : i < at && i >= to ? own.bottom - own.top : 0;
        for (const p of parts) p.style.transform = shift ? `translateY(${shift}px)` : "";
      });
    };
    // Held near the edge of a long list, the list scrolls along.
    const follow = () => {
      const r = pane.getBoundingClientRect();
      const speed = y < r.top + EDGE ? -6 : y > Math.min(r.bottom, innerHeight - 2 * EDGE) - EDGE ? 6 : 0;
      if (speed && y !== from.y) { pane.scrollTop += speed; place(); }
      frame = requestAnimationFrame(follow);
    };
    list.forEach((parts, i) => parts.forEach((p) => p.classList.add(i === at ? "drag-on" : "drag-by")));
    if (pane) frame = requestAnimationFrame(follow);
    const stop = new AbortController();
    const end = (keep) => {
      stop.abort();
      cancelAnimationFrame(frame);
      list.flat().forEach((p) => { p.style.transform = ""; p.classList.remove("drag-on", "drag-by"); });
      if (keep && to !== at) move(to);
    };
    const on = (type, run) => el.addEventListener(type, run, { signal: stop.signal });
    on("pointermove", (m) => { y = m.clientY; place(); });
    on("pointerup", () => end(true));
    on("pointercancel", () => end(false));
  });
  el.addEventListener("keydown", (e) => {
    const to = at + ({ ArrowUp: -1, ArrowDown: 1 }[e.key] || 0);
    if (to === at) return;
    e.preventDefault();
    if (to < 0 || to >= rows().length) return;
    const label = el.getAttribute("aria-label");
    move(to);
    setTimeout(() => [...document.querySelectorAll(".drag-handle")].find((x) => x.getAttribute("aria-label") === label)?.focus());
  });
  return el;
}
