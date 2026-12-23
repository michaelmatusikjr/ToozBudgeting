// The "what changed" bubble for Available.
import { h, openSheet, toast, setToastExtra } from "./ui.js";
import { availableChanges, signed } from "./changes.js";
import { fmt, monthKey } from "./util.js";

const STALE_MS = 15000; // so an unshown change can't join a much later toast
let pending = null;
let timer = null;

/** Held until a toast takes it, or shown alone after `wait` ms; unshown changes add up. */
export function noteChange(ctx, prev, next, { undo = null, wait = 40 } = {}) {
  if (!prev || !next || prev.id !== next.id) return;
  const fresh = pending && Date.now() - pending.at < STALE_MS;
  pending = { prev: fresh && pending.prev.id === prev.id ? pending.prev : prev, next, month: ctx.nav === "budget" ? ctx.month : monthKey(), at: Date.now() };
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!pending) return;
    const changes = availableChanges(pending.prev, pending.next, pending.month);
    if (!changes.length) { pending = null; return; }
    toast("", { ms: 3500, ...(undo ? { action: undo } : {}) });
  }, wait);
}

function countTo(el, from, to) {
  // No counting in hide-amounts mode: each frame would fight the mask.
  const still = document.body.classList.contains("hide-amounts") || matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.textContent = fmt(still ? to : from);
  if (still) return;
  let start = null;
  const step = (t) => {
    start ??= t;
    const p = Math.min(1, Math.max(0, (t - start - 150) / 600));
    el.textContent = fmt(p === 1 ? to : Math.round((from + (to - from) * p) * 100) / 100);
    if (p < 1 && el.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function list(changes) {
  openSheet({
    title: "What changed",
    body: (host) => host.append(...changes.map((c) => h("div", { class: "chg-row" },
      h("span", { text: c.name }),
      h("span", { class: "money", text: `${fmt(c.from)} → ${fmt(c.to)}` })))),
  });
}

const delta = (c, cls = "") => h("span", { class: `chg-d${c.to < c.from ? " down" : ""}${cls}`, text: signed(c.to - c.from) });
const SHOWN = 3;

setToastExtra(() => {
  if (!pending || Date.now() - pending.at >= STALE_MS) { pending = null; return null; }
  const { prev, next, month } = pending;
  pending = null;
  const changes = availableChanges(prev, next, month);
  if (!changes.length) return null;
  if (changes.length > 1) {
    const more = changes.length - SHOWN;
    return h("span", { class: "chg" }, h("span", { class: "chg-count", text: `${changes.length} ${changes.some((c) => c.ready) ? "balances" : "categories"} updated` }),
      changes.slice(0, SHOWN).map((c) => h("span", { class: "chg-li" }, h("span", { class: "chg-name", text: c.name }), delta(c))),
      more > 0 ? h("span", { class: "chg-was", text: `and ${more} more` }) : null,
      h("button", { class: "toast-action chg-see", type: "button", text: "See", onclick: () => list(changes) }));
  }
  const [c] = changes;
  const to = h("strong", { class: c.to < -0.005 ? "chg-big chg-neg" : "chg-big" });
  countTo(to, c.from, c.to);
  return h("span", { class: "chg" }, h("span", { class: "chg-name", text: c.name }), to,
    h("span", { class: "chg-sub" }, delta(c), h("span", { class: "chg-was", text: `was ${fmt(c.from)}` })));
});
