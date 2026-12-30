// Transactions: edit sheet pickers and helpers.
import { h, toast } from "../../ui.js";
import { fmt, isCard, isPayFrom, ccPayCat, makePayFrom, signedValue, addDays, round2, todayKey, RTA } from "../../util.js";
import { displayName, isAccountPayee } from "../../payees.js";
import { needsApproval } from "../../notify.js";
import { accountBalances, budgetSnapshot } from "../../calc.js";
import { byActivity } from "../../accountorder.js";
import { openTx } from "./edit.js";
import { openAskAccount } from "./askaccount.js";

export function openMissingSide(ctx, tx) {
  const budget = ctx.budget();
  const card = isCard(budget, tx.accountId);
  if (tx.placeholder) { ctx.go("transactions"); return; }
  if (card && !tx.paymentFromAccountId && String(tx.id).startsWith("plaid-")) { openAskAccount(ctx, tx); return; }
  if (card) {
    const from = tx.paymentFromAccountId || budget.accounts.find((a) => !a.archived)?.id;
    const pay = ccPayCat(budget, tx.accountId);
    if (!from || !pay) { toast("Pick the bank account on the card payment first"); return; }
    openTx(ctx, { draft: true, date: tx.date, amount: Math.abs(tx.amount), accountId: from, categoryId: pay.id, type: "payment", payee: "" });
    return;
  }
  const cat = (budget.categories || []).find((c) => c.id === tx.categoryId);
  if (!cat?.creditCardId) { toast("This payment isn’t tied to a card"); return; }
  openTx(ctx, { draft: true, date: tx.date, amount: Math.abs(tx.amount), accountId: cat.creditCardId, categoryId: makePayFrom(tx.accountId), type: "payment", payee: "" });
}

export const amountLabel = (budget, tx) => fmt(signedValue(budget, tx));

export const FIXED_CATEGORY = "Transfers and matched card payments keep their category. Edit or delete the payment instead.";

const noteAttrs = (n) => (n == null ? {} : { "data-note": fmt(n), "data-note-class": n < -0.005 ? "neg" : "" });

/** A card's payment category is only for money leaving a bank account: not for anything on a card, nor money in. */
export const cantBePayments = (budget, ids) => (budget.transactions || []).some((t) => ids.includes(t.id) && (isCard(budget, t.accountId) || signedValue(budget, t) > 0));

export function categorySelect(budget, accountId, includeRta, available = {}, noPayments = false) {
  const sel = h("select", { class: "input", "data-no-keyboard": true });
  sel.append(h("option", { value: "", text: "No category" }));
  if (includeRta) sel.append(h("option", { value: RTA, text: "Ready to Assign", ...noteAttrs(available[RTA]) }));
  const card = (budget.creditCards || []).some((c) => c.id === accountId);
  if (card) {
    for (const a of budget.accounts.filter((a) => !a.archived)) sel.append(h("option", { value: makePayFrom(a.id), plain: `Payment from ${a.name}` }));
  }
  for (const g of budget.categoryGroups) {
    const og = h("optgroup", { label: g.name });
    for (const c of budget.categories.filter((c) => c.groupId === g.id && !c.archived)) {
      if ((card || noPayments) && c.creditCardId) continue;
      og.append(h("option", { value: c.id, plain: c.name, ...noteAttrs(available[c.id]) }));
    }
    if (og.childElementCount) sel.append(og);
  }
  return sel;
}

export function isPaymentCategory(budget, categoryId) {
  return isPayFrom(categoryId) || (budget.categories || []).some((c) => c.id === categoryId && c.creditCardId);
}

export function hasUsableAccount(budget) {
  return (budget.accounts || []).some((a) => !a.archived) || (budget.creditCards || []).some((c) => !c.archived);
}

export function accountSelectOptions(budget, includeId) {
  const opts = [{ value: "", label: "Select..." }];
  for (const a of byActivity(budget, budget.accounts || [])) {
    if (!a.archived || a.id === includeId) opts.push({ value: a.id, label: a.name, group: "Cash & Bank Accounts" });
  }
  for (const c of byActivity(budget, budget.creditCards || [])) {
    if (!c.archived || c.id === includeId) opts.push({ value: c.id, label: c.name, group: "Credit Cards" });
  }
  return opts;
}

