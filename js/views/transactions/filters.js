// Transactions: filters, navigation from other pages and search suggestions.
import { fmt, toTitleCase, uid, monthLabel, plain, round2, signedValue } from "../../util.js";
import { displayName } from "../../payees.js";
import { rangeLabel, inWholeRange } from "../../amountrange.js";
import { isLocked } from "../../mutate.js";
import { needsApproval } from "../../notify.js";
import { payeeNames } from "./fields.js";

export const UNCONFIRMED_FILTER = "__unconfirmed__";

export function blankTxFilters() {
  return { accountId: "", categoryId: "", categoryIds: null, categoryLabel: "", payee: "", type: "", cleared: "", dateFrom: "", dateTo: "", amountGT: false, amountLT: false, amountEQ: true, amountVal: "" };
}

export function needsAttention(tx) {
  return needsApproval(tx);
}

function matchesUnconfirmed(tx) {
  return needsApproval(tx);
}

export function applyTxNav(ctx, patch = {}) {
  const budget = ctx.budget() || { accounts: [], creditCards: [], categories: [], categoryGroups: [] };
  const f = blankTxFilters();
  const chips = [];
  const add = (type, label, value) => {
    if (value == null || value === "") return;
    chips.push({ id: uid(), type, label, value });
  };
  if (patch.month) add("month", monthLabel(patch.month), patch.month);
  if (patch.categoryId) {
    const cat = (budget.categories || []).find((c) => c.id === patch.categoryId);
    add("category", cat?.name || "Category", patch.categoryId);
  }
  if (patch.accountId) {
    const a = [...(budget.accounts || []), ...(budget.creditCards || [])].find((x) => x.id === patch.accountId);
    add("account", a?.name || "Account", patch.accountId);
  }
  if (patch.groupId) {
    const g = (budget.categoryGroups || []).find((x) => x.id === patch.groupId);
    f.categoryIds = (budget.categories || []).filter((c) => c.groupId === patch.groupId).map((c) => c.id);
    f.categoryLabel = g?.name || "Group";
  }
  if (patch.attention) f.categoryId = UNCONFIRMED_FILTER;
  if (patch.type) add("txtype", patch.type === "expense" ? "Expenses" : toTitleCase(patch.type), patch.type);
  if (patch.payee) add("payee", patch.payee, patch.payee);
  if (patch.dateFrom) f.dateFrom = patch.dateFrom;
  if (patch.dateTo) f.dateTo = patch.dateTo;
  ctx.ui.txFilter = f;
  ctx.ui.txChips = chips;
  ctx.ui.txQuery = "";
  ctx.ui.showReconciled = true;
}

