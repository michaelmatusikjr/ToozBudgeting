// The searchable select (a full-screen picker on phones).
import { h, append, clear, field } from "../ui.js";

export function searchableSel({ label, value, onChange, options = [], placeholder = "Search...", disabled, autoOpen, noteOnTrigger, heading } = {}) {
  const wrap = (el) => (label ? field(label, el) : el);

  if (options.length < 6) {
    const sel = h("select", {
      class: "input",
      value: value ?? "",
      disabled: !!disabled,
      onchange: (e) => onChange?.(e.target.value),
    }, ...options.map((o) => h("option", { value: o.value, plain: o.note ? `${o.label} (${o.note})` : o.label, selected: o.value === value })));
    if (value != null) sel.value = value;
    return wrap(sel);
  }

  const selected = () => options.find((o) => o.value === value);
  const root = h("div", { class: "ssel" });
  const trigger = h("button", {
    type: "button",
    class: "input ssel-trigger",
    disabled: !!disabled,
    onclick: () => { if (!disabled) toggle(); },
  });
  const paintTrigger = () => {
    const sel = selected();
    clear(trigger);
    append(trigger,
      h("span", { class: "ssel-value", text: sel ? sel.label : (placeholder || "Select...") }),
      noteOnTrigger && sel?.note ? h("span", { class: `ssel-note${sel.noteClass ? " " + sel.noteClass : ""}`, text: sel.note }) : null,
      h("span", { class: "ssel-caret", text: open ? "▲" : "▼" }),
    );
    trigger.classList.toggle("placeholder", !sel);
  };

  let open = false;
  let q = "";
  let overlay = null;

  let unfit = null;
  const close = () => {
    open = false;
    unfit?.();
    unfit = null;
    overlay?.remove();
    overlay = null;
    paintTrigger();
  };

  const openOverlay = () => {
    open = true;
    q = "";
    overlay = h("div", { class: "ssel-overlay", onclick: (e) => { if (e.target === overlay) close(); } });
    const panel = h("div", { class: "ssel-panel", onclick: (e) => e.stopPropagation() });
    const input = h("input", {
      class: "input ssel-search",
      type: "text",
      placeholder,
      value: "",
      autocomplete: "off",
      autocapitalize: "off",
      spellcheck: "false",
    });
    const list = h("div", { class: "ssel-list" });
    const paintList = () => {
      const qLow = q.trim().toLowerCase();
      const filtered = qLow
        ? options.filter((o) => o.label.toLowerCase().includes(qLow) || (o.group || "").toLowerCase().includes(qLow))
        : options;
      clear(list);
      if (!filtered.length) {
        list.append(h("div", { class: "ssel-empty", text: "No matches" }));
        return;
      }
      const groups = [];
      for (const o of filtered) {
        const g = o.group || "";
        let grp = groups.find((x) => x.label === g);
        if (!grp) { grp = { label: g, items: [] }; groups.push(grp); }
        grp.items.push(o);
      }
      for (const grp of groups) {
        const block = h("div", { class: "ssel-group" });
        if (grp.label) block.append(h("div", { class: "ssel-group-label", text: grp.label }));
        for (const o of grp.items) {
          block.append(h("button", {
            type: "button",
            class: `ssel-option${o.value === value ? " on" : ""}${o.note ? " has-note" : ""}`,
            onclick: () => { value = o.value; onChange?.(o.value); close(); },
          }, h("span", { text: o.label }), o.note ? h("span", { class: `ssel-note${o.noteClass ? " " + o.noteClass : ""}`, text: o.note }) : null));
        }
        list.append(block);
      }
    };
    input.addEventListener("input", () => { q = input.value; paintList(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      if (e.key === "Enter") {
        e.preventDefault();
        const qLow = q.trim().toLowerCase();
        const first = options.find((o) => !qLow || o.label.toLowerCase().includes(qLow) || (o.group || "").toLowerCase().includes(qLow));
        if (first) { value = first.value; onChange?.(first.value); close(); }
      }
    });
    append(panel,
      heading ? h("div", { class: "ssel-head" }, heading) : null,
      h("div", { class: "ssel-search-row" },
        input,
        h("button", { type: "button", class: "ssel-x", text: "×", "aria-label": "Close", onclick: close }),
      ),
      list,
    );
    overlay.append(panel);
    document.body.append(overlay);
    unfit = fitToViewport(overlay, list);
    paintList();
    paintTrigger();
    queueMicrotask(() => input.focus());
  };

  const toggle = () => { if (open) close(); else openOverlay(); };
  paintTrigger();
  root.append(trigger);
  if (autoOpen && !disabled) queueMicrotask(() => openOverlay());
  return wrap(root);
}

/**
 * Keeps a full-screen picker inside the part of the screen the keyboard leaves free, so its list scrolls all the way
 * to the last option, and stops the page behind it from scrolling. Returns the undo.
 */
function fitToViewport(overlay, scroller) {
  const vv = window.visualViewport;
  const fit = () => {
    if (!vv) return;
    overlay.style.top = `${Math.max(0, vv.offsetTop)}px`;
    overlay.style.height = `${vv.height}px`;
    overlay.style.bottom = "auto";
  };
  fit();
  vv?.addEventListener("resize", fit);
  vv?.addEventListener("scroll", fit);
  // Only the list scrolls: a drag anywhere else on the picker never reaches the page or the sheet behind it.
  let y0 = 0;
  const onStart = (e) => { y0 = e.touches[0]?.clientY || 0; };
  const onMove = (e) => {
    if (!e.cancelable) return;
    const inList = scroller.contains(e.target);
    if (!inList) { e.preventDefault(); return; }
    const dy = (e.touches[0]?.clientY || 0) - y0;
    const atTop = scroller.scrollTop <= 0;
    const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
    y0 = e.touches[0]?.clientY || 0;
    if ((atTop && dy > 0) || (atEnd && dy < 0) || scroller.scrollHeight <= scroller.clientHeight) e.preventDefault();
  };
  overlay.addEventListener("touchstart", onStart, { passive: true });
  overlay.addEventListener("touchmove", onMove, { passive: false });
  document.documentElement.classList.add("picker-open");
  return () => {
    vv?.removeEventListener("resize", fit);
    vv?.removeEventListener("scroll", fit);
    document.documentElement.classList.remove("picker-open");
  };
}
