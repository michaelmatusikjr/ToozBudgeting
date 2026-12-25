// Payees: each payee's category line, the list filter and the mode change. Pure, so Node tests load it.
import { payeeCategoryState } from "../../payees.js";
import { setPayeeCategory } from "../../mutate.js";
import { RTA } from "../../util.js";

export const PAYEE_FILTERS = [["all", "All"], ["none", "None"], ["suggested", "Suggested"]];

/** What a payee's row says: its mode, its category and the line under its name. */
export function payeeStatus(budget, name) {
  const { mode, catId } = payeeCategoryState(budget, name);
  if (mode === "none") return { mode, catId: "", text: "No category" };
  const cat = catId === RTA ? { name: "Ready to Assign" } : (budget.categories || []).find((c) => c.id === catId);
  return { mode, catId, text: `Suggested · ${cat ? cat.name : "Deleted category"}` };
}

/** How many payees are in each filter, keyed like PAYEE_FILTERS. */
export function countByMode(statuses) {
  const n = { all: 0, none: 0, suggested: 0 };
  for (const s of statuses) { n.all++; n[s.mode]++; }
  return n;
}

export function setPayeeMode(budget, name, mode, catId) {
  return setPayeeCategory(budget, name, mode === "none" ? "" : catId || "");
}

/** Categories a payee can fill in: open, not a card payment, plus the one it has now even if archived. */
export function payeeCategoryOptions(budget, currentId) {
  const opts = [{ value: RTA, label: "Ready to Assign" }];
  for (const g of budget.categoryGroups || []) {
    for (const c of (budget.categories || []).filter((c) => c.groupId === g.id && !c.archived && !c.creditCardId)) {
      opts.push({ value: c.id, label: c.name, group: g.name });
    }
  }
  const cur = currentId && currentId !== RTA && !opts.some((o) => o.value === currentId) && (budget.categories || []).find((c) => c.id === currentId);
  if (cur) opts.unshift({ value: cur.id, label: cur.name });
  return opts;
}

export const MODE_HELP = {
  none: "Nothing is filled in. You pick the category on each transaction.",
  suggested: (cat) => `${cat} is filled in. Bank and imported transactions wait for you to confirm it.`,
  pick: "Pick a category to turn this on.",
};