export function filterTxRows(budget, { query = "", chips = [], filters = {}, showReconciled = false } = {}) {
  const search = plain(query).trim();
  const f = { ...blankTxFilters(), ...filters };
  const amountVal = parseFloat(f.amountVal);
  // Newest first; on the same day the one added last (later in the array) goes on top.
  const rows = (budget.transactions || []).map((tx, i) => [tx, i])
    .sort(([a, i], [b, j]) => b.date.localeCompare(a.date) || j - i).map(([tx]) => tx);
  return rows.filter((tx) => {
    if (!showReconciled && isLocked(budget, tx)) return false;
    if (search) {
      const name = displayName(budget, tx.originalPayee || tx.payee) || "";
      if (!plain(`${name} ${tx.note || ""} ${tx.date || ""}`).includes(search)) return false;
    }
    if (f.accountId && tx.accountId !== f.accountId) return false;
    if (f.categoryId === UNCONFIRMED_FILTER) {
      if (!matchesUnconfirmed(tx)) return false;
    } else if (f.categoryId) {
      const cats = tx.splits ? tx.splits.map((s) => s.categoryId) : [tx.categoryId];
      if (!cats.includes(f.categoryId)) return false;
    }
    if (f.categoryIds) {
      const cats = tx.splits ? tx.splits.map((s) => s.categoryId) : [tx.categoryId];
      if (!cats.some((id) => f.categoryIds.includes(id))) return false;
    }
    if (f.payee && displayName(budget, tx.originalPayee || tx.payee) !== f.payee) return false;
    if (f.type && tx.type !== f.type) return false;
    if (f.cleared) {
      const isCleared = !!tx.cleared || isLocked(budget, tx);
      if (f.cleared === "cleared" ? !isCleared : isCleared) return false;
    }
    if (f.dateFrom && tx.date < f.dateFrom) return false;
    if (f.dateTo && tx.date > f.dateTo) return false;
    if (f.month && !String(tx.date || "").startsWith(f.month)) return false;
    if (f.amountOp && f.amount != null && f.amount !== "") {
      const n = Number(f.amount);
      const a = Math.abs(Number(tx.amount) || 0);
      if (f.amountOp === ">" && !(a > n + 0.001)) return false;
      if (f.amountOp === "<" && !(a < n - 0.001)) return false;
      if (f.amountOp === "=" && !(Math.abs(a - n) < 0.02)) return false;
    } else if ((f.amountGT || f.amountEQ || f.amountLT) && !Number.isNaN(amountVal) && amountVal >= 0) {
      const A = amountVal;
      let pass = false;
      if (f.amountEQ && (Math.abs(tx.amount - A) < 0.005 || Math.abs(tx.amount + A) < 0.005)) pass = true;
      if (f.amountGT && (tx.amount > A + 0.005 || tx.amount < -A - 0.005)) pass = true;
      if (f.amountLT && (tx.amount > -A + 0.005 && tx.amount < A - 0.005)) pass = true;
      if (!pass) return false;
    }
    for (const chip of chips) {
      if (chip.type === "payee" && displayName(budget, tx.originalPayee || tx.payee) !== chip.value) return false;
      if (chip.type === "category") {
        const cats = tx.splits ? tx.splits.map((s) => s.categoryId) : [tx.categoryId];
        if (!cats.includes(chip.value)) return false;
      }
      if (chip.type === "account" && tx.accountId !== chip.value) return false;
      if (chip.type === "amount_digits") {
        const txDigits = Math.abs(Number(tx.amount) || 0).toFixed(2).replace(/[^0-9]/g, "");
        if (!txDigits.includes(chip.value)) return false;
      }
      if (chip.type === "amount_range" && !inWholeRange(tx.amount, chip.value)) return false;
      if (chip.type === "amount_exact" && Math.abs(Math.abs(Number(tx.amount) || 0) - Number(chip.value)) >= 0.005) return false;
      if (chip.type === "month" && !String(tx.date || "").startsWith(chip.value)) return false;
      if (chip.type === "txtype" && tx.type !== chip.value) return false;
    }
    return true;
  });
}

/** Whether the list is for one account, so its totals can match the bank's. */
export const oneAccount = (f, chips) => !!f?.accountId || (chips || []).some((c) => c.type === "account");

/** Money in minus money out. Moving money between accounts counts only in one account's own list. */
export function netOfRows(budget, rows, one = false) {
  if (one) return round2(rows.reduce((s, tx) => s + signedValue(budget, tx), 0));
  return rows.reduce((s, tx) => {
    const isCardTx = (budget.creditCards || []).some((c) => c.id === tx.accountId);
    if (tx.type === "income") return s + Math.abs(tx.amount);
    if (tx.type === "expense") return s - Number(tx.amount);
    if (tx.type === "payment") return isCardTx ? s + Math.abs(tx.amount) : s - Math.abs(tx.amount);
    return s;
  }, 0);
}

export function filtersAreActive(query, chips, f) {
  const blank = blankTxFilters();
  if ((query || "").trim() || (chips || []).length) return true;
  return Object.keys(blank).some((k) => {
    const bv = blank[k];
    const fv = f[k];
    if (Array.isArray(bv) || Array.isArray(fv)) return JSON.stringify(fv || null) !== JSON.stringify(bv);
    return (fv ?? blank[k]) !== bv;
  });
}

