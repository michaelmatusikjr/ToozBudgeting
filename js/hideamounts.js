// Hide-all-amounts mode: amounts become one fixed blurred placeholder; tap one to reveal it for 5 s.
import { bindLongPress, toast } from "./ui.js";
import { deviceGet, deviceSet } from "./store.js";
import { trackHeight } from "./app/layout.js";
import { PLACEHOLDER, splitMoney, maskText } from "./amounttext.js";

const REVEAL_MS = 5000;

let on = false, obs = null, banner = null;
const real = new WeakMap(); // real text lives here, never in the DOM while hidden
const timers = new WeakMap();
const attrs = new WeakMap();
const ATTRS = ["aria-label", "title"];
// Typed values (keypad, inputs) stay visible.
const SKIP = "script, style, input, textarea, .dock-pad, .amt-h, .hide-banner";

const setHidden = (span, hidden) => {
  clearTimeout(timers.get(span));
  span.classList.toggle("hid", hidden);
  span.textContent = hidden ? PLACEHOLDER : real.get(span);
  span.title = hidden ? "Click to reveal this amount (hides again in 5 seconds)" : "";
  if (!hidden) timers.set(span, setTimeout(() => setHidden(span, true), REVEAL_MS));
};

function wrapText(node) {
  const el = node.parentElement;
  if (!el || el.closest(SKIP) || !node.nodeValue.includes("$")) return;
  const parts = splitMoney(node.nodeValue);
  if (!parts.some((p) => p.money)) return;
  const frag = document.createDocumentFragment();
  for (const p of parts) {
    if (!p.money) { frag.append(p.text); continue; }
    const span = document.createElement("span");
    span.className = "amt-h";
    real.set(span, p.text);
    setHidden(span, true);
    frag.append(span);
  }
  node.replaceWith(frag);
}

function maskAttrs(el) {
  if (el.closest?.(".dock-pad")) return;
  for (const a of ATTRS) {
    const v = el.getAttribute?.(a);
    if (!v || !v.includes("$") || el.classList.contains("amt-h")) continue;
    const masked = maskText(v);
    if (masked === v) continue;
    attrs.set(el, { ...(attrs.get(el) || {}), [a]: v });
    el.setAttribute(a, masked);
  }
}

function scan(root) {
  if (root.nodeType === 3) { wrapText(root); return; }
  if (root.nodeType !== 1 || root.closest(SKIP)) return;
  const w = document.createTreeWalker(root, 5); // text + element nodes
  const texts = [], els = [root];
  for (let n = w.nextNode(); n; n = w.nextNode()) (n.nodeType === 3 ? texts : els).push(n);
  texts.forEach(wrapText);
  els.forEach(maskAttrs);
}

function unscan() {
  for (const span of document.querySelectorAll(".amt-h")) { clearTimeout(timers.get(span)); span.replaceWith(real.get(span) ?? ""); }
  document.body.normalize();
  for (const el of document.querySelectorAll(ATTRS.map((a) => `[${a}]`).join(","))) {
    const o = attrs.get(el);
    if (o) { for (const a in o) el.setAttribute(a, o[a]); attrs.delete(el); }
  }
}

// First tap on a hidden amount only reveals it; a tap while revealed reaches the control underneath.
const onClick = (e) => {
  const span = e.target.closest?.(".amt-h.hid");
  if (!span) return;
  e.preventDefault();
  e.stopPropagation();
  setHidden(span, false);
};

function apply(state) {
  on = state;
  document.body.classList.toggle("hide-amounts", on);
  banner ||= Object.assign(document.createElement("div"), { className: "hide-banner", textContent: "Amounts hidden. Tap one to reveal it for 5 seconds." });
  if (on) {
    document.body.prepend(banner);
    trackHeight(banner, "--bh");
    scan(document.body);
    obs ||= new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === "childList") m.addedNodes.forEach(scan);
        else if (m.type === "characterData") scan(m.target);
        else if (m.type === "attributes") maskAttrs(m.target);
      }
    });
    obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  } else {
    obs?.disconnect();
    banner.remove();
    document.documentElement.style.removeProperty("--bh");
    unscan();
  }
}

async function init() {
  document.addEventListener("click", onClick, true);
  if (await deviceGet("hideAmounts")) apply(true);
}

export function toggleHideAmounts() {
  apply(!on);
  deviceSet("hideAmounts", on);
  toast(on ? "Amounts hidden" : "Amounts shown");
}

export function bindHideToggle(el) {
  bindLongPress(el, toggleHideAmounts);
  el.addEventListener("contextmenu", (e) => { e.preventDefault(); toggleHideAmounts(); });
  return el;
}

init();
