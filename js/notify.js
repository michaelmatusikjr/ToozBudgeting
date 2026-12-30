/** Local reminders while the app is open. Closed-app delivery is js/push.js. */
import { deviceGet, deviceSet } from "./store.js";
import { monthKey, todayKey, timeZone, monthLabel, fmt, daysSince } from "./util.js";
import { overspentMonths, staleReconcile, ccMismatches, moneyCheck, available } from "./calc.js";
import { buildMergeGroups, payeeDirectory, displayName, duplicatePairs } from "./payees.js";
import { overrunCategories } from "./overrun.js";
import { extraAlert, extraReasons } from "./cardextra.js";
import { wrongAccountPairs } from "./bankmerge.js";
import { friendlyDate } from "./friendly.js";

const timers = new Set();

export function clearLocalTimers() {
  for (const t of timers) clearTimeout(t);
  timers.clear();
}

async function firedSet() {
  return new Set((await deviceGet("firedReminders")) || []);
}
async function markFired(id) {
  const s = await firedSet();
  s.add(id);
  const arr = [...s].slice(-400);
  await deviceSet("firedReminders", arr);
}

export async function showLocal(title, body, url, tag) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const reg = await navigator.serviceWorker?.getRegistration();
  const data = { url: url || "./", title, body };
  if (reg?.showNotification) {
    await reg.showNotification(title, { body, tag: tag || title, data, icon: "./icons/icon-192.png", badge: "./icons/icon-192.png" });
  } else {
    const n = new Notification(title, { body, tag, data });
    n.onclick = () => { location.hash = (url || "").replace(/^\.\//, ""); };
  }
}

function atTime(dateKey, hhmm) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const [hh, mm] = (hhmm || "09:00").split(":").map(Number);
  return new Date(y, m - 1, d, hh || 9, mm || 0, 0, 0).getTime();
}

function suggestedMergeGroups(budget) {
  const counts = {};
  for (const tx of budget.transactions || []) {
    if (tx.subtype === "starting_balance") continue;
    const n = displayName(budget, tx.originalPayee || tx.payee);
    if (!n) continue;
    counts[n] = (counts[n] || 0) + 1;
  }
  const shown = payeeDirectory(budget).filter((n) => counts[n]);
  return buildMergeGroups(shown, budget.rejectedMerges || [], budget.mergeExcludeWords || ["TST*"]);
}

function dateLabel(date) {
  if (!date) return "";
  return friendlyDate(date);
}


export function needsApproval(tx) {
  if (!tx) return false;
  if (!tx.accountId) return true;
  // An opening balance never needs a category: it goes to Ready to Assign (cash) or is debt you already owe (a card).
  if (tx.subtype === "starting_balance") return false;
  return tx.type === "expense" && !tx.splits && (!tx.categoryId || tx.categoryConfirmed === false);
}

/** Alerts that can wait: a grey dot on the +. Every other kind is "fix now" and is counted in red. */
export const canWait = (n) => !!n.asked || n.kind === "reconcile" || n.kind === "merge" || n.kind === "overrun" || n.kind === "extra";

/** What the + button and the sidebar show. Transactions needing a category are left out: the Transactions tab counts them. */
export function alertSummary(notes) {
  return {
    fix: notes.filter((n) => !canWait(n) && n.kind !== "unconfirmed"),
    later: notes.filter(canWait).length,
    total: notes.length,
  };
}

const EVERY = { time: "09:00", offsetDays: 0, recur: { type: "none" } };
/** The alert for the transactions among `txs` that need an account or a category, in a list; empty when none do. */
export function attentionAlert(budget, txs) {
  const missingList = txs.filter((tx) => !tx.accountId || (tx.type === "expense" && !tx.categoryId && !tx.splits));
  const unconfirmedList = txs.filter((tx) => tx.accountId && tx.type === "expense" && tx.categoryId && !tx.splits && tx.categoryConfirmed === false);
  const attention = txs.filter(needsApproval).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || String(b.id || "").localeCompare(String(a.id || "")));
  if (!attention.length) return [];
  const missingPart = missingList.length > 0 ? `${missingList.length} missing a category` : "";
  const unconfirmedPart = unconfirmedList.length > 0 ? `${unconfirmedList.length} with an unconfirmed category` : "";
  const parts = [missingPart, unconfirmedPart].filter(Boolean).join(", ");
  const n = attention.length;
  const catName = (id) => (budget.categories || []).find((c) => c.id === id)?.name;
  const items = attention.slice(0, 20).map((tx) => {
    const suggested = tx.categoryId && tx.categoryConfirmed === false;
    const status = suggested && catName(tx.categoryId) ? `Suggested: ${catName(tx.categoryId)}` : "No category";
    const payee = displayName(budget, tx.originalPayee || tx.payee) || "—";
    return { txId: tx.id, label: `${dateLabel(tx.date)} · ${payee} · ${fmt(Math.abs(Number(tx.amount) || 0))} · ${status}` };
  });
  if (attention.length > 20) items.push({ more: true, label: `+ ${attention.length - 20} more` });
  return [{ ...EVERY, date: todayKey(),
    id: "unconfirmed-transactions", kind: "unconfirmed", icon: "❓", tag: "Transactions",
    title: `${n} transaction${n !== 1 ? "s" : ""} need${n === 1 ? "s" : ""} attention`,
    body: `${parts}. Tap one to review it.`,
    action: { label: "Review transactions", color: "primary" },
    panelOnly: true,
    items,
  }];
}

