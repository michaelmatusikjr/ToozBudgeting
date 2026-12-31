// App: alerts (the + button's list and the full sheet), their actions, and the keyboard shortcuts sheet.
import { openConflicts } from "../conflictcard.js";
import { h, toast, btn, confirmModal } from "../ui.js";
import { art } from "../art.js";
import { openCardCover, openCover } from "../views/budget.js";
import { openMoveExtra } from "../views/budget/move.js";
import { fixPayment } from "../views/accounts/extra.js";
import { openMissingSide, openDupes, openFixTransactions, openTxApproval } from "../views/transactions.js";
import { openSuggestions } from "../views/payees.js";
import { openOverrun } from "../views/budget/overrun.js";
import { openWrongAccount } from "../views/transactions/wrongacct.js";
import { ctx } from "../app.js";
import { openBankSync } from "../views/banksyncdetail.js";
import { latestBankSync } from "../activitybank.js";
import { listActivity } from "../account.js";
import { bankOnOpen } from "../banksync.js";
import { alertSummary, canWait } from "../notify.js";
import { monthKey } from "../util.js";
import { syncNow } from "../sync.js";
import { liveTargets } from "../asks.js";
import { askLine } from "../views/asks.js";
import { openAnswer } from "./answer.js";

export function flushPendingTxApprove() {
  const id = ctx.ui.pendingTxApprove;
  if (!id || !ctx.budget() || !ctx.state?.setupComplete) return;
  ctx.ui.pendingTxApprove = null;
  history.replaceState(null, "", "#transactions");
  queueMicrotask(() => openTxApproval(ctx, id));
}

/** A tapped "ran over 3 months" phone notice lands on #overrun/<category id>. */
export function flushPendingOverrun() {
  const id = ctx.ui.pendingOverrun;
  if (!id || !ctx.budget() || !ctx.state?.setupComplete) return;
  ctx.ui.pendingOverrun = null;
  history.replaceState(null, "", `#budget/${ctx.month}`);
  queueMicrotask(() => openOverrun(ctx, id));
}

const SHOWN = 3; // more would push the + menu off a small phone

/** The "to fix" list over the + menu and in the desktop sidebar; red while anything is urgent. With `always`, it stays as the way in even with no alerts. */
export function alertCard(ctx, notes, before, always = false) {
  const { fix, total } = alertSummary(notes);
  if (!total && !always) return null;
  const row = (cls, text, run) => h("button", { type: "button", class: cls, text: `${text} ›`, onclick: (e) => { e.stopPropagation(); before?.(); run(); } });
  const all = () => { ctx.ui.notifOpen = true; ctx.render(); };
  const urgent = (n) => {
    // The money check is no use without its words: they come first, then the month.
    const go = async () => { if (n.kind !== "moneycheck" || await confirmModal({ title: n.title, body: n.body, yes: n.action.label, no: "Close" })) runAlertAction(ctx, n); };
    const b = row("fix-row", "", go);
    b.replaceChildren(h("span", { text: n.title }), h("span", { class: "fix-go", "aria-hidden": "true", text: "Fix" }));
    return b;
  };
  return h("div", { class: fix.length ? "fix-card urgent" : "fix-card" },
    fix.length ? h("div", { class: "fix-h", text: fix.length === 1 ? "Needs fixing" : `${fix.length} need fixing` }) : null,
    ...fix.slice(0, SHOWN).map(urgent),
    row("fix-row fix-all", total ? `All alerts (${total})` : "No alerts", all),
  );
}

/** A tapped bank sync notice lands on #banksync/<budget id>: the Budget tab with that sync's details in front. */
export function flushPendingBankSync() {
  const id = ctx.ui.pendingBankSync;
  if (id == null || !ctx.budget() || !ctx.state?.setupComplete) return;
  ctx.ui.pendingBankSync = null;
  history.replaceState(null, "", `#budget/${ctx.month}`);
  queueMicrotask(async () => {
    try {
      if (id && ctx.state.budgets.some((b) => b.id === id) && ctx.state.activeBudgetId !== id) ctx.commit({ ...ctx.state, activeBudgetId: id }, { undo: false });
      await bankOnOpen(ctx, { force: true }); // the details exist once this device has applied the sync
      const budgetId = ctx.budget().id;
      const ev = latestBankSync((await listActivity(budgetId)).events);
      if (!ev) { toast("That bank sync’s details aren’t available."); return; }
      openBankSync(ctx, { ...ev, budgetId });
    } catch { toast("Couldn’t load that bank sync. Try again in a moment."); }
  });
}

/** A tapped hand-off notice lands on #ask/<budget id>/<item key>. */
export function flushPendingAsk() {
  const to = ctx.ui.pendingAsk;
  if (!to || !ctx.budget() || !ctx.state?.setupComplete) return;
  ctx.ui.pendingAsk = null;
  history.replaceState(null, "", `#budget/${ctx.month}`);
  queueMicrotask(async () => {
    try { await syncNow(ctx); } catch { /* offline: use what this device has */ }
    if (ctx.state.budgets.some((b) => b.id === to.budgetId) && ctx.state.activeBudgetId !== to.budgetId) await ctx.commit({ ...ctx.state, activeBudgetId: to.budgetId }, { undo: false });
    openAnswer(ctx, to.key);
  });
}

