// Activity → a bank sync: every transaction it added, updated (linked to an existing one) or removed, one row each.
import { h, openSheet } from "../ui.js";
import { fmt } from "../util.js";
import { namer } from "../txInfo.js";
import { parse } from "../activitydiff.js";
import { friendlyDate } from "../friendly.js";

const KIND = { added: ["➕", "Added"], updated: ["🔗", "Linked / updated"], removed: ["🗑", "Removed"] };
const FIELD = { payee: "payee", amount: "amount", date: "date", categoryId: "category", accountId: "account", note: "memo", cleared: "cleared", pending: "pending", bankPending: "pending" };

/** The saved rows, or null for a sync logged before rows were kept. */
export function bankRowsOf(ev) {
  if (ev.source !== "bank") return null;
  const a = parse(ev.after);
  return Array.isArray(a?.bankRows) && a.bankRows.length ? a : null;
}

export function openBankSync(ctx, ev, line) {
  const { bankRows, bankMore } = bankRowsOf(ev);
  const budget = (ctx.state?.budgets || []).find((b) => b.id === ev.budgetId) || ctx.budget();
  const n = namer(budget || {});
  const counts = {};
  for (const r of bankRows) counts[r.k] = (counts[r.k] || 0) + 1;
  openSheet({
    title: "🏦 Bank sync",
    body: (host) => {
      host.append(h("p", { class: "lede", text: line }));
      host.append(h("p", { class: "hint", text: Object.entries(KIND).filter(([k]) => counts[k]).map(([k, [, w]]) => `${counts[k]} ${w.toLowerCase()}`).join(" · ") }));
      const list = h("div", { class: "act-list" });
      for (const r of bankRows) {
        const [emoji, word] = KIND[r.k] || KIND.updated;
        const what = r.t === "transaction" ? "" : ` ${r.t}`;
        const sub = [word + what, r.d ? friendlyDate(r.d) : "", r.acc ? n.account(r.acc) : "", r.cat ? n.category(r.cat) : "",
          r.k === "updated" && r.f?.length ? `changed ${r.f.map((f) => FIELD[f] || f).join(", ")}` : ""].filter(Boolean).join(" · ");
        list.append(h("div", { class: "act-row line" },
          h("span", { class: "act-emoji", text: emoji }),
          h("span", { class: "act-text" },
            h("span", { class: "act-line", plain: r.p || "Transaction" }),
            h("span", { class: "act-budget", plain: sub })),
          r.amt != null ? h("span", { class: "money", text: fmt(r.amt) }) : null));
      }
      host.append(list);
      if (bankMore) host.append(h("p", { class: "hint", text: `…and ${bankMore} more not listed.` }));
    },
  });
}
