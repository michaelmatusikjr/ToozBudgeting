// Payees: what each "Remove or reset" list in Settings › Budgets › Payees holds, and resetting one item. Pure, so Node tests load it.
import { fixApostropheCaps } from "../../util.js";
import { touch, unmergeOriginal } from "../../mutate.js";
import { payeeStatus } from "./status.js";

const shown = (p) => fixApostropheCaps(p.canonicalName || p.name);
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

/** Pairs of payees the person said aren't the same store. */
export function notCombinedList(budget) {
  return (budget.rejectedMerges || []).map((key) => ({ key, names: String(key).split("|||").filter(Boolean).map(fixApostropheCaps) }));
}

/** Each combined or renamed name, with the bank names it stands for. */
export function combinedList(budget) {
  const map = new Map();
  for (const p of budget.payees || []) {
    if (!p.canonicalName || p.canonicalName === p.name) continue;
    const name = shown(p);
    if (!map.has(name)) map.set(name, []);
    map.get(name).push(p.name);
  }
  return [...map].map(([name, originals]) => ({ name, originals: originals.sort() })).sort(byName);
}

/** Each payee (by the name it shows) that fills in a category, with its line ("Default · Groceries"). */
export function categoryList(budget) {
  const names = new Set();
  for (const p of budget.payees || []) if (p.defaultCategoryId || p.suggestedCategoryId) names.add(shown(p));
  return [...names].map((name) => ({ name, text: payeeStatus(budget, name).text })).sort(byName);
}

export function wordList(budget) {
  return budget.mergeExcludeWords || ["TST*"];
}

export function allowCombine(budget, key) {
  return touch(budget, { rejectedMerges: (budget.rejectedMerges || []).filter((k) => k !== key) });
}

export function undoCombined(budget, name) {
  let b = budget;
  for (const p of budget.payees || []) if (p.canonicalName && p.canonicalName !== p.name && shown(p) === name) b = unmergeOriginal(b, p.name);
  return b;
}

export function clearPayeeCategory(budget, name) {
  return touch(budget, {
    payees: (budget.payees || []).map((p) => shown(p) === name ? { ...p, defaultCategoryId: "", suggestedCategoryId: "" } : p),
  });
}

export function removeWord(budget, word) {
  return touch(budget, { mergeExcludeWords: wordList(budget).filter((w) => w !== word) });
}
