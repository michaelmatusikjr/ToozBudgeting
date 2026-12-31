/** CSV parse, date/amount detection, and column guessing. */
import { toTitleCase, signedValue } from "./util.js";

export function parseCSV(text, sep = ",") {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  const src = String(text || "").replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === sep) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function ymd(y, m, d) {
  const Y = Number(y); const M = Number(m); const D = Number(d);
  if (!(Y >= 1900 && Y <= 2200) || !(M >= 1 && M <= 12) || !(D >= 1)) return null;
  if (D > new Date(Date.UTC(Y, M, 0)).getUTCDate()) return null;
  return `${Y}-${String(M).padStart(2, "0")}-${String(D).padStart(2, "0")}`;
}

// Up to 10 years ahead is this century.
function fullYear(y) {
  if (String(y).length !== 2) return y;
  const n = Number(y);
  const now = new Date().getFullYear() % 100;
  return n <= now + 10 ? 2000 + n : 1900 + n;
}

/**
 * A bank export date as YYYY-MM-DD, or null when it isn't a real date. With dayFirst, 03/04/2026 is 3 April;
 * without it, day-first is used only when the first number can't be a month. A file is read one way
 * throughout (see csvDayFirst).
 */
export function parseCSVDate(s, { dayFirst = false } = {}) {
  s = (s || "").trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[T\s])/);
  if (m) return ymd(m[1], m[2], m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/);
  if (m) {
    const y = fullYear(m[3]);
    const a = Number(m[1]); const b = Number(m[2]);
    return dayFirst || (a > 12 && b <= 12) ? ymd(y, b, a) : ymd(y, a, b);
  }
  m = s.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (m) return ymd(m[1], m[2], m[3]);
  // Written-out dates ("Feb 3, 2026") only with a year, so a missing year isn't guessed.
  if (!/\b\d{4}\b/.test(s)) return null;
  const d = new Date(s);
  if (isNaN(d.getTime())) return null;
  return ymd(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/**
 * A bank export amount. Handles $, commas, (1.00), -$1.00, $-1.00, a trailing minus (1.00-),
 * CR/DR markers (CR is money in: positive; DR is money out: negative) and 1.234,56.
 * Returns NaN when it can't be read, so the row can be reported instead of imported as zero.
 */
export function parseCSVAmount(s) {
  let t = String(s ?? "").trim();
  if (!t) return 0;
  let neg = false;
  let marker = 0;
  const cr = t.match(/\s*\b(CR|DR)\.?$/i);
  if (cr) { marker = cr[1].toUpperCase() === "CR" ? 1 : -1; t = t.slice(0, cr.index).trim(); }
  t = t.replace(/^(USD|US\$)\s*/i, "").replace(/\s*USD$/i, "");
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1).trim(); }
  if (t.endsWith("-")) { neg = true; t = t.slice(0, -1).trim(); }
  t = t.replace(/^\$\s*/, "");
  if (t.startsWith("-")) { neg = true; t = t.slice(1).trim(); }
  else if (t.startsWith("+")) t = t.slice(1);
  t = t.replace(/^\$/, "").replace(/\s/g, "");
  // A comma with one or two digits after it is a decimal comma (1.234,56 / 1234,56 / 1 234,56).
  if (/^(\d{1,3}(\.\d{3})+|\d+),\d{1,2}$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else t = t.replace(/,/g, "");
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return NaN;
  const v = Number(t);
  if (marker) return marker * v;
  return neg ? -v : v;
}

export function guessColumnMapping(headers) {
  const norm = headers.map((h) => (h || "").trim().toLowerCase());
  const find = (...keywords) => {
    for (const kw of keywords) {
      const idx = norm.findIndex((h) => h === kw);
      if (idx >= 0) return headers[idx];
    }
    for (const kw of keywords) {
      const idx = norm.findIndex((h) => h.includes(kw));
      if (idx >= 0) return headers[idx];
    }
    return "";
  };
  const dateCol = find("date", "transaction date", "posted date", "posting date");
  const payeeCol = find("description", "payee", "merchant", "name", "memo", "details");
  const debitCol = find("debit", "withdrawal", "withdrawals");
  const creditCol = find("credit", "deposit", "deposits");
  const amountCol = find("amount", "amt");
  if (debitCol && creditCol && debitCol !== creditCol) return { dateCol, payeeCol, amountMode: "split", debitCol, creditCol, amountCol: "", signConvention: "neg-expense" };
  return { dateCol, payeeCol, amountMode: "single", amountCol, signConvention: "neg-expense", debitCol: "", creditCol: "" };
}

