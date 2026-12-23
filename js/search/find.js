// Universal search, pure part: turns what was typed into a ranked list of results (no DOM). Each result says what a tap does in `go`.
import { normalizeSearch, fmt, fmtSigned } from "../util.js";
import { rangeLabel, inWholeRange } from "../amountrange.js";
import { displayName, isAccountPayee, originalsForCanonical } from "../payees.js";

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const PAYEE_CAP = 6;

export const SCREENS = [
  { label: "Budget", nav: "budget", words: "budget categories assign" },
  { label: "Transactions", nav: "transactions", words: "transactions activity spending" },
  { label: "Accounts", nav: "accounts", words: "accounts balances cards reconcile" },
  { label: "Payees", nav: "payees", words: "payees merchants names merge" },
  { label: "Insights", nav: "insights", words: "insights buffer age of money trends" },
  { label: "Settings", nav: "settings", words: "settings preferences" },
];
// `section` is the heading of the Settings card to scroll to.
export const SETTINGS = [
  { label: "Appearance", section: "Appearance", words: "appearance theme themes dusk ink classic colors color dark light night" },
  { label: "Household and people", section: "Household", words: "household people members invite roles owner spender access" },
  { label: "Notifications", section: "Notifications", words: "notifications reminders alerts push" },
  { label: "Bank sync", section: "Bank sync", words: "bank sync plaid connect link" },
  { label: "Payees settings", section: "Payees", words: "payees merge names rename shared words" },
  { label: "This budget", section: "This budget", words: "budget name budgets switch backup export import" },
  { label: "Remove or reset", section: "Remove or reset", words: "reset remove delete log out sign out" },
  { label: "This device", section: "This device", words: "device look layout side" },
];

/** 100 exact, 80 starts with, 60 a word starts with, 40 contains, 0 no match. Every typed word must match. */
export function score(text, q) {
  const n = normalizeSearch(text);
  if (!n || !q) return 0;
  if (n === q) return 100;
  const words = q.split(" ");
  if (!words.every((w) => n.includes(w))) return 0;
  if (n.startsWith(q)) return 80;
  if (n.split(" ").some((x) => x.startsWith(words[0]))) return 60;
  return 40;
}

const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const valid = (y, m, d) => { const t = new Date(y, m - 1, d); return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d; };
/** The year a day typed without one most likely means: this year, unless that is over a month ahead. */
function yearFor(m, d, today) {
  const y = Number(today.slice(0, 4));
  return iso(y, m, d) > addDays(today, 31) ? y - 1 : y;
}
function addDays(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(y, m - 1, d + n);
  return iso(t.getFullYear(), t.getMonth() + 1, t.getDate());
}
const dayLabel = (key, today) => `${SHORT[Number(key.slice(5, 7)) - 1]} ${Number(key.slice(8))}${key.slice(0, 4) === today.slice(0, 4) ? "" : `, ${key.slice(0, 4)}`}`;

const mname = (s) => (s.length >= 3 ? MONTHS.findIndex((n) => n.startsWith(s)) : -1);
/** A month and day typed without a year: this year, or the latest earlier year where that day exists (Feb 29). */
function monthDay(mo, d, today) {
  const y0 = yearFor(mo, d, today);
  for (let y = y0; y > y0 - 5; y--) if (valid(y, mo, d)) return iso(y, mo, d);
  return null;
}

/** What the text could mean as an amount or a date: { amount: {exact|digits}, day, months: [YYYY-MM] }. */
export function readings(raw, today) {
  const out = { amount: null, day: null, months: [] };
  const v = String(raw || "").trim().toLowerCase();
  if (!v) return out;
  const money = v.replace(/[$,\s]/g, "");
  if (/^\d*\.\d{0,2}$/.test(money) && /\d/.test(money)) out.amount = { exact: Number(`${money.split(".")[0] || "0"}.${(money.split(".")[1] || "0").padEnd(2, "0")}`).toFixed(2) };
  else if (/^\d+$/.test(money) && /^[\d$,. ]+$/.test(v)) out.amount = { digits: money };
  const withYear = (mo, d, y) => (y ? (valid(+y, mo, d) ? iso(+y, mo, d) : null) : monthDay(mo, d, today));
  let m;
  if ((m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/))) out.day = valid(+m[1], +m[2], +m[3]) ? v : null;
  else if ((m = v.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/))) out.day = withYear(+m[1], +m[2], m[3] && (m[3].length === 2 ? 2000 + +m[3] : m[3]));
  else if ((m = v.match(/^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?$/)) && mname(m[1]) >= 0) out.day = withYear(mname(m[1]) + 1, +m[2], m[3]);
  else if ((m = v.match(/^(\d{1,2})\s+([a-z]{3,9})$/)) && mname(m[2]) >= 0) out.day = withYear(mname(m[2]) + 1, +m[1]);
  else if ((m = v.match(/^([a-z]{3,9})\.?(?:\s+(\d{4}))?$/)) && mname(m[1]) >= 0) {
    const ty = Number(today.slice(0, 4));
    for (const y of m[2] ? [+m[2]] : [ty - 1, ty, ty + 1]) out.months.push(`${y}-${String(mname(m[1]) + 1).padStart(2, "0")}`);
  } else if ((m = v.match(/^(\d{4})-(\d{2})$/)) && +m[2] >= 1 && +m[2] <= 12) out.months.push(v);
  return out;
}