/** Alerts for the Alerts sheet. Custom reminders, bills, and low Ready to Assign are not included. */
export function collectReminders(budget, month) {
  if (!budget) return [];
  const today = todayKey();
  const rules = [];
  const push = (r) => rules.push({ ...EVERY, date: today, ...r });

  const merges = suggestedMergeGroups(budget);
  if (merges.length) {
    const n = merges.length;
    push({
      id: "merge-suggestions", kind: "merge", icon: "🔀", tag: "Payees",
      title: `${n} payee${n !== 1 ? "s look" : " looks"} like a duplicate`,
      body: `${n} group${n !== 1 ? "s" : ""} of payees look like the same store.`,
      action: { label: "Review payees", color: "primary" },
      panelOnly: true,
    });
  }


  rules.push(...attentionAlert(budget, budget.transactions || []));

  const overs = overspentMonths(budget);
  if (overs.length) {
    const oldest = overs[0].month;
    const count = overs.length;
    const short = overs[0].cats.map((c) => ({ name: c.name, amt: -available(budget, c.id, oldest) })).filter((x) => x.amt > 0.005);
    const total = short.reduce((s, x) => s + x.amt, 0);
    const what = short.length === 1 ? `${short[0].name} is ${fmt(short[0].amt)} overspent` : `${short.length || overs[0].cats.length} categories are ${fmt(total)} overspent`;
    const later = count > 1 ? ` ${count - 1} later month${count - 1 !== 1 ? "s" : ""} also need${count - 1 === 1 ? "s" : ""} covering after this one.` : "";
    push({
      id: `overspend:${oldest}`, kind: "overspend", icon: "🔴", tag: "Budget",
      title: `${what} in ${monthLabel(oldest)}`,
      body: `Move money from another category to cover it.${later}`,
      action: { label: "Cover overspending", color: "primary" },
      url: `./#budget/${oldest}`, targetMonth: oldest,
    });
  }
  for (const o of overrunCategories(budget)) {
    const names = o.months.map((r) => new Date(r.month + "-15T12:00:00").toLocaleDateString("en-US", { month: "long" }));
    const list = `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
    const offer = o.current ? `Raise its target from ${fmt(o.current)} to ${fmt(o.suggested)}?` : `Set a target of ${fmt(o.suggested)} a month?`;
    push({
      id: `overrun:${o.cat.id}:${o.last}`, kind: "overrun", icon: "📈", tag: o.cat.name,
      title: `${o.cat.name} ran over ${o.months.length} months in a row`,
      body: `You spent more than you assigned in ${list}, ${fmt(o.avg)} a month on average. ${offer}`,
      action: { label: o.current ? "Review the target" : "Set a target", color: "primary" },
      url: `./#overrun/${o.cat.id}`, catId: o.cat.id, once: true,
    });
  }
  const acctName = (id) => [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === id)?.name || "another account";
  for (const { typed, bank } of wrongAccountPairs(budget, today)) {
    const payee = displayName(budget, typed.originalPayee || typed.payee) || "A transaction";
    const to = acctName(bank.accountId);
    push({
      id: `wrongacct:${typed.id}:${bank.id}`, kind: "wrongacct", icon: "↔", tag: to,
      title: `${payee} · ${fmt(Math.abs(Number(typed.amount) || 0))} may be on the wrong account`,
      body: `You entered it on ${acctName(typed.accountId)} for ${dateLabel(typed.date)}. ${to} reported the same amount on ${dateLabel(bank.date)}. Move your entry to ${to} and merge them?`,
      action: { label: "Review the match", color: "primary" },
      panelOnly: true, typedId: typed.id, bankTxId: bank.id,
    });
  }
  const gap = moneyCheck(budget);
  if (gap) {
    const more = gap.gap > 0 ? "more" : "less";
    push({
      id: `money-check:${gap.month}`, kind: "moneycheck", icon: "🧮", tag: "Budget",
      title: `Your money doesn't add up, starting in ${monthLabel(gap.month)}`,
      body: `At the end of ${monthLabel(gap.month)}, your accounts hold ${fmt(Math.abs(gap.gap))} ${more} than your categories plus Ready to Assign. Your account balances are still right. Check that month's transactions against your bank.`,
      action: { label: `Open ${monthLabel(gap.month)}`, color: "primary" },
      url: `./#budget/${gap.month}`, targetMonth: gap.month,
    });
  }
  for (const tx of budget.transactions || []) {
    if (tx.type !== "payment" || tx.paymentLinkStatus !== "broken") continue;
    const cardSide = (budget.creditCards || []).some((c) => c.id === tx.accountId);
    const acct = cardSide
      ? (budget.creditCards || []).find((c) => c.id === tx.accountId)
      : (budget.accounts || []).find((a) => a.id === tx.accountId);
    const who = acct?.name || "Unknown";
    const when = dateLabel(tx.date);
    const amt = fmt(Math.abs(tx.amount));
    push({
      id: `payment:${tx.id}`, kind: "payment", icon: "⛓️‍💥", tag: who,
      title: `${amt} payment on ${when} — unmatched`,
      body: cardSide
        ? `The bank account side of this ${who} payment is missing.`
        : `The card side of this payment from ${who} is missing.`,
      action: { label: "Add the missing side", color: "primary" },
      url: "./#transactions",
    });
  }
  for (const tx of budget.transactions || []) {
    if (!tx.placeholder || !tx.placeholderAt || daysSince(tx.placeholderAt) < 3) continue;
    const cardSide = (budget.creditCards || []).some((c) => c.id === tx.accountId);
    push({
      id: `payment:${tx.id}`, kind: "payment", icon: "⛓️‍💥", tag: "Credit Cards",
      title: `${fmt(Math.abs(tx.amount))} payment on ${dateLabel(tx.date)} — the bank hasn't confirmed it`,
      body: `The ${cardSide ? "card" : "bank"} side is a placeholder from ${daysSince(tx.placeholderAt)} days ago. Check that the payment went through, or delete the placeholder.`,
      action: { label: "Review it", color: "primary" },
      url: "./#transactions",
    });
  }
  const mk = month || monthKey();
  for (const m of mk < monthKey() ? [] : ccMismatches(budget, mk)) {
    push({
      id: `cc:${m.card.id}`, kind: "cc", icon: "💳", tag: "Credit Cards",
      title: `${m.card.name} payment is ${fmt(m.short)} short`,
      body: `You owe ${fmt(m.owed)} and have ${fmt(Math.max(0, m.setAside))} set aside for it.${m.waiting > 0.005 ? ` ${fmt(m.waiting)} more is set aside once you pick its category.` : ""}`,
      action: { label: "Cover it", color: "primary" },
      url: `./#budget/${mk}`, targetMonth: mk,
    });
  }
  for (const s of staleReconcile(budget)) {
    const days = s.when ? daysSince(s.when) : null;
    push({
      id: `recon:${s.id}`, kind: "reconcile", icon: "📋", tag: s.isCard ? "Credit Card" : "Account",
      title: `${s.name} hasn't been reconciled${days !== null ? ` in ${days} days` : " yet"}`,
      body: "Check its balance against your bank so mistakes show up early.",
      action: { label: `Reconcile ${s.name}`, color: "primary" },
      url: `./#accounts/${s.id}`,
    });
  }
  const extras = extraReasons(budget);
  for (const { action, ...n } of extras.map((r) => extraAlert(budget, r))) push({ ...n, icon: "💳", action: { label: action, color: "primary" }, panelOnly: true });
  // A pair already named as the reason a card has extra isn't said twice.
  const said = new Set(extras.map((r) => !r.paid && r.pair));
  const dups = duplicatePairs(budget).filter((p) => !said.has(p));
  if (dups.length) {
    const n = dups.length;
    push({
      id: "fuzzy-duplicates", kind: "fuzzy", icon: "⚠️", tag: "Transactions",
      title: `Potential duplicate transaction${n !== 1 ? "s" : ""} found`,
      body: `${n} transaction${n !== 1 ? "s" : ""} may be duplicated: same account, similar amount and date.`,
      action: { label: "Review duplicates", color: "primary" },
      panelOnly: true,
    });
  }
  return rules;
}

export async function scheduleLocal(budget, month) {
  clearLocalTimers();
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const fired = await firedSet();
  const now = Date.now();
  const horizon = now + 36 * 3600000;
  for (const r of collectReminders(budget, month)) {
    if (r.panelOnly) continue;
    const day = r.date || todayKey();
    const when = atTime(day, r.time || "09:00") + (r.offsetDays || 0) * 86400000;
    // A once alert carries its month in its id, so it pops up at most once a month, not every day.
    const key = r.once ? r.id : `${r.id}:${day}`;
    if (fired.has(key)) continue;
    if (when < now - 60000) continue;
    if (when > horizon) continue;
    const delay = Math.max(0, when - now);
    const t = setTimeout(async () => {
      const again = await firedSet();
      if (again.has(key)) return;
      await showLocal(r.title, r.body, r.url, r.id);
      await markFired(key);
    }, Math.min(delay, 2 ** 31 - 1));
    timers.add(t);
  }
}

export async function requestPermission() {
  if (!("Notification" in window)) return "unsupported";
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  return Notification.requestPermission();
}

export { timeZone };
