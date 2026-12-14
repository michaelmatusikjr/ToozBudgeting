// Accounts: reconcile and adding a new account.
import { h, btn, openSheet, field, textInput, toast, amountInput, btnRow, append, clear } from "../../ui.js";
import { fmt, todayKey } from "../../util.js";
import { findUnclearedSuggestion, txBalanceEffect } from "../../calc.js";
import { addAccount, addCreditCard, reconcileAccount, isLocked } from "../../mutate.js";
import { opReconcile } from "../../op.js";
import { displayName } from "../../payees.js";

export function openReconcile(ctx, a, card, computed, after) {
  const budget = ctx.budget();
  const txs = (budget.transactions || []).filter((t) => t.accountId === a.id);
  const uncat = txs.filter((t) => t.type === "expense" && t.subtype !== "starting_balance" && !t.splits && (!t.categoryId || t.categoryConfirmed === false));
  if (uncat.length) {
    const count = uncat.length;
    const sheet = openSheet({
      title: `Cannot reconcile ${a.name}`,
      body: (host) => {
        const who = count !== 1 ? "are" : "is";
        const have = count !== 1 ? "have" : "has";
        host.append(
          h("p", { class: "acc-modal-lede" },
            h("strong", { text: `${count} transaction${count !== 1 ? "s" : ""}` }),
            h("span", { text: ` on this account ${who} missing a category or ${have} an unconfirmed category. All transactions must be categorized and confirmed before reconciling.` }),
          ),
          btn("OK, I'll fix them first", { block: true, onClick: () => { sheet.close(); ctx.go("transactions", { accountId: a.id, attention: true }); } }),
        );
      },
    });
    return;
  }
  const unlocked = txs.filter((t) => !isLocked(budget, t));
  const effect = (tx) => txBalanceEffect(tx, card);
  const checked = new Set(unlocked.map((t) => t.id));
  let date = todayKey();
  let real = Math.abs(computed);
  let userEdited = false;
  let suggestedIds = [];
  const sheet = openSheet({
    title: `Reconcile ${a.name}`,
    body: (host) => {
      const dateEl = h("input", { class: "input", type: "date", value: date, max: todayKey() });
      dateEl.addEventListener("change", () => { date = dateEl.value; });
      const diffRow = h("div", { class: "acc-rec-diff" });
      const suggest = h("div", { class: "acc-suggest" });
      const adjNote = h("div", { class: "acc-rec-adj" });
      const list = h("div", { class: "acc-rec-list" });
      const finish = btn("✅ Finish reconciliation", { kind: "good", onClick: () => {
        const { matches } = figures();
        if (!matches) { toast("Uncheck transactions that haven’t cleared, or add an adjustment"); return; }
        ctx.updateBudget((b) => reconcileAccount(b, a.id, date, 0, [...checked]), { op: opReconcile(ctx.budget(), a.id) });
        sheet.close();
        toast("Reconciled");
        after?.();
      }});
      const adjust = btn("Add adjustment & reconcile", { kind: "purple", onClick: () => {
        const { diff, matches } = figures();
        if (matches) return;
        ctx.updateBudget((b) => reconcileAccount(b, a.id, date, diff, [...checked]), { op: opReconcile(ctx.budget(), a.id) });
        sheet.close();

        after?.();
      }});
      const figures = () => {
        const uncheckedSum = unlocked.filter((t) => !checked.has(t.id)).reduce((s, t) => s + effect(t), 0);
        const adjusted = computed - uncheckedSum;
        const diff = real - adjusted;
        return { uncheckedSum, adjusted, diff, matches: Math.abs(diff) < 0.005 };
      };
      const applySuggestion = () => {
        suggestedIds = [];
        checked.clear();
        unlocked.forEach((t) => checked.add(t.id));
        const gap = real - computed;
        if (Math.abs(gap) >= 0.005) {
          const suggestion = findUnclearedSuggestion(unlocked.map((t) => ({ ...t, amount: effect(t) })), gap);
          if (suggestion?.length) {
            suggestion.forEach((id) => checked.delete(id));
            suggestedIds = suggestion;
          }
        }
      };
      const paint = () => {
        const { adjusted, diff, matches, uncheckedSum } = figures();
        clear(diffRow);
        diffRow.append(h("span", { text: "Difference" }), h("span", { class: matches ? "ok" : "bad", text: matches ? "None — matches!" : fmt(diff) }));
        suggest.textContent = suggestedIds.length
          ? `💡 ${suggestedIds.length === 1 ? "1 transaction was" : `${suggestedIds.length} transactions were`} automatically unchecked to match your balance — re-check if incorrect.`
          : "";
        suggest.hidden = !suggestedIds.length;
        if (Math.abs(uncheckedSum) > 0.005) {
          clear(adjNote);
          adjNote.hidden = false;
          adjNote.append(
            h("span", { text: "Adjusted balance: " }),
            h("strong", { class: matches ? "ok" : "", text: fmt(adjusted) }),
            h("span", { text: " · Remaining gap: " }),
            h("strong", { class: "bad", text: fmt(diff) }),
          );
        } else {
          adjNote.hidden = true;
          adjNote.textContent = "";
        }
        finish.disabled = !matches;
        adjust.disabled = matches;
        adjust.textContent = matches ? "Add Adjustment & Reconcile" : `Add Adjustment (${fmt(diff)}) & Reconcile`;
        clear(list);
        for (const tx of [...unlocked].sort((x, y) => y.date.localeCompare(x.date))) {
          const on = checked.has(tx.id);
          const row = h("label", { class: `acc-rec-tx${on ? " on" : (suggestedIds.includes(tx.id) ? " suggested" : " off")}` });
          const box = h("input", { type: "checkbox", checked: on });
          box.addEventListener("change", () => {
            if (box.checked) checked.add(tx.id);
            else checked.delete(tx.id);
            suggestedIds = [];
            paint();
          });
          const amt = effect(tx);
          row.append(
            box,
            h("div", { class: "acc-rec-tx-main" },
              h("div", { class: "acc-rec-tx-payee", text: displayName(budget, tx.originalPayee || tx.payee) || "—" }),
              h("div", { class: "acc-rec-tx-date", text: tx.date }),
            ),
            h("div", { class: amt < -0.005 ? "acc-rec-tx-amt in" : "acc-rec-tx-amt", text: fmt(amt) }),
          );
          list.append(row);
        }
      };
      const onReal = (n) => {
        real = Math.abs(n);
        userEdited = true;
        applySuggestion();
        paint();
      };
      append(host,
        field("Date", dateEl),
        h("p", { class: "acc-rec-shows", text: `ToozBudgeting shows: ${fmt(computed)}${card ? " owed" : ""}` }),
        amountInput({
          label: card ? "Actual balance owed, from your statement ($)" : "Actual balance, from your bank ($)",
          value: real, placeholder: "0.00", allowNegative: !card,
          onChange: onReal, onCommit: onReal,
        }),
        diffRow,
        h("div", { class: "acc-rec-btns" },
          btn("Cancel", { kind: "ghost", onClick: () => sheet.close() }),
          adjust,
        ),
        finish,
      );
      if (unlocked.length) {
        host.append(
          h("div", { class: "acc-rec-block" },
            h("div", { class: "acc-rec-kicker", text: "Unreconciled transactions — uncheck any that haven't cleared yet" }),
            suggest,
            adjNote,
            list,
          ),
        );
      }
      paint();
    },
  });
}

