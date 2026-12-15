// Transactions: the "may be on the wrong account" sheet from the bell: your entry beside the bank's charge, Merge or Keep separate.
import { h, openSheet, btnRow, toast } from "../../ui.js";
import { fmt } from "../../util.js";
import { displayName } from "../../payees.js";
import { namer, signedAmount } from "../../txInfo.js";
import { wrongAccountPairs, mergeWrongAccount, keepSeparate } from "../../bankmerge.js";
import { undoToast } from "../budget/move.js";

const day = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "—");

function side(budget, heading, tx, extra) {
  const n = namer(budget);
  const dl = h("dl", { class: "txd-list" });
  const rows = [["Payee", displayName(budget, tx.originalPayee || tx.payee) || tx.payee || "—"], ["Account", n.account(tx.accountId)], ["Date", day(tx.date)], ["Amount", signedAmount(budget, tx)], ...extra];
  for (const [k, v] of rows) dl.append(h("dt", { text: k }), h("dd", { text: v }));
  return h("section", { class: "txd-sec" }, h("h3", { class: "txd-h", text: heading }), dl);
}

export function openWrongAccount(ctx, typedId, bankTxId) {
  const budget = ctx.budget();
  const pair = wrongAccountPairs(budget).find((p) => p.typed.id === typedId && p.bank.id === bankTxId);
  if (!pair) { toast("That match no longer needs a look"); return; }
  const { typed, bank } = pair;
  const n = namer(budget);
  const to = n.account(bank.accountId);
  const ro = ctx.readOnly();
  const sheet = openSheet({
    title: "On the wrong account?",
    body: (host) => {
      host.append(h("p", { class: "hint", text: `The bank reported a charge on ${to} with the same amount as one you entered on ${n.account(typed.accountId)}, ${fmt(Math.abs(Number(typed.amount) || 0))}.` }));
      host.append(side(budget, "You entered", typed, typed.categoryId ? [["Category", n.category(typed.categoryId)]] : []));
      host.append(side(budget, "The bank reported", bank, [["Status", bank.bankPending ? "Pending" : "Posted"]]));
      host.append(h("p", { class: "hint", text: `Merge moves your entry to ${to} and keeps its category, payee and memo, with the bank’s date.` }));
      host.append(btnRow(
        { label: "Keep separate", kind: "ghost", disabled: ro, onClick: () => {
          ctx.updateBudget((b) => keepSeparate(b, typed.id, bank.id));
          sheet.close();
          toast("Kept as two transactions");
        } },
        { label: "Merge", disabled: ro, onClick: () => {
          const next = mergeWrongAccount(ctx.budget(), typed.id, bank.id);
          if (!next) { toast("One of them changed, so nothing merged"); return; }
          ctx.updateBudget(() => next, { op: { action: "transaction-edited", label: `Merged ${displayName(budget, typed.payee) || "a transaction"} into the ${to} charge` } });
          sheet.close();
          undoToast(ctx, `Moved to ${to} and merged`);
        } },
      ));
    },
  });
}
