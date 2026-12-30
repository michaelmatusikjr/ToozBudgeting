// Budget mutations: transactions, card payment halves.
import { uid, toTitleCase, todayKey, addDays, isCard, isBank, ccPayCat, isPayFrom, payFromId, isIncomingTransfer, round2, signedValue, RTA } from "../util.js";
import { ensurePayee, prunePayees, findFuzzyDuplicates, runPaymentMatchScan, displayName, mostUsedCategory } from "../payees.js";
import { touch } from "./assign.js";

const PAY_DAYS = 5 * 86400000;
const scan = (budget, txs) => runPaymentMatchScan(txs, budget.creditCards || [], budget.accounts || [], budget.categories || []);

/** Card id and bank id that a payment side points at, or null parts when unknown. */
function paymentSide(budget, tx) {
  if (tx.type !== "payment") return null;
  if (isCard(budget, tx.accountId) && !tx.categoryId) {
    const bank = tx.paymentFromAccountId && isBank(budget, tx.paymentFromAccountId) ? tx.paymentFromAccountId : null;
    return { side: "card", cardId: tx.accountId, bankId: bank };
  }
  if (isBank(budget, tx.accountId) && tx.categoryId) {
    const cat = (budget.categories || []).find((c) => c.id === tx.categoryId && c.creditCardId);
    return { side: "bank", cardId: cat && isCard(budget, cat.creditCardId) ? cat.creditCardId : null, bankId: tx.accountId };
  }
  return null;
}

/** Create the missing side of a payment (a placeholder if it came from the bank). Unknown accounts stay broken. */
export function ensurePaymentPartner(budget, txs, txId, reuse) {
  const unscanned = txs.find((t) => t.id === txId);
  const known = reuse && unscanned && paymentSide(budget, unscanned);
  const knownPay = known?.cardId && known.bankId && ccPayCat(budget, known.cardId);
  if (knownPay) {
    // Joined before the scan, which could pair either side with a look-alike.
    const merged = { ...reuse, amount: round2(Math.abs(Number(unscanned.amount) || 0)), date: unscanned.date, paymentLinkStatus: "linked", paymentLinkId: txId };
    if (known.side === "bank") merged.paymentFromAccountId = known.bankId;
    else merged.categoryId = knownPay.id;
    return txs.map((t) => t.id === reuse.id ? merged : t.id === txId ? { ...t, paymentLinkStatus: "linked", paymentLinkId: reuse.id } : t);
  }
  txs = scan(budget, txs);
  const tx = txs.find((t) => t.id === txId);
  if (!tx || tx.type !== "payment" || tx.paymentLinkStatus === "linked") return txs;
  const info = paymentSide(budget, tx);
  if (!info || !info.cardId || !info.bankId) return txs;
  const pay = ccPayCat(budget, info.cardId);
  if (!pay) return txs;
  const amount = round2(Math.abs(Number(tx.amount) || 0));
  const other = {
    id: uid(), date: tx.date, payee: tx.payee, originalPayee: tx.originalPayee, note: tx.note || "",
    type: "payment", amount, reconciled: false, cleared: !!tx.cleared,
    paymentLinkStatus: "linked", paymentLinkId: tx.id,
    ...(String(tx.id).startsWith("plaid-") ? { placeholder: true, placeholderAt: todayKey(), cleared: false } : {}),
    ...(info.side === "bank"
      ? { accountId: info.cardId, paymentFromAccountId: info.bankId }
      : { accountId: info.bankId, categoryId: pay.id }),
  };
  return [...txs.map((t) => t.id === tx.id ? { ...t, paymentLinkStatus: "linked", paymentLinkId: other.id } : t), other];
}

const partnerIn = (budget, form) => (form.paymentPartnerId && (budget.transactions || []).find((t) => t.id === form.paymentPartnerId)) || null;

/** The account on the other side of a form's card payment, or null. */
function paymentOther(budget, form) {
  if (form.transferAccountId) return null;
  if (isCard(budget, form.accountId)) return isPayFrom(form.categoryId) ? payFromId(form.categoryId) : null;
  return (budget.categories || []).find((c) => c.id === form.categoryId)?.creditCardId || null;
}

