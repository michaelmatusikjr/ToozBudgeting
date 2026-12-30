// Guide splits and transfers.
import { row, link } from "./parts.js";
import { h, btn, openPad, toast } from "../ui.js";
import { openPicker } from "../ui/picker.js";
import { friendlyDate } from "../friendly.js";
import { fmt, isIncomingTransfer, makePayFrom, todayKey, round2 } from "../util.js";
import { accountBalances } from "../calc.js";
import { displayName } from "../payees.js";
import { isLocked } from "../mutate.js";
import { overpaidText, accountSelectOptions, availableIn, splitCatOptions, withAvailable } from "../views/transactions/fields.js";
import { orderCategoryOptions } from "../views/transactions/catorder.js";
import { deleteDraft, saveDraft } from "./purchase.js";
import { dragSplit, shareSplit } from "../splitshare.js";
import { splitBar } from "../views/transactions/splitbar.js";

/** A draft of a saved transfer or card payment, or null. The card always reads From, then To; `flip` means the receiving side was opened. */
export function editTransfer(budget, t) {
  const pay = t.type === "payment";
  if ((!pay && t.type !== "transfer") || t.draft || !t.accountId || isLocked(budget, t)) return null;
  const flip = pay ? (budget.creditCards || []).some((c) => c.id === t.accountId) : isIncomingTransfer(budget, t);
  const other = !pay ? t.transferAccountId : flip ? t.paymentFromAccountId : budget.categories.find((c) => c.id === t.categoryId)?.creditCardId;
  return { existing: t, pay, flip, to: (flip ? t.accountId : other) || "", form: {
    date: t.date, payee: displayName(budget, t.originalPayee || t.payee), note: t.note || "", amount: Math.abs(Number(t.amount) || 0),
    accountId: (flip ? other : t.accountId) || "", categoryId: "", transferAccountId: "", splits: null, isRefund: false,
  } };
}

export const overpaid = (text) => (text ? h("p", { class: "gd-say warn", role: "status", text }) : null);

/** What the transfer card saves, seen from the side that was opened. */
export function transferForm(budget, d) {
  const { accountId: from } = d.form;
  const own = d.flip ? d.to : from;
  const base = { ...d.form, payee: d.flip === undefined ? "" : d.form.payee, splits: null, isRefund: false, accountId: own };
  if (!d.pay) return { ...base, categoryId: "", isTransfer: true, transferAccountId: d.flip ? from : d.to, type: "transfer" };
  const categoryId = d.flip ? makePayFrom(from) : budget.categories.find((c) => c.creditCardId === d.to)?.id || "";
  return { ...base, categoryId, isTransfer: false, transferAccountId: "", type: "payment" };
}

const catLabel = (s, id) => s.budget.categories.find((c) => c.id === id)?.name || "Choose";
export const splitLeft = (d) => round2(d.form.amount - d.lines.reduce((n, l) => n + l.amount, 0));

/** The check card shows and saves the lines too, so each change here is kept however the card is left. One line is just a category. */
function keepLines(d) {
  d.split = d.lines.length > 1;
  if (d.split) d.form.categoryConfirmed = true;
  else if (d.lines.length) { d.form.categoryId = d.lines[0].categoryId; d.form.categoryConfirmed = true; }
}

/** The first thing that stops a split from saving: { text, line? }, or null. */
export function splitProblem(d, nameOf) {
  if (!d.lines.length) return { text: "Add a category first." };
  const line = d.lines.find((l) => !l.categoryId) || d.lines.find((l) => !(l.amount > 0));
  if (line) return { text: line.categoryId ? `${nameOf(line.categoryId)} needs an amount.` : `Choose a category for ${fmt(line.amount)}.`, line };
  const left = splitLeft(d);
  if (Math.abs(left) < 0.005) return null;
  return { text: left > 0 ? `${fmt(left)} is left to assign.` : `The lines add up to ${fmt(-left)} too much.` };
}

/** Says what is missing and goes to that line. */
export function showProblem(ctx, problem) {
  toast(problem.text);
  const at = ctx.guideFind(problem.line ? "[data-needs]" : ".gd-split .gd-amt");
  at?.scrollIntoView({ block: "center", behavior: "smooth" });
  at?.focus({ preventScroll: true });
}

