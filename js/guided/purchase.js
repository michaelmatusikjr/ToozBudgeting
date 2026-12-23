// Guide purchase entry, one question per card.
import { h, btn, openPad, textInput, toast, searchableSel, isTouchUi } from "../ui.js";
import { fmt, todayKey, RTA } from "../util.js";
import { displayName, payeeDefaultCategory, payeeSuggestedCategory } from "../payees.js";
import { isLocked, deleteTransactions } from "../mutate.js";
import { opDeleteTx } from "../op.js";
import { whereAmI } from "../places.js";
import { withUndo } from "../views/budget/move.js";
import { openTx } from "../views/transactions.js";
import { saveTx } from "../views/transactions/savetx.js";
import { accountSelectOptions, availableIn, catOptionsForAccount, defaultAccountId, formCanSave, missingText, payeeNames, signToggle, withAvailable } from "../views/transactions/fields.js";
import { orderCategoryOptions, seemsCardPayment } from "../views/transactions/catorder.js";
import { payeeCategories, recentPayees } from "./data.js";

const usual = (budget, name) => payeeDefaultCategory(budget, name) || payeeSuggestedCategory(budget, name) || "";

/** A new payee brings its category along; one picked by hand stays. */
function setPayee(budget, d, name) {
  const f = d.form;
  if (d.filled && f.categoryId === d.filled) f.categoryId = "";
  d.filled = "";
  f.payee = name;
  const cat = f.categoryId ? "" : usual(budget, displayName(budget, name.trim()));
  if (!cat) return;
  f.categoryId = d.filled = cat;
  f.categoryConfirmed = true;
  if (cat === RTA && !d.existing) f.isRefund = true;
}

function newDraft(budget, { payee = "", categoryId = "" } = {}) {
  const d = { filled: "", existing: null, form: { date: todayKey(), payee: "", note: "", amount: 0, isRefund: false, accountId: defaultAccountId(budget), categoryId, transferAccountId: "", isTransfer: false, splits: null, type: "expense" } };
  if (payee) setPayee(budget, d, payee);
  d.fixedPayee = !!payee;
  return d;
}

/** A draft of a saved transaction, or null when it needs the full form (transfers, card payments, splits, locked). */
export function editDraft(budget, t) {
  if (!["expense", "income"].includes(t.type) || t.splits || t.transferAccountId || t.draft || t.subtype === "starting_balance" || !t.accountId || isLocked(budget, t)) return null;
  return { filled: "", existing: t, form: {
    date: t.date, payee: displayName(budget, t.originalPayee || t.payee), note: t.note || "", amount: Math.abs(Number(t.amount) || 0),
    isRefund: t.type === "income" || Number(t.amount) < 0, accountId: t.accountId,
    categoryId: t.type === "income" ? RTA : t.categoryId || "", transferAccountId: "", isTransfer: false, splits: null,
    type: t.type, categoryConfirmed: t.categoryConfirmed,
  } };
}

/** From "I bought something": the amount first. */
export function startPurchase(ctx, opts) {
  if (ctx.txReadOnly(null) || !defaultAccountId(ctx.budget())) { openTx(ctx, null, opts); return; }
  const d = newDraft(ctx.budget(), opts);
  d.spot = isTouchUi() ? whereAmI() : null; // asked now, so the fix is ready by Save
  ctx.guideTo({ id: "buyamt", d });
}

const pad = (d, done, onDiscard) => openPad({ title: "Amount", onDiscard, value: d.form.amount, onCommit: (n) => { if (Math.abs(n) > 0) { d.form.amount = Math.abs(n); done(); } } });
const row = (label, value, run) => h("button", { type: "button", class: "gd-row", onclick: run }, h("span", { text: label }), h("span", { class: "gd-amt", text: value }));

function categoryPart(ctx, s, d) {
  const f = d.form;
  const budget = s.budget;
  const free = availableIn(budget, (f.date || todayKey()).slice(0, 7));
  const options = () => orderCategoryOptions(budget, withAvailable(catOptionsForAccount(budget, f.accountId, [{ value: RTA, label: "Ready to Assign" }]), free),
    { payee: f.payee, available: free, cardPayment: seemsCardPayment({ type: f.type, categoryId: f.categoryId, payee: f.payee }) });
  const set = (v) => {
    if (v === RTA && f.categoryId !== RTA && !d.existing) f.isRefund = true;
    f.categoryId = v; f.categoryConfirmed = true; d.filled = "";
    ctx.render();
  };
  const ids = [...new Set([f.categoryId, ...payeeCategories(budget, f.payee)])].filter((id) => s.cats.some((c) => c.id === id)).slice(0, 3);
  return [
    h("p", { class: "gd-sub", text: "Category" }),
    ids.length ? h("div", { class: "gd-cats" }, ...ids.map((id) => h("button", { type: "button", "aria-pressed": String(id === f.categoryId), onclick: () => set(id) },
      `${s.cats.find((c) => c.id === id).name} · ${fmt(s.avail(id))}`))) : null,
    searchableSel({ noKeyboard: true, value: ids.includes(f.categoryId) || !f.categoryId ? undefined : f.categoryId, placeholder: ids.length ? "Another category" : "Choose a category", options, onChange: set }),
  ];
}

