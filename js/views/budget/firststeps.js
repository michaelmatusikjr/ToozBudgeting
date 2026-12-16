// The first-visit checklist card on the Budget: assign your money, add a transaction, set a goal.
import { h, btn } from "../../ui.js";
import { firstSteps, showFirstSteps, hasAccount } from "../../firststeps.js";
import { openTx } from "../transactions.js";

export function firstStepsCard(ctx) {
  const budget = ctx.budget();
  if (ctx.readOnly() || !showFirstSteps(budget)) return null;
  const s = firstSteps(budget);
  const item = (done, text, action) => h("li", { class: done ? "done" : "" },
    h("span", { class: "fs-check", "aria-hidden": "true", text: done ? "✓" : "○" }),
    h("span", { class: "fs-text", text }),
    !done && action ? action : null,
  );
  return h("section", { class: "first-steps", "aria-label": "First steps" },
    h("div", { class: "fs-head" },
      h("strong", { text: "First steps" }),
      h("button", { type: "button", class: "fs-close", "aria-label": "Hide first steps", text: "✕",
        onclick: () => ctx.updateBudget((b) => ({ ...b, firstSteps: false })) }),
    ),
    h("ol", { class: "fs-list" },
      item(hasAccount(budget), "Add an account: Accounts tab, then Add."),
      item(s.assign, "Assign your money: type an amount in a category’s Assigned box."),
      item(s.tx, "Add a transaction.", btn("Add", { kind: "quiet", onClick: () => openTx(ctx) })),
      item(s.goal, "Set a goal: tap a category’s name, then Settings."),
    ),
  );
}