function otherSide(budget, tx) {
  if (tx?.type === "transfer" && tx.transferLinkId) return (budget.transactions || []).find((t) => t.transferLinkId === tx.transferLinkId && t.id !== tx.id);
  if (tx?.type === "payment" && tx.paymentLinkStatus === "linked" && tx.paymentLinkId) return (budget.transactions || []).find((t) => t.id === tx.paymentLinkId && t.type === "payment");
  return undefined;
}

export function lockedOtherSide(budget, tx) {
  const other = tx?.type === "payment" && tx.placeholder ? null : otherSide(budget, tx);
  return other && isLocked(budget, other) ? other : null;
}

/** Why an entry can't go while its other half stays. */
export function lockedSideText(budget, other) {
  if (accountGone(budget, other)) return "Its other side is on an account you deleted, so it has to stay.";
  const name = [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === other.accountId)?.name || "other";
  return `The ${name} side is reconciled. Unlock that side first, then delete.`;
}

function withDupes(budget, tx, existing) {
  const pairs = findFuzzyDuplicates(budget, tx, existing);
  if (!pairs.length) return budget.pendingDuplicates || [];
  const already = budget.pendingDuplicates || [];
  const fresh = pairs.filter((p) => !already.some((e) => e.newTxId === p.newTxId && e.existingTxId === p.existingTxId));
  return [...already, ...fresh];
}

/** form: { date, payee, note, amount, accountId, categoryId (__rta__, __pay_from__id, a category or empty), splits, isRefund, transferAccountId } */
export function addTransaction(budget, form) {
  const amountAbs = round2(Math.abs(Number(form.amount) || 0));
  if (!form.accountId || !(amountAbs > 0)) return { budget, error: "Account and amount are required." };
  const card = isCard(budget, form.accountId);
  const bank = isBank(budget, form.accountId);
  const originalPayee = form.keepPayee || toTitleCase((form.payee || "").trim());
  const id = form.id || uid();
  const existing = budget.transactions || [];
  const base = {
    id, date: form.date || todayKey(), payee: originalPayee, originalPayee,
    note: (form.note || "").trim(), accountId: form.accountId, reconciled: false, cleared: !!form.cleared,
    ...(form.fromFile ? { fromFile: true } : {}),
  };

  if (form.type === "transfer" || form.transferAccountId) {
    const toId = form.transferAccountId;
    if (!toId || toId === form.accountId) return { budget, error: "Pick a different account to transfer to." };
    const link = form.transferLinkId || uid();
    const outAmt = card ? amountAbs : -amountAbs;
    const inAmt = isCard(budget, toId) ? -amountAbs : amountAbs;
    const a = { ...base, type: "transfer", amount: outAmt, transferAccountId: toId, transferLinkId: link, payee: originalPayee || "Transfer", originalPayee: originalPayee || "Transfer" };
    const b = {
      id: form.partnerId || uid(), date: base.date, type: "transfer", accountId: toId, amount: inAmt,
      transferAccountId: form.accountId, transferLinkId: link,
      payee: originalPayee || "Transfer", originalPayee: originalPayee || "Transfer", note: base.note, reconciled: false, cleared: !!form.cleared,
    };
    let txs = [...existing, a, b];
    return { budget: touch(budget, { transactions: txs, pendingDuplicates: withDupes(budget, a, existing) }) };
  }

  // Ready to Assign: money in is income; money out (an expense, not a refund) is a line categorized to Ready to Assign.
  const rtaOutflow = form.categoryId === RTA && form.type === "expense" && !form.isRefund;
  if (!rtaOutflow && (form.categoryId === RTA || form.type === "income")) {
    const tx = { ...base, type: "income", categoryId: null, amount: amountAbs };
    const updates = { transactions: [...existing, tx] };
    updates.payees = ensurePayee(budget.payees || [], originalPayee);
    updates.pendingDuplicates = withDupes(budget, tx, existing);
    return { budget: touch(budget, updates) };
  }

  if (card && isPayFrom(form.categoryId)) {
    const fromAccountId = payFromId(form.categoryId);
    const payeeName = originalPayee || "Payment";
    const tx = { ...base, payee: payeeName, originalPayee: payeeName, type: "payment", amount: amountAbs, paymentLinkStatus: "broken", paymentFromAccountId: fromAccountId };
    const scanned = ensurePaymentPartner(budget, [...existing, tx], tx.id, partnerIn(budget, form));
    return { budget: touch(budget, { transactions: scanned, pendingDuplicates: withDupes(budget, tx, existing) }) };
  }

  const ccCat = (budget.categories || []).find((c) => c.id === form.categoryId && c.creditCardId);
  if (bank && ccCat) {
    const payeeName = originalPayee || `${(budget.creditCards || []).find((c) => c.id === ccCat.creditCardId)?.name || "Card"} Payment`;
    const tx = { ...base, payee: payeeName, originalPayee: payeeName, type: "payment", categoryId: form.categoryId, amount: amountAbs, paymentLinkStatus: "broken" };
    const scanned = ensurePaymentPartner(budget, [...existing, tx], tx.id, partnerIn(budget, form));
    return { budget: touch(budget, { transactions: scanned, pendingDuplicates: withDupes(budget, tx, existing) }) };
  }

  if (form.splits?.some((sp) => (budget.categories || []).some((c) => c.id === sp.categoryId && c.creditCardId))) {
    return { budget, error: "A card payment can't be one line of a split. Enter it as its own transaction." };
  }
  const signed = form.isRefund ? -amountAbs : amountAbs;
  const splits = form.splits?.length
    ? form.splits.map((sp) => ({ categoryId: sp.categoryId, amount: form.isRefund ? -Math.abs(round2(sp.amount)) : Math.abs(round2(sp.amount)) }))
    : null;
  const displayed = displayName(budget, originalPayee);
  const tx = {
    ...base, type: "expense", amount: signed,
    ...(splits ? { splits } : form.categoryId ? { categoryId: form.categoryId, categoryConfirmed: form.categoryConfirmed !== false } : {}),
  };
  const updates = { transactions: [...existing, tx] };
  updates.payees = ensurePayee(budget.payees || [], originalPayee);
  if (!splits) {
    const learned = mostUsedCategory(budget, displayed, updates.transactions);
    if (learned) updates.payees = updates.payees.map((p) => p.name === originalPayee ? { ...p, suggestedCategoryId: learned } : p);
  }
  updates.pendingDuplicates = withDupes(budget, tx, existing);
  return { budget: touch(budget, updates) };
}

