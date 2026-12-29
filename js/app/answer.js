// Answering a hand-off.
import { h, btn, toast, openSheet, searchableSel } from "../ui.js";
import { todayKey, RTA } from "../util.js";
import { suggestionFor } from "../payees.js";
import { myUserId } from "../spender.js";
import { isLocked, setTxCategory } from "../mutate.js";
import { opCategorize } from "../op.js";
import { liveTargets, askToMe } from "../asks.js";
import { sendBack } from "../views/asks.js";
import { openTx } from "../views/transactions.js";
import { openCover, withUndo } from "../views/budget/move.js";
import { FIXED_CATEGORY, amountLabel, availableIn, catOptionsForAccount, withAvailable } from "../views/transactions/fields.js";
import { categoryUsage, orderCategoryOptions, seemsCardPayment } from "../views/transactions/catorder.js";
import { applyDraft } from "../views/transactions/reviewdraft.js";
import { runAlertAction } from "./panels.js";

/** Answering an ask in the full app (Guide tab off): the question, then the usual controls. */
export function openAnswer(ctx, key) {
  const me = myUserId(ctx.account);
  const ask = askToMe(ctx.budget(), key, me);
  const target = liveTargets(ctx.budget()).get(key);
  if (!ask || !target) { toast("That one has already been taken care of."); return; }
  const sheet = openSheet({
    title: `${ask.fromName} asks`,
    body: (host) => {
      const go = (run) => () => { sheet.close(); run(); };
      host.append(h("p", { class: "ask-title", text: target.title }));
      if (ask.note) host.append(h("p", { class: "ask-note", text: `“${ask.note}”` }));
      if (target.type === "tx") host.append(...categoryAnswer(ctx, target.tx, () => sheet.close()));
      else if (target.type === "over") host.append(btn("Cover it", { block: true, onClick: go(() => openCover(ctx, target.month, undefined, target.cat?.id)) }));
      else host.append(btn(target.alert.action?.label || "Open", { block: true, onClick: go(() => runAlertAction(ctx, target.alert)) }));
      host.append(btn("I don’t know, send it back", { kind: "ghost", block: true, onClick: go(() => sendBack(ctx, ask)) }));
    },
  });
}

function categoryAnswer(ctx, tx, done) {
  const budget = ctx.budget();
  const open = h("button", { type: "button", class: "ask-link", text: "Open the whole transaction", onclick: () => { done(); openTx(ctx, tx); } });
  if (!tx.accountId) return [open];
  const payee = tx.originalPayee || tx.payee;
  const available = availableIn(budget, (tx.date || todayKey()).slice(0, 7));
  const choices = withAvailable(catOptionsForAccount(budget, tx.accountId, [{ value: RTA, label: "Ready to Assign" }]).filter((o) => o.value), available);
  const pick = (v) => {
    if (v !== tx.categoryId && setTxCategory(ctx.budget(), tx.id, v) === ctx.budget()) {
      toast(isLocked(ctx.budget(), tx) ? "This transaction is reconciled. Open it and tap Unreconcile first." : FIXED_CATEGORY);
      return;
    }
    done();
    withUndo(ctx, "Saved", () => ctx.updateBudget((b) => applyDraft(b, { [tx.id]: { categoryId: v } }), { op: opCategorize(budget, tx, v === RTA ? null : v) }));
  };
  const suggested = suggestionFor(budget, tx);
  const name = budget.categories.find((c) => c.id === suggested)?.name;
  return [
    h("p", { class: "hint", text: amountLabel(budget, tx) }),
    name ? btn(`Suggested: ${name}`, { block: true, kind: "ghost", onClick: () => pick(suggested) }) : null,
    searchableSel({
      noKeyboard: true, value: "", placeholder: name ? "Choose a different category" : "Choose a category",
      options: orderCategoryOptions(budget, choices, { payee, cardPayment: seemsCardPayment(tx), available, usage: categoryUsage(budget) }),
      onChange: (v) => { if (v) pick(v); },
    }),
    open,
  ].filter(Boolean);
}
