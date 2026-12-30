// Accounts: reconcile and adding a new account.
import { h, btn, openSheet, field, textInput, toast, amountInput, btnRow, append, clear, confirmDialog, hoverUi, isTouchUi } from "../../ui.js";
import { fmt, todayKey } from "../../util.js";
import { friendlyDate } from "../../friendly.js";
import { accountBalances, findUnclearedSuggestion, txBalanceEffect } from "../../calc.js";
import { addAccount, addCreditCard, reconcileAccount, isLocked, deleteTransactions } from "../../mutate.js";
import { opReconcile, opDeleteTx } from "../../op.js";
import { makeSwipeable } from "../../swipe.js";
import { rowActions, rowActionOrder } from "../../rowacts.js";
import { deleteBlocked } from "../transactions/bulk.js";
import { openTx } from "../transactions/edit.js";
import { displayName } from "../../payees.js";

export const MINUS_CARD = "A minus means the card owes you.";

/** The amount for a new transaction that closes the gap: a charge (positive) or a refund (negative), to the cent. */
export function gapAmount(diff, card) {
  if (Math.abs(diff) < 0.005) return 0;
  return Math.round((card ? diff : -diff) * 100) / 100;
}

/** Ticks after the list changes: ticks on rows still listed stay as they were; rows new to the list start ticked. */
export function nextTicks(checked, prevIds, nextIds, startOn = () => true) {
  const prev = new Set(prevIds);
  return new Set(nextIds.filter((id) => checked.has(id) || (!prev.has(id) && startOn(id))));
}

/**
 * The ticks for a bank balance just typed. Rows the person ticked or unticked (`mine`: id to on or off) stay as they set
 * them. The rest start over, less any that would explain a gap; `off` lists those.
 */
export function balanceTicks(rows, effect, computed, real, mine) {
  const on = (t) => mine.get(t.id) ?? startsTicked(t);
  const ticks = new Set(rows.filter(on).map((t) => t.id));
  const less = (keep) => rows.reduce((n, t) => (keep(t) ? n : n - effect(t)), computed);
  if (Math.abs(real - less(on)) < 0.005) return { ticks, off: [] };
  const free = rows.filter((t) => !mine.has(t.id));
  const off = findUnclearedSuggestion(free.map((t) => ({ ...t, amount: effect(t) })), real - less((t) => mine.get(t.id) ?? true)) || [];
  off.forEach((id) => ticks.delete(id));
  return { ticks, off };
}

/** Pending and uncleared transactions haven't posted, so they start unticked and stay out of the reconciled total. */
export const startsTicked = (tx) => !!tx.cleared && !tx.bankPending;

/** Transactions on this account that block reconciling: no category, or a category not yet confirmed. */
export const uncategorized = (txs) => txs.filter((t) => t.type === "expense" && t.subtype !== "starting_balance" && !t.splits && (!t.categoryId || t.categoryConfirmed === false));

