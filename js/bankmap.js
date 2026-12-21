/**
 * Bank sync mapping. Turns Plaid transactions from the bank Worker into budget transactions.
 * Pure functions: a budget in, a new budget out. No DOM, no network.
 *
 * Plaid amounts are positive when money leaves the account (a purchase, or a charge on a card)
 * and negative when money comes in (a deposit, a refund, or a payment to a card).
 */
import { toTitleCase, isCard, isBank, ccPayCat, makePayFrom, RTA, dateDiffDays, round2, todayKey } from "./util.js";
import { addTransaction, updateTransaction, deleteTransactions, isLocked, touch } from "./mutate.js";
import { displayName, payeeDefaultCategory, payeeSuggestedCategory } from "./payees.js";
import { mergeNote } from "./bankmerge.js";

export const BANK_CUTOVER_DEFAULT = "2026-11-27";
/**
 * App id for a bank transaction. Scoped to the budget, so the same bank account linked into a second budget
 * (or a deleted budget's bank re-linked to a new one) never collides with records that budget already has.
 * Lookups go by bankId (findBankTx), never by this id.
 */
export const bankTxId = (plaidId, budgetId) => (budgetId ? `plaid-${budgetId}-${plaidId}` : "plaid-" + plaidId);

/** Settings with defaults. Pending is on unless skipPending; old includePending is ignored (its false default was saved everywhere). */
export function bankSettings(budget) {
  const b = budget?.bankLinks || {};
  return {
    accounts: b.accounts || {},
    cutover: /^\d{4}-\d{2}-\d{2}$/.test(b.cutover || "") ? b.cutover : BANK_CUTOVER_DEFAULT,
    includePending: !b.skipPending,
  };
}

export function setBankSettings(budget, patch) {
  const { includePending, ...cur } = { ...bankSettings(budget), ...patch };
  return touch(budget, { bankLinks: { ...cur, ...(includePending ? {} : { skipPending: true }) } });
}

/** Point a bank account at an app account or card id, or "skip", or "" to decide later. */
export function setBankLink(budget, plaidAccountId, target, info = {}) {
  const cur = bankSettings(budget);
  const prev = cur.accounts[plaidAccountId] || {};
  return setBankSettings(budget, { accounts: { ...cur.accounts, [plaidAccountId]: { ...prev, ...info, target: target || "" } } });
}

/** Record accounts a batch or the server reported, without touching choices already made. */
export function rememberBankAccounts(budget, itemId, institution, accounts) {
  const cur = bankSettings(budget);
  let changed = false;
  const next = { ...cur.accounts };
  for (const a of accounts || []) {
    const id = a.account_id || a.id;
    if (!id) continue;
    const prev = next[id];
    const info = { itemId, institution: institution || prev?.institution || "", name: a.name || prev?.name || "", mask: a.mask || prev?.mask || "", type: a.type || prev?.type || "", subtype: a.subtype || prev?.subtype || "" };
    if (!prev) { next[id] = { ...info, target: "" }; changed = true; continue; }
    if (Object.keys(info).some((k) => (prev[k] || "") !== (info[k] || ""))) { next[id] = { ...prev, ...info }; changed = true; }
  }
  return changed ? setBankSettings(budget, { accounts: next }) : budget;
}

/** A target is usable when it names an open account or card in this budget. */
export function linkTarget(budget, plaidAccountId) {
  const link = bankSettings(budget).accounts[plaidAccountId];
  if (!link || !link.target) return { state: "unmapped" };
  if (link.target === "skip") return { state: "skip" };
  const acct = [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === link.target && !a.archived);
  if (!acct) return { state: "unmapped" };
  return { state: "ok", id: acct.id, card: isCard(budget, acct.id) };
}

export const findBankTx = (budget, plaidId) => (budget.transactions || []).find((t) => t.bankId === plaidId);

/** Plaid names often arrive in capitals. Make them read like the rest of the payee list. */
export function payeeFromPlaid(t) {
  let s = String(t.merchant_name || t.name || "").replace(/\s+/g, " ").trim();
  if (!s) return "Bank Transaction";
  if (s === s.toUpperCase() && /[A-Z]/.test(s)) s = s.toLowerCase();
  return toTitleCase(s).slice(0, 80);
}

const PAYMENT_WORDS = /\b(autopay|auto pay|payment|pymt|pmt|epay|e-pay|crd|credit card|card services|thank you)\b/i;

