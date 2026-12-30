// Why a card holds more than it owes, and the fix when an entry is wrong. Pure.
import { fmt, monthKey, round2, RTA } from "./util.js";
import { accountBalances, available, cardAside, countedCategory, dataMonths, txBalanceEffect } from "./calc.js";
import { duplicatePairs } from "./payees.js";
import { looksLikeCardPayment } from "./bankmap.js";
import { touch } from "./mutate/assign.js";

const DAY = 86400000;
const days = (a, b) => Math.abs(new Date(a.date) - new Date(b.date)) / DAY;
const sum = (list) => round2(list.reduce((t, c) => t + c.amount, 0));
const amountOf = (tx) => round2(Math.abs(Number(tx.amount) || 0));
const isPay = (tx) => looksLikeCardPayment({ name: [tx.bankName, tx.originalPayee, tx.payee].filter(Boolean).join(" ") });

function when(date, month = "long") {
  const year = date.slice(0, 4) === monthKey().slice(0, 4) ? undefined : "numeric";
  return new Date(`${date.length > 7 ? date : `${date}-15`}T12:00:00`).toLocaleDateString("en-US", { month, day: date.length > 7 ? "numeric" : undefined, year });
}

/** What a line took off the card's balance without taking it from the money set aside. */
function creditOf(tx) {
  if (tx.type === "payment" || tx.subtype === "starting_balance") return 0;
  if (tx.splits?.length) return round2(tx.splits.reduce((t, s) => t + (s.categoryId === RTA ? Math.max(0, -s.amount) : 0), 0));
  if (tx.type === "expense" && countedCategory(tx) !== RTA) return 0;
  return Math.max(0, -txBalanceEffect(tx, true));
}

/** The extra still on the card, by the month it came in: what was moved out since no longer counts. */
function causesOf(budget, cardId, pay, extra) {
  const now = monthKey();
  const months = [...new Set([...dataMonths(budget).filter((m) => m <= now), now])].sort().reverse();
  const held = (m) => available(budget, pay.id, m) - Math.max(0, accountBalances(budget, m)[cardId] || 0);
  const mine = (budget.transactions || []).filter((t) => t.accountId === cardId && t.date && creditOf(t) > 0.005)
    .sort((a, b) => b.date.localeCompare(a.date));
  const out = [];
  let left = extra;
  for (let i = 0; i < months.length && left > 0.005; i++) {
    const before = months[i + 1] ? Math.max(0, Math.min(left, held(months[i + 1]))) : 0;
    let rise = round2(left - before);
    for (const tx of mine) {
      if (rise <= 0.005) break;
      if (tx.date.slice(0, 7) !== months[i]) continue;
      const amount = Math.min(rise, creditOf(tx));
      out.push({ kind: tx.type === "transfer" ? "transfer" : tx.type === "adjustment" ? "correction" : "cash", amount: round2(amount), date: tx.date, tx });
      rise = round2(rise - amount);
    }
    if (rise > 0.005) out.push({ kind: "assigned", amount: rise, date: months[i] });
    left = before;
  }
  return out;
}

/** The bank's side of a card payment that was entered as spending, when this credit is its card side. */
function bankSide(budget, tx) {
  const banks = new Set((budget.accounts || []).map((a) => a.id));
  return (budget.transactions || []).filter((t) => banks.has(t.accountId) && t.type === "expense" && !t.splits?.length && Number(t.amount) > 0
    && amountOf(t) === amountOf(tx) && days(t, tx) <= 5 && (isPay(t) || isPay(tx))).sort((a, b) => days(a, tx) - days(b, tx))[0];
}

const cache = new WeakMap();
/** Every card with extra whose cause is settled. One with a line that still needs a category stays quiet: picking it changes the extra. */
export function extraReasons(budget) {
  const hit = cache.get(budget);
  if (hit && hit.month === monthKey()) return hit.out;
  const pairs = duplicatePairs(budget);
  const out = (budget.creditCards || []).flatMap((card) => {
    const aside = !card.archived && cardAside(budget, card.id);
    if (!aside?.extra) return [];
    const open = (budget.transactions || []).some((t) => t.accountId === card.id && t.type === "expense" && t.subtype !== "starting_balance" && !t.splits?.length && !countedCategory(t));
    if (open) return [];
    const causes = causesOf(budget, card.id, aside.pay, aside.extra);
    const cash = causes.filter((c) => c.kind === "cash" && !c.tx.splits?.length);
    const paid = cash.map((c) => ({ card: c.tx, bank: bankSide(budget, c.tx) })).find((p) => p.bank);
    const ids = new Set(causes.map((c) => c.tx?.id).filter(Boolean));
    const pair = pairs.find((p) => ids.has(p.newTxId) || ids.has(p.existingTxId));
    return [{ card, extra: aside.extra, causes, paid, pair }];
  });
  cache.set(budget, { month: monthKey(), out });
  return out;
}

