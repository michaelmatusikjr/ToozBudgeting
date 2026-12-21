// Activity → a bank sync: the transactions it added, then the ones it updated (and removed), each tappable to edit.
import { h, openSheet } from "../ui.js";
import { fmt } from "../util.js";
import { namer, payeeNames } from "../txInfo.js";
import { displayName } from "../payees.js";
import { parse } from "../activitydiff.js";
import { friendlyDate } from "../friendly.js";
import { formatTime } from "../time.js";
import { changeLines, bankPill } from "../bankpills.js";
import { openTx } from "./transactions.js";

export function bankRowsOf(ev) {
  if (ev.source !== "bank") return null;
  const a = parse(ev.after);
  return Array.isArray(a?.bankRows) && a.bankRows.length ? a : null;
}

const SECTIONS = [["added", "New"], ["updated", "Updated"], ["removed", "Removed"]];

export function openBankSync(ctx, ev) {
  const { bankRows: all, bankMore } = bankRowsOf(ev);
  const budget = (ctx.state?.budgets || []).find((b) => b.id === ev.budgetId) || ctx.budget() || {};
  const n = namer(budget);
  const txNames = new Set(all.filter((r) => r.t === "transaction").map((r) => r.p));
  const newPayee = new Set(all.filter((r) => r.t === "payee" && r.k === "added" && txNames.has(r.p)).map((r) => r.p));
  // A payee record the sync touched (its remembered category or usage) has no amount, date or account to show; listing it as an empty "Updated" card only confuses.
  const rows = all.filter((r) => !(r.t === "payee" && r.k === "added" && newPayee.has(r.p)) && !(r.t !== "transaction" && r.k === "updated" && !r.c?.length));
  const editable = !!budget.id && budget.id === ctx.budget()?.id;
  const counts = {};
  for (const r of rows) counts[r.k] = (counts[r.k] || 0) + 1;
  const pills = (vals, cls) => h("div", { class: "bs-line" }, ...vals.flatMap((v, i) => [i ? "→" : null, h("span", { class: `bs-pill ${cls(v)}`, plain: v })]).filter(Boolean));
  const amtCls = (v) => (/^[−-]/.test(v) ? "neg" : "pos");
  const statusCls = (v) => (v === "Cleared" ? "pos" : "wait");

  const sheet = openSheet({
    title: "🏦 Bank sync",
    body: (host) => {
      host.append(h("p", { class: "lede bs-lede", text: formatTime(ev.at) }));
      host.append(h("p", { class: "hint", text: SECTIONS.filter(([k]) => counts[k]).map(([k]) => `${counts[k]} ${k}`).join(" · ") }));
      for (const [kind, label] of SECTIONS) {
        const list = rows.filter((r) => r.k === kind);
        if (!list.length) continue;
        host.append(h("div", { class: "bs-box" }, h("div", { class: "bs-h", text: `${label} (${list.length})` }), ...list.map((r) => row(r))));
      }
      if (bankMore) host.append(h("p", { class: "hint", text: `…and ${bankMore} more not listed.` }));
    },
  });

  function row(r) {
    const tx = editable && r.t === "transaction" ? (budget.transactions || []).find((t) => t.id === r.id) : null;
    const ch = new Map(changeLines(r, n).map(([l, a, b]) => [l.split(" ")[0], [a, b]]));
    // A changed value reads "original → new"; no per-line labels, the arrow says it changed.
    const line = (text) => h("div", { class: "bs-line", plain: text.join(" → ") });
    const status = ch.get("status") || (tx ? [tx.bankPending ? "Pending" : tx.cleared ? "Cleared" : "Uncleared"] : []);
    const amt = ch.get("amount") || (r.amt != null ? [fmt(r.amt)] : []);
    const name = tx ? payeeNames(budget, tx).shown : displayName(budget, r.p) || r.p || "Transaction";
    const kids = [
      h("div", { class: "bs-payee" }, h("span", { plain: name }), r.k === "added" && newPayee.has(r.p) ? bankPill("n", "New payee") : null),
      amt.length ? pills(amt, amtCls) : null,
      r.d || ch.has("date") ? line(ch.has("date") ? ch.get("date") : [friendlyDate(r.d)]) : null,
      r.acc ? line(ch.has("account") ? ch.get("account") : [n.account(r.acc)]) : null,
      status.length ? pills(status, statusCls) : null,
    ];
    const el = h("button", { class: "bs-card", type: "button", disabled: !tx }, ...kids.filter(Boolean));
    if (tx) el.addEventListener("click", () => openTx(ctx, tx));
    return el;
  }
  return sheet;
}
