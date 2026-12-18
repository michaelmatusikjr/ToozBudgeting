// Transactions: asks which bank account paid a card payment that has no bank side, then adds a placeholder for it.
import { h, openSheet, btnRow, toast } from "../../ui.js";
import { fmt } from "../../util.js";
import { ensurePaymentPartner, updateTransaction } from "../../mutate/transactions.js";

export function openAskAccount(ctx, tx) {
  const budget = ctx.budget();
  const banks = (budget.accounts || []).filter((a) => !a.archived);
  const card = (budget.creditCards || []).find((c) => c.id === tx.accountId);
  const sel = h("select", { class: "input" }, ...banks.map((a) => h("option", { value: a.id, plain: a.name })));
  const sheet = openSheet({
    title: "Which account paid this?",
    body: (host) => {
      host.append(h("p", { class: "hint", text: `${card?.name || "The card"} shows a ${fmt(Math.abs(Number(tx.amount) || 0))} payment, but the bank side hasn't synced. Pick the account it came from and a placeholder will stand in until the bank confirms it.` }));
      host.append(sel);
      host.append(btnRow({ label: "Not now", kind: "ghost", onClick: () => sheet.close() }, { label: "Add placeholder", disabled: ctx.readOnly(), onClick: () => {
        ctx.updateBudget((b) => {
          const withBank = updateTransaction(b, tx.id, { paymentFromAccountId: sel.value });
          return { ...withBank, transactions: ensurePaymentPartner(withBank, withBank.transactions, tx.id, null) };
        }, { op: { action: "transaction-edited", label: "Added a placeholder for a card payment" } });
        sheet.close();
        toast("Placeholder added. It clears when the bank confirms it");
      } }));
    },
  });
}