function openAdd(ctx) {
  const sheet = openSheet({
    title: "Add",
    body: (host) => {
      host.append(
        btn("Bank or cash account", { block: true, onClick: () => { sheet.close(); openNewAccount(ctx, false); } }),
        btn("Credit card", { block: true, kind: "ghost", onClick: () => { sheet.close(); openNewAccount(ctx, true); } }),
      );
    },
  });
}

export function openNewAccount(ctx, card) {
  let name = "";
  let type = "checking";
  let balance = null;
  let error = "";
  const sheet = openSheet({
    title: card ? "Add Credit Card" : "Add Account",
    closeLabel: "Discard",
    body: (host) => {
      const err = h("div", { class: "acc-form-err" });
      const save = btn(card ? "Add Card" : "Add Account", { kind: "good", onClick: () => submit() });
      const paintSave = () => { save.disabled = !name.trim() || balance === null; err.textContent = error; };
      const submit = () => {
        error = "";
        if (!name.trim()) { error = "Name is required."; paintSave(); return; }
        if (balance === null) { error = "Enter a balance."; paintSave(); return; }
        const list = card ? ctx.budget().creditCards : ctx.budget().accounts;
        if (list.some((x) => x.name.toLowerCase() === name.trim().toLowerCase())) {
          error = `"${name.trim()}" already exists.`;
          paintSave();
          return;
        }
        ctx.updateBudget((b) => card ? addCreditCard(b, { name, balance }) : addAccount(b, { name, type, balance }));
        sheet.close();
        toast("Added. The starting balance can't be changed here.");
      };
      const nm = textInput({ placeholder: card ? "Chase Visa, Amex Blue..." : "Chase Checking" });
      nm.setAttribute("autofocus", "");
      nm.addEventListener("input", () => { name = nm.value; error = ""; paintSave(); });
      const kids = [
        h("div", { class: "acc-add-hint", text: card ? "💡 Existing balance will be reserved in your budget." : "💡 Balance added to Ready to Assign." }),
        field(card ? "Card Name" : "Account Name", nm),
      ];
      if (!card) {
        const typeSel = h("select", { class: "input" },
          h("option", { value: "checking", text: "Checking" }),
          h("option", { value: "savings", text: "Savings" }),
          h("option", { value: "cash", text: "Cash" }),
        );
        typeSel.addEventListener("change", () => { type = typeSel.value; });
        kids.push(h("div", { class: "acc-add-grid" },
          field("Type", typeSel),
          amountInput({ label: "Balance ($)", placeholder: "e.g., $1000.00", onChange: (v) => { balance = v; error = ""; paintSave(); }, onCommit: (v) => { balance = v; error = ""; paintSave(); } }),
        ));
      } else {
        kids.push(amountInput({ label: "Balance owed ($)", placeholder: "e.g., $450.00", onChange: (v) => { balance = Math.abs(v); error = ""; paintSave(); }, onCommit: (v) => { balance = Math.abs(v); error = ""; paintSave(); } }));
      }
      paintSave();
      append(host, ...kids, err, btnRow({ label: "Cancel", kind: "ghost", onClick: () => sheet.close() }, save));
      nm.focus();
    },
  });
}
