// Guide purchase entry.
import { h, btn, openPad, textInput, toast, isTouchUi } from "../ui.js";
import { openPicker } from "../ui/picker.js";
import { friendlyDate } from "../friendly.js";
import { fmt, todayKey, RTA } from "../util.js";
import { displayName, payeeSuggestedCategory } from "../payees.js";
import { isLocked, deleteTransactions } from "../mutate.js";
import { opDeleteTx } from "../op.js";
import { whereAmI } from "../places.js";
import { withUndo } from "../views/budget/move.js";
import { openTx } from "../views/transactions.js";
import { saveTx } from "../views/transactions/savetx.js";
import { accountSelectOptions, availableIn, catOptionsForAccount, defaultAccountId, formCanSave, isPaymentCategory, missingText, payeeNames, withAvailable } from "../views/transactions/fields.js";
import { orderCategoryOptions, seemsCardPayment } from "../views/transactions/catorder.js";
import { payeeCategories, recentPayees, incomePayees } from "./data.js";
import { setReturnStore } from "./moneyin.js";

const usual = payeeSuggestedCategory;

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

export function newDraft(budget, { payee = "", categoryId = "" } = {}) {
  const d = { filled: "", existing: null, form: { date: todayKey(), payee: "", note: "", amount: 0, isRefund: false, accountId: defaultAccountId(budget), categoryId, transferAccountId: "", isTransfer: false, splits: null, type: "expense" } };
  if (payee) setPayee(budget, d, payee);
  d.fixedPayee = !!payee;
  return d;
}

/** A draft of a saved transaction, or null when it needs the full form (transfers, card payments, locked, mixed-sign splits). */
export function editDraft(budget, t) {
  if (!["expense", "income"].includes(t.type) || (t.splits && new Set(t.splits.map((l) => l.amount < 0)).size > 1) || t.transferAccountId || t.draft || t.subtype === "starting_balance" || !t.accountId || isLocked(budget, t)) return null;
  const lines = t.splits?.map((l) => ({ ...l, amount: Math.abs(l.amount) }));
  return { filled: "", existing: t, lines, split: !!lines, form: {
    date: t.date, payee: displayName(budget, t.originalPayee || t.payee), note: t.note || "", amount: Math.abs(Number(t.amount) || 0),
    isRefund: t.type === "income" || Number(t.amount) < 0, accountId: t.accountId,
    categoryId: t.type === "income" ? RTA : t.categoryId || "", transferAccountId: "", isTransfer: false, splits: null,
    type: t.type, categoryConfirmed: t.categoryConfirmed,
  } };
}

/** Saves a finished draft and leaves its cards; only the check card passes a location. */
export function saveDraft(ctx, budget, d, form) {
  if (!formCanSave(form, budget)) { toast(missingText(form, budget)); return; }
  saveTx(ctx, { budget, existing: d.existing, form: { ...form }, spot: form.isTransfer ? null : d.spot, onSaved: () => queueMicrotask(() => {
    d.saved = true;
    if (d.existing || d.transfer) ctx.guideCancel(); else ctx.guideStart();
  }) });
}

/** From an account's card: the same amount question, then the transfer card. */
export function startTransfer(ctx, accountId, { to, amount } = {}) {
  const d = newDraft(ctx.budget());
  Object.assign(d.form, { accountId, categoryId: "" });
  d.transfer = true;
  d.to = to;
  if (amount) d.form.amount = amount;
  ctx.guideTo({ id: amount ? "xfer" : "buyamt", d });
}

/** From "I bought something": the amount first. */
export function startPurchase(ctx, opts) {
  if (ctx.txReadOnly(null) || !defaultAccountId(ctx.budget())) { openTx(ctx, null, opts); return; }
  const d = newDraft(ctx.budget(), opts);
  ctx.guideTo({ id: "buyamt", d });
}

const pad = (d, done, onDiscard) => openPad({ title: "Amount", onDiscard, value: d.form.amount, onCommit: (n) => { if (Math.abs(n) > 0) { d.form.amount = Math.abs(n); done(); } } });
/** The check card's amount: the keypad's +/− button says money in or out. */
const signedPad = (d, done) => openPad({ title: "Amount", value: d.form.amount, sign: d.form.isRefund ? "+" : "−",
  onToggleSign: () => { d.form.isRefund = !d.form.isRefund; done(); }, onCommit: (n) => { if (Math.abs(n) > 0) { d.form.amount = Math.abs(n); done(); } } });
const inner = (label, value) => [h("span", { text: label }), h("span", { class: "gd-amt", text: `${value} ›` })];
const row = (label, value, run) => h("button", { type: "button", class: "gd-row", onclick: run }, ...inner(label, value));

