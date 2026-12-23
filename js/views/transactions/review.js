// The Fix transactions sheet.
import { h, btn, openSheet, toast, clear, searchableSel } from "../../ui.js";
import { RTA, todayKey } from "../../util.js";
import { displayName } from "../../payees.js";
import { isLocked, setTxCategory } from "../../mutate.js";
import { opApprove, opCategorize } from "../../op.js";
import { friendlyDate } from "../../friendly.js";
import { withUndo } from "../budget/move.js";
import { needsAttention } from "./filters.js";
import { FIXED_CATEGORY, amountLabel, availableIn, catOptionsForAccount, withAvailable } from "./fields.js";
import { categoryUsage, orderCategoryOptions, seemsCardPayment } from "./catorder.js";
import { applyDraft, pruneDraft, isSuggestedCategory } from "./reviewdraft.js";
import { askLine } from "../asks.js";
import { txKey } from "../../asks.js";

const fixDateLabel = (date) => (date ? friendlyDate(date) : "");

function fixAccountSelect(budget, value) {
  const sel = h("select", { class: "input" });
  sel.append(h("option", { value: "", text: "Select an account..." }));
  const cash = (budget.accounts || []).filter((a) => !a.archived);
  const cards = (budget.creditCards || []).filter((c) => !c.archived);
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
  sel.value = value;
  return sel;
}

function fixLede(rows) {
  const suggested = rows.some(isSuggestedCategory);
  if (suggested) return "Tap the check mark to keep a suggested category, or tap the category to change it. Nothing changes until you save.";
  if (rows.some((tx) => !tx.accountId)) return "Pick what's missing for each one. Nothing changes until you save.";
  return "Pick a category for each one. Nothing changes until you save.";
}

