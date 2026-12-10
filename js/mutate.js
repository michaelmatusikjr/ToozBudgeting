/** Budget mutations. Each function takes a budget and returns a new one. */
import {
  uid, toTitleCase, monthKey, todayKey, addDays, nextMonth, prevMonth, isCard, isBank, ccPayCat,
  isPayFrom, payFromId, round2, deepClone, RTA,
} from "./util.js?v=1130";
import { available, readyToAssign, getGoalMetrics, globalFree, furthestMonth, accountBalances, inflowsOf } from "./calc.js?v=1130";
import {
  ensurePayee, prunePayees, findFuzzyDuplicates, runPaymentMatchScan, displayName,
  originalsForCanonical, payeeDefaultCategory, payeeSuggestedCategory,
} from "./payees.js?v=1130";

const stamp = () => new Date().toISOString();

export function touch(budget, patch) {
  return { ...budget, ...patch, t: Date.now() };
}

function logMove(budget, entry) {
  const log = [...(budget.moneyMoveLog || []), { ...entry, ts: stamp() }];
  return log.slice(-200);
}

export function setAssigned(budget, month, catId, value) {
  const mb = deepClone(budget.monthlyBudgets || {});
  mb[month] = { ...(mb[month] || {}), [catId]: round2(value) };
  const prev = Number((budget.monthlyBudgets?.[month] || {})[catId] || 0);
  const delta = round2(value) - prev;
  const entry = delta !== 0 ? {
    type: "assign", month,
    entries: [{ from: delta < 0 ? catId : "rta", to: delta < 0 ? "rta" : catId, amount: Math.abs(delta) }],
  } : null;
  return touch(budget, {
    monthlyBudgets: mb,
    moneyMoveLog: entry ? logMove(budget, entry) : budget.moneyMoveLog,
  });
}

export function moveMoney(budget, month, fromId, toId, amount) {
  const n = round2(amount);
  if (!(n > 0) || fromId === toId) return budget;
  const mb = deepClone(budget.monthlyBudgets || {});
  const row = { ...(mb[month] || {}) };
  if (fromId) row[fromId] = round2((row[fromId] || 0) - n);
  if (toId) row[toId] = round2((row[toId] || 0) + n);
  mb[month] = row;
  return touch(budget, {
    monthlyBudgets: mb,
    moneyMoveLog: logMove(budget, { type: "move", month, entries: [{ from: fromId, to: toId, amount: n }] }),
  });
}

/**
 * Plan moving money into goals that are short: fill each target in order from the sources in order (Ready to
 * Assign is the source with id null). targets: [{ id, need }]; sources: [{ id, amount }] (amount = what it can give).
 * Returns { moves: [{ from, to, amount }], funded: { [targetId]: amount }, short }.
 */
export function planGoalFunding(targets, sources) {
  const left = sources.map((s) => ({ id: s.id ?? null, amount: round2(Math.max(0, Number(s.amount) || 0)) }));
  const moves = [];
  const funded = {};
  let short = 0;
  for (const t of targets) {
    let need = round2(Math.max(0, Number(t.need) || 0));
    for (const src of left) {
      if (need < 0.005) break;
      if (src.amount < 0.005 || src.id === t.id) continue;
      const take = round2(Math.min(need, src.amount));
      moves.push({ from: src.id, to: t.id, amount: take });
      funded[t.id] = round2((funded[t.id] || 0) + take);
      src.amount = round2(src.amount - take);
      need = round2(need - take);
    }
    short = round2(short + need);
  }
  return { moves, funded, short };
}

/** Apply a goal-funding plan as one money move (one undo step, one History entry). */
export function fundGoals(budget, month, moves) {
  const use = (moves || []).filter((m) => m.amount > 0.005 && m.to && m.from !== m.to);
  if (!use.length) return budget;
  const mb = deepClone(budget.monthlyBudgets || {});
  const row = { ...(mb[month] || {}) };
  for (const m of use) {
    if (m.from) row[m.from] = round2((row[m.from] || 0) - m.amount);
    row[m.to] = round2((row[m.to] || 0) + m.amount);
  }
  mb[month] = row;
  return touch(budget, {
    monthlyBudgets: mb,
    moneyMoveLog: logMove(budget, { type: "move", month, entries: use.map((m) => ({ from: m.from || "rta", to: m.to, amount: round2(m.amount) })) }),
  });
}

export function coverOverspending(budget, month, sources) {
  let mb = deepClone(budget.monthlyBudgets || {});
  const entries = [];
  const over = (budget.categories || []).filter((c) => !c.archived && !c.creditCardId && available({ ...budget, monthlyBudgets: mb }, c.id, month, mb) < -0.005);
  for (const src of sources) {
    let left = round2(src.amount);
    for (const cat of over) {
      if (left < 0.005) break;
      const short = Math.abs(available({ ...budget, monthlyBudgets: mb }, cat.id, month, mb));
      if (short < 0.005) continue;
      const apply = round2(Math.min(left, short));
      const row = { ...(mb[month] || {}) };
      if (src.id !== "rta" && src.id) row[src.id] = round2((row[src.id] || 0) - apply);
      row[cat.id] = round2((row[cat.id] || 0) + apply);
      mb[month] = row;
      entries.push({ from: src.id, to: cat.id, amount: apply });
      left = round2(left - apply);
    }
  }
  return touch(budget, {
    monthlyBudgets: mb,
    moneyMoveLog: logMove(budget, { type: "cover", month, entries }),
  });
}

function unassignPriority(cat) {
  if (!cat.goal?.type) return 0;
  if (cat.goal.type === "savings") return 1;
  if (cat.goal.type === "date") return 2;
  return 3;
}

