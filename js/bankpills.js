// Shared bank sync pills: what a sync did to a transaction (updated / confirmed), the fields it changed, and amount pills.
import { h } from "./ui.js";
import { fmt, fmtSigned } from "./util.js";
import { friendlyDate } from "./friendly.js";

const FIELD = { payee: "payee", amount: "amount", date: "date", categoryId: "category", accountId: "account", note: "memo", cleared: "cleared", pending: "pending", bankPending: "pending" };

export const bankPill = (kind, text) => h("span", { class: `bp bp-${kind}`, text });
export const amtPill = (amount) => h("span", { class: "bp-amt " + (Number(amount) >= 0 ? "pos" : "neg"), text: fmtSigned(amount) });

/** [label, old, new] per changed field; pending/cleared collapse into one Status line (Pending → Cleared). */
export function changeLines(r, n) {
  const c = new Map((r.c || []).map(([f, a, b]) => [f, [a, b]]));
  const out = [];
  const show = (f, v) => v == null || v === "" ? "—" : f === "amount" ? fmt(v) : f === "date" ? friendlyDate(v) : f === "categoryId" ? n.category(v) : f === "accountId" ? n.account(v) : String(v);
  for (const [f, [a, b]] of c) {
    if (["cleared", "pending", "bankPending"].includes(f)) continue;
    out.push([`${FIELD[f] || f} updated`, show(f, a), show(f, b)]);
  }
  if (["pending", "bankPending", "cleared"].some((f) => c.has(f))) {
    const pend = c.get("pending") || c.get("bankPending"), clr = c.get("cleared");
    const from = pend ? (pend[0] ? "Pending" : "Posted") : clr?.[0] ? "Cleared" : "Uncleared";
    const to = clr ? (clr[1] ? "Cleared" : "Uncleared") : pend[1] ? "Pending" : "Posted";
    if (from !== to) out.push(["status updated", from, to]);
  }
  return out;
}

/** The pill lines for a row that a sync linked to an existing transaction: updated (with each change on its own line) or confirmed. */
export function updateEls(r, n) {
  const lines = changeLines(r, n).map(([label, a, b]) => h("span", { class: "bs-chg" },
    h("span", { class: "bs-chg-l", text: `${label}:` }), h("span", { class: "bs-pill old", plain: a }), "→", h("span", { class: "bs-pill new", plain: b })));
  if (lines.length || r.f?.length) return [h("span", { class: "bs-chg" }, bankPill("u", "Updated by bank sync")), ...lines];
  return [h("span", { class: "bs-chg" }, bankPill("c", "Confirmed through bank sync"))];
}
