// Guide purchase entry.
import { amt } from "./parts.js";
import { h, btn, openPad, textInput, toast, isTouchUi } from "../ui.js";
import { openPicker } from "../ui/picker.js";
import { friendlyDate } from "../friendly.js";
import { fmt, plain, todayKey, uid, RTA } from "../util.js";
import { displayName, payeeSuggestedCategory } from "../payees.js";
import { isLocked, deleteTransactions } from "../mutate.js";
import { opDeleteTx } from "../op.js";
import { loadPlaces, whereAmI } from "../places.js";
import { withUndo } from "../views/budget/move.js";
import { openTx } from "../views/transactions.js";
import { saveTx } from "../views/transactions/savetx.js";
import { deleteBlocked } from "../views/transactions/bulk.js";
import { accountForPayee, accountSelectOptions, availableIn, catOptionsForAccount, defaultAccountId, formCanSave, isPaymentCategory, missingText, overpaidText, payeeNames, withAvailable } from "../views/transactions/fields.js";
import { orderCategoryOptions, seemsCardPayment } from "../views/transactions/catorder.js";
import { setReturnStore } from "./moneyin.js";
import { overpaid, showProblem, splitProblem } from "./split.js";
import { shareSplit } from "../splitshare.js";

const usual = payeeSuggestedCategory;

/** A new payee brings its category and its most used account along; either one picked by hand stays. */
function setPayee(budget, d, name) {
  const f = d.form;
  if (d.filled && f.categoryId === d.filled) f.categoryId = "";
  d.filled = "";
  f.payee = name;
  if (!d.existing && !d.handAccount && d.kind !== "income") f.accountId = accountForPayee(budget, f, name, d.usualAccount);
  const cat = f.categoryId || d.split ? "" : usual(budget, displayName(budget, name.trim()));
  if (!cat) return;
  f.categoryId = d.filled = cat;
  f.categoryConfirmed = true;
  if (cat === RTA && !d.existing) f.isRefund = true;
}

export function newDraft(budget, { payee = "", categoryId = "" } = {}) {
  const usualAccount = defaultAccountId(budget);
  const d = { key: uid(), filled: "", existing: null, usualAccount, form: { date: todayKey(), payee: "", note: "", amount: 0, isRefund: false, accountId: usualAccount, categoryId, transferAccountId: "", isTransfer: false, splits: null, type: "expense" } };
  if (payee) setPayee(budget, d, payee);
  d.fixedPayee = !!payee;
  return d;
}

/** A draft of a saved transaction, or null when it needs another form (transfers and payments: `editTransfer`; the full one for locked and mixed-sign splits). */
export function editDraft(budget, t) {
  if (!["expense", "income"].includes(t.type) || (t.splits && new Set(t.splits.map((l) => l.amount < 0)).size > 1) || t.transferAccountId || t.draft || t.subtype === "starting_balance" || isLocked(budget, t)) return null;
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
    ctx.guideDone(d);
    if (d.existing || d.transfer) ctx.guideCancel(); else ctx.guideStart();
  }) });
}

/** Deletes the saved transaction a draft edits. */
export function deleteDraft(ctx, d) {
  if (deleteBlocked(ctx, d.existing)) return;
  withUndo(ctx, "Deleted", () => ctx.updateBudget((b) => deleteTransactions(b, [d.existing.id]), { op: opDeleteTx(d.existing) }));
  d.saved = true;
  ctx.guideCancel();
}

/** From an account's card: the same amount question, then the transfer card. Paying a card opens that one, with what is owed on the keypad. */
export function startTransfer(ctx, accountId, { to, amount } = {}) {
  const d = newDraft(ctx.budget());
  Object.assign(d.form, { accountId, categoryId: "" });
  d.transfer = true;
  d.to = to;
  if (amount) d.form.amount = amount;
  d.pays = !amount && (ctx.budget().creditCards || []).some((c) => c.id === to);
  ctx.guideTo({ id: amount || d.pays ? "xfer" : "buyamt", d });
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
  onToggleSign: () => { d.form.isRefund = !d.form.isRefund; done(); }, onCommit: (n) => { if (Math.abs(n) > 0) { d.form.amount = Math.abs(n); if (d.split) shareSplit(d.form.amount, d.lines); done(); } } });
