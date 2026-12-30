// Finds the entries in a bank file: past a summary on top, without headings, or split by ; or tabs.
import { guessColumnMapping, parseCSV, parseCSVAmount, parseCSVDate } from "./csv.js";

const LOOK = 60;
const text = (c) => String(c ?? "").trim();
const isDate = (c) => !!text(c) && !!parseCSVDate(text(c));
const isMoney = (c) => /\d/.test(text(c)) && !isDate(c) && Number.isFinite(parseCSVAmount(c));
const filled = (row) => row.filter((c) => text(c)).length;
const isHeading = (row) => filled(row) >= 3 && !row.some((c) => isDate(c) || isMoney(c));
const named = (m) => !!(m.dateCol && m.payeeCol && (m.amountMode === "split" || m.amountCol));

function common(rows, test) {
  const n = new Map();
  for (const r of rows) r.forEach((c, i) => { if (test(c, r, i)) n.set(i, (n.get(i) || 0) + 1); });
  return [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? -1;
}

function tableIn(rows) {
  const top = rows.slice(0, LOOK);
  const known = top.findIndex((r) => isHeading(r) && named(guessColumnMapping(r)));
  if (known >= 0) return { rows: rows.slice(known), named: true };
  const dates = common(rows, isDate);
  const entry = (r) => isDate(r[dates]) && filled(r) >= 3 && r.some(isMoney);
  const first = dates < 0 ? -1 : rows.findIndex(entry);
  if (first < 0) return null;
  const heading = rows.slice(0, first).findLastIndex(isHeading);
  if (heading >= 0) return { rows: rows.slice(heading), named: true };
  const width = Math.max(...rows.slice(first).map((r) => r.length));
  return { rows: [Array.from({ length: width }, (_, i) => `Column ${i + 1}`), ...rows.slice(first)], named: false };
}

/** Headings first, then the entries. Without headings (named false) the columns are Column 1, 2, 3. */
export function readBankFile(src) {
  const plain = parseCSV(src);
  let best = tableIn(plain);
  for (const sep of best ? [] : [";", "\t"]) best ||= tableIn(parseCSV(src, sep));
  return best || { rows: plain, named: true };
}

export function columnLabel(rows, name) {
  if (!/^Column \d+$/.test(name)) return name;
  const at = rows[0].indexOf(name);
  const sample = text(rows.slice(1).find((r) => text(r[at]))?.[at]);
  return sample ? `${name}: ${sample.length > 28 ? `${sample.slice(0, 27)}…` : sample}` : `${name}: empty`;
}

/** The columns by what is in them. */
export function guessByContent(rows) {
  const names = rows[0];
  const body = rows.slice(1, 1 + LOOK * 4).filter((r) => r.some(isDate));
  const share = (test) => names.map((_, i) => body.filter((r) => test(r[i])).length / (body.length || 1));
  const datey = share(isDate);
  const date = datey.findIndex((s) => s === Math.max(...datey) && s > 0.5);
  const sums = names.map((_, i) => i).filter((i) => {
    const cells = body.map((r) => text(r[i])).filter(Boolean);
    return i !== date && cells.length && cells.every((c) => isMoney(c)) && cells.some((c) => /[.,]\d{1,2}\b|^[-(]|-$/.test(c));
  });
  const both = (a, b) => body.some((r) => parseCSVAmount(r[a]) && parseCSVAmount(r[b]));
  const every = (a, b) => body.every((r) => text(r[a]) || text(r[b]));
  const pair = sums.flatMap((a) => sums.filter((b) => b > a).map((b) => [a, b])).find(([a, b]) => !both(a, b) && every(a, b));
  // Names differ from row to row and are the longer words.
  const words = names.map((_, i) => {
    const kinds = new Set(i === date || sums.includes(i) ? [] : body.map((r) => text(r[i])).filter((c) => /[a-z]{2}/i.test(c) && !isDate(c)));
    return kinds.size && kinds.size + Math.min(1, [...kinds].join("").length / kinds.size / 100);
  });
  const payee = words.indexOf(Math.max(...words));
  const col = (i) => names[i] || "";
  return {
    dateCol: col(date), payeeCol: Math.max(...words) > 0 ? col(payee) : "", signConvention: "neg-expense",
    ...(pair ? { amountMode: "split", debitCol: col(pair[0]), creditCol: col(pair[1]), amountCol: "" } : { amountMode: "single", amountCol: col(sums[0]), debitCol: "", creditCol: "" }),
  };
}