export function searchSuggestions(budget, raw) {
  const value = (raw || "").trim();
  if (!value) return [];
  const q = plain(value);
  const groups = [];
  const payeeMatches = payeeNames(budget).filter((n) => plain(n).includes(q)).slice(0, 4);
  if (payeeMatches.length) groups.push({ group: "Payees", icon: "👤", items: payeeMatches.map((n) => ({ type: "payee", label: n, value: n, display: n })) });
  // Card payment categories hold money for a card; transactions are never categorized to them, so they aren't offered.
  const catMatches = (budget.categories || []).filter((c) => !c.archived && !c.creditCardId && plain(c.name).includes(q)).slice(0, 4);
  if (catMatches.length) groups.push({ group: "Categories", icon: "🏷", items: catMatches.map((c) => ({ type: "category", label: c.name, value: c.id, display: c.name })) });
  const accMatches = [
    ...(budget.accounts || []).filter((a) => !a.archived && plain(a.name).includes(q)).map((a) => ({ type: "account", label: a.name, value: a.id, display: a.name })),
    ...(budget.creditCards || []).filter((c) => !c.archived && plain(c.name).includes(q)).map((c) => ({ type: "account", label: c.name, value: c.id, display: c.name })),
  ].slice(0, 4);
  if (accMatches.length) groups.push({ group: "Accounts", icon: "🏦", items: accMatches });
  const digitsOnly = value.replace(/[^0-9]/g, "");
  const exact = value.replace(/[$,\s]/g, "").match(/^(\d*)\.(\d{0,2})$/);
  if (exact && (exact[1] || exact[2])) {
    // A decimal point means a specific amount: $12.5 finds 12.50 exactly, not every amount with 125 in it.
    const n = Number(`${exact[1] || "0"}.${exact[2] || "0"}`);
    groups.push({ group: "Amount", icon: "💰", items: [{ type: "amount_exact", label: `Amount is exactly ${fmt(n)}`, value: n.toFixed(2), display: `= ${fmt(n)}` }] });
  } else if (digitsOnly.length > 0 && /^[\d$,. ]+$/.test(value)) {
    groups.push({ group: "Amount", icon: "💰", items: [{ type: "amount_range", label: `Amount ${rangeLabel(digitsOnly)}`, value: digitsOnly, display: rangeLabel(digitsOnly) }] });
  }
  const monthNames = ["january","february","march","april","may","june","july","august","september","october","november","december"];
  const monthAbbr = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
  const today = new Date();
  let monthIdx = monthNames.findIndex((m) => m.startsWith(q));
  if (monthIdx === -1) monthIdx = monthAbbr.findIndex((m) => m === q.slice(0, 3));
  const isoMonthMatch = value.match(/^(\d{4})-(\d{2})$/);
  if (isoMonthMatch) {
    const [, yr, mo] = isoMonthMatch;
    const label = new Date(Number(yr), Number(mo) - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
    groups.push({ group: "Month", icon: "📅", items: [{ type: "month", label, value: `${yr}-${mo}`, display: label }] });
  } else if (monthIdx !== -1) {
    const items = [];
    for (const offset of [-1, 0, 1]) {
      const yr = today.getFullYear() + offset;
      const mo = String(monthIdx + 1).padStart(2, "0");
      const mk = `${yr}-${mo}`;
      if ((budget.transactions || []).some((tx) => String(tx.date || "").startsWith(mk))) {
        const label = new Date(yr, monthIdx, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
        items.push({ type: "month", label, value: mk, display: label });
      }
    }
    if (items.length) groups.push({ group: "Month", icon: "📅", items: items.slice(0, 3) });
  }
  const typeMap = { income: { label: "Income", value: "income" }, expense: { label: "Expenses", value: "expense" }, payment: { label: "Payments", value: "payment" }, transfer: { label: "Transfers", value: "transfer" } };
  const typeMatches = Object.entries(typeMap).filter(([k]) => k.startsWith(q)).map(([, v]) => ({ type: "txtype", label: v.label, value: v.value, display: v.label }));
  if (typeMatches.length) groups.push({ group: "Type", icon: "🔄", items: typeMatches });
  return groups;
}

/** The filters that are on, as chips for the row above the list: [{ keys, label }]. Removing one resets its keys. */
export function filterSummary(budget, f) {
  const out = [];
  const add = (keys, label) => out.push({ keys, label });
  const accounts = [...(budget.accounts || []), ...(budget.creditCards || [])];
  if (f.accountId) add(["accountId"], accounts.find((a) => a.id === f.accountId)?.name || "Account");
  if (f.categoryId === UNCONFIRMED_FILTER) add(["categoryId"], "Needs a category");
  else if (f.categoryId) add(["categoryId"], (budget.categories || []).find((c) => c.id === f.categoryId)?.name || "Category");
  if (f.categoryIds) add(["categoryIds", "categoryLabel"], `Group: ${f.categoryLabel || "Group"}`);
  if (f.payee) add(["payee"], `Payee: ${f.payee}`);
  if (f.type) add(["type"], { expense: "Expenses", income: "Income", payment: "Payments", adjustment: "Adjustments" }[f.type] || toTitleCase(f.type));
  if (f.cleared) add(["cleared"], f.cleared === "cleared" ? "Cleared only" : "Uncleared only");
  if (f.dateFrom) add(["dateFrom"], `From ${f.dateFrom}`);
  if (f.dateTo) add(["dateTo"], `To ${f.dateTo}`);
  const n = parseFloat(f.amountVal);
  if (f.amountVal !== "" && !Number.isNaN(n)) {
    const how = f.amountGT ? "More than" : f.amountLT ? "Less than" : "Exactly";
    add(["amountVal", "amountGT", "amountEQ", "amountLT"], `${how} ${fmt(n)}`);
  }
  return out;
}
