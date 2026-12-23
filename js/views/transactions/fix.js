// Transactions: duplicates and bulk category/account changes.
import { h, setText, btn, openSheet, toast, clear, secHead } from "../../ui.js";
import { isCard, todayKey } from "../../util.js";
import { displayName } from "../../payees.js";
import { isLocked, setTxCategory, categoryCanChange, updateTransaction, resolveDuplicatePair } from "../../mutate.js";
import { opCategorize } from "../../op.js";
import { FIXED_CATEGORY, amountLabel, availableIn, categorySelect } from "./fields.js";
import { byActivity } from "../../accountorder.js";
export { openFixTransactions } from "./review.js";
export { isSuggestedCategory } from "./reviewdraft.js";

function liveDuplicatePairs(budget) {
  return (budget.pendingDuplicates || []).filter((p) => budget.transactions.some((t) => t.id === p.newTxId) && budget.transactions.some((t) => t.id === p.existingTxId));
}

function dupCard(budget, tx) {
  if (!tx) return h("div", { class: "tx-dup-card" }, h("div", { class: "tx-dup-payee", text: "—" }));
  const acct = [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === tx.accountId);
  const cat = tx.categoryId ? (budget.categories || []).find((c) => c.id === tx.categoryId) : null;
  const amt = amountLabel(budget, tx);
  const isOut = tx.type === "expense" || (tx.type === "payment" && !isCard(budget, tx.accountId)) || (tx.type !== "income" && Number(tx.amount) < 0);
  return h("div", { class: "tx-dup-card" },
    h("div", { class: "tx-dup-payee", text: displayName(budget, tx.originalPayee || tx.payee) || "—" }),
    h("div", { class: "tx-dup-date", text: tx.date }),
    h("div", { class: `tx-dup-amt${isOut ? " out" : " in"}`, text: amt }),
    acct ? h("div", { class: "tx-dup-meta", text: `📂 ${acct.name}` }) : null,
    cat ? h("div", { class: "tx-dup-meta", text: `🏷 ${cat.name}` }) : null,
    tx.note ? h("div", { class: "tx-dup-note", text: `"${tx.note}"` }) : null,
  );
}

function setSheetTitle(host, title) {
  const el = host.closest(".sheet")?.querySelector(".sheet-title");
  if (el) setText(el, title);
}

export function openDupes(ctx) {
  const initial = liveDuplicatePairs(ctx.budget()).length;
  const sheet = openSheet({
    title: `⚠️ Potential duplicate (${initial} remaining)`,
    body: (host) => {
      const paint = () => {
        const budget = ctx.budget();
        const pairs = liveDuplicatePairs(budget);
        clear(host);
        setSheetTitle(host, `⚠️ Potential Duplicate (${pairs.length} remaining)`);
        if (!pairs.length) {
          host.append(h("p", { class: "tx-dup-lede", text: "All caught up." }));
          return;
        }
        const pair = pairs[0];
        const txA = budget.transactions.find((t) => t.id === pair.newTxId);
        const txB = budget.transactions.find((t) => t.id === pair.existingTxId);
        const resolve = (keep) => {
          if (ctx.readOnly()) { toast("View only — this budget can’t be edited"); return; }
          let err = null;
          ctx.updateBudget((bud) => {
            const out = resolveDuplicatePair(bud, pair, keep);
            if (out.error) { err = out.error; return null; }
            return out.budget;
          });
          if (err) { toast(err); return; }
          ctx.render();
          if (!liveDuplicatePairs(ctx.budget()).length) sheet.close();
          else paint();
        };
        host.append(
          h("p", { class: "tx-dup-lede", text: "These two transactions look like they might be the same. Choose which one to keep, or keep both if they're different transactions." }),
          h("div", { class: "tx-dup-pair" },
            dupCard(budget, txA),
            h("div", { class: "tx-dup-swap", text: "⟷" }),
            dupCard(budget, txB),
          ),
          h("div", { class: "tx-dup-actions" },
            h("div", { class: "tx-dup-keep-row" },
              btn("Keep left", { onClick: () => resolve("left") }),
              btn("Keep right", { onClick: () => resolve("right") }),
            ),
            btn("Keep both", { kind: "ghost", onClick: () => resolve("both") }),
          ),
        );
      };
      paint();
    },
  });
}

export function openBulkCat(ctx) {
  const budget = ctx.budget();
  const sheet = openSheet({
    title: "Set category",
    body: (host) => {
      const sel = categorySelect(budget, "", true, availableIn(budget, todayKey().slice(0, 7)));
      host.append(
        secHead("Category for all selected", { info: "Every selected transaction gets this one category. Splits are replaced, and types update where needed (for example, expense to payment)." }),
        sel, btn("Apply", { block: true, onClick: () => {
        const ids = [...ctx.ui.selected];
        const first = (budget.transactions || []).find((item) => ids.includes(item.id));
        const fixed = (budget.transactions || []).filter((t) => ids.includes(t.id) && !categoryCanChange(t)).length;
        ctx.updateBudget((b) => {
          let cur = b;
          for (const id of ids) cur = setTxCategory(cur, id, sel.value);
          return cur;
        }, { op: opCategorize(budget, first || {}, sel.value) });
        if (fixed) toast(`${fixed} left unchanged. ${FIXED_CATEGORY}`);
        ctx.ui.selected.clear();
        sheet.close();
      }}));
    },
  });
}

export function openBulkAccount(ctx) {
  const budget = ctx.budget();
  const sheet = openSheet({
    title: "Set account",
    body: (host) => {
      const sel = h("select", { class: "input" });
      for (const a of byActivity(budget, [...(budget.accounts || []), ...(budget.creditCards || [])].filter((a) => !a.archived))) {
        sel.append(h("option", { value: a.id, plain: a.name }));
      }
      host.append(h("p", { class: "hint", text: "Locked (reconciled) transactions are skipped." }), sel, btn("Apply", { block: true, onClick: () => {
        const ids = [...ctx.ui.selected];
        ctx.updateBudget((b) => {
          let cur = b;
          for (const id of ids) {
            const item = (cur.transactions || []).find((tx) => tx.id === id);
            if (!item || isLocked(cur, item)) continue;
            cur = updateTransaction(cur, id, { accountId: sel.value });
          }
          return cur;
        });
        ctx.ui.selected.clear();
        sheet.close();

      }}));
    },
  });
}