const pad = (title, value, done, more) => openPad({ title, value, onCommit: (n) => done(round2(Math.abs(n))), ...more });

function pickCategory(ctx, s, d, value, onPick) {
  const free = availableIn(s.budget, (d.form.date || todayKey()).slice(0, 7));
  const options = orderCategoryOptions(s.budget, withAvailable(splitCatOptions(s.budget), free), { payee: d.form.payee, available: free });
  openPicker({ title: "Category", options, value, noKeyboard: true, onPick: (v) => { if (v) onPick(v); } });
}

/** A typed amount stays put; the untyped lines make up the rest. */
function typeAmount(ctx, d, line, name) {
  pad(name, line.amount, (n) => { line.amount = n; line.typed = true; shareSplit(d.form.amount, d.lines); ctx.render(); });
}

export const SPLITS = {
  split(ctx, s, p) {
    const d = p.d;
    const f = d.form;
    if (d.saved) return null;
    d.lines ||= f.categoryId && s.cats.some((c) => c.id === f.categoryId && !c.creditCardId) ? [{ categoryId: f.categoryId, amount: f.amount }] : [];
    const painters = [];
    const leftText = h("span");
    const leftSum = h("b");
    const marks = new Map();
    // Updated in place: a repaint would replace the bar under the finger.
    const sync = () => {
      const left = splitLeft(d);
      const stuck = splitProblem(d, (id) => catLabel(s, id))?.line;
      for (const paint of painters) paint();
      leftText.textContent = left < -0.004 ? "Too much by" : "Left to assign";
      leftSum.textContent = fmt(Math.abs(left));
      marks.forEach((el, line) => el.toggleAttribute("data-needs", line === stuck));
    };
    const rows = d.lines.map((line) => {
      const name = catLabel(s, line.categoryId);
      const amount = h("button", { type: "button", class: "gd-amt", "aria-label": `Type the amount for ${name}`, onclick: () => typeAmount(ctx, d, line, name) });
      const bar = splitBar({ total: f.amount, value: line.amount, label: name, onDrag: (v) => { dragSplit(f.amount, d.lines, line, v); sync(); } });
      marks.set(line, amount);
      painters.push(() => { amount.textContent = fmt(line.amount); bar.set(line.amount, f.amount); });
      return h("div", { class: "gd-split" },
        h("div", {}, h("button", { type: "button", text: `${name} ›`, onclick: () => ctx.guideTo({ id: "splitline", d, line }) }), amount), bar);
    });
    const add = () => pickCategory(ctx, s, d, "", (categoryId) => {
      d.lines.push({ categoryId, amount: 0 });
      shareSplit(f.amount, d.lines);
      keepLines(d);
      ctx.render();
    });
    const save = () => {
      const problem = splitProblem(d, (id) => catLabel(s, id));
      if (problem) { showProblem(ctx, problem); return; }
      // One line is just a category.
      const one = d.lines.length === 1;
      saveDraft(ctx, s.budget, d, { ...f, categoryId: one ? d.lines[0].categoryId : "", categoryConfirmed: true, splits: one ? null : d.lines.map((l) => ({ ...l })) });
    };
    const saveRow = h("div", { class: "gd-edit" }, btn("Save", { block: true, kind: "primary", onClick: save }));
    sync();
    return {
      tab: "Split",
      tight: true,
      title: `Split ${fmt(f.amount)}`,
      retitle: () => pad("Amount", f.amount, (n) => { if (n > 0) { f.amount = n; shareSplit(n, d.lines); ctx.render(); } }),
      body: [
        ...rows,
        rows.length > 1 ? h("p", { class: "gd-sub", text: "Drag a bar; the others adjust." }) : null,
        row("Add a category", "", add),
        h("div", { class: "gd-fact" }, leftText, leftSum),
        saveRow,
        link(["Transfer instead", () => ctx.guideTo({ id: "xfer", d })]),
      ],
    };
  },

  splitline(ctx, s, p) {
    const { d, line } = p;
    if (d.saved || !d.lines.includes(line)) return null;
    const name = catLabel(s, line.categoryId);
    return {
      tab: name,
      tight: true,
      kicker: `${fmt(splitLeft(d))} left to assign`,
      title: name,
      body: [
        row("Category", name, () => pickCategory(ctx, s, d, line.categoryId, (v) => { line.categoryId = v; keepLines(d); ctx.render(); })),
        row("Amount", fmt(line.amount), () => typeAmount(ctx, d, line, name)),
        h("div", { class: "gd-edit" }, btn("Done", { block: true, kind: "primary", onClick: () => ctx.guideBack() })),
        link(["Remove this line", () => { d.lines.splice(d.lines.indexOf(line), 1); shareSplit(d.form.amount, d.lines); keepLines(d); ctx.guideBack(); }]),
      ],
    };
  },

  xfer(ctx, s, p) {
    const d = p.d;
    const f = d.form;
    if (d.saved) return null;
    if (d.existing && !(s.budget.transactions || []).some((t) => t.id === d.existing.id)) return null;
    // A payment goes from a bank account to a card.
    const side = (card) => (o) => !d.pay || (o.group === "Credit Cards") === card;
    const accounts = accountSelectOptions(s.budget, f.accountId).filter(side(false));
    const targets = accountSelectOptions(s.budget, d.to).filter((o) => o.value && o.value !== f.accountId).filter(side(true));
    if (d.to === f.accountId) d.to = "";
    const named = (list, id) => list.find((o) => o.value && o.value === id)?.label || "Choose";
    const date = h("input", { type: "date", value: f.date, "aria-label": "Date" });
    date.addEventListener("change", () => { f.date = date.value || f.date; ctx.render(); });
    const note = h("input", { class: "input", type: "text", value: f.note, placeholder: "Add a note...", "aria-label": "Note" });
    note.addEventListener("input", () => { f.note = note.value; });
    const save = () => {
      if (!d.to || !f.accountId) { toast(`Choose where the money ${d.to ? "came from" : "went"}.`); return; }
      saveDraft(ctx, s.budget, d, transferForm(s.budget, d));
    };
    const onCard = !d.existing && (s.budget.creditCards || []).find((c) => c.id === d.to);
    const owed = onCard ? Math.max(0, accountBalances(s.budget)[onCard.id] || 0) : 0;
    const askAmount = (more) => pad("Amount", f.amount, (n) => { if (n > 0) { f.amount = n; ctx.render(); } }, { owed, ...more });
    const paying = d.pays && onCard;
    return {
      tab: paying ? "Pay" : d.pay ? "Payment" : "Transfer",
      tight: true,
      kicker: d.existing ? "Edit" : "Between accounts",
      title: paying ? `Pay ${onCard.name}` : `${d.pay ? "Card payment" : "Transfer"} ${fmt(f.amount)}`,
      retitle: paying ? null : () => askAmount(),
      // ✕ before there is an amount leaves the whole entry.
      opened: () => { if (paying && !f.amount) askAmount({ onDiscard: ctx.guideCancel }); },
      body: [
        paying ? row("Amount", f.amount ? fmt(f.amount) : "Enter", () => askAmount()) : null,
        row("From", named(accounts, f.accountId), () => openPicker({ title: "From", options: accounts, value: f.accountId, onPick: (v) => { f.accountId = v; ctx.render(); } })),
        row("To", named(targets, d.to), () => openPicker({ title: "To", options: targets, value: d.to, onPick: (v) => { d.to = v; ctx.render(); } })),
        h("label", { class: "gd-row gd-date" }, h("span", { text: "Date" }), h("span", { class: "gd-amt", text: `${friendlyDate(f.date)}\u00a0›` }), date),
        d.noting || f.note ? note : row("Note", "Add", () => { d.noting = true; ctx.render(); ctx.guideFocus(".gd-lead input[type=text]"); }),
        overpaid(d.to && f.accountId ? overpaidText(transferForm(s.budget, d), s.budget, d.existing) : ""),
        h("div", { class: "gd-edit" }, btn("Save", { block: true, kind: "primary", onClick: save })),
        d.flip === undefined ? null : h("div", { class: "gd-mores" }, h("button", { type: "button", class: "gd-short", text: "Delete", onclick: () => deleteDraft(ctx, d) })),
      ],
    };
  },
};