/**
 * Delete transactions. A transfer always takes its other side along. A matched card payment does too
 * when a person deletes it (withPaymentPartner), but not when the bank drops one side or an edit replaces it.
 */
export function deleteTransactions(budget, ids, { withPaymentPartner = true } = {}) {
  const idset = new Set(ids);
  const toDelete = (budget.transactions || []).filter((t) => idset.has(t.id) && t.subtype !== "starting_balance" && !isLocked(budget, t));
  const remove = new Set();
  for (const tx of toDelete) {
    const both = tx.type === "transfer" || (withPaymentPartner && !tx.placeholder);
    if (both && lockedOtherSide(budget, tx)) continue;
    remove.add(tx.id);
    const partner = both && otherSide(budget, tx);
    if (partner) remove.add(partner.id);
  }
  if (!remove.size) return budget;
  let txs = (budget.transactions || []).filter((t) => !remove.has(t.id));
  txs = txs.map((t) => {
    if (t.type === "payment" && t.paymentLinkStatus === "linked" && remove.has(t.paymentLinkId)) {
      const { paymentLinkId: _gone, ...rest } = t;
      return { ...rest, paymentLinkStatus: "broken" };
    }
    return t;
  });
  return touch(budget, { transactions: txs, payees: prunePayees(budget.payees || [], txs) });
}

/** keep: "left" (the new one), "right" (the existing one) or "both". */
export function resolveDuplicatePair(budget, pair, keep) {
  const pending = (budget.pendingDuplicates || []).filter((p) => !(p.newTxId === pair.newTxId && p.existingTxId === pair.existingTxId));
  if (keep === "both") return { budget: touch(budget, { pendingDuplicates: pending }) };
  const deleteId = keep === "left" ? pair.existingTxId : pair.newTxId;
  const tx = (budget.transactions || []).find((t) => t.id === deleteId);
  if (!tx) return { budget: touch(budget, { pendingDuplicates: pending }) };
  if (tx.subtype === "starting_balance") return { budget, error: "Starting balances can’t be deleted." };
  if (isLocked(budget, tx)) return { budget, error: "That transaction is locked (reconciled) and can’t be deleted." };
  const other = lockedOtherSide(budget, tx);
  if (other) return { budget, error: lockedSideText(budget, other) };
  const next = deleteTransactions(budget, [deleteId]);
  return { budget: touch(next, { pendingDuplicates: pending }) };
}