export function catOptionsForAccount(budget, accountId, extraTop = [], noPayments = false) {
  const opts = [{ value: "", label: "No category" }, ...extraTop];
  const card = (budget.creditCards || []).some((c) => c.id === accountId);
  if (card) {
    for (const a of (budget.accounts || []).filter((a) => !a.archived)) {
      opts.push({ value: makePayFrom(a.id), label: `Payment from ${a.name}`, group: "Credit Card Payments" });
    }
  }
  for (const g of budget.categoryGroups || []) {
    for (const c of (budget.categories || []).filter((c) => c.groupId === g.id && !c.archived && !((card || noPayments) && c.creditCardId))) {
      opts.push({ value: c.id, label: c.name, group: g.name });
    }
  }
  return opts;
}

export function transferSelectOptions(budget, accountId) {
  const opts = [{ value: "", label: "None" }];
  for (const a of byActivity(budget, budget.accounts || [])) {
    if (a.archived || a.id === accountId) continue;
    opts.push({ value: a.id, label: a.name, group: "Cash & Bank Accounts" });
  }
  for (const c of byActivity(budget, budget.creditCards || [])) {
    if (c.archived || c.id === accountId) continue;
    opts.push({ value: c.id, label: c.name, group: "Credit Cards" });
  }
  return opts;
}

export function splitCatOptions(budget) {
  const opts = [{ value: "", label: "Category..." }];
  for (const g of budget.categoryGroups || []) {
    for (const c of (budget.categories || []).filter((c) => c.groupId === g.id && !c.archived && !c.creditCardId)) {
      opts.push({ value: c.id, label: c.name, group: g.name });
    }
  }
  return opts;
}

export function payeeNames(budget) {
  const used = (budget.transactions || []).map((t) => displayName(budget, t.originalPayee || t.payee));
  const added = (budget.payees || []).filter((p) => p.added).map((p) => displayName(budget, p.name));
  return [...new Set([...used, ...added].filter((n) => n && !isAccountPayee(budget, n)))];
}

/** Money out or money in, as two labeled halves, so neither looks like a delete button. */
export function signToggle(isRefund, onChange, { disabled = false } = {}) {
  const half = (refund, text) => h("button", {
    type: "button",
    class: `tx-sign-half${refund === isRefund ? " on" : ""}${refund ? " plus" : " minus"}`,
    text,
    "aria-pressed": String(refund === isRefund),
    disabled: disabled || null,
    onclick: () => { if (refund !== isRefund) onChange(refund); },
  });
  return h("div", { class: "tx-sign-seg", role: "group", "aria-label": "Money out or in" }, half(false, "− Out"), half(true, "+ In"));
}

/** Each category's Available that month, and Ready to Assign's amount under RTA. */
export function availableIn(budget, month) {
  const snap = budgetSnapshot(budget, month);
  return { ...snap.available, [RTA]: snap.free };
}

/** Category choices with each category's Available that month (from budgetSnapshot().available). */
export function withAvailable(opts, available) {
  return opts.map((o) => {
    if (!o.value || !(o.value in (available || {}))) return o;
    const n = Number(available[o.value]) || 0;
    return { ...o, note: fmt(n), noteClass: n < -0.005 ? "neg" : "" };
  });
}

const openIds = (budget) => new Set([...(budget.accounts || []), ...(budget.creditCards || [])].filter((a) => !a.archived).map((a) => a.id));

/** The one account used most in these transactions, or "" with none or a tie. */
function clearWinner(list) {
  const counts = new Map();
  for (const t of list) counts.set(t.accountId, (counts.get(t.accountId) || 0) + 1);
  const [a, b] = [...counts].sort((x, y) => y[1] - x[1]);
  return a && a[1] !== b?.[1] ? a[0] : "";
}

/** The account a new transaction starts on: the one used most in the last 30 days, not counting transfers and card payments. With none or a tie: most in the last 100 transactions (ties go to the newer), else the only one. */
export function defaultAccountId(budget, today = todayKey()) {
  const open = openIds(budget), from = addDays(today, -30);
  const used = (budget.transactions || []).filter((t) => open.has(t.accountId));
  const month = clearWinner(used.filter((t) => t.date > from && t.date <= today && ["expense", "income"].includes(t.type) && t.subtype !== "starting_balance" && !t.transferAccountId));
  if (month) return month;
  const counts = new Map();
  const recent = used.slice(-100);
  for (const t of recent) counts.set(t.accountId, (counts.get(t.accountId) || 0) + 1);
  let best = "", n = 0;
  for (const t of [...recent].reverse()) if (counts.get(t.accountId) > n) { best = t.accountId; n = counts.get(t.accountId); }
  return best || (open.size === 1 ? [...open][0] : "");
}

