// App: the bell's Transactions tab (pushed bank transactions): unread list, mark read, and the Read sheet.
import { h, toast } from "../ui.js";
import { art } from "../art.js";
import { findBankTx } from "../bankmap.js";
import { openTxDetails } from "../views/txDetails.js";
import { inboxItems, unreadItems, markRead } from "../inbox.js";
import { namer, payeeNames } from "../txInfo.js";
import { displayName } from "../payees.js";
import { friendlyDate } from "../friendly.js";
import { amtPill, updateEls } from "../bankpills.js";

const day = (ts) => new Date(ts).toLocaleDateString([], { month: "short", day: "numeric" });

/** A tapped phone notice lands on #tx/<bank id>/open; tapping a row in the bell does the same. */
export function openBankTx(ctx, plaidId) {
  const tx = plaidId && ctx.budget() ? findBankTx(ctx.budget(), plaidId) : null;
  if (tx) { ctx.go("transactions"); queueMicrotask(() => openTxDetails(ctx, tx)); return; }
  ctx.go("transactions");
  if (plaidId) toast("That transaction isn’t in this budget yet.");
}

/** Account (as named in this budget), the transaction's own date, then what the bank sync did. Pushes the app can't match to a transaction keep their text. */
function detailLines(ctx, n) {
  const budget = ctx.budget();
  const tx = n.plaidId && budget ? findBankTx(budget, n.plaidId) : null;
  if (!tx) return [h("div", { class: "notif-tag", text: [n.body, day(n.ts)].filter(Boolean).join(" · ") })];
  const nm = namer(budget);
  const lines = [h("div", { class: "notif-tag", text: nm.account(tx.accountId) || "" }), h("div", { class: "notif-tag", text: friendlyDate(tx.date) })];
  if (n.kind === "updated" || n.kind === "confirmed") lines.push(...updateEls({ c: n.kind === "updated" ? n.c : [], f: n.c?.length ? ["x"] : [] }, nm));
  return lines;
}

export function renderInboxTab(ctx, modal, close) {
  const readView = !!ctx.ui.notifRead;
  const list = readView ? inboxItems().filter((i) => i.read) : unreadItems();
  const bar = h("div", { class: "inb-bar" });
  if (readView) {
    bar.append(h("button", { class: "inb-link", type: "button", onclick: () => { ctx.ui.notifRead = false; ctx.render(); }, text: "‹ Back" }),
      h("span", { class: "inb-cap", text: "Read" }));
  } else {
    bar.append(
      h("button", { class: "inb-link", type: "button", disabled: !list.length, onclick: () => markRead("all"), text: "Mark all read" }),
      h("button", { class: "inb-link", type: "button", onclick: () => { ctx.ui.notifRead = true; ctx.render(); }, text: `Read (${inboxItems().filter((i) => i.read).length}) ›` }),
    );
  }
  modal.append(bar);
  if (!list.length) {
    modal.append(h("div", { class: "notif-empty" }, h("div", { class: "notif-empty-ico", text: "✅" }),
      h("div", { text: readView ? "Nothing read yet" : "No unread transactions" })));
    return;
  }
  const host = h("div", { class: "notif-list" });
  list.forEach((n, i) => {
    const tx = n.plaidId && ctx.budget() ? findBankTx(ctx.budget(), n.plaidId) : null;
    const open = () => { if (!n.read) markRead([n.id]); close(); openBankTx(ctx, n.plaidId); };
    host.append(h("div", { class: "notif-item inb-item" + (n.read ? " read" : "") + (i < list.length - 1 ? " split" : "") },
      h("button", { class: "notif-row", type: "button", onclick: open },
        n.read ? null : h("span", { class: "inb-dot", "aria-label": "Unread" }),
        h("div", { class: "notif-main" },
          h("div", { class: "notif-subject", text: tx ? payeeNames(ctx.budget(), tx).shown || n.title : (ctx.budget() && displayName(ctx.budget(), n.title)) || n.title }),
          ...detailLines(ctx, n)),
        tx ? amtPill(tx.amount) : null),
      n.read ? null : h("button", { class: "inb-check", type: "button", "aria-label": "Mark read", title: "Mark read", onclick: () => markRead([n.id]) }, "✓"),
    ));
  });
  modal.append(host);
}