export function replaceTransaction(budget, id, form) {
  const old = (budget.transactions || []).find((t) => t.id === id);
  if (!old || old.subtype === "starting_balance") return { budget, error: "That transaction can’t be edited." };
  const partner = old.type === "transfer" ? otherSide(budget, old) : null;
  const payPartner = old.type === "payment" ? otherSide(budget, old) : null;
  if ((partner && isLocked(budget, partner)) || (payPartner && isLocked(budget, payPartner))) {
    // The other side is reconciled, so it can't move. Only details that don't touch money can change here.
    const sameMoney = round2(Math.abs(Number(form.amount) || 0)) === round2(Math.abs(Number(old.amount) || 0))
      && (form.date || old.date) === old.date && form.accountId === old.accountId
      && (old.type !== "transfer" || form.transferAccountId === old.transferAccountId)
      && (old.type !== "payment" || (old.paymentFromAccountId
        ? isPayFrom(form.categoryId) && payFromId(form.categoryId) === old.paymentFromAccountId
        : form.categoryId === old.categoryId));
    if (!sameMoney && accountGone(budget, partner || payPartner)) return { budget, error: "Its other side is on an account you deleted. Only the payee and note can change." };
    if (!sameMoney) return { budget, error: `The other side of this ${old.type === "transfer" ? "transfer" : "payment"} is reconciled. Unlock it before changing the amount, date or accounts.` };
    return { budget: updateTransaction(budget, id, { payee: form.payee, note: form.note, cleared: form.cleared ?? old.cleared }) };
  }
  // The other side stays only while the money still moves through its account.
  const drop = payPartner && paymentOther(budget, form) !== payPartner.accountId ? [id, payPartner.id] : [id];
  const cleared = deleteTransactions(budget, drop, { withPaymentPartner: false });
  const next = { ...form, id, transferLinkId: old.transferLinkId, partnerId: partner?.id, paymentPartnerId: payPartner?.id, cleared: form.cleared ?? old.cleared };
  // An untouched payee keeps its merge.
  const name = old.originalPayee || old.payee;
  if (name && String(form.payee || "").trim() === displayName(budget, name)) next.keepPayee = name;
  // addTransaction sends from accountId, so rebuild a receiving entry from the sender's side.
  if (next.transferAccountId && isIncomingTransfer(budget, old)) {
    Object.assign(next, { accountId: form.transferAccountId, transferAccountId: form.accountId, id: partner?.id, partnerId: id });
  }
  const res = addTransaction(cleared, next);
  if (res.error) return res;
  let budgetOut = keepBankFields(res.budget, id, old);
  // The other entry keeps its bank link and cleared mark while on the same account.
  if (partner && form.transferAccountId === partner.accountId) {
    budgetOut = keepBankFields(budgetOut, partner.id, partner);
    budgetOut = { ...budgetOut, transactions: budgetOut.transactions.map((t) => t.id === partner.id ? { ...t, cleared: !!partner.cleared } : t) };
  }
  return { budget: { ...budgetOut, pendingDuplicates: answeredStay(budget, budgetOut, [old, partner, payPartner]) } };
}

/** "Keep both" holds until the amount, date or account changes: an edit asks again only about what those bring. */
function answeredStay(before, after, was) {
  const asked = new Set((before.pendingDuplicates || []).map((p) => `${p.newTxId} ${p.existingTxId}`));
  const facts = (b, t) => t && [signedValue(b, t), t.date, t.accountId].join();
  const kept = (after.pendingDuplicates || []).filter((p) => {
    if (asked.has(`${p.newTxId} ${p.existingTxId}`)) return true;
    const old = was.find((t) => t?.id === p.newTxId), other = before.transactions.find((t) => t.id === p.existingTxId);
    if (!old || !other || facts(before, old) !== facts(after, after.transactions.find((t) => t.id === old.id))) return true;
    return asked.has(`${p.existingTxId} ${p.newTxId}`) || !findFuzzyDuplicates(before, old, [other]).length;
  });
  return kept.length === (after.pendingDuplicates || []).length ? after.pendingDuplicates : kept;
}

