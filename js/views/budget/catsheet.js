// The sheet a tap on a category name opens: its history chart, then this month's figures, average spend, goal and notes.
import { h, btn, openSheet } from "../../ui.js";
import { fmt, monthLabel } from "../../util.js";
import { budgetSnapshot, getGoalMetrics, trailingAvg } from "../../calc.js";
import { goalStatusLine } from "../../goalbadge.js";
import { describeGoal, goalChangeLines } from "../../goalnotes.js";
import { goalFor, goalHistoryLines } from "../../goalhistory.js";
import { goMonthActivity, noteOf, userNote } from "./shared.js";
import { categoryHistoryPanel } from "./cathistory.js";
import { goalNeedOf } from "../../fundone.js";
import { openFundGoal } from "./fundone.js";

export function openCategorySheet(ctx, cat, fns) {
  const { openCategory, openNote } = fns;
  const budget = ctx.budget();
  const month = ctx.month;
  const snap = budgetSnapshot(budget, month);
  const budgeted = Number(budget.monthlyBudgets?.[month]?.[cat.id] || 0);
  const activity = Number(snap.activity[cat.id] || 0);
  const avail = Number(snap.available[cat.id] || 0);
  const metrics = getGoalMetrics(cat, avail, budgeted, month);
  const monthNote = noteOf(budget, month, cat);
  const catNote = userNote(cat);
  const ro = ctx.readOnly();
  const sheet = openSheet({
    title: cat.name,
    closeLabel: "Close",
    body: (sheetHost) => categoryHistoryPanel(ctx, sheetHost, cat, (host) => {
      const fig = (k, v, cls = "") => h("div", { class: "cat-fig" }, h("div", { class: "cat-fig-k", text: k }), h("div", { class: `cat-fig-v ${cls}`, text: v }));
      host.append(h("div", { class: "cat-sheet-k", text: monthLabel(month) }),
        h("div", { class: "cat-figs" },
          fig("Assigned", fmt(budgeted)),
          fig("Activity", fmt(activity)),
          fig("Available", fmt(avail), avail < -0.005 ? "neg" : "")));
      if (!cat.creditCardId) {
        const ta = trailingAvg(budget, cat.id, month);
        if (ta) {
          const over = ta.avg > budgeted + 0.005;
          host.append(h("p", { class: "cat-sheet-line" + (over ? " warn" : ""),
            text: `Average spend over the last ${ta.monthsUsed} month${ta.monthsUsed === 1 ? "" : "s"}: ${fmt(ta.avg)}${over ? `, which is ${fmt(ta.avg - budgeted)} more than assigned` : ""}.` }));
        }
      }
      if (Math.abs(activity) > 0.005) host.append(btn("View this month's activity", { kind: "ghost", onClick: () => { sheet.close(); goMonthActivity(ctx, { categoryId: cat.id }); } }));
      host.append(btn("All transactions in this category", { kind: "ghost", onClick: () => { sheet.close(); ctx.go("transactions", { categoryId: cat.id }, { label: cat.name, nav: ctx.nav, reopen: () => openCategorySheet(ctx, cat, fns) }); } }));
      host.append(h("div", { class: "cat-sheet-k", text: "Goal" }));
      host.append(h("p", { class: "cat-sheet-line", text: goalFor(cat, month)?.type ? describeGoal(goalFor(cat, month)) : "No goal yet." }));
      const status = goalStatusLine(metrics, budgeted);
      if (status) host.append(h("p", { class: "cat-sheet-line muted", text: status }));
      const need = ro ? 0 : goalNeedOf(cat, snap, month);
      if (need > 0.005) host.append(btn(`Fund this goal (${fmt(need)})`, { kind: "primary", onClick: () => { sheet.close(); openFundGoal(ctx, cat); } }));
      const logs = [["Target history", goalHistoryLines(cat)], ["Earlier changes", goalChangeLines(cat).slice().reverse()]];
      for (const [title, lines] of logs) {
        if (lines.length) host.append(h("div", { class: "goal-log" }, h("div", { class: "goal-log-h", text: title }), h("div", { class: "goal-log-b", text: lines.join("\n") })));
      }
      host.append(h("div", { class: "cat-sheet-k", text: "Notes" }));
      if (!monthNote && !catNote) host.append(h("p", { class: "cat-sheet-line muted", text: "No notes." }));
      if (monthNote) host.append(h("p", { class: "cat-sheet-line" }, h("b", { text: "This month: " }), monthNote));
      if (catNote) host.append(h("p", { class: "cat-sheet-line" }, h("b", { text: "Category: " }), catNote));
      if (!ro) {
        host.append(h("div", { class: "btn-row" },
          btn(monthNote ? "Edit this month's note" : "Add a note for this month", { kind: "ghost", onClick: () => { sheet.close(); openNote(ctx, cat); } }),
          btn("Settings", { onClick: () => { sheet.close(); openCategory(ctx, cat); } })));
      }
    }),
  });
}
