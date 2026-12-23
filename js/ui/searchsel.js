// The app's own dropdown field for long or annotated lists (categories with balances, accounts); opens the picker.
import { h, append, clear, field } from "../ui.js";
import { openPicker } from "./picker.js";

export function searchableSel({ label, value, onChange, options = [], placeholder = "Search...", disabled, autoOpen, noKeyboard, noteOnTrigger, heading } = {}) {
  // A function is asked again at each open, for choices that depend on what was typed since the last paint.
  const list = () => (typeof options === "function" ? options() : options);
  const selected = () => list().find((o) => o.value === value);
  const trigger = h("button", {
    type: "button",
    class: "input ssel-trigger",
    disabled: !!disabled,
    "aria-haspopup": "listbox",
    onclick: () => { if (!disabled) open(); },
  });
  const paintTrigger = () => {
    const sel = selected();
    clear(trigger);
    append(trigger,
      h("span", { class: "ssel-value", plain: sel ? sel.label : (placeholder || "Select...") }),
      noteOnTrigger && sel?.note ? h("span", { class: `ssel-note${sel.noteClass ? " " + sel.noteClass : ""}`, plain: sel.note }) : null,
    );
    trigger.classList.toggle("placeholder", !sel);
  };
  const open = () => openPicker({
    title: label || (/^search/i.test(placeholder) ? "Choose" : placeholder),
    options: list(),
    value,
    heading,
    placeholder,
    noKeyboard,
    returnFocus: trigger,
    onPick: (v) => { value = v; paintTrigger(); onChange?.(v); },
  });
  paintTrigger();
  const root = h("div", { class: "ssel" }, trigger);
  if (autoOpen && !disabled) queueMicrotask(open);
  return label ? field(label, root) : root;
}
