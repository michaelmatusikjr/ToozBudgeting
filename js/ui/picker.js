// The one list every dropdown opens, with search on long lists.
import { h, clear, openSheet, art } from "../ui.js";
import { nameArt } from "../art.js";

const SEARCH_FROM = 6;
const AUTOFOCUS_ON_PHONE_FROM = 15;
let openNow = null;
const onComputer = () => !!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;

// ---------- picker ----------
/** options: [{ value, label, note?, noteClass?, group?, find? (extra search words), disabled? }]; onPick runs only for a different value. */
export function openPicker({ title, options = [], value, onPick, heading, placeholder = "Search", returnFocus, noKeyboard } = {}) {
  if (openNow) return openNow;
  options = options.filter((o) => o.value !== "" || !/(\.\.\.|…)$/.test(o.label)); // a "Select..." prompt isn't a choice
  const searchable = options.length >= SEARCH_FROM;
  let q = "";
  let undoFit = null;
  const list = h("div", { class: "pick-list", role: "listbox", "aria-label": title || "Choose" });
  const input = searchable ? h("input", {
    class: "input pick-search", type: "search", placeholder, autocomplete: "off", autocapitalize: "off", spellcheck: "false", enterkeyhint: "done",
  }) : null;

  const matches = () => {
    const ql = q.trim().toLowerCase();
    return ql ? options.filter((o) => o.label.toLowerCase().includes(ql) || (o.group || "").toLowerCase().includes(ql) || (o.find || "").toLowerCase().includes(ql)) : options;
  };
  const choose = (o) => {
    if (!o || o.disabled) return;
    sheet.close();
    if (o.value !== value) onPick?.(o.value);
  };
  const paint = () => {
    clear(list);
    const shown = matches();
    if (!shown.length) { list.append(h("div", { class: "pick-empty", text: "No matches" })); return; }
    let group = null;
    for (const o of shown) {
      if ((o.group || "") !== group) {
        group = o.group || "";
        if (group) list.append(h("div", { class: "pick-group", plain: group }));
      }
      const on = o.value === value;
      list.append(h("button", {
        type: "button", role: "option", "aria-selected": on ? "true" : "false",
        class: `pick-opt${on ? " on" : ""}`, disabled: !!o.disabled, onclick: () => choose(o),
      },
      h("span", { class: "pick-label" }, ...nameArt(o.label)),
      o.note ? h("span", { class: `pick-note${o.noteClass ? ` ${o.noteClass}` : ""}`, plain: o.note }) : null,
      h("span", { class: "pick-tick" }, on ? art("tick") : null)));
    }
  };

  const sheet = openSheet({
    title: title || "Choose",
    cls: "pick",
    onClose: () => { openNow = null; undoFit?.(); if (onComputer()) returnFocus?.focus?.({ preventScroll: true }); }, // on iPhone, focusing a select opens its own menu
    body: (root) => {
      if (heading) root.append(h("div", { class: "ssel-head pick-heading" }, ...[].concat(heading)));
      if (input) root.append(input);
      root.append(list);
    },
  });
  openNow = sheet;
  paint();
  undoFit = fitToViewport(sheet.content.closest(".scrim"));

  input?.addEventListener("input", () => { q = input.value; paint(); });
  input?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); choose(matches().find((o) => !o.disabled)); }
    if (e.key === "ArrowDown") { e.preventDefault(); list.querySelector(".pick-opt:not(:disabled)")?.focus(); }
  });
  list.addEventListener("keydown", (e) => {
    const opts = [...list.querySelectorAll(".pick-opt:not(:disabled)")];
    const i = opts.indexOf(document.activeElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = e.key === "ArrowDown" ? Math.min(opts.length - 1, i + 1) : i - 1;
      if (next < 0 && input) input.focus(); else opts[Math.max(0, next)]?.focus();
    } else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !input) {
      const k = e.key.toLowerCase();
      const after = [...opts.slice(i + 1), ...opts.slice(0, i + 1)];
      after.find((b) => b.textContent.trim().toLowerCase().startsWith(k))?.focus();
    }
  });

  // "No category" sits last: with nothing chosen, start at the top.
  const current = value ? list.querySelector(".pick-opt.on") : null;
  current?.scrollIntoView({ block: "center" });
  const computer = onComputer();
  if (input && (computer || (!noKeyboard && options.length >= AUTOFOCUS_ON_PHONE_FROM))) queueMicrotask(() => input.focus());
  else if (computer) (current || list.querySelector(".pick-opt:not(:disabled)"))?.focus({ preventScroll: true });
  return sheet;
}

