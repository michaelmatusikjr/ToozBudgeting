// Guide splits and transfers.
import { row, link } from "./parts.js";
import { h, btn, openPad, toast } from "../ui.js";
import { openPicker } from "../ui/picker.js";
import { friendlyDate } from "../friendly.js";
import { fmt, todayKey, round2 } from "../util.js";
import { accountSelectOptions, availableIn, splitCatOptions, transferSelectOptions, withAvailable } from "../views/transactions/fields.js";
import { orderCategoryOptions } from "../views/transactions/catorder.js";
import { saveDraft } from "./purchase.js";
import { dragSplit, shareSplit } from "../splitshare.js";
import { splitBar } from "../views/transactions/splitbar.js";

const catLabel = (s, id) => s.budget.categories.find((c) => c.id === id)?.name || "Choose";
export const splitLeft = (d) => round2(d.form.amount - d.lines.reduce((n, l) => n + l.amount, 0));

/** The check card shows and saves the lines too, so each change here is kept however the card is left. One line is just a category. */
function keepLines(d) {
  d.split = d.lines.length > 1;
  if (d.split) d.form.categoryConfirmed = true;
  else if (d.lines.length) { d.form.categoryId = d.lines[0].categoryId; d.form.categoryConfirmed = true; }
}

const pad = (title, value, done) => openPad({ title, value, onCommit: (n) => done(round2(Math.abs(n))) });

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
    let saveBtn = null;
    // Updated in place: a repaint would replace the bar under the finger.
    const sync = () => {
      const left = splitLeft(d);
      for (const paint of painters) paint();
      leftText.textContent = left < -0.004 ? "Too much by" : "Left to assign";
      leftSum.textContent = fmt(Math.abs(left));
      saveBtn.disabled = !(d.lines.length && Math.abs(left) < 0.005 && d.lines.every((l) => l.categoryId && l.amount > 0));
    };
    const rows = d.lines.map((line) => {
      const name = catLabel(s, line.categoryId);
      const amount = h("button", { type: "button", class: "gd-amt", "aria-label": `Type the amount for ${name}`, onclick: () => typeAmount(ctx, d, line, name) });
      const bar = splitBar({ total: f.amount, value: line.amount, label: name, onDrag: (v) => { dragSplit(f.amount, d.lines, line, v); sync(); } });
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
      // One line is just a category.
      const one = d.lines.length === 1;
      saveDraft(ctx, s.budget, d, { ...f, categoryId: one ? d.lines[0].categoryId : "", categoryConfirmed: true, splits: one ? null : d.lines.map((l) => ({ ...l })) });
    };
    const saveRow = h("div", { class: "gd-edit" }, btn("Save", { block: true, kind: "primary", onClick: save }));
    saveBtn = saveRow.querySelector("button");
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
    const accounts = accountSelectOptions(s.budget, f.accountId);
    const targets = transferSelectOptions(s.budget, f.accountId);
    if (d.to === f.accountId) d.to = "";
    const named = (list, id) => list.find((o) => o.value && o.value === id)?.label || "Choose";
    const date = h("input", { type: "date", value: f.date, "aria-label": "Date" });
    date.addEventListener("change", () => { f.date = date.value || f.date; ctx.render(); });
    const note = h("input", { class: "input", type: "text", value: f.note, placeholder: "Add a note...", "aria-label": "Note" });
    note.addEventListener("input", () => { f.note = note.value; });
    const save = () => {
      if (!d.to) { toast("Choose where the money went."); return; }
      saveDraft(ctx, s.budget, d, { ...f, payee: "", categoryId: "", splits: null, isRefund: false, isTransfer: true, transferAccountId: d.to, type: "transfer" });
    };
    return {
      tab: "Transfer",
      tight: true,
      kicker: "Between accounts",
      title: `Transfer ${fmt(f.amount)}`,
      retitle: () => pad("Amount", f.amount, (n) => { if (n > 0) { f.amount = n; ctx.render(); } }),
      body: [
        row("From", named(accounts, f.accountId), () => openPicker({ title: "From", options: accounts, value: f.accountId, onPick: (v) => { f.accountId = v; ctx.render(); } })),
        row("To", named(targets, d.to), () => openPicker({ title: "To", options: targets.slice(1), value: d.to, onPick: (v) => { d.to = v; ctx.render(); } })),
        h("label", { class: "gd-row gd-date" }, h("span", { text: "Date" }), h("span", { class: "gd-amt", text: `${f.date === todayKey() ? "Today" : friendlyDate(f.date)}\u00a0›` }), date),
        d.noting || f.note ? note : row("Note", "Add", () => { d.noting = true; ctx.render(); ctx.guideFocus(".gd-lead input[type=text]"); }),
        h("div", { class: "gd-edit" }, btn("Save", { block: true, kind: "primary", onClick: save })),
      ],
    };
  },
};