// An edit rebuilds the transaction: restore its bank link so it stays pending until the bank clears it.
function keepBankFields(budget, id, old) {
  const keep = {};
  for (const k of ["bankId", "bankAccountId", "bankPending", "bankName", "bankPfc", "merged", "buffer", "fromFile"]) if (old[k] !== undefined) keep[k] = old[k];
  if (!Object.keys(keep).length) return budget;
  return { ...budget, transactions: budget.transactions.map((t) => t.id === id ? { ...t, ...keep } : t) };
}

export function setBufferChoice(budget, txId, choice) {
  return touch(budget, { transactions: (budget.transactions || []).map((t) => t.id === txId ? { ...t, buffer: choice } : t) });
}

export function setAlwaysCounted(budget, catId, on) {
  return touch(budget, { categories: (budget.categories || []).map((c) => c.id === catId ? { ...c, bufferAlways: !!on } : c) });
}

/** True when the entry's account was deleted: its closing amount is final, so the entry is too. */
export const accountGone = (budget, tx) => !!tx?.accountId && !!budget.accounts && !isBank(budget, tx.accountId) && !isCard(budget, tx.accountId);

export function isLocked(budget, tx) {
  if (!tx) return false;
  if (tx.subtype === "starting_balance") return true;
  if (tx.reconciled || accountGone(budget, tx)) return true;
  const acc = [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === tx.accountId);
  if (acc?.reconciledDate && tx.date <= acc.reconciledDate) return true;
  return false;
}

export function unreconcileTransaction(budget, txId) {
  const tx = (budget.transactions || []).find((t) => t.id === txId);
  if (!tx || tx.subtype === "starting_balance") return { budget, error: "Starting balances stay locked." };
  if (accountGone(budget, tx)) return { budget, error: "Its account was deleted, so it stays locked." };
  if (!isLocked(budget, tx)) return { budget };
  const transactions = (budget.transactions || []).map((t) => t.id === txId ? { ...t, reconciled: false } : t);
  const roll = (list) => list.map((a) => {
    if (a.id !== tx.accountId) return a;
    if (a.reconciledDate && tx.date <= a.reconciledDate) return { ...a, reconciledDate: addDays(tx.date, -1) };
    return a;
  });
  const card = isCard(budget, tx.accountId);
  const patch = { transactions };
  if (card) patch.creditCards = roll(budget.creditCards || []);
  else patch.accounts = roll(budget.accounts || []);
  return { budget: touch(budget, patch) };
}