/** "Ask someone" for each thing an alert covers (an overspend alert covers several categories). */
function askLines(ctx, n, close) {
  if (canWait(n) && !n.asked) return [];
  const live = [...liveTargets(ctx.budget()).values()];
  const mine = n.kind === "overspend" ? live.filter((t) => t.cat && t.type === "over" && t.month === n.targetMonth) : live.filter((t) => t.key === n.id);
  return mine.map((t) => askLine(ctx, t.key, { label: mine.length > 1 ? `Ask someone about ${t.cat.name}` : "Ask someone", before: close }));
}

export function runAlertAction(ctx, n) {
  if (n.kind === "ask") {
    openAnswer(ctx, n.askKey);
    return;
  }
  if (n.kind === "conflict") { openConflicts(ctx); return; }
  if (n.kind === "unconfirmed") {
    openFixTransactions(ctx);
    return;
  }
  if (n.kind === "merge") {
    openSuggestions(ctx);
    return;
  }
  if (n.kind === "overspend") {
    const mk = n.targetMonth || String(n.id || "").split(":")[1];
    if (mk) ctx.month = mk;
    ctx.go("budget");
    queueMicrotask(() => openCover(ctx, mk || ctx.month));
    return;
  }
  if (n.kind === "overrun") {
    ctx.go("budget");
    queueMicrotask(() => openOverrun(ctx, n.catId));
    return;
  }
  if (n.kind === "wrongacct") {
    openWrongAccount(ctx, n.typedId, n.bankTxId);
    return;
  }
  if (n.kind === "moneycheck") {
    if (n.targetMonth) ctx.month = n.targetMonth;
    ctx.go("budget");
    return;
  }
  if (n.kind === "payment") {
    const id = String(n.id || "").replace(/^payment:/, "");
    const tx = (ctx.budget().transactions || []).find((t) => t.id === id);
    if (tx) openMissingSide(ctx, tx);
    else toast("That payment is already matched");
    return;
  }
  if (n.kind === "cc") {
    openCardCover(ctx, String(n.id || "").replace(/^cc:/, ""), n.targetMonth);
    return;
  }
  if (n.pays) return void fixPayment(ctx, n);
  if (n.kind === "extra") {
    ctx.month = monthKey();
    ctx.go("budget");
    queueMicrotask(() => openMoveExtra(ctx, n.cardId));
    return;
  }
  if (n.kind === "reconcile") {
    const id = String(n.id || "").split(":")[1];
    ctx.ui.focusAccount = id;
    ctx.go("accounts");
    return;
  }
  if (n.kind === "fuzzy" || n.dupes) {
    ctx.go("transactions");
    queueMicrotask(() => openDupes(ctx));
  }
}

const ALERT_GROUP = { ask: "Asked of you", merge: "Payees", unconfirmed: "Transactions", fuzzy: "Transactions", wrongacct: "Transactions", overspend: "Budget", overrun: "Budget", moneycheck: "Budget", payment: "Credit cards", cc: "Credit cards", extrafix: "Credit cards", reconcile: "Accounts" };
const LATER = "When you have time";
const groupOf = (n) => (canWait(n) ? LATER : ALERT_GROUP[n.kind] || "Other");
/** Alerts in the panel are grouped by what they are about, in the order the first of each appears. */
function alertGroups(notes) {
  const out = [];
  for (const n of notes) {
    const label = groupOf(n);
    (out.find((g) => g.label === label) || out[out.push({ label, notes: [] }) - 1]).notes.push(n);
  }
  return out.sort((a, b) => (a.label === LATER) - (b.label === LATER));
}

