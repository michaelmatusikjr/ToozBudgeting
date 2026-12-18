// Activity → a bank sync: every transaction it added, updated (linked to an existing one) or removed, one row each.
import { h, openSheet } from "../ui.js";
import { fmt } from "../util.js";
import { namer } from "../txInfo.js";
import { parse } from "../activitydiff.js";
import { friendlyDate } from "../friendly.js";
import { formatTime } from "../time.js";
import { bankPill, updateEls } from "../bankpills.js";

const KIND = { added: ["➕", "Added"], updated: ["🔗", "Updated"], removed: ["🗑", "Removed"] };

/** The saved rows, or null for a sync logged before rows were kept. */
export function bankRowsOf(ev) {
  if (ev.source !== "bank") return null;
  const a = parse(ev.after);
  return Array.isArray(a?.bankRows) && a.bankRows.length ? a : null;
}

export function openBankSync(ctx, ev) {
  const { bankRows: all, bankMore } = bankRowsOf(ev);
  const txNames = new Set(all.filter((r) => r.t === "transaction").map((r) => r.p));
  const newPayee = new Set(all.filter((r) => r.t === "payee" && r.k === "added" && txNames.has(r.p)).map((r) => r.p));
  const bankRows = all.filter((r) => !(r.t === "payee" && r.k === "added" && newPayee.has(r.p)));
  const budget = (ctx.state?.budgets || []).find((b) => b.id === ev.budgetId) || ctx.budget();
  const n = namer(budget || {});
  const counts = {};
  for (const r of bankRows) counts[r.k] = (counts[r.k] || 0) + 1;
  openSheet({
    title: "🏦 Bank sync",
    body: (host) => {
      host.append(h("p", { class: "lede bs-lede", text: formatTime(ev.at) }));
      host.append(h("p", { class: "hint", text: Object.entries(KIND).filter(([k]) => counts[k]).map(([k, [, w]]) => `${counts[k]} ${w.toLowerCase()}`).join(" · ") }));
      const list = h("div", { class: "bs-list" });
      for (const r of bankRows) {
        const [emoji, word] = KIND[r.k] || KIND.updated;
        const what = r.t === "transaction" ? "" : ` ${r.t}`;
        const sub = [r.k === "updated" ? "" : word + what, r.d ? friendlyDate(r.d) : "", r.acc ? n.account(r.acc) : "", r.cat ? n.category(r.cat) : ""].filter(Boolean).join(" · ");
        list.append(h("div", { class: "bs-row" },
          h("span", { class: "bs-ico", text: emoji }),
          h("span", { class: "bs-text" },
            h("span", { class: "bs-payee", plain: r.p || "Transaction" }),
            h("span", { class: "bs-sub", plain: sub }),
            r.t === "transaction" && r.k === "added" && newPayee.has(r.p) ? h("span", { class: "bs-chg" }, bankPill("n", "New payee")) : null,
            ...(r.k === "updated" ? updateEls(r, n) : [])),
          r.amt != null ? h("span", { class: "bs-amt", text: fmt(r.amt) }) : null));
      }
      host.append(list);
      if (bankMore) host.append(h("p", { class: "hint", text: `…and ${bankMore} more not listed.` }));
    },
  });
}