const txName = (budget, tx) => displayName(budget, tx.originalPayee || tx.payee) || "";
const byNewest = (list) => list.map((tx, i) => [tx, i]).sort(([a, i], [b, j]) => b.date.localeCompare(a.date) || j - i).map(([tx]) => tx);
// Money out is stored positive; the type sets the sign.
const signed = (budget, tx) => {
  const a = Number(tx.amount) || 0;
  if (tx.type === "income") return Math.abs(a);
  if (tx.type === "adjustment") return a;
  if (tx.type === "payment") return (budget.creditCards || []).some((c) => c.id === tx.accountId) ? Math.abs(a) : -Math.abs(a);
  return -a;
};
export const sumSigned = (budget, list) => list.reduce((s, t) => s + signed(budget, t), 0);

function txRow(budget, tx, today) {
  return { kind: "tx", tag: "Transaction", label: `${dayLabel(tx.date, today)} · ${txName(budget, tx) || "(no payee)"}`, detail: fmtSigned(signed(budget, tx)), go: { act: "tx", id: tx.id } };
}
function countRow({ budget, rows, label, tag, score: sc, go, today }) {
  const n = rows.length;
  return {
    kind: "count", tag, label, sub: `${n} transaction${n === 1 ? "" : "s"}`, detail: fmtSigned(sumSigned(budget, rows)), score: sc, go: { ...go, ids: rows.map((t) => t.id), label: go.query ? `“${go.query}”` : label },
    children: byNewest(rows).slice(0, 3).map((tx) => txRow(budget, tx, today)),
  };
}

/**
 * Ranked results for `raw`. { rows, archived } where each row is { kind, tag, label, sub?, detail?, score, go, children? }.
 * members: household people (owners only); settings and screens are always offered.
 */
