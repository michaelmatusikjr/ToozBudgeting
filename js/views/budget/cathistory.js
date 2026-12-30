// History for one category or one group: assigned and spent per month, with what was available at month end.
import { h, openSheet } from "../../ui.js";
import { fmt, monthKey, monthLabelShort, nextMonth, round2 } from "../../util.js";
import { available, budgetStart, furthestMonth, inflowsOf, spentByMonthCat } from "../../calc.js";
import { historyPanel } from "./history.js";

/** One row per month for the given categories added together. Spent is the category's activity (refunds count against it). */
export function categoryHistoryData(budget, catIds, today = monthKey()) {
  const start = budgetStart(budget) || today;
  const end = [furthestMonth(budget, today), today].sort().pop();
  const mb = budget.monthlyBudgets || {};
  const inf = inflowsOf(budget);
  const spent = spentByMonthCat(budget, mb);
  const ids = [...catIds];
  const rows = [];
  let mk = start;
  let guard = 0;
  while (mk <= end && guard < 4000) {
    let assigned = 0, sp = 0, avail = 0;
    for (const id of ids) {
      assigned += Number(mb[mk]?.[id] || 0);
      sp += Number(spent[mk]?.[id] || 0);
      avail += available(budget, id, mk, mb, inf);
    }
    rows.push({ month: mk, label: monthLabelShort(mk), assigned: round2(assigned), spent: round2(sp), available: round2(avail) });
    mk = nextMonth(mk);
    guard++;
  }
  return rows;
}

export function categorySpec(name) {
  return {
    aria: `${name} history`,
    bars: [["assigned", "Assigned", "var(--good)"], ["spent", "Spent", "var(--danger)"]],
    line: ["available", "Available"],
    sum: ["assigned", "spent"],
    listTitle: "Month by month",
    card: (row) => ({
      head: ["Available ", fmt(row.available)],
      meta: [`Assigned: ${fmt(row.assigned)}`, `Spent: ${fmt(row.spent)}`],
    }),
  };
}

/** The chart and month list for one category, drawn into a sheet; `after` adds the sheet's own figures under the chart. */
export function categoryHistoryPanel(ctx, host, cat, after) {
  const spec = { ...categorySpec(cat.name), listTitle: null, table: [["assigned", "Assigned"], ["spent", "Spent"]] };
  historyPanel(ctx, host, categoryHistoryData(ctx.budget(), [cat.id]), spec, { after });
}

/** Archived categories stay in so past months still add up. */
export function openGroupHistory(ctx, group) {
  const budget = ctx.budget();
  const ids = (budget.categories || []).filter((c) => c.groupId === group.id).map((c) => c.id);
  openSheet({
    title: `📈 ${group.name} history`,
    body: (host) => {
      if (!ids.length) { host.append(h("p", { class: "muted", text: "This group has no categories yet." })); return; }
      historyPanel(ctx, host, categoryHistoryData(budget, ids), categorySpec(group.name));
    },
  });
}
