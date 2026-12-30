// The amount box and the keypad docked to the bottom of the screen.
import { field, h, isTouchUi, openSheets } from "../ui.js";
import { eatClick } from "./taps.js";
import { fmt, hasOp, amountDigits, amountEntryValue, amountEntryText, amountEntryFromText } from "../util.js";

let dockedPad = null;

let padKeys = null;

export function closePad() {
  dockedPad?.remove();
  dockedPad = null;
  document.documentElement.classList.remove("pad-open");
  if (padKeys) window.removeEventListener("keydown", padKeys, true);
  padKeys = null;
}

/** A computer key while the pad shows → the pad key it stands for (digits, + − × ÷, Back, Done, Clear, Discard). */
export function padKey(key) {
  if (/^\d$/.test(key) || /^[+\-*/]$/.test(key)) return key;
  return { Backspace: "BACK", Enter: "DONE", "=": "DONE", Delete: "CLEAR", Escape: "ESC", ".": "SKIP", ",": "SKIP" }[key] || null;
}

export function openPad({ title = "Amount", value = 0, onCommit, onChange, allowNegative = false, sign, onToggleSign, fieldEl, onDiscard, owed = 0 } = {}) {
  closePad();
  // Cash-register entry (util.js amountEntryValue): the last two digits typed are the cents.
  let expr = amountDigits(value);
  let negative = Number(value) < 0 || sign === "−" || sign === "-";
  let replace = expr.length > 0, picked = !!(sign || onToggleSign);
  const signed = (n) => (negative ? -Math.abs(n) : allowNegative ? n : Math.abs(n));
  const MAX_DIGITS = 10;

  const display = h("div", { class: "dock-raw" });
  const preview = h("div", { class: "dock-preview" });
  const paint = () => {
    display.textContent = expr ? amountEntryText(expr, { spaced: true }) : "$0.00";
    display.classList.toggle("is-zero", !expr);
    preview.textContent = hasOp(expr) && /\d$/.test(expr) ? `= ${fmt(amountEntryValue(expr))}` : "";
  };
  const changed = () => { if (onChange && !hasOp(expr)) onChange(amountEntryValue(expr)); paint(); };

  const press = (val) => {
    const isOp = /^[+\-*/]$/.test(val);
    if (replace) {
      replace = false;
      if (negative && !picked) {
        // A new number is a plus; math goes on from the minus.
        if (isOp) expr = `-${expr}`;
        setSign(false);
      }
      if (!isOp) expr = "";
    }
    if (isOp) {
      if (!expr) { if (val === "-") expr = "-"; paint(); return; }
      expr = /[+\-*/]$/.test(expr) ? expr.slice(0, -1) + val : expr + val;
      paint();
      return;
    }
    const seg = (expr.match(/\d*$/) || [""])[0];
    if (seg.length + val.length > MAX_DIGITS) return;
    if (seg === "0") expr = expr.slice(0, -1);
    if (!seg && /^0+$/.test(val)) { expr += "0"; changed(); return; }
    expr += val;
    changed();
  };

  const commit = (byPointer = false) => {
    const n = signed(amountEntryValue(expr));
    if (byPointer) eatClick();
    closePad();
    onCommit?.(n);
  };

  const backdrop = h("div", { class: "dock-backdrop", onpointerdown: (e) => {
    e.preventDefault(); e.stopPropagation();
    // A sheet's ✕ or Cancel under the backdrop means leave the sheet, not just the keypad.
    const leaves = (b) => b && openSheets.at(-1)?.contains(b) && (b.classList.contains("sheet-close") || /^cancel$/i.test(b.textContent.trim()));
    const out = document.elementsFromPoint(e.clientX, e.clientY).map((el) => el.closest("button")).find(leaves);
    if (!out) { commit(true); return; }
    const typed = signed(amountEntryValue(expr)) !== (Number(value) || 0);
    commit(false);
    if (typed) fieldEl?.dispatchEvent(new Event("change", { bubbles: true })); // so leaving asks first
    (out.isConnected ? out : [...openSheets.at(-1).querySelectorAll("button")].find(leaves))?.click();
    eatClick();
  } });
  const pad = h("div", { class: "dock-pad", onpointerdown: (e) => e.stopPropagation(), onclick: (e) => e.stopPropagation() });
  const signBtn = (allowNegative || onToggleSign || sign)
    ? h("button", {
      type: "button", class: "dock-sign", "aria-label": "Plus or minus",
      onpointerdown: (e) => {
        e.preventDefault();
        picked = true;
        setSign(!negative);
        onToggleSign?.();
      },
    })
    : null;
  function setSign(minus) {
    negative = minus;
    if (signBtn) signBtn.textContent = minus ? "−" : "+";
    signBtn?.classList.toggle("neg", minus);
  }
  setSign(negative);

  pad.append(
    h("div", { class: "dock-mirror" },
      title ? h("div", { class: "dock-label" }, title, owed > 0 ? h("span", { text: `You owe ${fmt(owed)}` }) : null) : null,
      h("div", { class: "dock-row" },
        signBtn,
        display,
        preview,
        owed > 0 ? h("button", { type: "button", class: "dock-use", text: `Use ${fmt(owed)}`, onpointerdown: (e) => { e.preventDefault(); expr = amountDigits(owed); replace = true; changed(); } }) : null,
        h("button", { type: "button", class: "dock-x", text: "✕", "aria-label": "Discard", onpointerdown: (e) => { e.preventDefault(); e.stopPropagation(); eatClick(); closePad(); onDiscard?.(); } }),
      ),
    ),
  );

  const rows = [
    [["7", "7"], ["8", "8"], ["9", "9"], ["÷", "/"]],
    [["4", "4"], ["5", "5"], ["6", "6"], ["×", "*"]],
    [["1", "1"], ["2", "2"], ["3", "3"], ["−", "-"]],
    [["00", "00"], ["0", "0"], ["⌫", "BACK"], ["+", "+"]],
  ];
  const grid = h("div", { class: "dock-grid" });
  const keyEls = {};
  for (const row of rows) {
    const r = h("div", { class: "dock-keys" });
    for (const [lab, val] of row) {
      r.append(keyEls[val] = h("button", {
        type: "button",
        class: `dock-key${val === "BACK" ? " back" : (/^[+\-*/]$/.test(val) ? " op" : "")}`,
        text: lab,
        onpointerdown: (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (val === "BACK") { replace = false; expr = expr.slice(0, -1); changed(); return; }
          press(val);
        },
      }));
    }
    grid.append(r);
  }
  const clearAll = () => { expr = ""; replace = false; onChange?.(0); paint(); };
  grid.append(h("div", { class: "dock-keys dock-actions" },
    keyEls.CLEAR = h("button", { type: "button", class: "dock-key back", text: "Clear", onpointerdown: (e) => { e.preventDefault(); clearAll(); } }),
    keyEls.DONE = h("button", { type: "button", class: "dock-key done", text: "✓  Done", onpointerdown: (e) => { e.preventDefault(); commit(true); } }),
  ));
  pad.append(grid);
  const host = h("div", { class: "dock-host" }, backdrop, pad);
  document.body.append(host);
  dockedPad = host;
  openSheets.at(-1)?.classList.add("had-pad"); // stays full height after the keypad closes
  // Sheets move up to sit above the keypad instead of under it.
  document.documentElement.style.setProperty("--pad", `${pad.offsetHeight}px`);
  document.documentElement.classList.add("pad-open");
  // The computer's keyboard and number pad type on the pad too; nothing behind it hears those keys.
  padKeys = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const val = padKey(e.key);
    if (!val) return;
    e.preventDefault();
    e.stopPropagation();
    const el = keyEls[val];
    if (el) { el.classList.add("pressed"); setTimeout(() => el.classList.remove("pressed"), 110); }
    if (val === "SKIP") return;
    if (val === "DONE") { commit(false); return; }
    if (val === "ESC") { closePad(); onDiscard?.(); return; }
    if (val === "CLEAR") { clearAll(); return; }
    if (val === "BACK") { replace = false; expr = expr.slice(0, -1); changed(); return; }
    press(val);
  };
  window.addEventListener("keydown", padKeys, true);
  paint();
  if (fieldEl?.scrollIntoView) fieldEl.scrollIntoView({ block: "center", behavior: "smooth" });
  return { close: closePad, commit: () => commit(false) };
}

