// Payees: the sheet for one payee: its category for new transactions, its name, its transactions.
import { h, openSheet, searchableSel } from "../../ui.js";
import { monthKey } from "../../util.js";
import { budgetSnapshot } from "../../calc.js";
import { originalsForCanonical, payeeCategoryState, displayName } from "../../payees.js";
import { withAvailable } from "../transactions/fields.js";
import { setPayeeMode, payeeCategoryOptions, MODE_HELP } from "./status.js";
import { openDisplayName } from "./sheets.js";

const MODES = [["none", "None"], ["default", "Default"], ["suggested", "Suggested"]];

function txCount(budget, name) {
  return (budget.transactions || []).reduce((n, t) => n + (t.subtype !== "starting_balance" && displayName(budget, t.originalPayee || t.payee) === name ? 1 : 0), 0);
}

function linkRow(label, value, onClick) {
  return h("button", { type: "button", class: "pay-sheet-link", onclick: onClick },
    h("span", { class: "pay-sheet-link-l", text: label }),
    value ? h("span", { class: "pay-sheet-link-v", text: value }) : null,
    h("span", { class: "pay-chev", "aria-hidden": "true", text: "›" }),
  );
}

export function openPayeeSheet(ctx, name) {
  // A mode tapped while the payee has no category waits here until a category is picked.
  let pending = null;
  let openPicker = false;
  let sheet;
  const paint = () => {
    const host = sheet.content;
    host.replaceChildren();
    const budget = ctx.budget();
    const ro = !!ctx.readOnly();
    const { mode, catId } = payeeCategoryState(budget, name);
    const shown = pending || mode;
    const cat = (budget.categories || []).find((c) => c.id === catId);

    const seg = h("div", { class: "pay-seg", role: "group", "aria-label": `Category for new ${name} transactions` });
    for (const [m, label] of MODES) {
      const on = shown === m;
      seg.append(h("button", {
        type: "button",
        class: `pay-seg-btn${on ? ` on ${m}` : ""}`,
        "aria-pressed": String(on),
        disabled: ro,
        text: label,
        onclick: () => {
          if (ro || on) return;
          if (m === "none") {
            pending = null;
            ctx.updateBudget((b) => setPayeeMode(b, name, "none"));
          } else if (cat) {
            pending = null;
            ctx.updateBudget((b) => setPayeeMode(b, name, m, catId));
          } else {
            pending = m;
            openPicker = true;
          }
          paint();
        },
      }));
    }
    const help = shown === "none" ? MODE_HELP.none : (pending ? MODE_HELP.pick : MODE_HELP[shown](cat ? cat.name : "The category"));
    host.append(
      h("div", { class: "pay-sheet-label", text: `New ${name} transactions` }),
      seg,
      h("p", { class: "pay-sheet-help", text: help }),
    );

    if (shown !== "none") {
      const available = budgetSnapshot(budget, monthKey()).available;
      host.append(h("div", { class: "pay-sheet-cat" }, searchableSel({
        noKeyboard: true,
        label: "Category",
        value: pending ? "" : catId,
        placeholder: "Pick a category",
        disabled: ro,
        noteOnTrigger: true,
        autoOpen: openPicker,
        options: withAvailable(payeeCategoryOptions(budget, catId), available),
        onChange: (v) => {
          if (!v || ro) return;
          const m = pending || mode;
          pending = null;
          ctx.updateBudget((b) => setPayeeMode(b, name, m, v));
          paint();
        },
      })));
      openPicker = false;
    }

    const originals = originalsForCanonical(budget, name);
    const count = txCount(budget, name);
    host.append(h("div", { class: "pay-sheet-links" },
      linkRow("See transactions", String(count), () => { sheet.close(); ctx.go("transactions", { payee: name }); }),
      linkRow(originals.length > 1 ? "Rename or undo combine" : "Rename", originals.length > 1 ? `${originals.length} names` : "", () => { sheet.close(); openDisplayName(ctx, name); }),
    ));
  };
  sheet = openSheet({ title: name, closeLabel: "Done", body: () => {} });
  paint();
}
