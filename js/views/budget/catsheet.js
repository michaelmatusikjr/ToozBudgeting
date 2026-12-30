// The sheet a tap on a category name opens: what's left up top, then Activity, History and Settings tabs.
import { h, btn, openSheet } from "../../ui.js";
import { fmt, fmtSigned, monthLabel, round2 } from "../../util.js";
import { budgetSnapshot, getGoalMetrics, trailingAvg } from "../../calc.js";
import { goalStatusLine } from "../../goalbadge.js";
import { describeGoal } from "../../goalnotes.js";
import { goalFor } from "../../goalhistory.js";
import { displayName } from "../../payees.js";
import { friendlyDate } from "../../friendly.js";
import { openTx, blankTxFilters } from "../transactions.js";
import { openTxDetails } from "../txDetails.js";
import { fmtActivity, noteOf, userNote } from "./shared.js";
import { categoryHistoryPanel } from "./cathistory.js";
import { goalNeedOf } from "../../fundone.js";
import { openFundGoal } from "./fund.js";

/** This month's transactions in the category, newest first, each with the part that counts here. */
export function monthRows(budget, catId, month) {
  const rows = [];
  for (const t of budget.transactions || []) {
    if (String(t.date || "").slice(0, 7) !== month) continue;
    const parts = t.splits ? t.splits.filter((s) => s.categoryId === catId) : (t.categoryId === catId && t.categoryConfirmed !== false ? [t] : []);
    if (!parts.length) continue;
    const sum = parts.reduce((n, p) => n + (t.splits ? Math.abs(Number(p.amount) || 0) * (Number(t.amount) < 0 ? -1 : 1) : Number(p.amount) || 0), 0);
    rows.push({ tx: t, amount: round2(t.type === "income" ? sum : -sum) });
  }
  return rows.sort((a, b) => String(b.tx.date).localeCompare(String(a.tx.date)));
}