// iOS doesn't shrink fixed layers for the keyboard, so the picker follows the visible part of the screen.
function fitToViewport(scrim) {
  const vv = window.visualViewport;
  if (!vv || !scrim) return null;
  const fit = () => { scrim.style.top = `${Math.max(0, vv.offsetTop)}px`; scrim.style.height = `${vv.height}px`; scrim.style.bottom = "auto"; };
  fit();
  vv.addEventListener("resize", fit);
  vv.addEventListener("scroll", fit);
  return () => { vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit); };
}

// ---------- native selects ----------
// A <select class="input"> stays a select for the code that reads it but opens the picker; picking fires input and change.
const pickable = (el) => el instanceof HTMLSelectElement && el.classList.contains("input") && !el.multiple && !el.size;

// data-label: the row name when the option text also shows an amount.
const optionOf = (o) => ({ value: o.value, label: o.dataset.label || o.textContent, note: o.dataset.note || "", noteClass: o.dataset.noteClass || "", disabled: o.disabled });

export function selectOptions(sel) {
  const out = [];
  for (const el of sel.children) {
    if (el.tagName === "OPTGROUP") for (const o of el.children) out.push({ ...optionOf(o), group: el.label });
    else if (el.tagName === "OPTION") out.push(optionOf(el));
  }
  return out;
}

function selectTitle(sel) {
  return sel.getAttribute("aria-label") || sel.closest(".field")?.querySelector(".field-label")?.textContent || "Choose";
}

export function openSelect(sel) {
  if (!pickable(sel) || sel.disabled) return null;
  return openPicker({
    title: selectTitle(sel),
    options: selectOptions(sel),
    value: sel.value,
    returnFocus: sel,
    noKeyboard: sel.hasAttribute("data-no-keyboard"),
    onPick: (v) => {
      sel.value = v;
      sel.dispatchEvent(new Event("input", { bubbles: true }));
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    },
  });
}

function targetSelect(t) {
  if (pickable(t)) return t;
  const lab = t?.closest?.(".field-label");
  const sel = lab?.parentElement?.querySelector(":scope > select");
  return pickable(sel) ? sel : null;
}

let touch = null;
let touchOpened = 0;
document.addEventListener("touchstart", (e) => {
  const sel = targetSelect(e.target);
  touch = sel && e.touches.length === 1 ? { sel, x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
}, { capture: true, passive: true });
document.addEventListener("touchend", (e) => {
  const t = touch;
  touch = null;
  if (!t || !e.cancelable) return;
  const p = e.changedTouches[0];
  if (Math.abs(p.clientX - t.x) > 10 || Math.abs(p.clientY - t.y) > 10) return;
  e.preventDefault(); // no click, no focus: iOS never opens its own menu
  touchOpened = Date.now();
  openSelect(t.sel);
}, { capture: true, passive: false });
document.addEventListener("mousedown", (e) => { if (targetSelect(e.target)) e.preventDefault(); }, true);
document.addEventListener("click", (e) => {
  const sel = targetSelect(e.target);
  if (!sel) return;
  e.preventDefault();
  if (Date.now() - touchOpened > 600) openSelect(sel);
}, true);
document.addEventListener("keydown", (e) => {
  if (!pickable(e.target) || e.metaKey || e.ctrlKey) return;
  if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "F4") {
    e.preventDefault();
    openSelect(e.target);
  }
}, true);
