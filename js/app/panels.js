// App: the alerts panel (bell), its actions, and the keyboard shortcuts sheet.
import { h, toast, btn } from "../ui.js";
import { art } from "../art.js";
import { openCover } from "../views/budget.js";
import { openMissingSide, openDupes, openTxApproval } from "../views/transactions.js";
import { openSuggestions } from "../views/payees.js";
import { openOverrun } from "../views/budget/overrun.js";
import { openWrongAccount } from "../views/transactions/wrongacct.js";
import { ctx } from "../app.js";
import { renderInboxTab, openBankTx } from "./inboxpanel.js";
import { unreadCount, inboxLoaded } from "../inbox.js";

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

export function makeBell(ctx, notes) {
  const n = inboxLoaded() ? notes.length + unreadCount() : 0; // no count until the inbox has loaded
  return h("button", {
    class: n ? "hdr-bell has" : "hdr-bell",
    type: "button",
    "aria-label": n ? `${n} notification${n === 1 ? "" : "s"}` : "Notifications",
    onclick: () => {
      ctx.ui.notifOpen = !ctx.ui.notifOpen;
      ctx.ui.expandedNotifId = ctx.ui.notifOpen ? ctx.ui.expandedNotifId : null;
      ctx.ui.notifTab = null; ctx.ui.notifRead = false;
      ctx.render();
    },
  }, art("bell"), n ? h("span", { class: "hdr-bell-n", text: String(n) }) : null);
}

/** A tapped phone notice for a bank transaction lands on #tx/<bank id>/open. */
export function flushPendingBankTx() {
  const id = ctx.ui.pendingBankTx;
  if (!id || !ctx.budget() || !ctx.state?.setupComplete) return;
  ctx.ui.pendingBankTx = null;
  history.replaceState(null, "", "#transactions");
  queueMicrotask(() => openBankTx(ctx, id));
}

function runAlertAction(ctx, n) {
  if (n.kind === "unconfirmed") {
    const ids = (n.items || []).map((i) => i.txId).filter(Boolean);
    if (ids.length === 1) openTxApproval(ctx, ids[0]);
    else ctx.go("transactions", { attention: true });
    return;
  }
  if (n.kind === "merge") {
    ctx.go("payees");
    queueMicrotask(() => openSuggestions(ctx));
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
    const cardId = String(n.id || "").replace(/^cc:/, "");
    ctx.ui.flashCatId = (ctx.budget().categories || []).find((c) => c.creditCardId === cardId)?.id || null;
    ctx.go("budget");
    return;
  }
  if (n.kind === "reconcile") {
    const id = String(n.id || "").replace(/^recon:/, "");
    ctx.ui.focusAccount = id;
    ctx.go("accounts");
    return;
  }
  if (n.kind === "fuzzy") {
    ctx.go("transactions");
    queueMicrotask(() => openDupes(ctx));
  }
}

const ALERT_GROUP = { merge: "Payees", unconfirmed: "Transactions", fuzzy: "Transactions", wrongacct: "Transactions", overspend: "Budget", overrun: "Budget", moneycheck: "Budget", payment: "Credit cards", cc: "Credit cards", reconcile: "Accounts" };
/** Alerts in the panel are grouped by what they are about, in the order the first of each appears. */
function alertGroups(notes) {
  const out = [];
  for (const n of notes) {
    const label = ALERT_GROUP[n.kind] || "Other";
    (out.find((g) => g.label === label) || out[out.push({ label, notes: [] }) - 1]).notes.push(n);
  }
  return out;
}

export function renderNotifPanel(ctx, notes) {
  const close = () => { ctx.ui.notifOpen = false; ctx.ui.expandedNotifId = null; ctx.ui.notifTab = null; ctx.ui.notifRead = false; ctx.render(); };
  const overlay = h("div", { class: "notif-overlay", onclick: (e) => { if (e.target === overlay) close(); } });
  const modal = h("div", { class: "notif-modal", role: "dialog", "aria-modal": "true", "aria-label": "Notifications" });
  const unread = unreadCount();
  const total = notes.length + unread;
  const title = `🔔 Notifications${total ? ` (${total})` : ""}`;
  const tab = ctx.ui.notifTab || (!notes.length && unread ? "tx" : "alerts");
  modal.append(h("div", { class: "notif-head" },
    h("div", { class: "notif-title", text: title }),
    h("button", { class: "notif-close sheet-close", type: "button", "aria-label": "Close", onclick: close }, art("close")),
  ));
  const tabBtn = (id, label, n) => h("button", { class: "inb-tab" + (tab === id ? " on" : ""), type: "button", role: "tab", "aria-selected": String(tab === id),
    onclick: () => { ctx.ui.notifTab = id; ctx.ui.notifRead = false; ctx.render(); } }, label, n ? h("span", { class: "inb-n", text: String(n) }) : null);
  modal.append(h("div", { class: "inb-tabs", role: "tablist" }, tabBtn("alerts", "Alerts", notes.length), tabBtn("tx", "Transactions", unread)));
  if (tab === "tx") {
    renderInboxTab(ctx, modal, close);
  } else if (!notes.length) {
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
      if (groups.length < 2) return list;
      const label = ALERT_GROUP[n.kind] || "Other";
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
    notes.forEach((n, i) => {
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