export function looksLikeCardPayment(t) {
  if (t.pfc?.detailed === "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT") return true;
  return PAYMENT_WORDS.test(String(t.name || "")) && (!t.pfc || ["LOAN_PAYMENTS", "TRANSFER_OUT", "TRANSFER_IN"].includes(t.pfc.primary));
}

const isTransferPfc = (t) => t.pfc?.primary === "TRANSFER_OUT" || t.pfc?.primary === "TRANSFER_IN";
const NOT_SPENDING = new Set(["INCOME", "TRANSFER_IN", "TRANSFER_OUT", "LOAN_PAYMENTS"]);

/** Rough Plaid category to budget category name hints. Only ever a suggestion to confirm. */
const PFC_HINTS = [
  [/^FOOD_AND_DRINK_GROCERIES/, /grocer/i],
  [/^FOOD_AND_DRINK_(COFFEE|FAST_FOOD|RESTAURANT|OTHER)/, /dining|restaurant|eating out|food out|take ?out|fast food|coffee/i],
  [/^TRANSPORTATION_GAS/, /\bgas\b|fuel/i],
  [/^RENT_AND_UTILITIES_GAS_AND_ELECTRICITY/, /electric|power|utilit/i],
  [/^RENT_AND_UTILITIES_WATER/, /water|utilit/i],
  [/^RENT_AND_UTILITIES_INTERNET_AND_CABLE/, /internet|cable|wifi/i],
  [/^RENT_AND_UTILITIES_TELEPHONE/, /phone|cell|mobile/i],
  [/^RENT_AND_UTILITIES_RENT/, /\brent\b/i],
  [/^LOAN_PAYMENTS_MORTGAGE_PAYMENT/, /mortgage/i],
  [/^LOAN_PAYMENTS_CAR_PAYMENT/, /car payment|auto loan|car loan|vehicle/i],
  [/^GENERAL_SERVICES_INSURANCE/, /insurance/i],
  [/^MEDICAL/, /medical|health|doctor|pharmac/i],
  [/^PERSONAL_CARE/, /personal care|hair|beauty/i],
  [/^ENTERTAINMENT/, /entertain|fun|streaming|subscriptions?/i],
  [/^TRAVEL/, /travel|vacation/i],
  [/^GENERAL_MERCHANDISE/, /shopping|household|stuff/i],
  [/^HOME_IMPROVEMENT/, /home (maint|improv|repair)|household/i],
];

export function pfcCategory(budget, pfc) {
  const code = pfc?.detailed || pfc?.primary || "";
  if (!code) return "";
  const cats = (budget.categories || []).filter((c) => !c.archived && !c.creditCardId);
  for (const [codeRe, nameRe] of PFC_HINTS) {
    if (!codeRe.test(code)) continue;
    const hit = cats.find((c) => nameRe.test(c.name));
    if (hit) return hit.id;
  }
  return "";
}

/** A remembered payee category wins. Anything guessed is left unconfirmed so it shows for review. */
export function suggestCategory(budget, named, t) {
  const shown = displayName(budget, named);
  const def = payeeDefaultCategory(budget, shown) || payeeDefaultCategory(budget, named);
  if (def) return { categoryId: def, confirmed: true };
  const sug = payeeSuggestedCategory(budget, shown) || payeeSuggestedCategory(budget, named);
  if (sug) return { categoryId: sug, confirmed: false };
  const byPfc = pfcCategory(budget, t.pfc);
  return { categoryId: byPfc, confirmed: false };
}

/** +1 when an app transaction moved money the way a positive Plaid amount does. */
function plaidSign(budget, tx) {
  const card = isCard(budget, tx.accountId);
  const s = Math.sign(Number(tx.amount) || 0);
  switch (tx.type) {
    case "expense": return s;
    case "income": return -1;
    case "payment": return card ? -1 : 1;
    case "transfer": return card ? s : -s;
    default: return 0;
  }
}