export function updateTransaction(budget, txId, patch) {
  const tx = (budget.transactions || []).find((t) => t.id === txId);
  if (!tx || tx.subtype === "starting_balance") return budget;
  if (isLocked(budget, tx)) {
    const next = { ...tx };
    if (patch.note != null) next.note = String(patch.note);
    if (Object.prototype.hasOwnProperty.call(patch, "categoryId") && !tx.splits) {
      next.categoryId = patch.categoryId;
      if (patch.categoryConfirmed != null) next.categoryConfirmed = patch.categoryConfirmed;
    }
    if (patch.cleared != null) next.cleared = !!patch.cleared;
    return touch(budget, { transactions: budget.transactions.map((t) => t.id === txId ? next : t) });
  }
  let next = { ...tx, ...patch, id: tx.id };
  if (patch.payee != null) {
    next.payee = toTitleCase(String(patch.payee).trim());
    if (!tx.originalPayee || tx.originalPayee === tx.payee) next.originalPayee = next.payee;
  }
  if (patch.splits === undefined && Object.prototype.hasOwnProperty.call(patch, "splits")) delete next.splits;
  // The bank changed the amount of a split transaction (a tip added when it posts): scale the lines to match.
  if (next.splits?.length && !Object.prototype.hasOwnProperty.call(patch, "splits")
    && round2(Number(next.amount) || 0) !== round2(Number(tx.amount) || 0)) next.splits = rescaleSplits(next.splits, Number(next.amount) || 0);
  const b = budget;
  const lockedPartner = tx.type === "payment" && tx.paymentLinkStatus === "linked"
    ? (b.transactions || []).find((t) => t.id === tx.paymentLinkId && t.type === "payment" && isLocked(b, t))
    : tx.type === "transfer" && tx.transferLinkId
      ? (b.transactions || []).find((t) => t.transferLinkId === tx.transferLinkId && t.id !== tx.id && isLocked(b, t))
      : null;
  if (lockedPartner && (next.type !== tx.type || next.date !== tx.date || next.accountId !== tx.accountId
    || (next.categoryId || null) !== (tx.categoryId || null) || (next.paymentFromAccountId || null) !== (tx.paymentFromAccountId || null)
    || (next.transferAccountId || null) !== (tx.transferAccountId || null)
    || round2(Math.abs(Number(next.amount) || 0)) !== round2(Math.abs(Number(tx.amount) || 0)))) return budget;
  let txs = (b.transactions || []).map((t) => t.id === txId ? next : t);
  if (next.type === "payment" || tx.type === "payment") {
    const partner = tx.type === "payment" && tx.paymentLinkStatus === "linked"
      ? txs.find((t) => t.id === tx.paymentLinkId && t.type === "payment")
      : null;
    if (next.type === "payment" && partner && !isLocked(b, partner)
      && (round2(Math.abs(Number(next.amount) || 0)) !== round2(Math.abs(Number(partner.amount) || 0)) || next.date !== partner.date)) {
      const synced = { amount: round2(Math.abs(Number(next.amount) || 0)), date: next.date };
      txs = txs.map((t) => t.id === partner.id ? { ...t, ...synced } : t);
    }
    const shapeChanged = tx.type !== "payment" || ["accountId", "categoryId", "paymentFromAccountId", "amount", "date"].some((k) => Object.prototype.hasOwnProperty.call(patch, k) && patch[k] !== tx[k]);
    txs = next.type === "payment" && !partner && shapeChanged
      ? ensurePaymentPartner(budget, txs, txId, null)
      : scan(budget, txs);
  }
  let payees = b.payees || [];
  if (next.originalPayee) payees = ensurePayee(payees, next.originalPayee);
  return touch(b, { transactions: txs, payees: prunePayees(payees, txs) });
}

/** False for transfers and matched card payments, whose category can't be changed on one side. */
export function categoryCanChange(tx) {
  return !!tx && tx.type !== "transfer" && !(tx.type === "payment" && tx.paymentLinkStatus === "linked");
}

/** Split lines scaled to a new total, in cents; the largest line takes the rounding. */
export function rescaleSplits(splits, total) {
  const old = splits.reduce((t, sp) => t + (Number(sp.amount) || 0), 0);
  const want = Math.round(total * 100);
  const oldCents = Math.round(old * 100);
  const cents = splits.map((sp) => (oldCents ? Math.round(Math.round((Number(sp.amount) || 0) * 100) * want / oldCents) : Math.round(want / splits.length)));
  const diff = want - cents.reduce((t, c) => t + c, 0);
  let big = 0;
  cents.forEach((c, i) => { if (Math.abs(c) > Math.abs(cents[big])) big = i; });
  cents[big] += diff;
  return splits.map((sp, i) => ({ ...sp, amount: cents[i] / 100 }));
}

