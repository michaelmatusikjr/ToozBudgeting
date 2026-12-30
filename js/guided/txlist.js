// Guide transaction list, filters and bulk changes.
import { h, btn, openPad, bindLongPress } from "../ui.js";
import { openPicker } from "../ui/picker.js";
import { fmt, todayKey, round2, RTA } from "../util.js";
import { friendlyDate } from "../friendly.js";
import { signedAmount } from "../txInfo.js";
import { stillWaiting } from "../bankmap.js";
import { UNCONFIRMED_FILTER, blankTxFilters, filterSummary, filterTxRows, needsAttention, netOfRows, oneAccount } from "../views/transactions/filters.js";
import { accountSelectOptions, cantBePayments, availableIn, catOptionsForAccount, payeeNames, withAvailable } from "../views/transactions/fields.js";
import { selectionTools } from "../views/transactions/selbar.js";
import { bulkAccount, bulkCategory, bulkCleared, bulkConfirm, bulkDelete, liveDuplicatePairs, splitQuestion } from "../views/transactions/bulk.js";
import { who } from "./cards.js";
import { atBank, pendingBox, primary, ringKey, row, say, stateMark } from "./parts.js";

const PAGE = 40;
const more = (text, run) => h("button", { type: "button", class: "gd-short", text, onclick: run });
const signed = (n) => `${n >= 0 ? "+" : "−"}${fmt(Math.abs(n))}`;
const plural = (n) => `${n} transaction${n === 1 ? "" : "s"}`;

/** The list's own filters live on its step, so the full app's list is untouched. */
function stateOf(ctx, step) {
  step.f ||= blankTxFilters();
  step.q ??= "";
  step.locked ??= !!ctx.ui.showReconciled;
  return step;
}
const rowsOf = (budget, st) => filterTxRows(budget, { query: st.q, chips: st.chips, filters: st.f, showReconciled: st.locked });
const clearFilters = (st) => { st.f = blankTxFilters(); st.q = ""; st.chips = []; st.limit = PAGE; };

function subLine(budget, t) {
  const cat = t.splits ? `Split in ${t.splits.length}` : t.type === "transfer" ? "Transfer" : t.categoryId === RTA || t.type === "income" ? "Ready to Assign"
    : budget.categories.find((c) => c.id === t.categoryId)?.name || (t.type === "expense" ? "No category" : "");
  const account = [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === t.accountId)?.name || "No account";
  return [cat && `${cat}${t.categoryConfirmed === false && t.categoryId ? "?" : ""}`, account].filter(Boolean).join(" · ");
}

/** Starts picking with the held row, leaving that row under the finger. */
function hold(ctx, st, id) {
  if (st.picked) return;
  const find = () => document.querySelector(`.gd [data-txid="${CSS.escape(id)}"]`);
  const before = find()?.getBoundingClientRect().top;
  st.picked = new Set([id]);
  // The finger lifting sends a tap to the row that replaced this one: it must not unpick it.
  st.heldAt = Date.now();
  ctx.render();
  const row = find();
  if (row && before != null) row.closest(".gd-lead").scrollTop += row.getBoundingClientRect().top - before;
}

function txRow(ctx, budget, t, st, toggle) {
  const picked = st.picked;
  const on = picked?.has(t.id);
  const el = h("button", { type: "button", class: "gd-row gd-hold", "data-txid": t.id, "aria-pressed": picked ? String(!!on) : null,
    onclick: () => { if (Date.now() - (st.heldAt || 0) < 800) return; if (picked) toggle(t.id); else ctx.guideTo({ id: "tx", tx: t.id }); } },
    picked ? h("span", { class: `gd-check${on ? " on" : ""}`, "aria-hidden": "true", text: on ? "✓" : "" }) : null,
    h("span", { class: "gd-grow" }, h("b", {}, who(budget, t), stateMark(budget, t)), h("small", { text: subLine(budget, t) })),
    h("span", { class: "gd-amt", text: signedAmount(budget, t) }));
  if (!ctx.readOnly()) {
    bindLongPress(el, () => hold(ctx, st, t.id));
    // Also the keyboard's menu key and a right click.
    el.addEventListener("contextmenu", (e) => { e.preventDefault(); hold(ctx, st, t.id); });
  }
  return el;
}

/** Things in the list that want an answer, above the rows. */
function notices(ctx, budget) {
  const dupes = liveDuplicatePairs(budget).length;
  const waiting = stillWaiting(budget, ctx.ui.holdPay).length;
  const attention = (budget.transactions || []).filter(needsAttention);
  return [
    attention.length ? row(`${plural(attention.length)} need${attention.length === 1 ? "s" : ""} ${attention.some((t) => !t.accountId) ? "an account or category" : "a category"}`, "", () => ctx.guideTo({ id: "review", focus: "tx:" })) : null,
    dupes ? row(`${dupes} possible duplicate${dupes === 1 ? "" : "s"}`, "", () => ctx.guideTo({ id: "txdupes" })) : null,
    waiting ? row(`${waiting} card payment${waiting === 1 ? "" : "s"} waiting for a match`, "", () => ctx.guideTo({ id: "txwait" })) : null,
  ];
}