export function openCategorySheet(ctx, cat, fns, startTab = "activity") {
  const { categoryForm, openNote } = fns;
  const month = ctx.month;
  const ro = ctx.readOnly();
  let tab = startTab;
  const panes = {};
  const sheet = openSheet({ title: cat.name, closeLabel: "Close", asksIn: ".cat-form", body: () => {} });
  // A tick later: a save closes its sheet just before the new budget is in place.
  const reopen = () => setTimeout(() => {
    const fresh = (ctx.budget()?.categories || []).find((c) => c.id === cat.id);
    if (fresh) openCategorySheet(ctx, fresh, fns, tab);
  });

  const summary = () => {
    const budget = ctx.budget();
    const snap = budgetSnapshot(budget, month);
    const budgeted = Number(budget.monthlyBudgets?.[month]?.[cat.id] || 0);
    const activity = Number(snap.activity[cat.id] || 0);
    const avail = Number(snap.available[cat.id] || 0);
    const box = h("div", { class: "cat-sum" },
      h("div", { class: "cat-sheet-k", text: `Available in ${monthLabel(month)}` }),
      h("div", { class: `cat-left${avail < -0.005 ? " neg" : ""}`, text: fmt(avail) }),
      h("p", { class: "cat-sheet-line muted", text: `Assigned ${fmt(budgeted)} · Activity ${fmtActivity(activity)}` }));
    const goal = goalFor(cat, month);
    if (goal?.type) {
      const status = goalStatusLine(getGoalMetrics(cat, avail, budgeted, month), budgeted);
      box.append(h("p", { class: "cat-sheet-line", text: [describeGoal(goal), status].filter(Boolean).join(". ") }));
    }
    const need = ro ? 0 : goalNeedOf(cat, snap, month);
    if (need > 0.005) box.append(btn(`Fund this goal (${fmt(need)})`, { kind: "primary", onClick: () => sheet.leave(() => openFundGoal(ctx, cat)) }));
    const monthNote = noteOf(budget, month, cat);
    const catNote = userNote(cat);
    if (monthNote) box.append(h("p", { class: "cat-sheet-line" }, h("b", { text: "This month: " }), monthNote));
    if (catNote) box.append(h("p", { class: "cat-sheet-line" }, h("b", { text: "Note: " }), catNote));
    if (!ro) box.append(h("button", { type: "button", class: "cat-note-link", text: monthNote ? "Edit this month's note" : "Add a note for this month", onclick: () => sheet.leave(() => openNote(ctx, cat)) }));
    return box;
  };

  // A tapped transaction is shown first, with Edit; over the Guide that's its card.
  const view = (tx, from) => sheet.leave(() => {
    if (ctx.nav === "guided") ctx.guideTo({ id: "tx", tx: tx.id }, from);
    else openTxDetails(ctx, tx, { onEdit: () => openTx(ctx, tx, { onClose: reopen }), onClose: reopen });
  });

  const activityPane = () => {
    const budget = ctx.budget();
    const rows = monthRows(budget, cat.id, month);
    const box = h("div");
    if (!rows.length) box.append(h("p", { class: "cat-sheet-line muted", text: `Nothing in ${monthLabel(month)} yet.` }));
    for (const { tx, amount } of rows) {
      box.append(h("button", { type: "button", class: "cat-tx", onclick: (e) => view(tx, e.currentTarget.getBoundingClientRect()) },
        h("span", { class: "cat-tx-who" }, h("b", { text: displayName(budget, tx.originalPayee || tx.payee) || "No payee" }), h("small", { class: "muted", text: friendlyDate(tx.date) })),
        h("span", { class: `cat-tx-amt${amount > 0 ? " in" : ""}`, text: fmtSigned(amount) })));
    }
    box.append(btn("All transactions in this category", { kind: "ghost", block: true, onClick: () => sheet.leave(() => {
      if (ctx.nav === "guided") ctx.guideTo({ id: "txlist", f: { ...blankTxFilters(), categoryId: cat.id } });
      else ctx.go("transactions", { categoryId: cat.id }, { label: cat.name, nav: ctx.nav, reopen });
    }) }));
    return box;
  };

  const historyPane = () => {
    const box = h("div");
    categoryHistoryPanel(ctx, box, cat, (host) => {
      if (cat.creditCardId) return;
      const budget = ctx.budget();
      const budgeted = Number(budget.monthlyBudgets?.[month]?.[cat.id] || 0);
      const ta = trailingAvg(budget, cat.id, month);
      if (!ta) return;
      const over = ta.avg > budgeted + 0.005;
      host.append(h("p", { class: "cat-sheet-line" + (over ? " warn" : ""),
        text: `Average spend over the last ${ta.monthsUsed} month${ta.monthsUsed === 1 ? "" : "s"}: ${fmt(ta.avg)}${over ? `, which is ${fmt(ta.avg - budgeted)} more than assigned` : ""}.` }));
    });
    return box;
  };

  const settingsPane = () => {
    const box = h("div", { class: "cat-form" });
    categoryForm(ctx, cat, box, () => sheet.close());
    return box;
  };

  const tabs = [["activity", "Activity", activityPane], ["history", "History", historyPane], ...(ro ? [] : [["settings", "Settings", settingsPane]])];
  const paint = () => {
    const [, , make] = tabs.find(([id]) => id === tab) || tabs[0];
    // A pane is built once, so switching tabs keeps what was typed in Settings.
    const pane = (panes[tab] ||= make());
    sheet.content.replaceChildren(summary(), h("div", { class: "cat-tabs", role: "tablist" }, ...tabs.map(([id, label]) =>
      h("button", { type: "button", role: "tab", "aria-selected": String(tab === id), class: tab === id ? "cat-tab on" : "cat-tab", text: label, onclick: () => { tab = id; paint(); } }))), pane);
  };
  paint();
}