const inner = (label, value) => [h("span", { text: label }), amt(value)];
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
    d.lines = null; // a split started from the old category starts over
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
    const income = d.kind === "income";
    const names = payeeNames(s.budget);
    const matches = h("div", { class: "gd-cats" });
    const input = textInput({ value: d.typed || "", placeholder: "Type a name" });
    input.setAttribute("autocapitalize", "words");
    input.setAttribute("autocorrect", "off");
    input.setAttribute("aria-label", income ? "Who paid you?" : "Payee");
    const pick = (name) => { d.typed = ""; done(name); };
    const go = () => { const v = input.value.trim(); if (v) pick(v); };
    const next = h("div", { class: "gd-edit" }, btn("Next", { block: true, onClick: go }));
    // Suggestions step aside while a name is being typed.
    const suggest = () => {
      const q = plain(input.value.trim());
      matches.replaceChildren(...(q ? names.filter((n) => plain(n).includes(q)).slice(0, 6) : [])
        .map((n) => h("button", { type: "button", text: n, onclick: () => pick(n) })));
      next.hidden = !q;
      const tiles = input.closest(".gd-scene")?.querySelector(".gd-picks");
      if (tiles) tiles.hidden = !!q;
    };
    input.addEventListener("input", () => { d.typed = input.value; suggest(); });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    suggest();
    // Only a saved spot here is a reason to suggest a payee.
    const near = income ? [] : here.near.slice(0, 5);
    return {
      tab: d.form.payee || "Payee",
      kicker: fmt(d.form.amount),
      title: income ? "Who paid you?" : "Where was it?",
      body: [input, matches, next],
      picks: near.map((name) => ({ label: name, small: d.kind ? "" : s.cats.find((c) => c.id === usual(s.budget, name))?.name, run: () => pick(name) })),
      // A phone's keyboard would cover a suggestion, so there the cursor waits for an empty card.
      opened: () => {
        suggest();
        if (!near.length || !isTouchUi()) input.focus();
        if (!income && !near.length && Object.keys(loadPlaces(s.budget.id)).length) here.locate().then(() => { if (input.isConnected && !input.value && here.near.length) ctx.render(); });
      },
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
    const save = () => {
      const problem = d.split && splitProblem(d, (id) => s.budget.categories.find((c) => c.id === id)?.name || "A line");
      if (problem) { ctx.guideTo({ id: "split", d }); showProblem(ctx, problem); return; }
      saveDraft(ctx, budget, d, d.split ? { ...f, categoryId: "", splits: d.lines.map((l) => ({ ...l })) } : f);
    };
    const date = h("input", { type: "date", value: f.date, "aria-label": "Date" });
    date.addEventListener("change", () => { f.date = date.value || f.date; repaint(); });
    const note = h("input", { class: "input", type: "text", value: f.note, placeholder: "Add a note...", "aria-label": "Note" });
    note.addEventListener("input", () => { f.note = note.value; });
    const accounts = accountSelectOptions(budget, f.accountId);
    const setAccount = (v) => {
      f.accountId = v;
      d.handAccount = true;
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
        row(f.isRefund ? "Into" : "From", accounts.find((o) => o.value && o.value === f.accountId)?.label || "Choose", () => openPicker({ title: "Account", options: accounts, value: f.accountId, onPick: setAccount })),
        h("label", { class: "gd-row gd-date" }, ...inner("Date", friendlyDate(f.date)), date),
        d.noting || f.note ? note : row("Note", "Add", () => { d.noting = true; repaint(); ctx.guideFocus(".gd-lead input[type=text]"); }),
        !editing && !d.kind && isTouchUi() ? row("Save this location", d.spot ? "On" : "Off", keep) : null,
        overpaid(overpaidText(f, budget, d.existing)),
        h("div", { class: "gd-edit" }, btn("Save", { block: true, kind: "primary", onClick: save })),
        h("div", { class: "gd-mores" },
          d.split || d.kind === "income" || isPaymentCategory(budget, f.categoryId) ? null : h("button", { type: "button", class: "gd-short", text: "Split", onclick: () => ctx.guideTo({ id: "split", d }) }),
          d.kind ? null : h("button", { type: "button", class: "gd-short", text: "Transfer", onclick: () => ctx.guideTo({ id: "xfer", d }) }),
          editing ? h("button", { type: "button", class: "gd-short", text: "Delete", onclick: () => deleteDraft(ctx, d) }) : null),
      ],
    };
  },
};
