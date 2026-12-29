// Transactions: the filter sheet.
import { h, btn, openSheet, field, searchableSel, amountInput } from "../../ui.js";
import { UNCONFIRMED_FILTER, blankTxFilters, filterTxRows } from "./filters.js";
import { payeeNames } from "./fields.js";
import { byActivity } from "../../accountorder.js";

export function openTxFilters(ctx) {
  const budget = ctx.budget();
  const sheet = openSheet({
    title: "Filters",
    body: (host) => {
      const setF = (patch) => { ctx.ui.txFilter = { ...ctx.ui.txFilter, ...patch }; ctx.render(); paint(); };
      const select = (value, options, onChange, attrs) => {
        const el = h("select", { class: "input", ...attrs, onchange: (e) => onChange(e.target.value) });
        for (const o of options) {
          if (o.group) {
            const og = h("optgroup", { label: o.group });
            for (const x of o.items) og.append(h("option", { value: x.id, plain: x.name }));
            if (o.items.length) el.append(og);
          } else el.append(h("option", { value: o.value, text: o.label }));
        }
        el.value = value || "";
        return el;
      };
      const paint = () => {
        const f = ctx.ui.txFilter || blankTxFilters();
        const groups = (budget.categoryGroups || []).map((g) => ({ group: g.name, items: (budget.categories || []).filter((c) => c.groupId === g.id) }));
        const dateInput = (key) => {
          const el = h("input", { class: "input", type: "date", value: f[key] || "" });
          // iPhone changes the value on every tap in its picker: keep it quietly and apply once the picker closes.
          el.addEventListener("input", () => { ctx.ui.txFilter = { ...ctx.ui.txFilter, [key]: el.value }; });
          el.addEventListener("blur", () => setF({ [key]: el.value }));
          return el;
        };
        const mode = f.amountGT ? "gt" : f.amountLT ? "lt" : "eq";
        const seg = h("div", { class: "seg tx-amt-mode", role: "group", "aria-label": "Compare amount" },
          ...[["gt", "More than"], ["eq", "Exactly"], ["lt", "Less than"]].map(([v, label]) => h("button", {
            type: "button", class: `seg-btn${mode === v ? " on" : ""}`, "aria-pressed": String(mode === v), text: label,
            onclick: () => setF({ amountGT: v === "gt", amountEQ: v === "eq", amountLT: v === "lt" }),
          })));
        const amt = amountInput({ value: Number(f.amountVal) || 0, placeholder: "Any amount", onCommit: (n) => setF({ amountVal: n ? String(Math.abs(n)) : "" }) });
        const count = filterTxRows(budget, { query: ctx.ui.txQuery || "", chips: ctx.ui.txChips || [], filters: f, showReconciled: !!ctx.ui.showReconciled }).length;
        host.replaceChildren(
          field("Account", select(f.accountId, [{ value: "", label: "All accounts" },
            { group: "Accounts", items: byActivity(budget, (budget.accounts || []).filter((a) => !a.archived)) },
            { group: "Credit cards", items: byActivity(budget, (budget.creditCards || []).filter((a) => !a.archived)) }], (v) => setF({ accountId: v }))),
          field("Category", select(f.categoryId, [{ value: "", label: "All categories" }, { value: UNCONFIRMED_FILTER, label: "Needs a category" }, ...groups],
            (v) => setF({ categoryId: v, categoryIds: null, categoryLabel: "" }), { "data-no-keyboard": true })),
          searchableSel({ label: "Payee", value: f.payee || "", placeholder: "Search payees...",
            options: [{ value: "", label: "All payees" }, ...payeeNames(budget).sort((a, b) => a.localeCompare(b)).map((n) => ({ value: n, label: n }))],
            onChange: (v) => setF({ payee: v }) }),
          field("Type", select(f.type, [{ value: "", label: "All types" }, { value: "expense", label: "Expenses" }, { value: "income", label: "Income" }, { value: "payment", label: "Payments" }, { value: "transfer", label: "Transfers" }, { value: "adjustment", label: "Adjustments" }], (v) => setF({ type: v }))),
          field("Cleared", select(f.cleared, [{ value: "", label: "All" }, { value: "cleared", label: "Cleared only" }, { value: "uncleared", label: "Uncleared only" }], (v) => setF({ cleared: v }))),
          field("From date", dateInput("dateFrom")),
          field("To date", dateInput("dateTo")),
          field("Amount", h("div", { class: "tx-amt-filter" }, seg, amt)),
          h("div", { class: "btn-row" },
            btn("Clear all", { kind: "ghost", onClick: () => { ctx.ui.txFilter = blankTxFilters(); ctx.ui.txChips = []; ctx.render(); paint(); } }),
            btn(`Show ${count} transaction${count === 1 ? "" : "s"}`, { onClick: () => sheet.close() })),
        );
      };
      paint();
    },
  });
}
