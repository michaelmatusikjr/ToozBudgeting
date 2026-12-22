// The bottom bar's +: the Budget page's actions there, a new transaction everywhere else.
import { actionFab } from "../actionMenu.js";
import { openTx } from "../views/transactions.js";

export function addButton(ctx) {
  const button = actionFab({
    getItems: () => {
      if (ctx.nav === "budget") return ctx.ui.budgetActions || [];
      openTx(ctx, null); // inside the tap, so the keypad may take focus
      return null;
    },
  });
  if (ctx.nav === "budget") button.dataset.menu = "1";
  else {
    button.setAttribute("aria-label", "Add transaction");
    button.disabled = !!ctx.txReadOnly(null);
  }
  return button;
}