export function openFixTransactions(ctx) {
  // Kept on ctx.ui so closing the sheet by accident doesn't lose the picks.
  const draft = (ctx.ui.reviewDraft ||= {});
  const sheet = openSheet({
    title: "⚠️ Fix transactions",
    onClose: () => { if (Object.keys(draft).length) toast("Not saved yet. Your picks are waiting in Fix transactions."); },
    body: (host) => {
      const locked = () => {
        if (!ctx.readOnly()) return false;
        toast("View only — this budget can’t be edited");
        return true;
      };
      const stage = (id, patch) => {
        if (locked()) return;
        const pick = { ...draft[id], ...patch };
        for (const k of Object.keys(pick)) if (!pick[k]) delete pick[k];
        if (Object.keys(pick).length) draft[id] = pick;
        else delete draft[id];
        paint();
      };
      const save = () => {
        if (locked()) return;
        const budget = ctx.budget();
        const ids = Object.keys(draft);
        const picks = { ...draft };
        const first = (budget.transactions || []).find((t) => t.id === ids[0]);
        const cat = picks[ids[0]]?.categoryId;
        const op = ids.length > 1 || !cat ? { action: "categorize", label: `Reviewed ${ids.length} transaction${ids.length > 1 ? "s" : ""}` }
          : cat === first.categoryId ? opApprove(budget, first) : opCategorize(budget, first, cat === RTA ? null : cat);
        for (const id of ids) delete draft[id];
        sheet.close();
        withUndo(ctx, "Saved", () => ctx.updateBudget((b) => applyDraft(b, picks), { op }));
        ctx.render();
      };

      const paint = () => {
        const budget = ctx.budget();
        pruneDraft(budget, draft);
        const rows = (budget.transactions || []).filter(needsAttention);
        clear(host);
        if (!rows.length) {
          host.append(h("p", { class: "tx-fix-empty", text: "All transactions have an account and category." }));
          host.append(btn("Done", { block: true, onClick: () => sheet.close() }));
          return;
        }
        host.append(h("p", { class: "tx-fix-lede", text: fixLede(rows) }));
        const waiting = rows.filter((t) => isSuggestedCategory(t) && !draft[t.id]?.categoryId);
        if (waiting.length > 1 && !ctx.readOnly()) {
          host.append(btn(`✓ Approve all ${waiting.length} suggestions`, { kind: "ghost", block: true, onClick: () => {
            for (const t of waiting) draft[t.id] = { ...draft[t.id], categoryId: t.categoryId };
            paint();
          } }));
        }
        // Picks not yet saved still count, so the next row from the same payee already lists them first.
        const usage = categoryUsage(applyDraft(budget, draft));
        for (const tx of rows) {
          const pick = draft[tx.id] || {};
          const accountId = tx.accountId || pick.accountId || "";
          const row = h("div", { class: `tx-fix-row${draft[tx.id] ? " picked" : ""}` });
          const payee = displayName(budget, tx.originalPayee || tx.payee) || "—";
          row.append(h("div", { class: "tx-fix-head" },
            h("span", { text: `${payee} — ${amountLabel(budget, tx)} ` }),
            h("span", { class: "tx-fix-date", text: `(${fixDateLabel(tx.date)})` }),
          ));
          if (!tx.accountId) {
            const sel = fixAccountSelect(budget, accountId);
            sel.disabled = !!ctx.readOnly();
            // A category offered for one account may not exist for another.
            sel.addEventListener("change", () => stage(tx.id, { accountId: sel.value, categoryId: "" }));
            row.append(sel);
          }
          if (!tx.splits && (!tx.categoryId || tx.categoryConfirmed === false)) {
            const available = availableIn(budget, (tx.date || todayKey()).slice(0, 7));
            const value = pick.categoryId || tx.categoryId || "";
            const choices = withAvailable(catOptionsForAccount(budget, accountId, [{ value: RTA, label: "Ready to Assign" }]).filter((o) => o.value), available);
            const select = searchableSel({
              noKeyboard: true,
              value,
              placeholder: "Pick a category",
              disabled: !!ctx.readOnly(),
              noteOnTrigger: true,
              // The picker covers the sheet, so it repeats which transaction it is for.
              heading: [
                h("div", { class: "ssel-head-cap", text: "Category for" }),
                h("div", { class: "ssel-head-row" }, h("strong", { class: "ssel-head-payee", text: payee }), h("strong", { class: "ssel-head-amt", text: amountLabel(budget, tx) })),
                h("div", { class: "ssel-head-date", text: fixDateLabel(tx.date) }),
              ],
              options: orderCategoryOptions(budget, choices, { payee, cardPayment: seemsCardPayment(tx), available, usage }),
              onChange: (v) => {
                const current = ctx.budget();
                const withAccount = applyDraft(current, pick.accountId ? { [tx.id]: { accountId: pick.accountId } } : {});
                if (v && v !== tx.categoryId && setTxCategory(withAccount, tx.id, v) === withAccount) {
                  toast(isLocked(current, tx)
                    ? "This transaction is reconciled, so it can't become a card payment. To change that, open it and tap Unreconcile first."
                    : FIXED_CATEGORY);
                  paint();
                  return;
                }
                stage(tx.id, { categoryId: v });
              },
            });
            const wrap = h("div", { class: "tx-fix-cat" }, select);
            // The check only approves a guess; a category picked by hand needs none, and it never clears one.
            if (isSuggestedCategory(tx) && value === tx.categoryId && !ctx.readOnly()) {
              const name = choices.find((c) => c.value === value)?.label || "this category";
              const on = !!pick.categoryId;
              const label = on ? `Undo ${name}` : `Keep ${name}`;
              wrap.append(h("button", { type: "button", class: `tx-fix-ok${on ? " on" : ""}`, text: "✓", "aria-label": label, "aria-pressed": String(on), title: label,
                onclick: () => stage(tx.id, { categoryId: on ? "" : tx.categoryId }) }));
            }
            row.append(wrap);
          }
          const ask = askLine(ctx, txKey(tx.id), { cls: "ask-link", then: paint });
          if (ask) row.append(ask);
          host.append(row);
        }
        const n = Object.keys(draft).length;
        host.append(h("div", { class: "tx-fix-save" },
          btn(n ? `Save ${n}` : "Done", { block: true, onClick: n ? save : () => sheet.close() })));
      };
      paint();
    },
  });
}
