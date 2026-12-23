// Payees: the sheet for one payee: its category for new transactions, its name, its transactions.
import { confirmModal, h, openSheet, searchableSel } from "../../ui.js";
import { removePayee } from "../../mutate.js";
import { spenderOwns } from "../../spender.js";
import { originalsForCanonical, payeeCategoryState, displayName } from "../../payees.js";
import { setPayeeMode, payeeCategoryOptions, MODE_HELP } from "./status.js";
import { forgetPlaces, loadPlaces, spotsByPayee } from "../../places.js";
import { openSpot, spotRow } from "../../spots.js";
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

export function openPayeeSheet(ctx, name, onClose) {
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
      host.append(h("div", { class: "pay-sheet-cat" }, searchableSel({
        noKeyboard: true,
        label: "Category",
        value: pending ? "" : catId,
        placeholder: "Pick a category",
        disabled: ro,
        autoOpen: openPicker,
        options: payeeCategoryOptions(budget, catId),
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
    const spots = spotsByPayee(budget, loadPlaces(budget.id)).find(([p]) => p === name)?.[1] || [];
    if (spots.length) host.append(h("div", { class: "pay-sheet-label", text: "Saved locations" }), h("div", { class: "pay-sheet-links" }, ...spots.map((sp) => spotRow(sp, () => openSpot(budget, sp, paint)))));
    host.append(h("div", { class: "pay-sheet-links" },
      linkRow("See transactions", String(count), () => { sheet.close(); ctx.go("transactions", { payee: name }, { label: name, nav: ctx.nav, reopen: () => openPayeeSheet(ctx, name) }); }),
      linkRow(originals.length > 1 ? "Rename or undo combine" : "Rename", originals.length > 1 ? `${originals.length} names` : "", () => { sheet.close(); openDisplayName(ctx, name); }),
      !count && !ro && !spenderOwns(ctx.account, budget.id) ? linkRow("Remove payee", "", async () => {
        if (!await confirmModal({ title: `Remove ${name}?`, body: "No transactions use it.", yes: "Remove", danger: true })) return;
        forgetPlaces(budget, name);
        sheet.close();
        ctx.updateBudget((b) => removePayee(b, name), { op: { action: "payee-deleted", label: `Deleted the payee ${name}` } });
      }) : null,
    ));
  };
  sheet = openSheet({ title: name, closeLabel: "Done", body: () => {}, onClose });
  paint();
}