/** Plan to free `shortfall` from future months so the current assignment can land. */
export function planClawback(budget, month, catId, newVal) {
  const oldVal = Number((budget.monthlyBudgets?.[month] || {})[catId] || 0);
  const delta = newVal - oldVal;
  const free = globalFree(budget, month);
  if (delta <= 1e-6 || delta <= free + 1e-6) return { ok: true, direct: true };
  let remaining = delta - free;
  const plan = [];
  const working = deepClone(budget.monthlyBudgets || {});
  let currentFree = free;
  const far = furthestMonth(budget, month);
  let mk = far;
  while (mk > month && remaining > 1e-6) {
    const cats = (budget.categories || [])
      .filter((c) => !c.archived && ((working[mk] || {})[c.id] || 0) > 1e-6)
      .sort((a, b) => {
        const p = unassignPriority(a) - unassignPriority(b);
        if (p) return p;
        if (a.goal?.type === "date" && b.goal?.type === "date") return String(b.goal.targetDate || "").localeCompare(String(a.goal.targetDate || ""));
        return 0;
      });
    for (const c of cats) {
      if (remaining <= 1e-6) break;
      const before = working[mk][c.id];
      const take = Math.min(before, remaining);
      working[mk][c.id] = before - take;
      const newFree = readyToAssign({ ...budget, monthlyBudgets: working }, far, working, inflowsOf(budget));
      const gain = newFree - currentFree;
      if (gain <= 1e-6) { working[mk][c.id] = before; continue; }
      plan.push({ month: mk, categoryId: c.id, categoryName: c.name, amount: take });
      currentFree = newFree;
      remaining -= gain;
    }
    mk = prevMonth(mk);
  }
  if (remaining > 1e-6) return { ok: false, insufficient: true, shortfall: delta - free, available: (delta - free) - remaining };
  return { ok: true, plan, catId, newVal, shortfall: delta - free };
}

export function applyClawback(budget, month, plan, catId, newVal, shortfall) {
  const mb = deepClone(budget.monthlyBudgets || {});
  const entries = [];
  for (const step of plan) {
    mb[step.month] = mb[step.month] || {};
    mb[step.month][step.categoryId] = round2((mb[step.month][step.categoryId] || 0) - step.amount);
    entries.push({ type: "move", month: step.month, entries: [{ from: step.categoryId, to: "rta", amount: step.amount }] });
  }
  const old = Number((budget.monthlyBudgets?.[month] || {})[catId] || 0);
  const logged = round2(shortfall > 0.005 ? shortfall : (newVal - old));
  mb[month] = { ...(mb[month] || {}), [catId]: round2(newVal) };
  const log = [...(budget.moneyMoveLog || []), ...entries.map((e) => ({ ...e, ts: stamp() })), {
    type: "assign", month, ts: stamp(), entries: [{ from: "rta", to: catId, amount: logged }],
  }].slice(-200);
  return touch(budget, { monthlyBudgets: mb, moneyMoveLog: log });
}

export function computeMonthAssignments(budget, mk, mb, inf) {
  const budgetsForMonth = { ...(mb[mk] || {}) };
  let pool = readyToAssign(budget, mk, mb, inf);
  const assignments = [];
  if (pool <= 0.005) return { mb: { ...mb, [mk]: budgetsForMonth }, assignments, remaining: pool };
  const working = { ...mb, [mk]: budgetsForMonth };
  const assign = (catId, amt) => {
    budgetsForMonth[catId] = round2((budgetsForMonth[catId] || 0) + amt);
    working[mk] = budgetsForMonth;
    pool = round2(pool - amt);
    assignments.push({ categoryId: catId, amount: round2(amt) });
  };
  for (const cat of (budget.categories || []).filter((c) => c.goal?.type === "monthly" && !c.archived)) {
    if (pool <= 0.005) break;
    const avail = available(budget, cat.id, mk, working, inf);
    const m = getGoalMetrics(cat, avail, budgetsForMonth[cat.id] || 0, mk);
    if (!m) continue;
    const n = Math.max(0, m.target - (budgetsForMonth[cat.id] || 0));
    if (n > 0.005) assign(cat.id, Math.min(n, pool));
  }
  const dated = (budget.categories || [])
    .filter((c) => c.goal?.type === "date" && c.goal.targetDate && !c.archived)
    .sort((a, b) => a.goal.targetDate.localeCompare(b.goal.targetDate));
  for (const cat of dated) {
    if (pool <= 0.005) break;
    const avail = available(budget, cat.id, mk, working, inf);
    const m = getGoalMetrics(cat, avail, budgetsForMonth[cat.id] || 0, mk);
    if (!m || m.complete) continue;
    const n = Math.max(0, m.monthlyNeeded - (budgetsForMonth[cat.id] || 0));
    if (n > 0.005) assign(cat.id, Math.min(n, pool));
  }
  return { mb: { ...mb, [mk]: budgetsForMonth }, assignments, remaining: pool };
}

export function applyAssignments(budget, mk, amounts) {
  const row = { ...(budget.monthlyBudgets?.[mk] || {}) };
  const entries = [];
  for (const [catId, amt] of Object.entries(amounts)) {
    const n = round2(amt);
    if (n > 0) {
      row[catId] = round2((row[catId] || 0) + n);
      entries.push({ from: "rta", to: catId, amount: n });
    }
  }
  const mb = { ...(budget.monthlyBudgets || {}), [mk]: row };
  return touch(budget, {
    monthlyBudgets: mb,
    moneyMoveLog: entries.length ? logMove(budget, { type: "assign", month: mk, entries }) : budget.moneyMoveLog,
  });
}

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

/** Create the missing side of a payment when its other account is known. Leaves unknown ones broken. */
function ensurePaymentPartner(budget, txs, txId, reuse) {
  txs = scan(budget, txs);
  const tx = txs.find((t) => t.id === txId);
  if (!tx || tx.type !== "payment" || tx.paymentLinkStatus === "linked") return txs;
  const info = paymentSide(budget, tx);
  if (!info || !info.cardId || !info.bankId) return txs;
  const pay = ccPayCat(budget, info.cardId);
  if (!pay) return txs;
  const amount = round2(Math.abs(Number(tx.amount) || 0));
  const partner = reuse && !isLocked({ ...budget, transactions: txs }, reuse) ? reuse : null;
  if (partner) {
    const merged = { ...partner, amount, date: tx.date, paymentLinkStatus: "linked", paymentLinkId: tx.id };
    if (info.side === "bank") merged.paymentFromAccountId = info.bankId;
    else { merged.accountId = info.bankId; merged.categoryId = pay.id; delete merged.paymentFromAccountId; }
    return txs.map((t) => t.id === partner.id ? merged : t.id === tx.id ? { ...t, paymentLinkStatus: "linked", paymentLinkId: partner.id } : t);
  }
  const other = {
    id: uid(), date: tx.date, payee: tx.payee, originalPayee: tx.originalPayee, note: tx.note || "",
    type: "payment", amount, reconciled: false, cleared: !!tx.cleared,
    paymentLinkStatus: "linked", paymentLinkId: tx.id,
    ...(info.side === "bank"
      ? { accountId: info.cardId, paymentFromAccountId: info.bankId }
      : { accountId: info.bankId, categoryId: pay.id }),
  };
  return [...txs.map((t) => t.id === tx.id ? { ...t, paymentLinkStatus: "linked", paymentLinkId: other.id } : t), other];
}