export function searchAll(budget, raw, { members = [], isOwner = false, today } = {}) {
  const q = normalizeSearch(raw);
  const empty = { rows: [], archived: [] };
  if (!q || !budget) return empty;
  const rows = [];
  const archived = [];
  const txs = (budget.transactions || []).filter((t) => t.subtype !== "starting_balance");
  const groups = budget.categoryGroups || [];
  const groupName = new Map(groups.map((g) => [g.id, g.name]));

  for (const g of groups) {
    const s = score(g.name, q);
    if (!s) continue;
    const n = (budget.categories || []).filter((c) => c.groupId === g.id && !c.archived).length;
    rows.push({ kind: "group", tag: "Group", label: g.name, detail: `${n} categor${n === 1 ? "y" : "ies"}`, score: s, go: { act: "group", id: g.id } });
  }
  for (const c of budget.categories || []) {
    if (c.creditCardId) continue; // card payment categories hold money for a card; nothing is categorized to them
    const s = Math.max(score(c.name, q), score(groupName.get(c.groupId) || "", q) ? 30 : 0);
    if (!s) continue;
    (c.archived ? archived : rows).push({ kind: "category", tag: "Category", label: c.name, sub: groupName.get(c.groupId), score: s, go: { act: "category", id: c.id } });
  }
  for (const a of [...(budget.accounts || []), ...(budget.creditCards || [])]) {
    const s = score(a.name, q);
    if (!s) continue;
    (a.archived ? archived : rows).push({ kind: "account", tag: "Account", label: a.name, score: s, go: { act: "account", id: a.id } });
  }

  const uses = new Map();
  for (const tx of txs) { const n = txName(budget, tx); if (n) uses.set(n, (uses.get(n) || 0) + 1); }
  for (const p of budget.payees || []) if (p.added && !uses.has(displayName(budget, p.name))) uses.set(displayName(budget, p.name), 0);
  // A payee also matches by any original name merged into it ("Reformed Baptist Church of McKinney" finds RBCM).
  const viaOriginal = (n) => originalsForCanonical(budget, n).map((o) => [score(o, q), o]).sort((a, b) => b[0] - a[0])[0] || [0, ""];
  const payees = [...uses.keys()].filter((n) => !isAccountPayee(budget, n)).map((n) => {
    const own = score(n, q);
    const [os, oname] = own ? [0, ""] : viaOriginal(n);
    return [n, own || os, os ? oname : ""];
  }).filter(([, s]) => s).sort((a, b) => b[1] - a[1] || uses.get(b[0]) - uses.get(a[0]));
  for (const [name, s, alias] of payees.slice(0, PAYEE_CAP)) {
    rows.push({ kind: "payee", tag: "Payee", label: name, sub: alias && alias !== name ? `Also: ${alias}` : "", detail: `${uses.get(name)} transaction${uses.get(name) === 1 ? "" : "s"}`, score: s, go: { act: "payeeTx", name }, names: { act: "payeeNames", name } });
  }
  if (payees.length > PAYEE_CAP) rows.push({ kind: "note", tag: "", label: `${payees.length - PAYEE_CAP} more payees match. Type more to narrow them.`, score: 1 });

  if (isOwner) {
    for (const m of members) {
      const s = Math.max(score(m.name, q), score(m.email, q));
      if (s) rows.push({ kind: "person", tag: "Person", label: m.name || m.email, sub: m.name ? m.email : "", score: s, go: { act: "person", user: { userId: m.userId, name: m.name || "", email: m.email || "" } } });
    }
  }
  for (const s of SCREENS) {
    const sc = Math.max(score(s.label, q), score(s.words, q) ? 20 : 0);
    if (sc) rows.push({ kind: "screen", tag: "Screen", label: s.label, score: sc, go: { act: "screen", nav: s.nav } });
  }
  for (const s of SETTINGS) {
    const sc = Math.max(score(s.label, q), score(s.words, q) ? 20 : 0);
    if (sc) rows.push({ kind: "setting", tag: "Setting", label: s.label, score: sc, go: { act: "setting", section: s.section } });
  }

  // Transactions: the typed words against payee and note, then amount and date readings.
  const words = q.split(" ");
  const textRows = txs.filter((t) => { const hay = normalizeSearch(`${txName(budget, t)} ${t.originalPayee || ""} ${t.note || ""}`); return words.every((w) => hay.includes(w)); });
  if (textRows.length) rows.push(countRow({ budget, rows: textRows, label: "Matching transactions", tag: "Transactions", score: 45, go: { act: "txList", query: raw.trim() }, today }));
  const rd = readings(raw, today);
  const abs = (t) => Math.abs(Number(t.amount) || 0);
  if (rd.amount?.exact) {
    const hit = txs.filter((t) => Math.abs(abs(t) - Number(rd.amount.exact)) < 0.005);
    if (hit.length) rows.push(countRow({ budget, rows: hit, label: `Amount is exactly ${fmt(rd.amount.exact)}`, tag: "Amount", score: 90, go: { act: "txList", chips: [{ type: "amount_exact", label: fmt(rd.amount.exact), value: rd.amount.exact }] }, today }));
  } else if (rd.amount?.digits) {
    const hit = txs.filter((t) => inWholeRange(t.amount, rd.amount.digits));
    if (hit.length) rows.push(countRow({ budget, rows: hit, label: `Amount ${rangeLabel(rd.amount.digits)}`, tag: "Amount", score: 70, go: { act: "txList", chips: [{ type: "amount_range", label: rangeLabel(rd.amount.digits), value: rd.amount.digits }] }, today }));
  }
  if (rd.day) {
    const hit = txs.filter((t) => t.date === rd.day);
    if (hit.length) rows.push(countRow({ budget, rows: hit, label: dayLabel(rd.day, today), tag: "Date", score: 90, go: { act: "txList", filters: { dateFrom: rd.day, dateTo: rd.day } }, today }));
  }
  for (const mk of rd.months) {
    const hit = txs.filter((t) => String(t.date || "").startsWith(mk));
    const label = `${SHORT[Number(mk.slice(5)) - 1]} ${mk.slice(0, 4)}`;
    if (hit.length) rows.push(countRow({ budget, rows: hit, label, tag: "Month", score: 55, go: { act: "txList", chips: [{ type: "month", label, value: mk }] }, today }));
  }

  const first = (r) => (r.kind === "count" ? 1 : 0); // transactions are what you usually look for
  rows.sort((a, b) => first(b) - first(a) || b.score - a.score);
  archived.sort((a, b) => b.score - a.score);
  return { rows, archived };
}