function categoryRow(ctx, s, d) {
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
  const cat = s.cats.find((c) => c.id === f.categoryId);
  const shown = cat ? `${cat.name} · ${fmt(s.avail(cat.id))}` : options().find((o) => o.value && o.value === f.categoryId)?.label || "Choose";
  return row("Category", shown, () => openPicker({ title: "Category", options: options(), value: f.categoryId, noKeyboard: true, onPick: set }));
}

export const PURCHASE = {
  buyamt(ctx, s, p) {
    const f = p.d.form;
    const next = () => ctx.guideTo({ id: p.d.transfer ? "xfer" : p.d.fixedPayee ? "buycheck" : "buypayee", d: p.d });
    return {
      tab: f.amount ? fmt(f.amount) : "Amount",
      kicker: p.d.transfer ? "Transfer" : p.d.kind === "income" ? "Income" : p.d.kind === "return" ? "A return" : "I bought something",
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
      // A return's category is asked for, never filled in.
      if (d.kind === "return") { if (!p.again) { setReturnStore(ctx.budget(), d, name); ctx.guideTo({ id: "retcat", d }); return; } d.form.payee = name; }
      else setPayee(ctx.budget(), d, name);
      if (p.again) ctx.guideBack(); else ctx.guideTo({ id: "buycheck", d });
    };
    const view = { tab: d.form.payee || "Payee", kicker: fmt(d.form.amount), title: d.kind === "income" ? "Who paid you?" : "Where was it?" };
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
    const income = d.kind === "income";
    const names = income ? incomePayees(s.budget, 5) : [...new Set([...here.near, ...recentPayees(s.budget, 5)])].slice(0, 5);
    return {
      ...view,
      picks: [
        ...names.map((name) => ({ label: name, small: income || d.kind === "return" ? "" : s.cats.find((c) => c.id === usual(s.budget, name))?.name, run: () => done(name) })),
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
    const save = () => saveDraft(ctx, budget, d, d.split ? { ...f, categoryId: "", splits: d.lines.map((l) => ({ ...l })) } : f);
    const date = h("input", { type: "date", value: f.date, "aria-label": "Date" });
    date.addEventListener("change", () => { f.date = date.value || f.date; repaint(); });
    const note = h("input", { class: "input", type: "text", value: f.note, placeholder: "Add a note...", "aria-label": "Note" });
    note.addEventListener("input", () => { f.note = note.value; });
    const accounts = accountSelectOptions(budget, f.accountId);
    const setAccount = (v) => {
      f.accountId = v;
      if (!catOptionsForAccount(budget, v, [{ value: RTA }]).some((o) => o.value === f.categoryId)) f.categoryId = "";
      repaint();
    };
    // Off for every new purchase: a location is stored only when this is turned on.
    const keep = () => { d.spot = d.spot ? null : whereAmI(); repaint(); };
    return {
      tab: "Check",
      tight: true,
      kicker: editing ? "Edit" : "Check and save",
      title: f.payee || "No payee",
      retitle: () => ctx.guideTo({ id: "buypayee", d, again: true }),
      body: [
        row("Amount", `${f.isRefund ? "+" : "−"}${fmt(f.amount)}`, () => signedPad(d, repaint)),
        d.split ? row("Category", `Split in ${d.lines.length}`, () => ctx.guideTo({ id: "split", d })) : categoryRow(ctx, s, d),
        row("From", accounts.find((o) => o.value && o.value === f.accountId)?.label || "Choose", () => openPicker({ title: "Account", options: accounts, value: f.accountId, onPick: setAccount })),
        h("label", { class: "gd-row gd-date" }, ...inner("Date", f.date === todayKey() ? "Today" : friendlyDate(f.date)), date),
        d.noting || f.note ? note : row("Note", "Add", () => { d.noting = true; repaint(); ctx.guideFocus(".gd-lead input[type=text]"); }),
        !editing && !d.kind && isTouchUi() ? row("Save this location", d.spot ? "On" : "Off", keep) : null,
        h("div", { class: "gd-edit" }, btn("Save", { block: true, kind: "primary", onClick: save })),
        h("div", { class: "gd-mores" },
          d.split || d.kind === "income" || isPaymentCategory(budget, f.categoryId) ? null : h("button", { type: "button", class: "gd-short", text: "Split", onclick: () => ctx.guideTo({ id: "split", d }) }),
          d.kind ? null : h("button", { type: "button", class: "gd-short", text: "Transfer", onclick: () => ctx.guideTo({ id: "xfer", d }) }),
          editing ? h("button", { type: "button", class: "gd-short", text: "Delete", onclick: () => {
            withUndo(ctx, "Deleted", () => ctx.updateBudget((b) => deleteTransactions(b, [d.existing.id]), { op: opDeleteTx(d.existing) }));
            d.saved = true;
            ctx.guideCancel();
          } }) : null),
      ],
    };
  },
};