export function setTxCategory(budget, txId, categoryId) {
  const tx = (budget.transactions || []).find((t) => t.id === txId);
  if (!tx || tx.subtype === "starting_balance") return budget;
  if (isLocked(budget, tx)) {
    // Reconciled: the account's balance is fixed, but which category the money counts against can still change
    // (YNAB allows this too). Turning it into a card payment needs it unlocked first.
    const ok = (tx.type === "expense" || tx.type === "income") && !tx.splits && !isPayFrom(categoryId)
      && !(budget.categories || []).some((c) => c.id === categoryId && c.creditCardId);
    if (!ok || (tx.type === "income" && categoryId === RTA)) return budget;
    if (tx.type === "income") {
      const next = { ...tx, type: "expense", categoryId, amount: -Math.abs(Number(tx.amount) || 0), categoryConfirmed: true };
      return touch(budget, { transactions: budget.transactions.map((t) => t.id === txId ? next : t) });
    }
    if (categoryId === RTA && Number(tx.amount) < 0) {
      // Money in (a refund or cash back) sent to Ready to Assign becomes income. The account moves the same way
      // either way (an expense of -X and income of X both add X), so the reconciled balance is unchanged.
      const next = { ...tx, type: "income", categoryId: null, amount: Math.abs(Number(tx.amount)), categoryConfirmed: true };
      return touch(budget, { transactions: budget.transactions.map((t) => t.id === txId ? next : t) });
    }
    return updateTransaction(budget, txId, { categoryId, categoryConfirmed: true });
  }
  // A transfer has no category, and one side of a matched card payment can't become something else on its own
  // (the other side would keep moving money). Edit or delete the payment instead. Callers see the budget unchanged.
  if (!categoryCanChange(tx)) return budget;
  if ((isCard(budget, tx.accountId) || signedValue(budget, tx) > 0) && (budget.categories || []).some((c) => c.id === categoryId && c.creditCardId)) return budget;
  if (isCard(budget, tx.accountId) && isPayFrom(categoryId)) {
    return updateTransaction(budget, txId, {
      type: "payment", categoryId: null, categoryConfirmed: true,
      paymentLinkStatus: "broken", paymentFromAccountId: payFromId(categoryId), splits: undefined, amount: Math.abs(tx.amount),
    });
  }
  const cc = (budget.categories || []).find((c) => c.id === categoryId && c.creditCardId);
  if (isBank(budget, tx.accountId) && cc) {
    return updateTransaction(budget, txId, { type: "payment", categoryId, categoryConfirmed: true, paymentLinkStatus: "broken", splits: undefined, amount: Math.abs(tx.amount) });
  }
  if (categoryId === RTA) {
    // Money in becomes income. Money out stays an outflow, taken from Ready to Assign.
    const moneyIn = tx.type === "income" || (tx.type === "expense" && Number(tx.amount) < 0)
      || (tx.type === "payment" && isCard(budget, tx.accountId));
    if (moneyIn) return updateTransaction(budget, txId, { type: "income", categoryId: null, splits: undefined, amount: Math.abs(tx.amount), paymentLinkStatus: undefined, paymentFromAccountId: undefined });
    return updateTransaction(budget, txId, { type: "expense", categoryId: RTA, categoryConfirmed: true, splits: undefined, amount: Math.abs(tx.amount), paymentLinkStatus: undefined, paymentFromAccountId: undefined });
  }
  const type = tx.type === "income" || tx.type === "payment" ? "expense" : (tx.type || "expense");
  // Income keeps its direction when it gets a spending category: it becomes a refund (money in).
  const abs = Math.abs(Number(tx.amount) || 0);
  const moneyIn = tx.type === "income" || (tx.type === "payment" && isCard(budget, tx.accountId));
  const amount = moneyIn ? -abs : tx.type === "payment" ? abs : tx.amount;
  return updateTransaction(budget, txId, { type, amount, categoryId, categoryConfirmed: true, splits: undefined, paymentLinkStatus: undefined, paymentFromAccountId: undefined });
}

export function reconcileAccount(budget, accId, date, diff, txIdsToLock) {
  const card = isCard(budget, accId);
  let txs = budget.transactions || [];
  if (Math.abs(diff) > 0.001) {
    const tx = {
      id: uid(), date, payee: "Balance Adjustment", originalPayee: "Balance Adjustment",
      note: "", type: "adjustment", accountId: accId, categoryId: null, amount: round2(diff), reconciled: true,
    };
    txs = [...txs, tx];
  }
  const updates = { transactions: txs };
  if (txIdsToLock) {
    const set = new Set(txIdsToLock);
    updates.transactions = txs.map((tx) => set.has(tx.id) ? { ...tx, reconciled: true } : tx);
    if (card) updates.creditCards = budget.creditCards.map((c) => c.id === accId ? { ...c, lastReconciledDisplay: date } : c);
    else updates.accounts = budget.accounts.map((a) => a.id === accId ? { ...a, lastReconciledDisplay: date } : a);
  } else if (card) updates.creditCards = budget.creditCards.map((c) => c.id === accId ? { ...c, reconciledDate: date } : c);
  else updates.accounts = budget.accounts.map((a) => a.id === accId ? { ...a, reconciledDate: date } : a);
  return touch(budget, updates);
}