export const TXLIST = {
  txlist(ctx, s, p) {
    const st = stateOf(ctx, p);
    const budget = s.budget;
    const rows = rowsOf(budget, st);
    const on = filterSummary(budget, st.f).map((x) => x.label);
    if (st.q) on.unshift(`“${st.q}”`);
    on.unshift(...(st.chips || []).map((c) => c.label));
    const picked = st.picked;
    // Rows that left the list (deleted, or filtered out by a change) can't stay picked.
    if (picked) for (const id of picked) if (!rows.some((t) => t.id === id)) picked.delete(id);
    const toggle = (id) => { if (!picked.delete(id)) picked.add(id); ctx.render(); };
    const limit = st.limit || PAGE;
    const waiting = rows.filter((t) => atBank(budget, t));
    const settled = waiting.length ? rows.filter((t) => !atBank(budget, t)) : rows;
    const shown = settled.slice(0, limit);
    const rowFor = (t) => txRow(ctx, budget, t, st, toggle);
    const allOn = !!picked && rows.length > 0 && picked.size === rows.length;
    const top = picked
      ? [h("div", { class: "gd-mores" },
          more(allOn ? "Deselect all" : "Select all", () => { if (allOn) picked.clear(); else rows.forEach((t) => picked.add(t.id)); ctx.render(); }))]
      : [row("Filters", on.length ? `${on.length} on` : "", () => ctx.guideTo({ id: "txfilter", list: st })),
        on.length ? h("p", { class: "gd-say", text: `${on.join(" · ")}. ${plural(rows.length)}, net ${signed(netOfRows(budget, rows, oneAccount(st.f, st.chips)))}.` }) : null,
        on.length ? h("div", { class: "gd-mores" }, more("Clear filters", () => { clearFilters(st); ctx.render(); })) : null,
        ...notices(ctx, budget),
        !s.ro && rows.length ? h("div", { class: "gd-mores" }, more("Select several", () => { st.picked = new Set(); ctx.render(); })) : null];
    return {
      tab: "Transactions",
      ...(picked && { bar: "cancel", cancel: () => { st.picked = null; ctx.render(); } }),
      title: "Transactions",
      body: [
        ...top,
        ringKey(budget, shown),
        // Open while picking, so nothing picked is out of sight.
        pendingBox(waiting, !!picked || !st.shut, () => { if (!picked) { st.shut = !st.shut; ctx.render(); } }, rowFor),
        ...shown.flatMap((t, i) => [
          t.date === shown[i - 1]?.date ? null : h("h2", { class: "gd-day", text: friendlyDate(t.date) }),
          rowFor(t),
        ]),
        rows.length ? null : h("p", { class: "gd-say", text: on.length ? "No transactions match." : "No transactions yet." }),
        settled.length > shown.length ? h("div", { class: "gd-mores" }, more("Show more", () => { st.limit = limit + PAGE; ctx.render(); })) : null,
        // Stays in reach however far down the held row was.
        picked ? h("div", { class: "gd-edit gd-stick" }, btn(picked.size ? `Change ${picked.size} selected` : "Tap the ones to change", { block: true, kind: "primary", disabled: !picked.size, onClick: () => ctx.guideTo({ id: "txbulk", list: st }) })) : null,
      ].filter(Boolean),
    };
  },

  txfilter(ctx, s, p) {
    const st = p.list;
    const f = st.f;
    const budget = s.budget;
    const set = (patch) => { Object.assign(f, patch); st.limit = PAGE; ctx.render(); };
    const pick = (label, key, options, extra = {}, then) => row(label, options.find((o) => o.value === f[key])?.label || options[0].label,
      () => openPicker({ title: label, options, value: f[key], ...extra, onPick: (v) => set({ [key]: v, ...then }) }));
    const accounts = [{ value: "", label: "All accounts" }, ...accountSelectOptions(budget, f.accountId).slice(1)];
    const categories = [{ value: "", label: f.categoryLabel || "All categories" }, { value: UNCONFIRMED_FILTER, label: "Needs a category" },
      ...catOptionsForAccount(budget, "").filter((o) => o.value)];
    const payees = [{ value: "", label: "All payees" }, ...payeeNames(budget).sort((a, b) => a.localeCompare(b)).map((n) => ({ value: n, label: n }))];
    const types = [["", "All types"], ["expense", "Expenses"], ["income", "Income"], ["payment", "Payments"], ["transfer", "Transfers"], ["adjustment", "Adjustments"]].map(([value, label]) => ({ value, label }));
    const cleared = [["", "All"], ["cleared", "Cleared only"], ["uncleared", "Uncleared only"]].map(([value, label]) => ({ value, label }));
    const date = (label, key) => {
      const input = h("input", { type: "date", value: f[key] || "", "aria-label": `${label} date` });
      // iPhone changes the value on every tap in its picker: apply once the picker closes.
      input.addEventListener("input", () => { f[key] = input.value; });
      input.addEventListener("blur", () => set({ [key]: input.value }));
      return h("label", { class: "gd-row gd-date" }, h("span", { text: label }), h("span", { class: "gd-amt", text: `${f[key] ? friendlyDate(f[key]) : "Any"}\u00a0›` }), input);
    };
    const mode = f.amountGT ? "More than" : f.amountLT ? "Less than" : "Exactly";
    const nextMode = { Exactly: { amountGT: true, amountEQ: false, amountLT: false }, "More than": { amountGT: false, amountEQ: false, amountLT: true }, "Less than": { amountGT: false, amountEQ: true, amountLT: false } }[mode];
    const show = btn("", { block: true, kind: "primary", onClick: () => ctx.guideBack() });
    const count = () => { show.textContent = `Show ${plural(rowsOf(budget, st).length)}`; };
    const search = h("input", { class: "input", type: "search", value: st.q, placeholder: "Payee, note or date", "aria-label": "Search transactions", autocapitalize: "off" });
    search.addEventListener("input", () => { st.q = search.value; st.limit = PAGE; count(); });
    count();
    return {
      tab: "Filters",
      bar: "back",
      tight: true,
      title: "Show which?",
      body: [
        search,
        pick("Account", "accountId", accounts),
        pick("Category", "categoryId", categories, { noKeyboard: true }, { categoryIds: null, categoryLabel: "" }),
        pick("Payee", "payee", payees),
        pick("Type", "type", types, { short: true }),
        pick("Cleared", "cleared", cleared),
        date("From", "dateFrom"),
        date("To", "dateTo"),
        row("Amount", f.amountVal ? `${mode} ${fmt(Number(f.amountVal))}` : "Any", () => openPad({ title: "Amount", value: Number(f.amountVal) || 0, onCommit: (n) => set({ amountVal: n ? String(round2(Math.abs(n))) : "" }) })),
        f.amountVal ? h("div", { class: "gd-mores" }, more(`Change to ${nextMode.amountGT ? "more than" : nextMode.amountLT ? "less than" : "exactly"}`, () => set(nextMode))) : null,
        row("Reconciled", st.locked ? "Shown" : "Hidden", () => { st.locked = !st.locked; st.limit = PAGE; ctx.render(); }),
        h("div", { class: "gd-edit" }, show),
        h("div", { class: "gd-mores" }, more("Clear all", () => { clearFilters(st); ctx.render(); })),
      ],
    };
  },

  txbulk(ctx, s, p) {
    const st = p.list;
    const ids = [...(st.picked || [])];
    if (s.ro || !ids.length) return null;
    const budget = s.budget;
    const done = () => { st.picked = null; ctx.guideBack(); };
    const tools = selectionTools(budget, st.picked);
    const category = () => openPicker({
      title: "Category", noKeyboard: true,
      options: [{ value: "none", label: "No category" }, ...withAvailable(catOptionsForAccount(budget, "", [{ value: RTA, label: "Ready to Assign" }], cantBePayments(budget, ids)).filter((o) => o.value), availableIn(budget, todayKey().slice(0, 7)))],
      onPick: (v) => {
        const to = v === "none" ? "" : v;
        if (splitQuestion(ctx.budget(), ids)) { ctx.guideTo({ id: "txsplit", list: st, to }); return; }
        bulkCategory(ctx, ids, to);
        done();
      },
    });
    const account = () => openPicker({ title: "Account", options: accountSelectOptions(budget).slice(1), onPick: (v) => { bulkAccount(ctx, ids, v); done(); } });
    return {
      tab: "Change",
      bar: "cancel",
      title: `${ids.length} selected`,
      say: "What should change? Reconciled ones keep their account.",
      picks: [
        { label: "Category", small: "One for all of them", run: category },
        { label: "Account", run: account },
        tools.includes("confirm") && { label: "Confirm categories", run: () => { bulkConfirm(ctx, ids); done(); } },
        tools.includes("unclear") ? { label: "Mark not cleared", run: () => { bulkCleared(ctx, ids, false); done(); } } : { label: "Mark cleared", run: () => { bulkCleared(ctx, ids, true); done(); } },
        { label: "Delete", warn: true, run: () => bulkDelete(ctx, ids, done) },
      ],
    };
  },

  txsplit(ctx, s, p) {
    const st = p.list;
    const ids = [...(st.picked || [])];
    const q = splitQuestion(s.budget, ids);
    if (s.ro || !q) return null;
    const go = (which) => { bulkCategory(ctx, which, p.to); st.picked = null; ctx.guideCut(ctx.guideDepth() - 2); };
    const name = p.to === RTA ? "Ready to Assign" : s.budget.categories.find((c) => c.id === p.to)?.name || "No category";
    const replace = () => go(ids);
    return {
      tab: "Split", bar: "cancel", tight: true, kicker: `${name} for ${ids.length}`, title: q.title,
      body: [...q.lines.map(say), q.rest.length ? primary(q.only, () => go(q.rest)) : primary(q.replace, replace), q.rest.length ? h("div", { class: "gd-mores" }, more(q.replace, replace)) : null].filter(Boolean),
    };
  },
};
