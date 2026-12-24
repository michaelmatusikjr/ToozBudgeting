// The bottom bar's +: the Budget page's actions there, a new transaction everywhere else; alerts sit on it.
import { h } from "../ui.js";
import { actionFab, closeActionMenu } from "../actionMenu.js";
import { openTx } from "../views/transactions.js";
import { alertCard } from "./panels.js";
import { alertSummary } from "../notify.js";

export function addButton(ctx, notes) {
  const { fix, later } = alertSummary(notes);
  const onBudget = ctx.nav === "budget";
  const readOnly = !onBudget && !!ctx.txReadOnly(null);
  // Elsewhere one tap adds a transaction; only something to fix puts a menu in the way.
  const menu = onBudget || fix.length > 0;
  const button = actionFab({
    getItems: () => {
      if (onBudget) return ctx.ui.budgetActions || [];
      if (!menu) { openTx(ctx, null); return null; } // inside the tap, so the keypad may take focus
      return readOnly ? [] : [{ icon: "➕", label: "Add transaction", tone: "accent", sync: true, run: () => openTx(ctx, null) }];
    },
    getTop: () => alertCard(ctx, notes, closeActionMenu),
  });
  if (menu) button.dataset.menu = "1";
  else {
    button.setAttribute("aria-label", "Add transaction");
    button.disabled = readOnly;
  }
  if (fix.length) button.setAttribute("aria-label", `${onBudget ? "Add" : "Add transaction"}, ${fix.length} to fix`);
  const mark = fix.length ? h("span", { class: "fix-n", "aria-hidden": "true", text: String(fix.length) })
    : later ? h("span", { class: "fix-dot", "aria-hidden": "true" }) : null;
  return h("div", { class: fix.length ? "nav-add urgent" : "nav-add" }, button, mark);
}
