// Payees: the budget-wide payee rows in Settings › Budgets.
import { h, btn, toast, confirmDialog, infoBtn } from "../../ui.js";
import { unmergeAll, clearPayeeCategories } from "../../mutate.js";
import { openAddExclude } from "./sheets.js";

/** Settings › Budgets › Payees: the budget-wide payee options (they used to sit under the Payees list). */
export function payeeSettingsCard(ctx) {
  const budget = ctx.budget();
  const ro = !!ctx.readOnly();
  const words = budget.mergeExcludeWords || ["TST*"];

  const chips = h("div", { class: "pay-chips" });
  for (const word of words) {
    const chip = h("span", { class: "pay-chip", text: word });
    if (!ro) {
      chip.append(h("button", { type: "button", class: "pay-chip-x", text: "×", "aria-label": `Remove ${word}`, onclick: () => {
        ctx.updateBudget((b) => ({ ...b, mergeExcludeWords: (b.mergeExcludeWords || []).filter((w) => w !== word) }));
      }}));
    }
    chips.append(chip);
  }
  if (!words.length) chips.append(h("span", { class: "muted", text: "None" }));

  return h("div", { class: "set-card set-rows" },
    h("div", { class: "set-row set-row-stack" },
      h("div", { class: "set-row" , style: "min-height:0;padding:0" },
        h("span", { class: "set-row-l" }, h("span", { text: "Words to strip from payee names" }),
          infoBtn("Words to strip from payee names", "Words that never make two payees look like the same store on their own, like a card reader's prefix (TST*). Other words in the payee still count.")),
        ro ? null : btn("Add", { kind: "ghost small", onClick: () => openAddExclude(ctx) }),
      ),
      chips,
    ),
  );
}

/** The payee resets, for the "Remove or reset" section at the bottom of Settings › Budgets. */
export function payeeResetRows(ctx) {
  const budget = ctx.budget();
  const ro = !!ctx.readOnly();
  const hasCats = (budget.payees || []).some((p) => p.defaultCategoryId || p.suggestedCategoryId);
  const hasMerged = (budget.payees || []).some((p) => p.canonicalName && p.canonicalName !== p.name);
  const hasRejected = (budget.rejectedMerges || []).length > 0;
  const words = budget.mergeExcludeWords || ["TST*"];
  const row = (label, control) => h("div", { class: "set-row" }, h("span", { class: "set-row-l" }, h("span", { text: label })), control);
  return [
    row("Payees you chose not to combine", btn("Suggest again", { kind: "ghost small", disabled: ro || !hasRejected, onClick: () => confirmDialog({
      title: "Suggest those payees again?",
      message: "Payees you said aren't the same store will be offered for combining again. Nothing else changes.",
      confirm: "Suggest again",
      onConfirm: () => { ctx.updateBudget((b) => ({ ...b, rejectedMerges: [] })); toast("Combine suggestions reset"); },
    }) })),
    row("Combined payee names", btn("Undo all", { kind: "ghost small", disabled: ro || !hasMerged, onClick: () => confirmDialog({
      title: "Undo every combined payee?",
      message: "You'll lose every combined name you set. Each payee shows its original name again. Transactions don't change.",
      confirm: "Undo all", danger: true,
      onConfirm: () => { ctx.updateBudget((b) => unmergeAll(b)); toast("All payees show their original names"); },
    }) })),
    row("Payee categories", btn("Clear all", { kind: "ghost small", disabled: ro || !hasCats, onClick: () => confirmDialog({
      title: "Clear every payee's category?",
      message: "You'll lose every payee's default and suggested category. New transactions won't be filled in until you set them again.",
      confirm: "Clear all", danger: true,
      onConfirm: () => { ctx.updateBudget((b) => clearPayeeCategories(b)); toast("Payee categories cleared"); },
    }) })),
    row("Words to strip from payee names", btn("Clear all", { kind: "ghost small", disabled: ro || !words.length, onClick: () => confirmDialog({
      title: "Clear every word?",
      message: "You'll lose every word in the list, including the starting \"TST*\".",
      confirm: "Clear all", danger: true,
      onConfirm: () => ctx.updateBudget((b) => ({ ...b, mergeExcludeWords: [] })),
    }) })),
  ];
}