/** The surviving partner of a payment being edited, when it can stand in for a new partner. */
function reusablePartner(budget, form, tx) {
  if (!form.paymentPartnerId) return null;
  const partner = (budget.transactions || []).find((t) => t.id === form.paymentPartnerId);
  if (!partner || partner.type !== "payment") return null;
  const info = paymentSide(budget, tx);
  if (!info) return null;
  if (info.side === "bank") return partner.accountId === info.cardId && !partner.categoryId ? partner : null;
  return isBank(budget, partner.accountId) && partner.categoryId ? partner : null;
}

function withDupes(budget, tx, existing) {
  const pairs = findFuzzyDuplicates(tx, existing);
  if (!pairs.length) return budget.pendingDuplicates || [];
  const already = budget.pendingDuplicates || [];
  const fresh = pairs.filter((p) => !already.some((e) => e.newTxId === p.newTxId && e.existingTxId === p.existingTxId));
  return [...already, ...fresh];
}

/**
 * Create a transaction.
 * form: { date, payee, note, amount, accountId, categoryId, splits, isRefund, transferAccountId }
 * categoryId may be __rta__, __pay_from__id, a real category, or empty.
 */
export function addTransaction(budget, form) {
  const amountAbs = round2(Math.abs(Number(form.amount) || 0));
  if (!form.accountId || !(amountAbs > 0)) return { budget, error: "Account and amount are required." };
  const card = isCard(budget, form.accountId);
  const bank = isBank(budget, form.accountId);
  const originalPayee = toTitleCase((form.payee || "").trim());
  const id = form.id || uid();
  const existing = budget.transactions || [];
  const base = {
    id, date: form.date || todayKey(), payee: originalPayee, originalPayee,
    note: (form.note || "").trim(), accountId: form.accountId, reconciled: false, cleared: !!form.cleared,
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
    updates.payees = ensurePayee(budget.payees || [], originalPayee, "");
    updates.pendingDuplicates = withDupes(budget, tx, existing);
    return { budget: touch(budget, updates) };
  }

  if (card && isPayFrom(form.categoryId)) {
    const fromAccountId = payFromId(form.categoryId);
    const payeeName = originalPayee || "Payment";
    const tx = { ...base, payee: payeeName, originalPayee: payeeName, type: "payment", amount: amountAbs, paymentLinkStatus: "broken", paymentFromAccountId: fromAccountId };
    const scanned = ensurePaymentPartner(budget, [...existing, tx], tx.id, reusablePartner(budget, form, tx));
    return { budget: touch(budget, { transactions: scanned, pendingDuplicates: withDupes(budget, tx, existing) }) };
  }

  const ccCat = (budget.categories || []).find((c) => c.id === form.categoryId && c.creditCardId);
  if (bank && ccCat) {
    const payeeName = originalPayee || `${(budget.creditCards || []).find((c) => c.id === ccCat.creditCardId)?.name || "Card"} Payment`;
    const tx = { ...base, payee: payeeName, originalPayee: payeeName, type: "payment", categoryId: form.categoryId, amount: amountAbs, paymentLinkStatus: "broken" };
    const scanned = ensurePaymentPartner(budget, [...existing, tx], tx.id, reusablePartner(budget, form, tx));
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
  const suggested = !splits && form.categoryId && form.categoryId !== RTA && !payeeDefaultCategory(budget, displayed) && !payeeSuggestedCategory(budget, displayed);
  const tx = {
    ...base, type: "expense", amount: signed,
    ...(splits ? { splits } : form.categoryId ? { categoryId: form.categoryId, categoryConfirmed: form.categoryConfirmed !== false } : {}),
  };
  const updates = { transactions: [...existing, tx] };
  updates.payees = ensurePayee(budget.payees || [], originalPayee, "", suggested ? form.categoryId : "");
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
    remove.add(tx.id);
    if (tx.type === "transfer" && tx.transferLinkId) {
      const partner = (budget.transactions || []).find((t) => t.transferLinkId === tx.transferLinkId && t.id !== tx.id);
      if (partner && !isLocked(budget, partner)) remove.add(partner.id);
    }
    // Both sides of a card payment go together, like a transfer.
    if (withPaymentPartner && tx.type === "payment" && tx.paymentLinkStatus === "linked" && tx.paymentLinkId) {
      const partner = (budget.transactions || []).find((t) => t.id === tx.paymentLinkId && t.type === "payment");
      if (partner && !isLocked(budget, partner)) remove.add(partner.id);
    }
  }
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

/** keep: "left" keeps the new (left) transaction, "right" keeps the existing (right) one, "both" keeps both. */
export function resolveDuplicatePair(budget, pair, keep) {
  const pending = (budget.pendingDuplicates || []).filter((p) => !(p.newTxId === pair.newTxId && p.existingTxId === pair.existingTxId));
  if (keep === "both") return { budget: touch(budget, { pendingDuplicates: pending }) };
  const deleteId = keep === "left" ? pair.existingTxId : pair.newTxId;
  const tx = (budget.transactions || []).find((t) => t.id === deleteId);
  if (!tx) return { budget: touch(budget, { pendingDuplicates: pending }) };
  if (tx.subtype === "starting_balance") return { budget, error: "Starting balances can’t be deleted." };
  if (isLocked(budget, tx)) return { budget, error: "That transaction is locked (reconciled) and can’t be deleted." };
  const next = deleteTransactions(budget, [deleteId], { withPaymentPartner: false });
  return { budget: touch(next, { pendingDuplicates: pending }) };
}

export function replaceTransaction(budget, id, form) {
  const old = (budget.transactions || []).find((t) => t.id === id);
  if (!old || old.subtype === "starting_balance") return { budget, error: "That transaction can’t be edited." };
  const partner = old.transferLinkId
    ? (budget.transactions || []).find((t) => t.transferLinkId === old.transferLinkId && t.id !== old.id)
    : null;
  const payPartner = old.type === "payment" && old.paymentLinkStatus === "linked"
    ? (budget.transactions || []).find((t) => t.id === old.paymentLinkId && t.type === "payment")
    : null;
  if ((partner && isLocked(budget, partner)) || (payPartner && isLocked(budget, payPartner))) {
    // The other side is reconciled, so it can't move. Only details that don't touch money can change here.
    const sameMoney = round2(Math.abs(Number(form.amount) || 0)) === round2(Math.abs(Number(old.amount) || 0))
      && (form.date || old.date) === old.date && form.accountId === old.accountId
      && (old.type !== "transfer" || form.transferAccountId === old.transferAccountId)
      && (old.type !== "payment" || (old.paymentFromAccountId
        ? isPayFrom(form.categoryId) && payFromId(form.categoryId) === old.paymentFromAccountId
        : form.categoryId === old.categoryId));
    if (!sameMoney) return { budget, error: `The other side of this ${old.type === "transfer" ? "transfer" : "payment"} is reconciled. Unlock it before changing the amount, date or accounts.` };
    return { budget: updateTransaction(budget, id, { payee: form.payee, note: form.note, cleared: form.cleared ?? old.cleared }) };
  }
  // A matched payment edited into something else (a purchase, income) takes its other side with it,
  // so no one-sided payment is left moving money.
  const stillPayment = !form.transferAccountId && (isCard(budget, form.accountId)
    ? isPayFrom(form.categoryId)
    : (budget.categories || []).some((c) => c.id === form.categoryId && c.creditCardId));
  const drop = payPartner && !stillPayment ? [id, payPartner.id] : [id];
  const cleared = deleteTransactions(budget, drop, { withPaymentPartner: false });
  return addTransaction(cleared, { ...form, id, transferLinkId: old.transferLinkId, partnerId: partner?.id, paymentPartnerId: payPartner?.id, cleared: form.cleared ?? old.cleared });
}

export function isLocked(budget, tx) {
  if (!tx) return false;
  if (tx.subtype === "starting_balance") return true;
  if (tx.reconciled) return true;
  const acc = [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === tx.accountId);
  if (acc?.reconciledDate && tx.date <= acc.reconciledDate) return true;
  return false;
}

export function unreconcileTransaction(budget, txId) {
  const tx = (budget.transactions || []).find((t) => t.id === txId);
  if (!tx || tx.subtype === "starting_balance") return { budget, error: "Starting balances stay locked." };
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
  if (next.originalPayee) payees = ensurePayee(payees, next.originalPayee, "");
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
    const ok = tx.type === "expense" && !tx.splits && categoryCanChange(tx) && !isPayFrom(categoryId)
      && !(budget.categories || []).some((c) => c.id === categoryId && c.creditCardId);
    if (!ok) return budget;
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

const ARCHIVE_RE = /^\(\d{8}\) /;
function dateStamp() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
}
function uniqueName(base, names) {
  const taken = new Set(names.map((n) => n.trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  let i = 2;
  while (taken.has(`${base} (${i})`.toLowerCase())) i++;
  return `${base} (${i})`;
}

export function archiveAccount(budget, id, card) {
  const listKey = card ? "creditCards" : "accounts";
  const list = budget[listKey];
  const item = list.find((a) => a.id === id);
  if (!item) return budget;
  if (!item.archived) {
    const base = `(${dateStamp()}) ${item.name}`;
    const name = uniqueName(base, list.filter((a) => a.id !== id).map((a) => a.name));
    return touch(budget, { [listKey]: list.map((a) => a.id === id ? { ...a, archived: true, name } : a) });
  }
  const stripped = item.name.replace(ARCHIVE_RE, "");
  const name = uniqueName(stripped, list.filter((a) => a.id !== id).map((a) => a.name));
  return touch(budget, { [listKey]: list.map((a) => a.id === id ? { ...a, archived: false, name } : a) });
}

export function renameAccount(budget, id, card, name) {
  const listKey = card ? "creditCards" : "accounts";
  const titled = toTitleCase(name.trim());
  return touch(budget, { [listKey]: budget[listKey].map((a) => a.id === id ? { ...a, name: titled } : a) });
}

export function addAccount(budget, { name, type, balance }) {
  const titled = toTitleCase(name.trim());
  const id = uid();
  const today = todayKey();
  const bal = round2(balance || 0);
  // An overdrawn opening balance is money out of Ready to Assign, not income.
  const tx = {
    id: uid(), date: today, payee: "Starting Balance", originalPayee: "Starting Balance",
    note: "", subtype: "starting_balance", accountId: id, reconciled: true,
    ...(bal < 0 ? { type: "expense", categoryId: RTA, amount: -bal } : { type: "income", categoryId: null, amount: bal }),
  };
  return touch(budget, {
    accounts: [...budget.accounts, { id, name: titled, type: type || "checking", balance: 0, archived: false }],
    transactions: [...budget.transactions, tx],
  });
}

export function addCreditCard(budget, { name, balance }) {
  const titled = toTitleCase(name.trim());
  const id = uid();
  const today = todayKey();
  const bal = round2(Math.abs(balance || 0));
  let groups = budget.categoryGroups;
  let grp = groups.find((g) => g.name === "Credit Card Payments");
  if (!grp) { grp = { id: uid(), name: "Credit Card Payments" }; groups = [...groups, grp]; }
  const cat = { id: uid(), groupId: grp.id, name: `${titled} Payment`, creditCardId: id, rollover: "rollover", archived: false };
  const tx = {
    id: uid(), date: today, payee: "Starting Balance", originalPayee: "Starting Balance",
    note: "", type: "expense", subtype: "starting_balance", accountId: id, categoryId: null, amount: bal, reconciled: true,
  };
  return touch(budget, {
    creditCards: [...budget.creditCards, { id, name: titled, balance: 0, archived: false }],
    categoryGroups: groups,
    categories: [...budget.categories, cat],
    transactions: [...budget.transactions, tx],
  });
}

export function deleteAccount(budget, id, card) {
  const cat = card ? ccPayCat(budget, id) : null;
  // Refused while anything else still points at it: its own transactions, a transfer's other side,
  // or a bank-side payment or split line charged to its payment category.
  const has = (budget.transactions || []).some((t) => (t.accountId === id && t.subtype !== "starting_balance")
    || t.transferAccountId === id || t.paymentFromAccountId === id
    || (cat && (t.categoryId === cat.id || (t.splits || []).some((sp) => sp.categoryId === cat.id))));
  if (has) return budget;
  if (card) {
    // Money assigned to the card's payment category goes back to Ready to Assign.
    const mb = {};
    for (const [mk, row] of Object.entries(budget.monthlyBudgets || {})) {
      const { [cat?.id]: _gone, ...rest } = row || {};
      mb[mk] = cat ? rest : row;
    }
    return touch(budget, {
      monthlyBudgets: mb,
      creditCards: budget.creditCards.filter((c) => c.id !== id),
      categories: cat ? budget.categories.filter((c) => c.id !== cat.id) : budget.categories,
      transactions: budget.transactions.filter((t) => t.accountId !== id),
    });
  }
  return touch(budget, {
    accounts: budget.accounts.filter((a) => a.id !== id),
    transactions: budget.transactions.filter((t) => t.accountId !== id),
  });
}

export function setCategory(budget, cat) {
  return touch(budget, { categories: budget.categories.map((c) => c.id === cat.id ? cat : c) });
}

export function expiredDateGoals(budget, today = monthKey()) {
  return (budget.categories || []).filter((c) => c.goal?.type === "date" && c.goal.targetDate && c.goal.targetDate < today && !c.archived);
}

export function validateNewDateGoal({ date, amount, todayMonth }) {
  if (!date) return "Please select a target date.";
  if (!amount || amount <= 0) return "Please enter a target amount.";
  if (date <= todayMonth) return "Target date must be in the future.";
  return "";
}

export function applyExpiredGoalResolutions(budget, resolutions) {
  let next = budget;
  for (const [id, res] of Object.entries(resolutions || {})) {
    if (!res) continue;
    const cat = (next.categories || []).find((c) => c.id === id);
    if (!cat) continue;
    if (res === "remove") next = setCategory(next, { ...cat, goal: null, rollover: "rollover" });
    else next = setCategory(next, { ...cat, goal: { type: "date", target: Number(res.amount), targetDate: res.date } });
  }
  return next;
}

export function addCategory(budget, { name, groupId, rollover, rolloverMax }) {
  const titled = toTitleCase(name.trim());
  if (!titled || !groupId) return { budget, error: "Name and group are required." };
  if ((budget.categories || []).some((c) => c.name.toLowerCase() === titled.toLowerCase())) {
    return { budget, error: `A category named "${titled}" already exists.` };
  }
  const roll = rollover === "return" || rollover === "max" ? rollover : "rollover";
  const cat = {
    id: uid(), groupId, name: titled, rollover: roll, archived: false,
    rolloverMax: roll === "max" ? round2(rolloverMax || 0) : 0,
    sort: nextSort(budget.categories),
  };
  return { budget: touch(budget, { categories: [...budget.categories, cat] }), cat };
}

export function archiveCategory(budget, catId, month) {
  const cat = budget.categories.find((c) => c.id === catId);
  if (!cat) return budget;
  if (!cat.archived) {
    let groups = budget.categoryGroups;
    let uc = groups.find((g) => g.name === "Uncategorized");
    if (!uc) { uc = { id: uid(), name: "Uncategorized", sort: nextSort(groups) }; groups = [...groups, uc]; }
    const base = `(${dateStamp()}) ${cat.name}`;
    const name = uniqueName(base, budget.categories.filter((c) => c.id !== cat.id).map((c) => c.name));
    const avail = available(budget, cat.id, month);
    const mb = deepClone(budget.monthlyBudgets || {});
    if (avail > 0.001) {
      mb[month] = mb[month] || {};
      mb[month][cat.id] = round2((mb[month][cat.id] || 0) - avail);
    }
    return touch(budget, {
      categoryGroups: groups,
      monthlyBudgets: mb,
      categories: budget.categories.map((c) => c.id === cat.id ? { ...c, archived: true, name, previousGroupId: c.groupId, groupId: uc.id } : c),
    });
  }
  const stripped = cat.name.replace(ARCHIVE_RE, "");
  const name = uniqueName(stripped, budget.categories.filter((c) => c.id !== cat.id).map((c) => c.name));
  const groupId = budget.categoryGroups.some((g) => g.id === cat.previousGroupId) ? cat.previousGroupId : cat.groupId;
  return touch(budget, { categories: budget.categories.map((c) => c.id === cat.id ? { ...c, archived: false, name, groupId } : c) });
}

export function deleteCategory(budget, catId) {
  const used = (budget.transactions || []).some((tx) => tx.categoryId === catId || tx.splits?.some((sp) => sp.categoryId === catId));
  if (used) return budget;
  const mb = deepClone(budget.monthlyBudgets || {});
  for (const mk of Object.keys(mb)) delete mb[mk][catId];
  return touch(budget, { categories: budget.categories.filter((c) => c.id !== catId), monthlyBudgets: mb });
}

export function setMonthNote(budget, month, catId, text) {
  const notes = deepClone(budget.categoryNotes || {});
  notes[month] = { ...(notes[month] || {}) };
  const t = (text || "").trim();
  if (t) notes[month][catId] = t;
  else delete notes[month][catId];
  return touch(budget, { categoryNotes: notes });
}

export function setCanonical(budget, originalNames, canonicalName) {
  const name = canonicalName.trim();
  if (!name) return budget;
  let payees = [...(budget.payees || [])];
  for (const n of originalNames) payees = ensurePayee(payees, n, "");
  payees = payees.map((p) => originalNames.includes(p.name) ? { ...p, canonicalName: name } : p);
  return touch(budget, { payees: prunePayees(payees, budget.transactions) });
}

export function unmergeOriginal(budget, originalName) {
  let payees = ensurePayee(budget.payees || [], originalName, "");
  payees = payees.map((p) => p.name === originalName ? { ...p, canonicalName: p.name } : p);
  return touch(budget, { payees: prunePayees(payees, budget.transactions) });
}

export function unmergeAll(budget) {
  const payees = (budget.payees || []).map((p) => ({ ...p, canonicalName: p.name }));
  return touch(budget, { payees: prunePayees(payees, budget.transactions) });
}

export function setPayeeCategory(budget, canonical, categoryId, which) {
  const originals = originalsForCanonical(budget, canonical);
  let payees = [...(budget.payees || [])];
  for (const name of originals) {
    const existing = payees.find((p) => p.name === name);
    if (existing) {
      payees = payees.map((p) => p.name === name ? {
        ...p,
        defaultCategoryId: which === "default" ? categoryId : (p.defaultCategoryId || ""),
        suggestedCategoryId: which === "suggested" ? categoryId : (p.suggestedCategoryId || ""),
      } : p);
    } else {
      payees.push({
        id: uid(), name, canonicalName: canonical,
        defaultCategoryId: which === "default" ? categoryId : "",
        suggestedCategoryId: which === "suggested" ? categoryId : "",
      });
    }
  }
  return touch(budget, { payees });
}

export function rejectMerge(budget, names) {
  const list = [...names].filter(Boolean);
  const rejected = [...(budget.rejectedMerges || [])];
  const add = (key) => { if (key && !rejected.includes(key)) rejected.push(key); };
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) add([list[i], list[j]].sort().join("|||"));
  }
  return touch(budget, { rejectedMerges: rejected });
}

export const DEFAULT_GROUPS = [
  { id: "grp-bills", name: "Monthly Bills" },
  { id: "grp-everyday", name: "Everyday Expenses" },
  { id: "grp-savings", name: "Savings Goals" },
];

export const DEFAULT_CATS = [
  { id: "cat-rent", groupId: "grp-bills", name: "Rent / Mortgage", rollover: "rollover" },
  { id: "cat-electric", groupId: "grp-bills", name: "Electric", rollover: "rollover" },
  { id: "cat-internet", groupId: "grp-bills", name: "Internet", rollover: "rollover" },
  { id: "cat-groc", groupId: "grp-everyday", name: "Groceries", rollover: "rollover" },
  { id: "cat-dining", groupId: "grp-everyday", name: "Dining Out", rollover: "rollover" },
  { id: "cat-gas", groupId: "grp-everyday", name: "Gas", rollover: "rollover" },
  { id: "cat-emerg", groupId: "grp-savings", name: "Emergency Fund", rollover: "rollover" },
  { id: "cat-vac", groupId: "grp-savings", name: "Vacation", rollover: "rollover" },
];

export function clearPayeeCategories(budget) {
  return touch(budget, {
    payees: (budget.payees || []).map((p) => ({ ...p, defaultCategoryId: "", suggestedCategoryId: "" })),
  });
}

export function confirmCategories(budget, ids) {
  const set = new Set(ids);
  return touch(budget, {
    transactions: (budget.transactions || []).map((t) => set.has(t.id) ? { ...t, categoryConfirmed: true } : t),
  });
}

function moveInList(list, index, dir) {
  const j = index + dir;
  if (index < 0 || j < 0 || j >= list.length) return list;
  const next = list.slice();
  const [item] = next.splice(index, 1);
  next.splice(j, 0, item);
  return next;
}

function bySort(a, b) {
  const as = Number.isFinite(a.sort) ? a.sort : 0;
  const bs = Number.isFinite(b.sort) ? b.sort : 0;
  if (as !== bs) return as - bs;
  return String(a.id || "").localeCompare(String(b.id || ""));
}

function reindexSort(list) {
  return list.map((item, i) => ({ ...item, sort: i }));
}

function nextSort(list) {
  return (list || []).reduce((m, x) => Math.max(m, Number.isFinite(x.sort) ? x.sort : -1), -1) + 1;
}

function reindexIfNeeded(list) {
  let max = list.reduce((m, x) => Math.max(m, Number.isFinite(x.sort) ? x.sort : -1), -1);
  const filled = list.map((item) => {
    if (Number.isFinite(item.sort)) return item;
    max += 1;
    return { ...item, sort: max };
  });
  return filled.sort(bySort);
}


export function setTransactionsCleared(budget, ids, cleared) {
  const set = new Set(ids);
  const on = !!cleared;
  return touch(budget, {
    transactions: (budget.transactions || []).map((t) => {
      if (!set.has(t.id) || t.subtype === "starting_balance") return t;
      return { ...t, cleared: on };
    }),
  });
}


export function placeGroup(budget, id, beforeGroupId) {
  const groups = [...(budget.categoryGroups || [])].sort(bySort);
  const idx = groups.findIndex((g) => g.id === id);
  if (idx < 0 || beforeGroupId === id) return budget;
  const [g] = groups.splice(idx, 1);
  if (beforeGroupId) {
    const newIdx = groups.findIndex((gg) => gg.id === beforeGroupId);
    groups.splice(newIdx < 0 ? groups.length : newIdx, 0, g);
  } else {
    groups.push(g);
  }
  return touch(budget, { categoryGroups: reindexSort(groups) });
}

export function placeCategory(budget, id, targetGroupId, beforeCatId) {
  const cats = [...(budget.categories || [])].sort(bySort);
  const cat = cats.find((c) => c.id === id);
  if (!cat || beforeCatId === id) return budget;
  const others = cats.filter((c) => c.id !== id);
  const updated = { ...cat, groupId: targetGroupId };
  let newArr = [];
  if (beforeCatId) {
    others.forEach((c) => { if (c.id === beforeCatId) newArr.push(updated); newArr.push(c); });
    if (!newArr.includes(updated)) newArr.push(updated);
  } else {
    const groupCats = others.filter((c) => c.groupId === targetGroupId);
    const lastId = groupCats[groupCats.length - 1]?.id;
    if (lastId) others.forEach((c) => { newArr.push(c); if (c.id === lastId) newArr.push(updated); });
    else newArr = [...others, updated];
  }
  return touch(budget, { categories: reindexSort(newArr) });
}

export function addGroup(budget, name) {
  const titled = toTitleCase((name || "").trim());
  if (!titled) return budget;
  if ((budget.categoryGroups || []).some((g) => g.name.toLowerCase() === titled.toLowerCase())) return budget;
  return touch(budget, { categoryGroups: [...(budget.categoryGroups || []), { id: uid(), name: titled, sort: nextSort(budget.categoryGroups) }] });
}

export function renameGroup(budget, id, name) {
  const titled = toTitleCase((name || "").trim());
  if (!titled) return budget;
  if ((budget.categoryGroups || []).some((g) => g.id !== id && g.name.toLowerCase() === titled.toLowerCase())) return budget;
  return touch(budget, { categoryGroups: budget.categoryGroups.map((g) => g.id === id ? { ...g, name: titled } : g) });
}

export function deleteGroup(budget, id) {
  const group = (budget.categoryGroups || []).find((g) => g.id === id);
  if (!group || group.name === "Credit Card Payments" || group.name === "Uncategorized") return budget;
  let groups = budget.categoryGroups.filter((g) => g.id !== id);
  let uc = groups.find((g) => g.name === "Uncategorized");
  if (!uc) { uc = { id: uid(), name: "Uncategorized", sort: nextSort(groups) }; groups = [...groups, uc]; }
  return touch(budget, {
    categoryGroups: groups,
    categories: (budget.categories || []).map((c) => c.groupId === id ? { ...c, groupId: uc.id } : c),
  });
}

export function moveGroup(budget, id, dir) {
  const groups = [...(budget.categoryGroups || [])].sort(bySort);
  const i = groups.findIndex((g) => g.id === id);
  const next = moveInList(groups, i, dir);
  if (next === groups) return budget;
  return touch(budget, { categoryGroups: reindexSort(next) });
}

export function moveCategory(budget, id, dir) {
  const cat = (budget.categories || []).find((c) => c.id === id);
  if (!cat) return budget;
  const all = [...budget.categories].sort(bySort);
  const inGroup = all.filter((c) => c.groupId === cat.groupId);
  const i = inGroup.findIndex((c) => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= inGroup.length) return budget;
  const target = inGroup[j];
  const beforeId = dir > 0 ? (inGroup[j + 1]?.id || null) : target.id;
  return placeCategory(budget, id, cat.groupId, beforeId);
}

export function zeroAccountByUnassign(budget, accountId, month, pulls) {
  let mb = deepClone(budget.monthlyBudgets || {});
  const entries = [];
  for (const p of pulls) {
    if (!(p.amount > 0)) continue;
    mb[month] = { ...(mb[month] || {}) };
    mb[month][p.id] = round2((mb[month][p.id] || 0) - p.amount);
    entries.push({ from: p.id, to: "rta", amount: p.amount });
  }
  const bal = round2(accountBalances(budget)[accountId] || 0);
  const tx = {
    id: uid(), date: todayKey(), payee: "Balance Adjustment", originalPayee: "Balance Adjustment",
    note: "Closed into the budget", type: "adjustment", accountId, amount: round2(-bal), reconciled: true,
  };
  return touch(budget, {
    monthlyBudgets: mb,
    transactions: [...(budget.transactions || []), tx],
    moneyMoveLog: logMove(budget, { type: "close", month, entries }),
  });
}

/** Pull Ready to Assign and unspent assignments, then zero a bank account. */
export function closeAccountBalance(budget, { accountId, action, selections, absBalance }) {
  const todayMk = monthKey();
  const mb = deepClone(budget.monthlyBudgets || {});
  const entries = [];
  let selected = 0;
  let room = round2(Math.abs(absBalance) || 0);
  for (const sel of selections || []) {
    let amt = round2(sel.amount);
    if (!(amt > 0.004) || room < 0.005) continue;
    if (amt > room) amt = room;
    selected = round2(selected + amt);
    room = round2(room - amt);
    if (sel.key === "rta") continue;
    const cut = String(sel.key).indexOf(":");
    if (cut < 0) continue;
    const mk = sel.key.slice(0, cut);
    const catId = sel.key.slice(cut + 1);
    mb[mk] = { ...(mb[mk] || {}) };
    mb[mk][catId] = round2(Math.max(0, (mb[mk][catId] || 0) - amt));
    entries.push({ from: catId, to: "rta", amount: amt });
  }
  const covered = Math.abs(absBalance) - selected < 0.005;
  const amountToRemove = round2(covered ? Math.abs(absBalance) : selected);
  if (!(amountToRemove > 0.004)) return { budget, covered: false, remaining: round2(Math.abs(absBalance)) };
  const label = action === "delete" ? "Delete" : "Archive";
  const tx = {
    id: uid(), date: `${todayMk}-01`, payee: `${label} Adjustment`, originalPayee: `${label} Adjustment`,
    note: `Account ${label.toLowerCase()}d`, type: "adjustment", accountId, amount: round2(-amountToRemove), reconciled: true,
  };
  let next = touch(budget, {
    monthlyBudgets: mb,
    transactions: [...(budget.transactions || []), tx],
    moneyMoveLog: entries.length ? logMove(budget, { type: "move", month: todayMk, entries }) : budget.moneyMoveLog,
  });
  if (covered) next = finishAccountClose(next, accountId, action, false);
  return { budget: next, covered, remaining: round2(Math.max(0, Math.abs(absBalance) - selected)) };
}

export function finishAccountClose(budget, accountId, action, card) {
  if (action === "delete" && !card) {
    return touch(budget, { accounts: (budget.accounts || []).filter((a) => a.id !== accountId) });
  }
  return archiveAccount(budget, accountId, !!card);
}

export function freshBudgetShell(name, ownerId) {
  return {
    id: uid(), name: name || "My Budget", createdAt: stamp(), archived: false, ownerId: ownerId || null,
    accounts: [], creditCards: [], categoryGroups: [], categories: [],
    monthlyBudgets: {}, transactions: [], payees: [], incomeFromLedger: true, inflowAdjust: {},
    mergeExcludeWords: ["TST*"], pendingDuplicates: [], rejectedMerges: [],
    moneyMoveLog: [], categoryNotes: {}, csvMappings: {}, reminders: [],
  };
}

export function finishWizard({ name, accounts, creditCards, groups, categories, ownerId }) {
  const today = todayKey();
  const accs = accounts.map((a) => ({ id: a.id || uid(), name: toTitleCase(a.name.trim()), type: a.type || "checking", balance: 0, archived: false, _seed: round2(a.balance || 0) }));
  const cards = creditCards.map((c) => ({ id: c.id || uid(), name: toTitleCase(c.name.trim()), balance: 0, archived: false, _seed: round2(Math.abs(c.balance || 0)) }));
  const ccGrpId = uid();
  const ccGroup = { id: ccGrpId, name: "Credit Card Payments" };
  const ccCats = cards.map((cc) => ({ id: uid(), groupId: ccGrpId, name: `${cc.name} Payment`, creditCardId: cc.id, rollover: "rollover", archived: false }));
  const startTx = accs.map((a) => ({
    id: uid(), date: today, payee: "Starting Balance", originalPayee: "Starting Balance",
    note: "", subtype: "starting_balance", accountId: a.id, reconciled: true,
    ...(a._seed < 0 ? { type: "expense", categoryId: RTA, amount: -a._seed } : { type: "income", categoryId: null, amount: a._seed }),
  }));
  const ccTx = cards.map((cc) => ({
    id: uid(), date: today, payee: "Starting Balance", originalPayee: "Starting Balance",
    note: "", type: "expense", subtype: "starting_balance", accountId: cc.id, categoryId: null, amount: cc._seed, reconciled: true,
  }));
  const budget = {
    ...freshBudgetShell(name, ownerId),
    accounts: accs.map(({ _seed, ...a }) => a),
    creditCards: cards.map(({ _seed, ...c }) => c),
    categoryGroups: [...groups, ...(cards.length ? [ccGroup] : [])],
    categories: [...categories.map((c) => ({ ...c, rollover: c.rollover || "rollover", archived: false })), ...ccCats],
    monthlyBudgets: {},
    transactions: [...startTx, ...ccTx],
  };
  return budget;
}

export function copyCategories(from) {
  const idMap = {};
  const groups = (from.categoryGroups || []).filter((g) => g.name !== "Credit Card Payments").map((g) => {
    const id = uid(); idMap[g.id] = id; return { id, name: g.name };
  });
  const categories = (from.categories || []).filter((c) => !c.creditCardId && !c.archived).map((c) => ({
    id: uid(), groupId: idMap[c.groupId] || groups[0]?.id, name: c.name,
    rollover: c.rollover || "rollover", rolloverMax: c.rolloverMax, goal: c.goal ? { ...c.goal } : undefined, notes: c.notes,
  })).filter((c) => c.groupId);
  return { groups, categories };
}

/**
 * Older budgets stored income as a monthly total that two devices could overwrite. Income now comes
 * from the ledger. This runs once per budget: imported "Ready to Assign" outflows (expenses with no
 * category that the stored total accounts for) become lines categorized to Ready to Assign, and any
 * difference that's left is kept as a fixed per-month amount so Ready to Assign doesn't move.
 */
export function ledgerIncomeMigration(b, transactions) {
  const stored = b.inflows || {};
  const adjust = { ...(b.inflowAdjust || {}) };
  if (b.incomeFromLedger || !Object.keys(stored).length) return { transactions, inflowAdjust: adjust };
  const derived = inflowsOf({ accounts: b.accounts, creditCards: b.creditCards, transactions, inflowAdjust: {} });
  const months = new Set([...Object.keys(stored), ...Object.keys(derived)]);
  const convert = new Set();
  for (const mk of months) {
    const diff = round2((Number(stored[mk]) || 0) - (derived[mk] || 0));
    if (Math.abs(diff) < 0.005) continue;
    const cand = transactions.filter((t) => t.date?.startsWith(mk) && t.type === "expense" && !t.categoryId
      && !t.splits?.length && t.subtype !== "starting_balance" && Number(t.amount));
    let best = 0;
    if (cand.length && cand.length <= 16) {
      const cents = cand.map((t) => Math.round(Number(t.amount) * 100));
      const want = Math.round(-diff * 100);
      let bestCount = Infinity;
      for (let mask = 1; mask < (1 << cand.length); mask++) {
        let sum = 0; let count = 0;
        for (let i = 0; i < cand.length; i++) if (mask & (1 << i)) { sum += cents[i]; count++; }
        if (sum === want && count < bestCount) { best = mask; bestCount = count; }
      }
    }
    let left = diff;
    for (let i = 0; i < cand.length; i++) {
      if (!(best & (1 << i))) continue;
      convert.add(cand[i].id);
      left = round2(left + Number(cand[i].amount));
    }
    if (Math.abs(left) >= 0.005) adjust[mk] = round2((adjust[mk] || 0) + left);
  }
  const next = convert.size
    ? transactions.map((t) => (convert.has(t.id) ? { ...t, categoryId: RTA, categoryConfirmed: true } : t))
    : transactions;
  return { transactions: next, inflowAdjust: adjust };
}

export function normalizeBudget(b) {
  const txs = (b.transactions || []).map((tx) => {
    const t = { ...tx, originalPayee: tx.originalPayee !== undefined ? tx.originalPayee : tx.payee, cleared: !!tx.cleared };
    // Older versions saved an overdrawn opening balance as negative income, which showed as positive.
    if (t.type === "income" && Number(t.amount) < 0) return { ...t, type: "expense", categoryId: RTA, amount: -Number(t.amount) };
    return t;
  });
  const migrated = ledgerIncomeMigration(b, txs);
  const budget = {
    id: b.id || uid(),
    name: b.name || "Budget",
    createdAt: b.createdAt || stamp(),
    archived: !!b.archived,
    ownerId: b.ownerId || null,
    accounts: (b.accounts || []).map((a) => ({ balance: 0, archived: false, type: "checking", ...a })),
    creditCards: (b.creditCards || []).map((c) => ({ balance: 0, archived: false, ...c })),
    categoryGroups: reindexIfNeeded(b.categoryGroups || []),
    categories: reindexIfNeeded((b.categories || []).map((c) => ({ rollover: "rollover", archived: false, ...c }))),
    monthlyBudgets: b.monthlyBudgets || {},
    incomeFromLedger: true,
    inflowAdjust: migrated.inflowAdjust,
    transactions: migrated.transactions,
    payees: (b.payees || []).map((p) => ({
      id: p.id || uid(), name: p.name, defaultCategoryId: p.defaultCategoryId || "",
      suggestedCategoryId: p.suggestedCategoryId || "", canonicalName: p.canonicalName || p.name,
    })),
    mergeExcludeWords: b.mergeExcludeWords || ["TST*"],
    pendingDuplicates: b.pendingDuplicates || [],
    rejectedMerges: b.rejectedMerges || [],
    moneyMoveLog: b.moneyMoveLog || [],
    categoryNotes: b.categoryNotes || {},
    csvMappings: b.csvMappings || {},
    bankLinks: b.bankLinks || {},
    reminders: b.reminders || [],
  };
  return budget;
}

export function emptyApp() {
  return { sv: 1, setupComplete: false, activeBudgetId: null, activeUserId: null, users: [], budgets: [] };
}
