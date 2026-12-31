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
import { catMoves, catActivity, moveLabel, moveRows, moveEntryOf } from "../../movelog.js";
import { formatTime } from "../../time.js";
import { account, listActivity } from "../../account.js";
import { fmtActivity, noteOf, userNote } from "./shared.js";
import { categoryHistoryPanel } from "./cathistory.js";
import { goalNeedOf } from "../../fundone.js";
import { openFundGoal } from "./fund.js";

const DAY = 864e5;

// Older lines don't carry a name; the shared activity log may, and only an owner can read it.
async function loggedBy(budget, entry) {
  try {
    const at = Date.parse(entry.ts);
    if (!at || !(await account())?.token) return "";
    const page = await listActivity(budget.id, { target: budget.id, from: at - 60000, to: at + DAY, limit: 100 });
    return (page.events || []).find((ev) => moveEntryOf(ev.after)?.id === entry.id)?.person || "";
  } catch { return ""; }
}

function moveDetails(budget, cat, month, { entry, amount }, host) {
  const out = amount < 0;
  const rows = moveRows(budget, { ...entry, month, entries: (entry.entries || []).filter((r) => (out ? r.from : r.to) === cat.id && (r[out ? "fromMonth" : "toMonth"] || entry.month) === month)
    .map((r) => ({ ...r, fromMonth: r.fromMonth || entry.month, toMonth: r.toMonth || entry.month })) });
  const who = h("span", { text: entry.by?.name || "Looking it up…" });
  const fact = (k, v) => h("p", {}, h("span", { class: "muted", text: `${k} ` }), v);
  host.append(
    ...rows.map((r) => fact(out ? "To" : "From", `${out ? r.to : r.from} · ${fmt(r.amount)}`)),
    fact("Moved by", who),
    fact("When", entry.ts ? formatTime(entry.ts, { year: undefined }) : "Not recorded"),
    fact("Kind", `${moveLabel(entry.type)}${entry.undone ? " (undone later)" : ""} in ${monthLabel(month)}`),
  );
  if (!entry.by?.name) loggedBy(budget, entry).then((name) => { who.textContent = name || "Not recorded"; });
}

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
    const snap = budgetSnapshot(budget, month);
    // A card's payment category also moves with card spending, so a running balance there would be wrong.
    const running = !cat.creditCardId;
    const { lines, start } = catActivity(monthRows(budget, cat.id, month), catMoves(budget, cat.id, month), Number(snap.available[cat.id] || 0));
    const box = h("div");
    if (!lines.length) box.append(h("p", { class: "cat-sheet-line muted", text: `Nothing in ${monthLabel(month)} yet.` }));
    const row = (title, date, amount, balance, onclick) => h("button", { type: "button", class: "cat-tx", onclick },
      h("span", { class: "cat-tx-who" }, h("b", { text: title }), h("small", { class: "muted", text: date })),
      h("span", { class: "cat-tx-nums" },
        h("span", { class: `cat-tx-amt${amount > 0 ? " in" : ""}`, text: fmtSigned(amount) }),
        running ? h("small", { class: "cat-tx-bal muted", text: `Balance ${fmt(balance)}` }) : null));
    for (const l of lines) {
      if (l.tx) {
        box.append(row(displayName(budget, l.tx.originalPayee || l.tx.payee) || "No payee", friendlyDate(l.tx.date), l.amount, l.balance, (e) => view(l.tx, e.currentTarget.getBoundingClientRect())));
        continue;
      }
      const more = h("div", { class: "cat-move", hidden: true });
      const line = row(l.amount > 0 ? "Money in" : "Money out", l.date ? friendlyDate(l.date) : "", l.amount, l.balance, () => {
        more.hidden = !more.hidden;
        line.setAttribute("aria-expanded", String(!more.hidden));
        if (!more.hidden && !more.childElementCount) moveDetails(budget, cat, month, l, more);
      });
      line.setAttribute("aria-expanded", "false");
      box.append(line, more);
    }
    if (running && lines.length && Math.abs(start) > 0.004) {
      box.append(h("div", { class: "cat-tx cat-start" }, h("span", { class: "muted", text: "Starting balance" }), h("span", { class: "cat-tx-amt", text: fmt(start) })));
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