export function amountInput({ value = 0, onCommit, onChange, label, allowNegative = false, disabled, placeholder } = {}) {
  // Same cash-register entry as the pad: typing 100 shows $1.00.
  let raw = amountDigits(value);
  if (Number(value) < 0 && raw) raw = `-${raw}`;
  const input = h("input", {
    class: "input amount-input",
    type: "text",
    inputmode: "numeric",
    placeholder: placeholder || "0.00",
    value: raw ? amountEntryText(raw) : "",
    disabled: !!disabled,
    autocomplete: "off",
  });
  // Enter commits and the blur that follows would commit again: only a changed amount is committed.
  let last = amountEntryValue(raw);
  const commitFromRaw = () => {
    const v = amountEntryValue(raw);
    if (v === last) return;
    last = v;
    onCommit?.(v);
  };
  input.setAmount = (n) => {
    raw = amountDigits(n);
    if (n < 0 && raw) raw = `-${raw}`;
    input.value = raw ? amountEntryText(raw) : "";
    last = amountEntryValue(raw);
  };
  input.addEventListener("focus", (e) => {
    if (disabled) return;
    if (isTouchUi()) {
      e.preventDefault();
      input.blur();
      openPad({
        title: label || "Amount",
        value: amountEntryValue(raw),
        allowNegative,
        fieldEl: input,
        onChange,
        onCommit: (n) => {
          input.setAmount(n);
          onCommit?.(n);
        },
      });
    }
  });
  input.addEventListener("input", () => {
    raw = amountEntryFromText(input.value).replace(/^0+(?=\d)/, "");
    if (!allowNegative) raw = raw.replace(/^-/, "");
    input.value = raw ? amountEntryText(raw) : "";
    try { input.setSelectionRange(input.value.length, input.value.length); } catch { /* not focused */ }
    if (onChange && !hasOp(raw)) onChange(amountEntryValue(raw));
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); commitFromRaw(); }
    if (e.key === "Escape") input.blur();
  });
  input.addEventListener("blur", () => { if (!isTouchUi()) commitFromRaw(); });
  return label ? field(label, input) : input;
}