/** A hand-entered transaction that is clearly this bank one: same account, amount, direction, within 3 days. */
function findManualMatch(budget, accountId, t, claimed) {
  const amt = Math.abs(t.amount);
  const dir = Math.sign(t.amount);
  let best = null;
  for (const tx of budget.transactions || []) {
    if (tx.bankId || claimed.has(tx.id) || tx.accountId !== accountId) continue;
    if (tx.subtype === "starting_balance" || tx.type === "adjustment") continue;
    if (Math.abs(Math.abs(Number(tx.amount)) - amt) > 0.005) continue;
    if (plaidSign(budget, tx) !== dir) continue;
    const gap = dateDiffDays(tx.date, t.date);
    if (gap > (tx.placeholder ? 5 : 3)) continue;
    if (!best || gap < best.gap) best = { tx, gap };
  }
  return best?.tx || null;
}

const nameKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const namesClose = (a, c) => a.length >= 3 && c.length >= 3 && (a.includes(c) || c.includes(a) || a.slice(0, 5) === c.slice(0, 5));

/** An unlinked pending charge this posted one completes; 30% (min $3) leeway covers a tip or a grocery substitution. */
export function findPendingMatch(budget, accountId, t) {
  const amt = Math.abs(t.amount);
  const dir = Math.sign(t.amount);
  const keys = [nameKey(payeeFromPlaid(t)), nameKey(t.name)];
  let best = null;
  for (const tx of budget.transactions || []) {
    if (!tx.bankPending || !tx.bankId || tx.accountId !== accountId || tx.type === "transfer") continue;
    if (plaidSign(budget, tx) !== dir || dateDiffDays(tx.date, t.date) > 7) continue;
    const was = Math.abs(Number(tx.amount) || 0);
    const diff = Math.abs(was - amt);
    if (diff > Math.max(3, was * 0.3)) continue;
    const k = nameKey(tx.bankName || tx.payee);
    if (!keys.some((c) => namesClose(k, c))) continue;
    if (!best || diff < best.diff) best = { tx, diff };
  }
  return best?.tx || null;
}

/** A typed-in charge the bank's version completes at a new amount (tip, substitution); same leeway as a pending match. */
function findTypedMatch(budget, accountId, t, claimed) {
  const amt = Math.abs(t.amount);
  const keys = [nameKey(payeeFromPlaid(t)), nameKey(t.name)];
  let best = null;
  for (const tx of budget.transactions || []) {
    if (tx.bankId || claimed.has(tx.id) || tx.accountId !== accountId || tx.subtype === "starting_balance") continue;
    if ((tx.type !== "expense" && tx.type !== "income") || isLocked(budget, tx)) continue;
    if (plaidSign(budget, tx) !== Math.sign(t.amount) || dateDiffDays(tx.date, t.date) > 7) continue;
    const was = Math.abs(Number(tx.amount) || 0);
    const diff = Math.abs(was - amt);
    if (diff > Math.max(3, was * 0.3)) continue;
    if (!keys.some((c) => namesClose(nameKey(tx.payee), c))) continue;
    if (!best || diff < best.diff) best = { tx, diff };
  }
  return best?.tx || null;
}

/** True when the card side of this bank-side payment is already known: in this pull, or typed in and not linked yet. */
function hasCardSide(budget, t, batchCardSide) {
  const amt = Math.abs(t.amount);
  const near = (d) => dateDiffDays(d, t.date) <= 5;
  if (batchCardSide.some((x) => Math.abs(Math.abs(x.t.amount) - amt) < 0.005 && near(x.t.date))) return true;
  return (budget.transactions || []).some((x) => x.type === "payment" && !x.categoryId && isCard(budget, x.accountId)
    && x.paymentLinkStatus !== "linked" && Math.abs(Math.abs(x.amount) - amt) < 0.005 && near(x.date));
}

/** Find which card a bank-side payment went to. */
function resolveCard(budget, t, batchCardSide) {
  const amt = Math.abs(t.amount);
  const near = (d) => dateDiffDays(d, t.date) <= 5;
  const open = (budget.creditCards || []).filter((c) => !c.archived);
  const fromBatch = batchCardSide.filter((x) => Math.abs(Math.abs(x.t.amount) - amt) < 0.005 && near(x.t.date));
  if (fromBatch.length === 1) return fromBatch[0].cardId;
  const ccSide = (budget.transactions || []).filter((x) => x.type === "payment" && !x.categoryId && isCard(budget, x.accountId)
    && x.paymentLinkStatus !== "linked" && Math.abs(Math.abs(x.amount) - amt) < 0.005 && near(x.date));
  if (ccSide.length === 1) return ccSide[0].accountId;
  const name = String(t.name || "").toLowerCase();
  const links = bankSettings(budget).accounts;
  const byName = open.filter((c) => {
    const words = String(c.name || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !["card", "visa", "credit", "the", "rewards", "mastercard"].includes(w));
    if (words.some((w) => name.includes(w))) return true;
    const inst = Object.values(links).find((l) => l.target === c.id)?.institution;
    return !!inst && name.includes(String(inst).toLowerCase().split(/\s+/)[0]);
  });
  if (byName.length === 1) return byName[0].id;
  if (open.length === 1) return open[0].id;
  return null;
}

