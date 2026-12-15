// Transactions: duplicates, Fix transactions and bulk category/account changes.
import { h, setText, btn, openSheet, toast, clear, secHead, searchableSel } from "../../ui.js";
import { isCard, RTA, todayKey } from "../../util.js";
import { displayName } from "../../payees.js";
import { isLocked, setTxCategory, categoryCanChange, updateTransaction, resolveDuplicatePair, confirmCategories } from "../../mutate.js";
import { opApprove, opCategorize } from "../../op.js";
import { budgetSnapshot } from "../../calc.js";
import { needsAttention } from "./filters.js";
import { FIXED_CATEGORY, amountLabel, categorySelect, catOptionsForAccount, withAvailable } from "./fields.js";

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

function fixDateLabel(date) {
  if (!date) return "";
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function fixAccountSelect(budget, tx) {
  const sel = h("select", { class: "input" });
  sel.append(h("option", { value: "", text: "Select an account..." }));
  const cash = (budget.accounts || []).filter((a) => !a.archived || a.id === tx.accountId);
  const cards = (budget.creditCards || []).filter((c) => !c.archived || c.id === tx.accountId);
  if (cash.length) {
    const og = h("optgroup", { label: "Cash & bank accounts" });
    for (const a of cash) og.append(h("option", { value: a.id, plain: a.name }));
    sel.append(og);
  }
  if (cards.length) {
    const og = h("optgroup", { label: "Credit cards" });
    for (const c of cards) og.append(h("option", { value: c.id, plain: c.name }));
    sel.append(og);
  }
  sel.value = tx.accountId || "";
  return sel;
}

/** A category the app guessed (from the payee) that nobody has confirmed yet. */
export function isSuggestedCategory(tx) {
  return !!tx && tx.type === "expense" && !tx.splits && !!tx.categoryId && tx.categoryConfirmed === false;
}

function fixLede(rows) {
  const suggested = rows.filter(isSuggestedCategory).length;
  if (rows.some((tx) => !tx.accountId)) return "Pick what's missing for each one. Tap the check mark to keep a suggested category, or tap the category to change it.";
  if (suggested) return "Tap the check mark to keep a suggested category, or tap the category to change it.";
  return "Pick a category for each one.";
}

export function openFixTransactions(ctx) {
  const sheet = openSheet({
    title: "⚠️ Fix transactions",
    body: (host) => {
      const done = (message) => {
        ctx.render();
        if (!(ctx.budget().transactions || []).some(needsAttention)) {
          sheet.close();
          toast(message || "All caught up");
          return;
        }
        paint();
      };
      const confirm = (ids) => {
        if (ctx.readOnly()) { toast("View only — this budget can’t be edited"); return; }
        const budget = ctx.budget();
        const first = (budget.transactions || []).find((t) => t.id === ids[0]);
        ctx.updateBudget((b) => confirmCategories(b, ids), { op: opApprove(budget, first) });
        done(ids.length > 1 ? `Confirmed ${ids.length} categories` : "Category confirmed");
      };
      const paint = () => {
        const budget = ctx.budget();
        const rows = (budget.transactions || []).filter(needsAttention);
        const suggested = rows.filter(isSuggestedCategory);
        clear(host);
        if (!rows.length) {
          host.append(h("p", { class: "tx-fix-empty", text: "All transactions have an account and category." }));
          host.append(btn("Done", { block: true, onClick: () => sheet.close() }));
          return;
        }
        host.append(h("p", { class: "tx-fix-lede", text: fixLede(rows) }));
        if (suggested.length > 1 && !ctx.readOnly()) {
          host.append(btn(`✓ Confirm all ${suggested.length} suggestions`, { kind: "ghost", block: true, onClick: () => confirm(suggested.map((t) => t.id)) }));
        }
        for (const tx of rows) {
          const row = h("div", { class: "tx-fix-row" });
          const payee = displayName(budget, tx.originalPayee || tx.payee) || "—";
          row.append(h("div", { class: "tx-fix-head" },
            h("span", { text: `${payee} — ${amountLabel(budget, tx)} ` }),
            h("span", { class: "tx-fix-date", text: `(${fixDateLabel(tx.date)})` }),
          ));
          const needAccount = !tx.accountId;
          const needCategory = !tx.splits && (!tx.categoryId || tx.categoryConfirmed === false);
          if (needAccount) {
            const sel = fixAccountSelect(budget, tx);
            sel.disabled = !!ctx.readOnly();
            sel.addEventListener("change", () => {
              if (!sel.value || ctx.readOnly()) return;
              ctx.updateBudget((b) => updateTransaction(b, tx.id, { accountId: sel.value }));
              done();
            });
            row.append(sel);
          }
          if (needCategory) {
            const available = budgetSnapshot(budget, (tx.date || todayKey()).slice(0, 7)).available;
            const pick = searchableSel({
              value: tx.categoryId || "",
              placeholder: "Pick a category",
              disabled: !!ctx.readOnly(),
              noteOnTrigger: true,
              // The picker covers the sheet, so it repeats which transaction it is for.
              heading: [
                h("div", { class: "ssel-head-cap", text: "Category for" }),
                h("div", { class: "ssel-head-row" }, h("strong", { class: "ssel-head-payee", text: payee }), h("strong", { class: "ssel-head-amt", text: amountLabel(budget, tx) })),
                h("div", { class: "ssel-head-date", text: fixDateLabel(tx.date) }),
              ],
              options: withAvailable(catOptionsForAccount(budget, tx.accountId, [{ value: RTA, label: "Ready to Assign" }]).filter((o) => o.value), available),
              onChange: (v) => {
                if (!v || ctx.readOnly()) { paint(); return; }
                // Picking the suggestion itself keeps it: there is no change to save, only the confirmation.
                if (v === tx.categoryId) { confirm([tx.id]); return; }
                const before = ctx.budget();
                if (setTxCategory(before, tx.id, v) === before) {
                  toast(isLocked(before, tx)
                    ? "This transaction is reconciled, so it can't become a card payment. To change that, open it and tap Unreconcile first."
                    : FIXED_CATEGORY);
                  paint();
                  return;
                }
                ctx.updateBudget((b) => setTxCategory(b, tx.id, v), { op: opCategorize(budget, tx, v === RTA ? null : v) });
                done("Category saved");
              },
            });
            const wrap = h("div", { class: "tx-fix-cat" }, pick);
            if (isSuggestedCategory(tx) && !ctx.readOnly()) {
              const name = (budget.categories || []).find((c) => c.id === tx.categoryId)?.name || "this category";
              wrap.append(h("button", { type: "button", class: "tx-fix-ok", text: "✓", "aria-label": `Keep ${name}`, title: `Keep ${name}`, onclick: () => confirm([tx.id]) }));
            }
            row.append(wrap);
          }
          host.append(row);
        }
        host.append(btn("Done", { block: true, onClick: () => sheet.close() }));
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
      const sel = categorySelect(budget, "", true, budgetSnapshot(budget, todayKey().slice(0, 7)).available);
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
      for (const a of [...(budget.accounts || []), ...(budget.creditCards || [])].filter((a) => !a.archived)) {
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
