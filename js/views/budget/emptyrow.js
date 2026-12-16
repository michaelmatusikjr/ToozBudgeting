// A category with no money this month: faded row, and tapping its name offers to fund it first.
import { confirmModal } from "../../ui.js";
import { budgetSnapshot } from "../../calc.js";
import { goalNeedOf } from "../../fundone.js";
import { openFundGoal } from "./fundone.js";
import { openMove } from "./move.js";

export const isEmptyCat = (b, a, act) => Math.abs(b) < 0.005 && Math.abs(a) < 0.005 && Math.abs(act) < 0.005;

/** Asks "Fund it?"; the other answer opens the category as before. */
export function askFund(ctx, cat, openCategory) {
  confirmModal({ title: `Fund ${cat.name}?`, body: "It has no money this month. Move some in now?", yes: "Fund it", no: "Open category" })
    .then((yes) => {
      if (!yes) { openCategory(); return; }
      const month = ctx.month;
      const need = goalNeedOf(cat, budgetSnapshot(ctx.budget(), month), month);
      if (need > 0.005) openFundGoal(ctx, cat); else openMove(ctx, null, cat.id);
    });
}