/** For a payment seen on the card, guess which bank account paid it. */
function resolvePayFrom(budget, cardId, t, batchBankSide = []) {
  const amt = Math.abs(t.amount);
  const cat = ccPayCat(budget, cardId);
  const inBatch = batchBankSide.filter((x) => Math.abs(x.t.amount - amt) < 0.005 && dateDiffDays(x.t.date, t.date) <= 5);
  if (inBatch.length === 1) return inBatch[0].bankId;
  const hit = (budget.transactions || []).find((x) => x.type === "payment" && x.categoryId && x.categoryId === cat?.id
    && isBank(budget, x.accountId) && Math.abs(Math.abs(x.amount) - amt) < 0.005 && dateDiffDays(x.date, t.date) <= 5);
  return hit?.accountId || "";
}

function annotate(budget, ids, fields) {
  const set = new Set(ids);
  return { ...budget, transactions: (budget.transactions || []).map((tx) => set.has(tx.id) ? { ...tx, ...fields(tx) } : tx) };
}

const bankFields = (t) => () => ({
  bankId: t.transaction_id,
  bankAccountId: t.account_id,
  bankPending: !!t.pending,
  bankName: payeeFromPlaid(t),
  bankPfc: t.pfc?.primary || null,
  ...(t.pending ? {} : { cleared: true }),
});
const mergeFields = (b, tx, t) => {
  const note = mergeNote(b, tx, { name: payeeFromPlaid(t), amount: t.amount, date: t.date, pending: t.pending, plaidAccountId: t.account_id });
  return () => ({ ...bankFields(t)(), ...note, placeholder: undefined, placeholderAt: undefined });
};

/** Build the addTransaction form for one Plaid transaction. */
export function formFor(budget, target, t, batchCardSide = [], batchBankSide = [], pairWith = "") {
  const named = payeeFromPlaid(t);
  const amount = round2(Math.abs(t.amount));
  const base = { id: bankTxId(t.transaction_id, budget.id), date: t.date, payee: named, amount, accountId: target.id, cleared: !t.pending };
  if (target.card) {
    if (t.amount > 0) {
      const s = suggestCategory(budget, named, t);
      return { ...base, type: "expense", categoryId: s.categoryId, categoryConfirmed: s.confirmed };
    }
    if (looksLikeCardPayment(t) || t.pfc?.primary === "TRANSFER_IN") {
      return { ...base, categoryId: makePayFrom(pairWith || resolvePayFrom(budget, target.id, t, batchBankSide)) };
    }
    const s = suggestCategory(budget, named, t);
    return { ...base, type: "expense", isRefund: true, categoryId: s.categoryId, categoryConfirmed: false };
  }
  if (t.amount > 0) {
    if (looksLikeCardPayment(t)) {
      const cardId = pairWith || resolveCard(budget, t, batchCardSide);
      const cat = cardId ? ccPayCat(budget, cardId) : null;
      if (cat) return { ...base, categoryId: cat.id };
    }
    const s = suggestCategory(budget, named, t);
    return { ...base, type: "expense", categoryId: s.categoryId, categoryConfirmed: s.confirmed };
  }
  if (t.pfc && !NOT_SPENDING.has(t.pfc.primary)) {
    const s = suggestCategory(budget, named, t);
    return { ...base, type: "expense", isRefund: true, categoryId: s.categoryId, categoryConfirmed: false };
  }
  return { ...base, type: "income", categoryId: RTA };
}

/** Amount for an existing app transaction after the bank changed it. */
function amountFor(tx, t) {
  if (tx.type === "expense") return round2(t.amount);
  return round2(Math.abs(t.amount));
}