export function renderNotifPanel(ctx, notes) {
  const close = () => { ctx.ui.notifOpen = false; ctx.ui.expandedNotifId = null; ctx.render(); };
  const overlay = h("div", { class: "notif-overlay", onclick: (e) => { if (e.target === overlay) close(); } });
  const modal = h("div", { class: "notif-modal", role: "dialog", "aria-modal": "true", "aria-label": "Alerts" });
  const title = `🔔 Alerts${notes.length ? ` (${notes.length})` : ""}`;
  modal.append(h("div", { class: "notif-head" },
    h("div", { class: "notif-title", text: title }),
    h("button", { class: "notif-close sheet-close", type: "button", "aria-label": "Close", onclick: close }, art("close")),
  ));
  if (!notes.length) {
    modal.append(h("div", { class: "notif-empty" },
      h("div", { class: "notif-empty-ico", text: "✅" }),
      h("div", { text: "No active notifications" }),
    ));
  } else {
    const list = h("div", { class: "notif-list" });
    const closed = (ctx.ui.notifClosed ||= new Set());
    const groups = alertGroups(notes);
    const sections = new Map();
    const hostFor = (n) => {
      if (groups.length < 2 && groups[0].label !== LATER) return list;
      const label = groupOf(n);
      if (!sections.has(label)) {
        const count = groups.find((g) => g.label === label).notes.length;
        const open = !closed.has(label);
        const sec = h("div", { class: "notif-sec" },
          h("button", { class: "notif-sec-h", type: "button", "aria-expanded": String(open), onclick: () => { if (open) closed.add(label); else closed.delete(label); ctx.render(); } },
            h("span", { text: label }), h("span", { class: "notif-sec-n", text: String(count) }), art(open ? "chevU" : "chevD")));
        sections.set(label, sec);
        list.append(sec);
      }
      return closed.has(label) ? null : sections.get(label);
    };
    [...notes].sort((a, b) => canWait(a) - canWait(b)).forEach((n, i) => {
      const expanded = ctx.ui.expandedNotifId === n.id;
      const host = hostFor(n);
      if (!host) return;
      const row = h("div", { class: "notif-item" + (i < notes.length - 1 ? " split" : "") });
      row.append(h("button", {
        class: "notif-row" + (expanded ? " on" : ""),
        type: "button",
        onclick: () => { ctx.ui.expandedNotifId = expanded ? null : n.id; ctx.render(); },
      },
        h("span", { class: "notif-ico", text: n.icon || "🔔" }),
        h("div", { class: "notif-main" },
          h("div", { class: "notif-subject", text: n.title }),
          n.tag ? h("div", { class: "notif-tag", text: n.tag }) : null,
        ),
        h("span", { class: "notif-chev", text: expanded ? "▲" : "▼" }),
      ));
      if (expanded) {
        const detail = h("div", { class: "notif-detail" },
          n.body ? h("div", { class: "notif-text", text: n.body }) : null,
        );
        if (n.items?.length) {
          const items = h("div", { class: "notif-items" });
          for (const item of n.items) {
            if (item.more) {
              items.append(h("div", { class: "notif-more", text: item.label }));
              continue;
            }
            items.append(h("button", {
              class: "notif-subitem",
              type: "button",
              onclick: () => { close(); if (item.txId) openTxApproval(ctx, item.txId); else item.onClick?.(ctx, item); },
              text: item.label,
            }));
          }
          detail.append(items);
        }
        if (n.action) {
          detail.append(btn(n.action.label, {
            kind: "primary",
            onClick: () => { close(); runAlertAction(ctx, n); },
          }));
        }
        detail.append(...askLines(ctx, n, close).filter(Boolean));
        row.append(detail);
      }
      host.append(row);
    });
    modal.append(list);
  }
  overlay.append(modal);
  return overlay;
}

export function renderShortcuts(ctx) {
  const close = () => { ctx.ui.showShortcuts = false; ctx.render(); };
  const rows = [
    { heading: "Navigation" },
    { keys: ["G", "B"], desc: "Go to Budget" },
    { keys: ["G", "T"], desc: "Go to Transactions" },
    { keys: ["G", "A"], desc: "Go to Accounts" },
    { keys: ["G", "P"], desc: "Go to Payees" },
    { keys: ["G", "S"], desc: "Go to Settings" },
    { heading: "Budget" },
    { keys: ["←"], desc: "Previous month" },
    { keys: ["→"], desc: "Next month" },
    { heading: "Transactions" },
    { keys: ["N"], desc: "New transaction" },
    { keys: ["/"], desc: "Focus search" },
    { heading: "General" },
    { keys: ["⌘", "Z"], desc: "Undo" },
    { keys: ["⌘", "⇧", "Z"], desc: "Redo" },
    { keys: ["Esc"], desc: "Close modal / panel" },
    { keys: ["?"], desc: "Show this help" },
  ];
  const overlay = h("div", { class: "notif-overlay", onclick: (e) => { if (e.target === overlay) close(); } });
  const modal = h("div", { class: "notif-modal sc-modal", role: "dialog", "aria-modal": "true", "aria-label": "Keyboard shortcuts" });
  modal.append(h("div", { class: "notif-head" },
    h("div", { class: "notif-title", text: "Keyboard shortcuts" }),
    h("button", { class: "notif-close sheet-close", type: "button", "aria-label": "Close", onclick: close }, art("close")),
  ));
  rows.forEach((row, i) => {
    if (row.heading) {
      modal.append(h("div", { class: "sc-h" + (i === 0 ? " first" : ""), text: row.heading }));
    } else {
      modal.append(h("div", { class: "sc-row" },
        h("span", { class: "sc-desc", text: row.desc }),
        h("div", { class: "sc-keys" }, ...row.keys.map((k) => h("kbd", { class: "sc-key", text: k }))),
      ));
    }
  });
  modal.append(h("div", { class: "sc-note", text: "G-prefix shortcuts have a 1-second window" }));
  overlay.append(modal);
  return overlay;
}
