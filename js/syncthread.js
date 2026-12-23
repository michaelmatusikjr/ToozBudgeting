// The gold thread under the header: what pulling to sync and the sync button look like.

export const ARM = 64; // px of pull, after resistance
const MAX = 96;

/** Finger travel to how far the thread has drawn, and whether letting go will sync. */
export function pullStep(dy) {
  const dist = Math.max(0, Math.min(MAX, dy * 0.5));
  return { fill: Math.min(1, dist / ARM), armed: dist >= ARM };
}

let cur = null;

// Plain DOM, not ui.js, so the unit test can import this file in Node.
function el(tag, cls, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
}

// A child of the header, so the browser moves them together (rubber-band bounce included); measuring it lags behind.
function place(t) {
  const head = document.querySelector(".gd-top, .topbar") || document.body;
  if (t.el.parentElement !== head) head.append(t.el); // a re-render replaced the header
  t.raf = requestAnimationFrame(() => place(t));
}

function remove(t) {
  cancelAnimationFrame(t.raf);
  clearTimeout(t.timer);
  t.el.remove();
  if (cur === t) cur = null;
}

function fade(t) {
  t.el.classList.add("gone");
  t.timer = setTimeout(() => remove(t), 350);
}

/** A new thread replaces any that is still showing a result. */
export function syncThread() {
  if (cur) remove(cur);
  const pill = el("div", "st-pill");
  pill.setAttribute("role", "status");
  const t = { el: el("div", "sync-thread", el("div", "st-line"), el("div", "st-run", el("i")), pill) };
  cur = t;
  place(t);
  return {
    pull({ fill, armed }) {
      t.el.style.setProperty("--fill", String(fill));
      t.el.classList.toggle("armed", armed);
    },
    sync() {
      t.el.style.setProperty("--fill", "1");
      t.el.classList.remove("armed");
      t.el.classList.add("busy");
    },
    done({ ok, text }) {
      t.el.style.setProperty("--fill", "1");
      t.el.classList.remove("busy");
      t.el.classList.add(ok ? "ok" : "bad");
      const mark = el("b", "", ok ? "✓" : "!");
      mark.setAttribute("aria-hidden", "true");
      pill.append(mark, el("span", "", text));
      t.timer = setTimeout(() => fade(t), ok && text.length < 40 ? 1800 : 5000);
    },
    cancel() { fade(t); },
  };
}