/** A card-payment half whose other account is unknown and whose equal and opposite half hasn't shown up: wait for it (Mickey, Dec 20). */
const HOLD_DAYS = 7;
function mustHold(budget, r, sides, today, force) {
  const { t, target } = r;
  if (t.pending || force?.[t.transaction_id] || dateDiffDays(t.date, today) > HOLD_DAYS) return false;
  if (target.card) {
    if (!(t.amount < 0 && (looksLikeCardPayment(t) || t.pfc?.primary === "TRANSFER_IN"))) return false;
    return !resolvePayFrom(budget, target.id, t, sides.bankSide);
  }
  if (!(t.amount > 0 && looksLikeCardPayment(t))) return false;
  return !hasCardSide(budget, t, sides.cardSide);
}

const emptyStats = () => ({ holdPay: 0, holdList: [], added: 0, held: 0, matched: 0, updated: 0, removed: 0, locked: 0, old: 0, pending: 0, skipped: 0, heldAccounts: [], transfers: 0, replaced: 0, changes: [] });

/**
 * Apply one decrypted batch from the bank Worker.
 * Returns { budget, stats, held } where held is a batch of transactions whose bank account isn't mapped yet.
 */
export function applyBankBatch(budget, batch, opts = {}) {
  const settings = bankSettings(budget);
  const cutover = opts.cutover || settings.cutover;
  const includePending = opts.includePending ?? settings.includePending;
  const stats = emptyStats();
  const held = { v: 1, itemId: batch.itemId, institution: batch.institution, accounts: batch.accounts || [], added: [], modified: [], removed: [] };
  let b = rememberBankAccounts(budget, batch.itemId, batch.institution, batch.accounts);
  const claimed = new Set();

  // The date a purchase happened (authorized), not the later date the bank posted it.
  const occurred = (t) => (t.authorized_date && t.authorized_date < t.date ? { ...t, date: t.authorized_date } : t);
  const added = (batch.added || []).map(occurred);
  const modified = [];
  for (const t of (batch.modified || []).map(occurred)) {
    if (findBankTx(b, t.transaction_id)) modified.push(t);
    else added.push(t);
  }
  added.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));

  // Decide what each added transaction is allowed to become before creating anything.
  const ready = [];
  for (const t of added) {
    const target = linkTarget(b, t.account_id);
    if (target.state === "unmapped") { held.added.push(t); stats.held++; stats.heldAccounts.push(t.account_id); continue; }
    if (target.state === "skip") { stats.skipped++; continue; }
    if (t.pending && !includePending) { stats.pending++; continue; }
    if (t.date < cutover) { stats.old++; continue; }
    if (findBankTx(b, t.transaction_id)) { stats.skipped++; continue; }
    ready.push({ t, target });
  }

  // Halves of card payments in the other batches of this pull count as known counterparts.
  const sidesOf = (list) => {
    const mk = (x) => ({ t: x.t, target: x.target });
    const all = [...list.map(mk), ...(opts.peers || []).filter((p) => !batch.added?.some((a) => a.transaction_id === p.transaction_id)).map((p) => ({ t: p, target: linkTarget(b, p.account_id) })).filter((x) => x.target.id)];
    return {
      cardSide: all.filter((x) => x.target.card && x.t.amount < 0).map((x) => ({ t: x.t, cardId: x.target.id })),
      bankSide: all.filter((x) => !x.target.card && x.t.amount > 0).map((x) => ({ t: x.t, bankId: x.target.id })),
    };
  };
  const today = opts.today || todayKey();
  const sides = sidesOf(ready);
  const readyKept = [];
  for (const r of ready) {
    if (mustHold(b, r, sides, today, opts.pairWith)) {
      held.added.push(r.t); stats.holdPay++;
      stats.holdList.push({ raw: r.t, id: r.t.transaction_id, itemId: batch.itemId, card: !!r.target.card, accountId: r.target.id, amount: Math.abs(r.t.amount), date: r.t.date, name: payeeFromPlaid(r.t) });
      continue;
    }
    readyKept.push(r);
  }
  ready.length = 0; ready.push(...readyKept);

  // Only a pending bank record is replaced, only by a posted one, in place so category, memo and split stay (Mickey, Dec 14).
  const rest = [];
  for (const r of ready) {
    if (r.t.pending) { rest.push(r); continue; }
    const linked = r.t.pending_transaction_id ? findBankTx(b, r.t.pending_transaction_id) : null;
    const prev = linked?.bankPending ? linked : (!linked ? findPendingMatch(b, r.target.id, r.t) : null);
    if (!prev || prev.type === "transfer") { rest.push(r); continue; }
    if (isLocked(b, prev)) {
      b = annotate(b, [prev.id], mergeFields(b, prev, r.t));
      stats.locked++;
      continue;
    }
    const amount = amountFor(prev, r.t);
    const was = Math.abs(Number(prev.amount) || 0);
    if (round2(Math.abs(amount)) !== round2(was)) stats.changes.push({ payee: prev.payee, from: was, to: Math.abs(amount) });
    const fields = mergeFields(b, prev, r.t);
    b = updateTransaction(b, prev.id, { date: r.t.date, amount });
    b = annotate(b, [prev.id], fields);
    stats.updated++;
    stats.replaced++;
  }

  // Transfers between two mapped bank accounts in this batch become one app transfer.
  const used = new Set();
  const outs = rest.filter((r) => !r.target.card && isTransferPfc(r.t) && r.t.amount > 0);
  for (const o of outs) {
    const i = rest.find((r) => !used.has(r) && r !== o && !r.target.card && isTransferPfc(r.t) && r.t.amount < 0
      && r.target.id !== o.target.id && Math.abs(Math.abs(r.t.amount) - o.t.amount) < 0.005 && dateDiffDays(r.t.date, o.t.date) <= 3);
    if (!i || used.has(o)) continue;
    const res = addTransaction(b, {
      type: "transfer", id: bankTxId(o.t.transaction_id, b.id), partnerId: bankTxId(i.t.transaction_id, b.id),
      accountId: o.target.id, transferAccountId: i.target.id, amount: Math.abs(o.t.amount), date: o.t.date, payee: "Transfer",
      cleared: true,
    });
    if (res.error) continue;
    b = annotate(res.budget, [bankTxId(o.t.transaction_id, b.id)], bankFields(o.t));
    b = annotate(b, [bankTxId(i.t.transaction_id, b.id)], bankFields(i.t));
    used.add(o); used.add(i);
    stats.added += 2; stats.transfers++;
  }

  for (const r of rest) {
    if (used.has(r)) continue;
    const { t, target } = r;
    const manual = findManualMatch(b, target.id, t, claimed);
    if (manual) {
      claimed.add(manual.id);
      b = annotate(b, [manual.id], mergeFields(b, manual, t));
      stats.matched++;
      continue;
    }
    const typed = findTypedMatch(b, target.id, t, claimed);
    if (typed) {
      claimed.add(typed.id);
      const amount = amountFor(typed, t);
      const was = Math.abs(Number(typed.amount) || 0);
      stats.changes.push({ payee: typed.payee, from: was, to: Math.abs(amount) });
      const fields = mergeFields(b, typed, t);
      b = updateTransaction(b, typed.id, { date: t.date, amount });
      b = annotate(b, [typed.id], fields);
      stats.matched++;
      continue;
    }
    if (!target.card && isTransferPfc(t)) {
      const partner = transferPartner(b, target.id, t);
      if (partner) {
        const out = t.amount > 0 ? { id: bankTxId(t.transaction_id, b.id), acct: target.id, t } : { id: partner.id, acct: partner.accountId, t: null };
        const inn = t.amount > 0 ? { id: partner.id, acct: partner.accountId, t: null } : { id: bankTxId(t.transaction_id, b.id), acct: target.id, t };
        const partnerFields = { bankId: partner.bankId, bankAccountId: partner.bankAccountId, bankPending: partner.bankPending, bankName: partner.bankName, bankPfc: partner.bankPfc };
        const cleared = deleteTransactions(b, [partner.id], { withPaymentPartner: false });
        const res = addTransaction(cleared, {
          type: "transfer", id: out.id, partnerId: inn.id, accountId: out.acct, transferAccountId: inn.acct,
          amount: Math.abs(t.amount), date: t.amount > 0 ? t.date : partner.date, payee: "Transfer",
          cleared: true,
        });
        if (!res.error) {
          b = annotate(res.budget, [bankTxId(t.transaction_id, b.id)], bankFields(t));
          b = annotate(b, [partner.id], () => partnerFields);
          stats.added++; stats.transfers++;
          continue;
        }
      }
    }
    const res = addTransaction(b, formFor(b, target, t, sides.cardSide, sides.bankSide, opts.pairWith?.[t.transaction_id] || ""));
    if (res.error) { stats.skipped++; continue; }
    b = annotate(res.budget, [bankTxId(t.transaction_id, b.id)], bankFields(t));
    stats.added++;
  }

  for (const t of modified) {
    const tx = findBankTx(b, t.transaction_id);
    if (!tx) continue;
    if (isLocked(b, tx)) { stats.locked++; continue; }
    if (tx.type === "transfer") { stats.skipped++; continue; }
    if (t.pending && !includePending && !tx.bankPending) { stats.skipped++; continue; }
    const patch = { date: t.date, amount: amountFor(tx, t) };
    const fresh = payeeFromPlaid(t);
    if (tx.originalPayee === tx.bankName && tx.payee === tx.bankName && fresh !== tx.bankName) patch.payee = fresh;
    const fields = mergeFields(b, tx, t);
    b = updateTransaction(b, tx.id, patch);
    b = annotate(b, [tx.id], fields);
    stats.updated++;
  }

  const toRemove = [];
  for (const r of batch.removed || []) {
    const tx = findBankTx(b, r.transaction_id);
    if (!tx) {
      if (r.account_id && linkTarget(b, r.account_id).state === "unmapped") { held.removed.push(r); stats.held++; stats.heldAccounts.push(r.account_id); }
      continue;
    }
    if (isLocked(b, tx)) { stats.locked++; continue; }
    if (tx.type === "transfer") {
      b = annotate(b, [tx.id], () => ({ bankId: null }));
      stats.skipped++;
      continue;
    }
    toRemove.push(tx.id);
  }
  if (toRemove.length) {
    const before = (b.transactions || []).length;
    b = deleteTransactions(b, toRemove, { withPaymentPartner: false });
    stats.removed += before - (b.transactions || []).length;
  }

  if (b !== budget) b = touch(b, {});
  return { budget: b, stats, held: held.added.length || held.removed.length ? held : null };
}

