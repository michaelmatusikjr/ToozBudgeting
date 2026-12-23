// Guide splits and transfers: a purchase draft's other two shapes.
import { h, btn, openPad, toast } from "../ui.js";
import { openPicker } from "../ui/picker.js";
import { friendlyDate } from "../friendly.js";
import { fmt, todayKey, round2 } from "../util.js";
import { accountSelectOptions, availableIn, splitCatOptions, transferSelectOptions, withAvailable } from "../views/transactions/fields.js";
import { orderCategoryOptions } from "../views/transactions/catorder.js";
import { saveDraft } from "./purchase.js";

const row = (label, value, run) => h("button", { type: "button", class: "gd-row", onclick: run }, h("span", { text: label }), h("span", { class: "gd-amt", text: value ? `${value} ›` : "›" }));
const more = (text, run) => h("div", { class: "gd-mores" }, h("button", { type: "button", class: "gd-more", text, onclick: run }));
const catLabel = (s, id) => s.budget.categories.find((c) => c.id === id)?.name || "Choose";
export const splitLeft = (d) => round2(d.form.amount - d.lines.reduce((n, l) => n + l.amount, 0));

const pad = (title, value, done) => openPad({ title, value, onCommit: (n) => done(round2(Math.abs(n))) });

function pickCategory(ctx, s, d, value, onPick) {
  const free = availableIn(s.budget, (d.form.date || todayKey()).slice(0, 7));
  const options = orderCategoryOptions(s.budget, withAvailable(splitCatOptions(s.budget), free), { payee: d.form.payee, available: free });
  openPicker({ title: "Category", options, value, noKeyboard: true, onPick: (v) => { if (v) onPick(v); } });
}

export const SPLITS = {
  split(ctx, s, p) {
    const d = p.d;
    const f = d.form;
    if (d.saved) return null;
    d.lines ||= f.categoryId && s.cats.some((c) => c.id === f.categoryId && !c.creditCardId) ? [{ categoryId: f.categoryId, amount: 0 }] : [];
    const left = splitLeft(d);
    const ready = d.lines.length > 0 && Math.abs(left) < 0.005 && d.lines.every((l) => l.categoryId && l.amount > 0);
    const add = () => pickCategory(ctx, s, d, "", (categoryId) => {
      const line = { categoryId, amount: 0 };
      d.lines.push(line);
      ctx.render();
      pad(catLabel(s, categoryId), Math.max(0, splitLeft(d)), (n) => { line.amount = n; ctx.render(); });
    });
    const save = () => {
      // One line is just a category.
      const one = d.lines.length === 1;
      saveDraft(ctx, s.budget, d, { ...f, categoryId: one ? d.lines[0].categoryId : "", categoryConfirmed: true, splits: one ? null : d.lines.map((l) => ({ ...l })) });
    };
    return {
      tab: "Split",
      tight: true,
      title: `Split ${fmt(f.amount)}`,
      retitle: () => pad("Amount", f.amount, (n) => { if (n > 0) { f.amount = n; ctx.render(); } }),
      body: [
        ...d.lines.map((line) => row(catLabel(s, line.categoryId), fmt(line.amount), () => ctx.guideTo({ id: "splitline", d, line }))),
        row("Add a category", "", add),
        h("div", { class: "gd-fact" }, h("span", { text: left < -0.004 ? "Too much by" : "Left to assign" }), h("b", { text: fmt(Math.abs(left)) })),
        h("div", { class: "gd-edit" }, btn("Save", { block: true, kind: "primary", disabled: !ready, onClick: save })),
        more("Transfer instead", () => ctx.guideTo({ id: "xfer", d })),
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
        row("Category", name, () => pickCategory(ctx, s, d, line.categoryId, (v) => { line.categoryId = v; ctx.render(); })),
        row("Amount", fmt(line.amount), () => pad(name, line.amount || Math.max(0, splitLeft(d)), (n) => { line.amount = n; ctx.render(); })),
        h("div", { class: "gd-edit" }, btn("Done", { block: true, kind: "primary", onClick: () => ctx.guideBack() })),
        more("Remove this line", () => { d.lines.splice(d.lines.indexOf(line), 1); ctx.guideBack(); }),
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
        h("label", { class: "gd-row gd-date" }, h("span", { text: "Date" }), h("span", { class: "gd-amt", text: `${f.date === todayKey() ? "Today" : friendlyDate(f.date)} ›` }), date),
        d.noting || f.note ? note : row("Note", "Add", () => { d.noting = true; ctx.render(); ctx.guideFocus(".gd-lead input[type=text]"); }),
        h("div", { class: "gd-edit" }, btn("Save", { block: true, kind: "primary", onClick: save })),
      ],
    };
  },
};
