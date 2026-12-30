// Press and hold (or right-click) the Budget tab to switch budgets (same commit as Settings › Switch).
import { openContextMenu, bindLongPress, toast } from "../ui.js";
import { budgetChoices } from "../pickbudget.js";
import { newLabel } from "../seen.js";

export function bindBudgetSwitch(el, ctx) {
  const open = () => {
    const choices = budgetChoices(ctx.state, ctx.account);
    if (choices.length < 2) { toast("Only one budget on this device"); return; }
    const r = el.getBoundingClientRect();
    openContextMenu(choices.map((b) => ({
      label: [b.id === ctx.state.activeBudgetId ? `✓ ${b.name}` : b.name, newLabel(ctx, b.id)].filter(Boolean).join(" · "),
      onClick: () => {
        if (b.id === ctx.state.activeBudgetId) return;
        ctx.nav = "budget";
        ctx.commit({ ...ctx.state, activeBudgetId: b.id, setupComplete: true });
      },
    })), { title: "Switch budget", at: { x: r.left, y: r.top - 8 } });
  };
  bindLongPress(el, open);
  el.addEventListener("contextmenu", (e) => { e.preventDefault(); open(); });
  return el;
}

// The browser's own right-click menu is off everywhere; app menus open from their own handlers.
document.addEventListener("contextmenu", (e) => e.preventDefault());