/** An earlier bank transfer on another of the user's bank accounts that this one completes. */
function transferPartner(budget, accountId, t) {
  const amt = Math.abs(t.amount);
  const wantType = t.amount > 0 ? "income" : "expense";
  return (budget.transactions || []).find((x) => x.bankId && x.accountId !== accountId && isBank(budget, x.accountId)
    && (x.bankPfc === "TRANSFER_OUT" || x.bankPfc === "TRANSFER_IN") && x.type === wantType
    && Math.abs(Math.abs(x.amount) - amt) < 0.005 && dateDiffDays(x.date, t.date) <= 3 && !isLocked(budget, x)) || null;
}

/** Add up stats from several batches. */
export function sumStats(list) {
  const out = emptyStats();
  for (const s of list) for (const k of Object.keys(out)) {
    if (Array.isArray(out[k])) out[k] = out[k].concat(s?.[k] || []);
    else out[k] += s?.[k] || 0;
  }
  return out;
}

/** How many transactions are waiting on each unmapped bank account: { plaidAccountId: count }. */
export function heldByAccount(s) {
  const out = {};
  for (const id of s?.heldAccounts || []) if (id) out[id] = (out[id] || 0) + 1;
  return out;
}

export function statsLine(s) {
  const parts = [];
  if (s.added) parts.push(`${s.added} new`);
  const ch = s.changes || [];
  const money = (n) => "$" + n.toFixed(2);
  if (s.replaced) parts.push(`${s.replaced} pending replaced by posted`);
  const other = s.updated - (s.replaced || 0);
  if (other > 0) parts.push(`${other} updated`);
  if (s.removed) parts.push(`${s.removed} removed`);
  if (s.matched) parts.push(`${s.matched} matched to ones you entered`);
  if (s.locked) parts.push(`${s.locked} left alone because they’re reconciled`);
  if (s.held) {
    const n = new Set(s.heldAccounts || []).size;
    parts.push(`${s.held} waiting until you choose where ${n > 1 ? `${n} bank accounts go` : "their bank account goes"} in Bank sync`);
  }
  if (s.holdPay) parts.push(`${s.holdPay} card payment${s.holdPay > 1 ? "s" : ""} waiting for the other half`);
  if (ch.length === 1) parts.push(`${ch[0].payee} changed from ${money(ch[0].from)} to ${money(ch[0].to)}`);
  else if (ch.length > 1) parts.push(`${ch.length} with a new amount`);
  return parts.length ? parts.join(", ") : "Nothing new";
}