/** The open account used for the most purchases at this payee, or "" with none or a tie. */
export function payeeAccount(budget, payee) {
  if (!payee) return "";
  const open = openIds(budget);
  return clearWinner((budget.transactions || []).filter((t) => t.type === "expense" && !(Number(t.amount) < 0) && !t.transferAccountId && open.has(t.accountId) && displayName(budget, t.originalPayee || t.payee) === payee));
}

/** The account a new entry moves to once its payee is known: the payee's most used one, else `usual`. It stays put when the chosen category can't be used there. */
export function accountForPayee(budget, form, name, usual) {
  if (isPaymentCategory(budget, form.categoryId)) return form.accountId || usual;
  const to = payeeAccount(budget, displayName(budget, String(name || "").trim())) || usual;
  return !form.categoryId || form.categoryId === RTA || catOptionsForAccount(budget, to).some((o) => o.value === form.categoryId) ? to : form.accountId;
}

/** Said before saving a card payment larger than what the card owes, or "". It never stops the save. */
export function overpaidText(form, budget, existing) {
  const cat = (budget.categories || []).find((c) => c.id === form.categoryId);
  const card = isPayFrom(form.categoryId) || (!cat?.creditCardId && form.isTransfer && form.incoming) ? form.accountId : cat?.creditCardId || (form.isTransfer && form.transferAccountId);
  if (!(budget.creditCards || []).some((c) => c.id === card)) return "";
  // An edited payment is in the balance already, on both sides.
  const old = existing && new Set([existing.id, existing.paymentLinkId, existing.transferLinkId].filter(Boolean));
  const rest = old ? budget.transactions.filter((t) => !old.has(t.id) && !old.has(t.paymentLinkId) && !old.has(t.transferLinkId)) : budget.transactions;
  const over = round2((Number(form.amount) || 0) - Math.max(0, accountBalances({ ...budget, transactions: rest })[card]));
  return over > 0.005 && form.amount > 0 ? `This is ${fmt(over)} more than you owe.` : "";
}

/** What still stops Save, in one plain line, or "" when it can save. */
export function missingText(form, budget) {
  if (formCanSave(form, budget)) return "";
  const need = [];
  if (!(Math.abs(Number(form.amount) || 0) > 0)) need.push("an amount");
  if (!form.accountId) need.push("an account");
  const isPaymentTx = isPaymentCategory(budget, form.categoryId);
  if (form.isTransfer && !isPaymentTx) { if (!form.transferAccountId) need.push(form.incoming ? "the account it came from" : "the account it went to"); }
  else if (!isPaymentTx && !(form.payee || "").trim()) need.push("a payee");
  if (need.length) return `To save, add ${need.length > 1 ? need.slice(0, -1).join(", ") + " and " + need.at(-1) : need[0]}.`;
  if (form.splits) return "Each split needs a category and an amount, and they have to add up to the total.";
  return "";
}

export function formCanSave(form, budget) {
  const isPaymentTx = isPaymentCategory(budget, form.categoryId);
  if (form.isTransfer && !isPaymentTx && !form.transferAccountId) return false;
  const payeeOk = isPaymentTx || !!form.transferAccountId || !!(form.payee || "").trim();
  if (!form.accountId || !payeeOk || !(Math.abs(Number(form.amount) || 0) > 0)) return false;
  if (form.splits) {
    const sum = form.splits.reduce((s, sp) => s + Math.abs(Number(sp.amount) || 0), 0);
    return form.splits.length > 0
      && form.splits.every((sp) => sp.categoryId && Number(sp.amount) > 0)
      && Math.abs(sum - Math.abs(Number(form.amount) || 0)) < 0.005;
  }
  return true;
}

export function openTxApproval(ctx, txId) {
  const found = findTxAnywhere(ctx, txId);
  if (!found) {
    ctx.go("transactions");
    toast("That transaction isn't here anymore");
    return;
  }
  const open = () => {
    const live = (ctx.budget()?.transactions || []).find((t) => t.id === txId) || found.tx;
    const ro = !!ctx.txReadOnly(live);
    const showApproval = !ro && !!live.accountId && needsApproval(live);
    ctx.go("transactions");
    queueMicrotask(() => openTx(ctx, live, { approval: showApproval }));
  };
  if (found.budget.id !== ctx.state.activeBudgetId) {
    ctx.commit({ ...ctx.state, activeBudgetId: found.budget.id, setupComplete: true }, { undo: false }).then(open);
    return;
  }
  open();
}

function findTxAnywhere(ctx, txId) {
  for (const b of ctx.state?.budgets || []) {
    const tx = (b.transactions || []).find((t) => t.id === txId);
    if (tx) return { budget: b, tx };
  }
  return null;
}