const KIND = { cash: "Cash back", correction: "Balance correction", transfer: "Balance transfer", assigned: "Assigned to the card" };

function sentence(budget, { kind, amount, date, tx }) {
  if (kind === "assigned") return `${fmt(amount)} more was assigned to this card in ${when(date)} than it needed.`;
  const all = fmt(creditOf(tx));
  if (kind === "cash") return `${all} of cash back came in on ${when(date)}. You owe less now, and the money for it is still set aside.`;
  if (kind === "correction") return `A balance correction on ${when(date)} lowered what you owe by ${all}, and the money for it is still set aside.`;
  const other = [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === tx.transferAccountId)?.name || "another account";
  return `A ${all} transfer with ${other} on ${when(date)} lowered what you owe, and the money for it is still set aside.`;
}

/** The alert for one card: `rows` when more than one thing made the extra. */
export function extraAlert(budget, r) {
  const base = { id: `extra:${r.card.id}`, kind: "extra", cardId: r.card.id, tag: "Credit Cards", title: `${r.card.name} has ${fmt(r.extra)} extra`, action: "Move it" };
  if (r.paid) {
    const from = budget.accounts.find((a) => a.id === r.paid.bank.accountId).name, amount = fmt(amountOf(r.paid.card));
    return { ...base, id: `extrafix:${r.paid.card.id}`, kind: "extrafix", pays: [r.paid.card.id, r.paid.bank.id], title: `A ${amount} payment is marked as cash back`,
      body: `${amount} left ${from} on ${when(r.paid.bank.date)}, and the same amount is on ${r.card.name} as cash back.`, action: "Make it a payment" };
  }
  if (r.pair) {
    const [a, b] = [r.pair.newTxId, r.pair.existingTxId].map((id) => budget.transactions.find((t) => t.id === id)).sort((x, y) => x.date.localeCompare(y.date));
    const on = a.date === b.date ? `both on ${when(a.date)}` : `on ${when(a.date)} and ${when(b.date)}`;
    return { ...base, id: `extrafix:${r.pair.newTxId}`, kind: "extrafix", dupes: true, body: `The same ${fmt(amountOf(a))} may be in here twice, ${on}.`, action: "Review duplicates" };
  }
  if (r.causes.length === 1) return { ...base, body: sentence(budget, r.causes[0]) };
  const rows = Object.keys(KIND).flatMap((kind) => {
    const list = r.causes.filter((c) => c.kind === kind);
    return list.length ? [[`${KIND[kind]}, ${list.length > 1 ? `${list.length} times` : when(list[0].date, "short")}`, sum(list)]] : [];
  });
  const lead = rows.length > 1 ? `${rows.length === 2 ? "Two" : rows.length === 3 ? "Three" : "Four"} things made it` : "It built up over time";
  return { ...base, lead: `${lead}:`, rows: rows.map(([label, n]) => [label, fmt(n)]),
    body: `${lead}. ${rows.map(([label, n]) => `${label}: ${fmt(n)}`).join(". ")}.` };
}

/** Turn a credit marked as cash back and the spending that paid it into one card payment. Amounts, dates and balances stay. */
export function makePayment(budget, cardTxId, bankTxId) {
  const find = (id) => (budget.transactions || []).find((t) => t.id === id);
  const card = find(cardTxId), bank = find(bankTxId);
  const pay = card && (budget.categories || []).find((c) => c.creditCardId === card.accountId && !c.archived);
  if (!pay || !bank || card.type === "payment" || bank.type !== "expense" || amountOf(card) !== amountOf(bank)) return budget;
  const side = ({ isRefund, categoryConfirmed, ...t }, more) => ({ ...t, type: "payment", amount: amountOf(t), paymentLinkStatus: "linked", ...more });
  return touch(budget, { transactions: budget.transactions.map((t) => (t.id === cardTxId ? side(t, { categoryId: null, paymentFromAccountId: bank.accountId, paymentLinkId: bankTxId })
    : t.id === bankTxId ? side(t, { categoryId: pay.id, paymentLinkId: cardTxId }) : t)) });
}