export const PURCHASE = {
  buyamt(ctx, s, p) {
    const f = p.d.form;
    const next = () => ctx.guideTo({ id: p.d.fixedPayee ? "buycheck" : "buypayee", d: p.d });
    return {
      tab: f.amount ? fmt(f.amount) : "Amount",
      kicker: "I bought something",
      title: "How much?",
      picks: [{ label: f.amount ? fmt(f.amount) : "Enter the amount", small: f.amount ? "Change" : "", wide: true, run: () => pad(p.d, next) }],
      links: f.amount ? [{ label: "Next", button: true, run: next }] : [],
      // ✕ before there is an amount leaves the whole entry.
      opened: () => { if (!f.amount) pad(p.d, next, ctx.guideCancel); },
    };
  },

  buypayee(ctx, s, p, here) {
    const d = p.d;
    const done = (name) => {
      setPayee(ctx.budget(), d, name);
      if (p.again) ctx.guideBack(); else ctx.guideTo({ id: "buycheck", d });
    };
    const view = { tab: d.form.payee || "Payee", kicker: fmt(d.form.amount), title: "Where was it?" };
    if (d.typing) {
      const names = payeeNames(s.budget);
      const matches = h("div", { class: "gd-cats" });
      const input = textInput({ value: d.typed || "", placeholder: "Who was it?" });
      input.setAttribute("autocapitalize", "words");
      input.setAttribute("autocorrect", "off");
      const go = () => { const v = input.value.trim(); if (v) { d.typing = false; done(v); } };
      const suggest = () => {
        const q = input.value.trim().toLowerCase();
        matches.replaceChildren(...(q ? names.filter((n) => n.toLowerCase().includes(q)).slice(0, 6) : [])
          .map((n) => h("button", { type: "button", text: n, onclick: () => { d.typing = false; done(n); } })));
      };
      input.addEventListener("input", () => { d.typed = input.value; suggest(); });
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
      suggest();
      return { ...view, body: [input, matches, h("div", { class: "gd-edit" }, btn("Next", { block: true, onClick: go }))],
        links: [{ label: "Back to the list", run: () => { d.typing = false; ctx.render(); } }], opened: () => input.focus() };
    }
    const names = [...new Set([...here.near, ...recentPayees(s.budget, 5)])].slice(0, 5);
    return {
      ...view,
      picks: [
        ...names.map((name) => ({ label: name, small: s.cats.find((c) => c.id === usual(s.budget, name))?.name, run: () => done(name) })),
        { label: "Someone else", small: "Type a name", run: () => { d.typing = true; d.typed = ""; ctx.render(); } },
      ],
      links: [{ label: "Skip", run: () => done("") }],
    };
  },

  buycheck(ctx, s, p) {
    const d = p.d;
    const f = d.form;
    if (d.saved) return null;
    const budget = s.budget;
    const editing = !!d.existing;
    if (editing && !(budget.transactions || []).some((t) => t.id === d.existing.id)) return null;
    const repaint = () => ctx.render();
    const leave = () => { d.saved = true; if (editing) ctx.guideBack(); else ctx.guideStart(); };
    const save = () => {
      if (!formCanSave(f, budget)) { toast(missingText(f, budget)); return; }
      saveTx(ctx, { budget, existing: d.existing, form: { ...f }, spot: d.spot, onSaved: () => queueMicrotask(leave) });
    };
    const date = h("input", { class: "input", type: "date", value: f.date, "aria-label": "Date" });
    date.addEventListener("change", () => { f.date = date.value || f.date; repaint(); });
    const note = h("input", { class: "input", type: "text", value: f.note, placeholder: "Add a note...", "aria-label": "Note" });
    note.addEventListener("input", () => { f.note = note.value; });
    const full = () => {
      // The draft would be stale after the full form saves, so this card closes first.
      if (editing) { leave(); openTx(ctx, d.existing); return; }
      openTx(ctx, null, { payee: f.payee, categoryId: f.categoryId, amount: f.amount, isRefund: f.isRefund, accountId: f.accountId, date: f.date, note: f.note });
      ctx.guideStart();
    };
    return {
      tab: "Check",
      kicker: editing ? "Edit" : "Check and save",
      title: f.payee || "No payee",
      body: [
        row("Amount", fmt(f.amount), () => pad(d, repaint)),
        row("Store", f.payee || "None", () => ctx.guideTo({ id: "buypayee", d, again: true })),
        signToggle(f.isRefund, (v) => { f.isRefund = v; repaint(); }),
        ...categoryPart(ctx, s, d),
        h("p", { class: "gd-sub", text: "Account and date" }),
        searchableSel({ value: f.accountId, placeholder: "Pick an account", options: accountSelectOptions(budget, f.accountId),
          onChange: (v) => { f.accountId = v; if (!catOptionsForAccount(budget, v, [{ value: RTA }]).some((o) => o.value === f.categoryId)) f.categoryId = ""; repaint(); } }),
        date, note,
        h("div", { class: "gd-edit" }, btn("Save", { block: true, kind: "primary", onClick: save })),
        h("button", { type: "button", class: "gd-more", text: "Split or transfer", onclick: full }),
        editing ? h("button", { type: "button", class: "gd-more", text: "Delete", onclick: () => {
          withUndo(ctx, "Deleted", () => ctx.updateBudget((b) => deleteTransactions(b, [d.existing.id]), { op: opDeleteTx(d.existing) }));
          leave();
        } }) : null,
      ].filter(Boolean),
    };
  },
};