/** True when any date in the column can only be day-first (13/02/2026), so the whole file is read that way. */
export function csvDayFirst(rows, headers, dateCol) {
  const i = headers.indexOf(dateCol);
  if (i < 0) return false;
  return (rows || []).some((r) => {
    const m = String(r[i] || "").trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
    return !!m && Number(m[1]) > 12 && Number(m[2]) <= 12;
  });
}

const DIRECTION = /^(debit|credit|dr|cr)\.?$/i;

// Words decide only when no amount has a minus: signs already say it, and the words may mean something else.
export function directionColumn(rows, headers, mapping) {
  if (mapping.amountMode === "split") return "";
  const at = headers.indexOf(mapping.amountCol);
  const entries = (rows || []).slice(1).filter((r) => parseCSVDate(r[headers.indexOf(mapping.dateCol)]) || parseCSVDate(r[headers.indexOf(mapping.dateCol)], { dayFirst: true }));
  if (at < 0 || !entries.length || entries.some((r) => parseCSVAmount(r[at]) < 0)) return "";
  return headers.find((name, i) => name && i !== at && entries.every((r) => DIRECTION.test(String(r[i] || "").trim()))) || "";
}

export function applyMapping(row, headers, mapping, opts = {}) {
  const idx = (name) => headers.indexOf(name);
  const cell = (name) => (idx(name) >= 0 ? row[idx(name)] : "");
  const date = parseCSVDate(cell(mapping.dateCol), opts);
  const payee = (cell(mapping.payeeCol) || "").trim();
  let amount = 0;
  if (mapping.amountMode === "split") {
    const debit = Math.abs(parseCSVAmount(cell(mapping.debitCol)));
    const credit = Math.abs(parseCSVAmount(cell(mapping.creditCol)));
    amount = Number.isNaN(debit) || Number.isNaN(credit) ? NaN : debit > 0 ? debit : -credit;
  } else {
    const raw = parseCSVAmount(cell(mapping.amountCol));
    const word = opts.direction ? String(cell(opts.direction)).trim() : "";
    if (word) amount = /^d/i.test(word) ? Math.abs(raw) : -Math.abs(raw);
    else amount = mapping.signConvention === "pos-expense" ? raw : -raw;
  }
  return { date, payee, amount };
}

export function prepareImportRows(rows, headers, mapping, existingTxs, accountId, creditCards = []) {
  const used = new Set();
  const existing = (existingTxs || []).filter((tx) => tx.accountId === accountId);
  const parsed = [];
  // Rows whose date or amount can't be read are counted and reported, never imported as a guess.
  parsed.rejected = 0;
  const dayFirst = csvDayFirst((rows || []).slice(1), headers, mapping.dateCol);
  const direction = directionColumn(rows, headers, mapping);
  for (const row of (rows || []).slice(1)) {
    const mapped = applyMapping(row, headers, mapping, { dayFirst, direction });
    if (!mapped.date || Number.isNaN(mapped.amount)) { parsed.rejected++; continue; }
    const payee = (mapped.payee || "").trim();
    const amount = Number(mapped.amount) || 0;
    if (!amount) continue;
    const named = toTitleCase(payee);
    const match = existing.find((tx) => tx.date === mapped.date && !used.has(tx.id)
      && signedValue({ creditCards }, tx) < 0 === amount > 0
      && Math.abs(Math.abs(tx.amount) - Math.abs(amount)) < 0.005
      && (tx.originalPayee || tx.payee || "").trim().toLowerCase() === payee.toLowerCase());
    const isDup = !!match;
    if (match) used.add(match.id);
    parsed.push({
      date: mapped.date,
      payee,
      amount,
      categoryId: "",
      duplicate: isDup,
      match: match?.id || "",
      skip: isDup || !named,
    });
  }
  return parsed;
}