export function openReconcile(ctx, a, card, computed, after) {
  const budget = ctx.budget();
  const txs = (budget.transactions || []).filter((t) => t.accountId === a.id);
  const uncat = uncategorized(txs);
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
  let unlocked = txs.filter((t) => !isLocked(budget, t));
  const effect = (tx) => txBalanceEffect(tx, card);
  const checked = new Set(unlocked.filter(startsTicked).map((t) => t.id));
  let date = todayKey();
  // The bank's number comes from the person, never from here: until then nothing can be finished.
  let real = 0;
  let known = false;
  let suggestedIds = [];
  const mine = new Map(); // set by hand
  let paint = () => {};
  // The sheet stays open while transactions are added, edited or deleted, so re-read the budget after each change.
  // Ticks the person set are kept; a transaction that wasn't in the list before starts ticked.
  const refresh = () => {
    const b = ctx.budget();
    if (!b) return;
    const prevIds = unlocked.map((t) => t.id);
    computed = accountBalances(b)[a.id] || 0;
    unlocked = (b.transactions || []).filter((t) => t.accountId === a.id && !isLocked(b, t));
    const byId = new Map(unlocked.map((t) => [t.id, t]));
    const ticks = nextTicks(checked, prevIds, unlocked.map((t) => t.id), (id) => startsTicked(byId.get(id)));
    checked.clear();
    ticks.forEach((id) => checked.add(id));
    suggestedIds = [];
    paint();
  };
  // The editor closes inside its own budget update, before the new budget is in place, so read it a tick later.
  const refreshSoon = () => setTimeout(refresh, 0);
  const editTx = (tx) => openTx(ctx, tx, { onClose: refreshSoon });
  const deleteTx = (tx) => {
    if (deleteBlocked(ctx, tx)) return;
    const name = displayName(ctx.budget(), tx.originalPayee || tx.payee) || tx.payee || "this transaction";
    let message = `Delete ${name} (${fmt(Math.abs(tx.amount))} on ${tx.date})?`;
    if (tx.type === "transfer" && tx.transferLinkId) message += " Both sides of this transfer will be deleted.";
    if (tx.type === "payment" && tx.paymentLinkStatus === "linked") message += " The matching payment on the other account will be deleted too.";
    confirmDialog({
      title: "Delete Transaction?", message, confirm: "Yes, delete", danger: true,
      onConfirm: () => {
        ctx.updateBudget((b) => deleteTransactions(b, [tx.id]), { op: opDeleteTx(tx) });
        refresh();
        toast("Deleted", { action: () => { ctx.undo(); refresh(); } });
      },
    });
  };
  // Add starts with whatever still separates the two balances, as a charge or a refund on this account.
  const addTx = (diff) => {
    openTx(ctx, { accountId: a.id, date, payee: "", type: "expense", amount: gapAmount(diff, card) }, { onClose: refreshSoon });
  };
  const swipeFor = (tx) => (side) => {
    const live = (ctx.budget().transactions || []).find((t) => t.id === tx.id);
    if (!live || ctx.txReadOnly(live) || live.subtype === "starting_balance") return [];
    return side === "right"
      ? [{ name: "edit", label: "Edit", icon: "edit", run: () => editTx(live) }]
      : [{ name: "delete", label: "Delete", icon: "trash", run: () => deleteTx(live) }];
  };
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
        if (blocked()) return;
        ctx.updateBudget((b) => reconcileAccount(b, a.id, date, 0, [...checked]), { op: opReconcile(ctx.budget(), a.id) });
        sheet.close();
        toast(`✓ Reconciled through ${friendlyDate(date)}`);
        after?.();
      }});
      const adjust = btn("Add adjustment & reconcile", { kind: "purple", onClick: () => {
        const { diff, matches } = figures();
        if (matches || blocked()) return;
        ctx.updateBudget((b) => reconcileAccount(b, a.id, date, diff, [...checked]), { op: opReconcile(ctx.budget(), a.id) });
        sheet.close();
        toast(`✓ Reconciled through ${friendlyDate(date)}`);
        after?.();
      }});
      const blocked = () => {
        const n = uncategorized((ctx.budget().transactions || []).filter((t) => t.accountId === a.id)).length;
        if (n) toast(`${n} transaction${n !== 1 ? "s need" : " needs"} a confirmed category before reconciling`);
        return n > 0;
      };
      const figures = () => {
        const uncheckedSum = unlocked.filter((t) => !checked.has(t.id)).reduce((s, t) => s + effect(t), 0);
        const adjusted = computed - uncheckedSum;
        const diff = real - adjusted;
        return { uncheckedSum, adjusted, diff, matches: known && Math.abs(diff) < 0.005 };
      };
      const applySuggestion = () => {
        const next = balanceTicks(unlocked, effect, computed, real, mine);
        suggestedIds = next.off;
        checked.clear();
        next.ticks.forEach((id) => checked.add(id));
      };
      paint = () => {
        const { adjusted, diff, matches, uncheckedSum } = figures();
        clear(diffRow);
        diffRow.append(h("span", { text: "Difference" }), h("span", { class: !known ? "" : matches ? "ok" : "bad", text: !known ? "Not known yet" : matches ? "None — matches!" : fmt(diff) }));
        ask.hidden = known;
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
            ...(known ? [h("span", { text: " · Remaining gap: " }), h("strong", { class: "bad", text: fmt(diff) })] : []),
          );
        } else {
          adjNote.hidden = true;
          adjNote.textContent = "";
        }
        finish.disabled = !matches;
        adjust.disabled = matches || !known;
        adjust.textContent = matches || !known ? "Add Adjustment & Reconcile" : `Add Adjustment (${fmt(diff)}) & Reconcile`;
        clear(list);
        for (const tx of [...unlocked].sort((x, y) => y.date.localeCompare(x.date))) {
          const on = checked.has(tx.id);
          const row = h("label", { class: `acc-rec-tx${on ? " on" : (suggestedIds.includes(tx.id) ? " suggested" : " off")}` });
          const box = h("input", { type: "checkbox", checked: on });
          box.addEventListener("change", () => {
            if (box.checked) checked.add(tx.id);
            else checked.delete(tx.id);
            mine.set(tx.id, box.checked);
            suggestedIds = [];
            paint();
          });
          const amt = effect(tx);
          row.append(
            box,
            h("div", { class: "acc-rec-tx-main" },
              h("div", { class: "acc-rec-tx-payee", text: displayName(budget, tx.originalPayee || tx.payee) || (tx.type === "payment" ? "Card payment" : tx.type === "transfer" ? "Transfer" : "No payee") }),
              h("div", { class: "acc-rec-tx-date", text: tx.date }),
            ),
            h("div", { class: (card ? -amt : amt) > 0.005 ? "acc-rec-tx-amt in" : "acc-rec-tx-amt", text: fmt(amt) }),
          );
          makeSwipeable(row, swipeFor(tx));
          rowActions(row, rowActionOrder(swipeFor(tx)("right"), swipeFor(tx)("left")));
          list.append(row);
        }
        empty.hidden = unlocked.length > 0;
        list.hidden = !unlocked.length;
        shows.textContent = `ToozBudget shows: ${fmt(computed)}${card ? " owed" : ""}`;
        add.textContent = !known || Math.abs(diff) < 0.005 ? "+ Add transaction" : `+ Add transaction (${fmt(diff)} gap)`;
      };
      const onReal = (n) => {
        real = n;
        if (known) applySuggestion();
        paint();
      };
      const shows = h("p", { class: "acc-rec-shows" });
      const add = btn("+ Add transaction", { kind: "ghost", block: true, onClick: () => addTx(known ? figures().diff : 0) });
      const ask = h("p", { class: "hint", text: `Enter ${card ? "what your statement says" : "your bank's balance"} to finish.` });
      let typed = false;
      const bank = amountInput({
        label: card ? "Actual balance owed, from your statement ($)" : "Actual balance, from your bank ($)",
        placeholder: "Enter it", allowNegative: true,
        // The keypad counts on Done; a typed field counts as it is typed, and not at all while blank.
        onChange: (n) => { typed = true; if (!isTouchUi()) { known = amount.value !== ""; onReal(n); } },
        onCommit: (n) => {
          if (isTouchUi()) {
            if (!known && !n && !typed) { toast("Type 0 if the balance is zero"); return; }
            known = true;
            if (!n) amount.value = fmt(0);
          }
          onReal(n);
        },
      });
      const amount = bank.querySelector("input");
      amount.addEventListener("focus", () => { typed = false; });
      const empty = h("p", { class: "acc-rec-empty", text: "No unreconciled transactions." });
      append(host,
        field("Date", dateEl),
        shows,
        bank,
        card ? h("p", { class: "hint", text: MINUS_CARD }) : null,
        diffRow,
        h("div", { class: "acc-rec-btns" },
          btn("Cancel", { kind: "ghost", onClick: () => sheet.close() }),
          adjust,
        ),
        finish,
        ask,
      );
      host.append(
        h("div", { class: "acc-rec-block" },
          h("div", { class: "acc-rec-kicker", text: "Unreconciled transactions — uncheck any that haven't cleared yet" }),
          h("p", { class: "acc-rec-hint", text: hoverUi() ? "Point at a row to edit or delete it." : "Swipe a row right to edit it, or left to delete it." }),
          suggest,
          adjNote,
          list,
          empty,
          add,
        ),
      );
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

export const NOT_SET_ASIDE = "Nothing is set aside yet. Assign money to pay it.";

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
        h("div", { class: "acc-add-hint", text: card ? `💡 ${NOT_SET_ASIDE} ${MINUS_CARD}` : "💡 Balance added to Ready to Assign." }),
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
          amountInput({ label: "Balance ($)", placeholder: "e.g., $1000.00", allowNegative: true, onChange: (v) => { balance = v; error = ""; paintSave(); }, onCommit: (v) => { balance = v; error = ""; paintSave(); } }),
        ));
      } else {
        kids.push(amountInput({ label: "Balance owed ($)", placeholder: "e.g., $450.00", allowNegative: true, onChange: (v) => { balance = v; error = ""; paintSave(); }, onCommit: (v) => { balance = v; error = ""; paintSave(); } }));
      }
      paintSave();
      append(host, ...kids, err, btnRow({ label: "Cancel", kind: "ghost", onClick: () => sheet.close() }, save));
      nm.focus();
    },
  });
}
