// Quick taps by finger.
const NEAR = 30, SAME_MS = 350, NEW_MS = 300, HOLD_MS = 500;
const CONTROL = "button, a, input, select, textarea, label, summary, [role=button], [role=option], [tabindex], .tappable, .scrim";
const LAYER = ".scrim, .notif-overlay, .srch, .dock-host, .ctx-menu";

const layers = new WeakMap();
let count = 0;
const letters = (s) => s.replace(/[^\p{L}]/gu, "").slice(0, 40) || s.trim().slice(0, 40);

// Its screen or sheet plus its words: the same after a repaint.
function sign(el) {
  const layer = el.closest(LAYER);
  if (layer && !layers.has(layer)) layers.set(layer, ++count);
  const stage = layer ? null : el.closest(".gd-stage");
  const place = layer ? layers.get(layer) : stage ? letters(`${stage.previousElementSibling?.textContent}${stage.querySelector("h1")?.textContent}`) : "page";
  return `${place}|${letters(el.getAttribute("aria-label") || (el === layer ? "" : el.textContent) || el.placeholder || "")}`;
}

function under(x, y) {
  const moving = document.getAnimations().filter((a) => (a.id === "arrive" || a.animationName === "pop-move") && a.playState === "running");
  if (now) now.moving = moving.length > 0;
  const at = moving.map((a) => a.currentTime);
  for (const a of moving) a.currentTime = a.effect.getComputedTiming().endTime;
  const el = document.elementFromPoint(x, y);
  moving.forEach((a, i) => { a.currentTime = at[i]; });
  return el?.closest(CONTROL) || null;
}

let now = null, last = null, eat = null;
const off = (e, p, max) => Math.hypot(e.clientX - p.x, e.clientY - p.y) > max;

// Meant for a screen that is gone.
function late(el, e) {
  if (!last || !el) return false;
  const ms = performance.now() - last.at;
  if (!off(e, last, NEAR)) return !!last.sign && ms < SAME_MS && el !== last.el && sign(el) !== last.sign;
  return ms < NEW_MS && !last.seen.has(el) && !last.seen.has(sign(el)) && !/^\d+$/.test(el.closest(".dock-key")?.textContent || "");
}

/** For a press that uncovers something: its click must not land there. */
export function eatClick() { if (now) eat = { x: now.x, y: now.y, until: performance.now() + 700 }; }

const stop = (e) => { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); };

function down(e) {
  eat = null;
  now = { x: e.clientX, y: e.clientY, id: e.pointerId, from: performance.now() };
  if (e.pointerType === "mouse") return;
  const el = under(e.clientX, e.clientY);
  if (late(el, e)) { now.late = true; e.stopImmediatePropagation(); return; }
  Object.assign(now, { el, sign: el && sign(el), seen: new Set([...document.querySelectorAll(CONTROL)].flatMap((c) => [c, sign(c)])) });
}

function lift(e) {
  const tap = now, t = e.changedTouches[0];
  if (!tap || !("late" in tap || tap.seen) || e.touches.length) return;
  if (off(t, tap, 10)) { last = null; return; }
  if (tap.late) { eatClick(); stop(e); return; }
  const at = performance.now(), el = under(tap.x, tap.y), same = el === tap.el;
  if (at - tap.from > HOLD_MS) { last = null; return; }
  if (tap.el) last = { ...tap, at };
  if (el && !same && sign(el) !== tap.sign) { eatClick(); stop(e); return; }
  // Nothing rests under the finger, so the click could only hit a control passing by on its way in.
  if (!el && tap.moving) { eatClick(); stop(e); return; }
  // The browser misses a control that is moving in or was repainted.
  if (!el || (same && !tap.moving) || el.matches("input, select, textarea, label")) return;
  if (e.cancelable) e.preventDefault();
  setTimeout(() => el.click(), 0);
}

if (globalThis.document?.getAnimations) {
  addEventListener("pointerdown", down, true);
  addEventListener("touchstart", (e) => { if (now?.late) e.stopImmediatePropagation(); }, { capture: true, passive: true });
  addEventListener("touchend", lift, { capture: true, passive: false });
  addEventListener("click", (e) => {
    if (!e.isTrusted) return;
    if (eat) {
      if (performance.now() < eat.until && !off(e, eat, NEAR)) stop(e);
      eat = null;
    } else if (last?.sign && performance.now() - last.at < 700 && !off(e, last, NEAR)) {
      const el = e.target.closest?.(CONTROL);
      if (el && el !== last.el && !last.el.contains(el) && last.el.control !== el && sign(el) !== last.sign) stop(e);
    }
  }, true);
}
