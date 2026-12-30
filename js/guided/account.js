// Guide accounts.
import { row, primary, link } from "./parts.js";
import { h, openPad, textInput, toast } from "../ui.js";
import { openPicker } from "../ui/picker.js";
import { fmt } from "../util.js";
import { addAccount, addCreditCard, hasHistory, renameAccount } from "../mutate.js";
import { NOT_SET_ASIDE } from "../views/accounts/reconcile.js";
import { NO_DELETE, requestArchive, requestDelete } from "../views/accounts/list.js";


const KINDS = [["checking", "Checking"], ["savings", "Savings"], ["cash", "Cash"], ["card", "Credit card"]];
const isCardId = (budget, id) => (budget.creditCards || []).some((c) => c.id === id);
const listOf = (budget, card) => (card ? budget.creditCards : budget.accounts) || [];
const taken = (budget, card, name, id) => listOf(budget, card).some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase());
const nameInput = (value, placeholder) => {
  const input = textInput({ value, placeholder });
  input.setAttribute("aria-label", "Account name");
  input.setAttribute("autocapitalize", "words");
  return input;
};

export const archivedAccounts = (budget) => [...(budget.accounts || []), ...(budget.creditCards || [])].filter((a) => a.archived);

export const ACCOUNTS = {
  anew(ctx, s, p) {
    const d = p.d;
    if (d.saved) return null;
    const card = d.kind === "card";
    const input = nameInput(d.name, card ? "Name, like Amex Blue" : "Name, like Chase Checking");
    input.addEventListener("input", () => { d.name = input.value; });
    const balance = () => openPad({ title: card ? "Owed" : "Balance", value: d.balance || 0, allowNegative: !card, onCommit: (n) => { d.balance = card ? Math.abs(n) : n; ctx.render(); } });
    const save = () => {
      const name = d.name.trim();
      if (!name) { toast("Type a name."); return; }
      if (d.balance === null) { toast("Enter a balance, even if it's zero."); return; }
      if (taken(ctx.budget(), card, name)) { toast(`"${name}" already exists.`); return; }
      d.saved = true;
      ctx.updateBudget((b) => (card ? addCreditCard(b, { name, balance: Math.abs(d.balance) }) : addAccount(b, { name, type: d.kind, balance: d.balance })));
      toast(`Added ${name}`);
      ctx.guideCancel();
    };
    return {
      tab: "New",
      tight: true,
      kicker: "New",
      title: card ? "Credit card" : "Account",
      say: card ? NOT_SET_ASIDE : "The balance goes to Ready to Assign.",
      body: [input,
        row("Kind", KINDS.find(([k]) => k === d.kind)[1], () => openPicker({ title: "Kind", options: KINDS.map(([value, label]) => ({ value, label })), value: d.kind, noKeyboard: true, onPick: (v) => { d.kind = v; ctx.render(); } })),
        row(card ? "Owed now" : "Balance now", d.balance === null ? "Enter" : fmt(d.balance), balance),
        primary("Add", save)],
    };
  },

  aedit(ctx, s, p) {
    const a = s.accounts.find((x) => x.id === p.acc);
    if (!a || s.ro) return null;
    const card = isCardId(s.budget, a.id);
    const mine = (s.budget.transactions || []).filter((t) => t.accountId === a.id);
    const kept = hasHistory(s.budget, a.id);
    return {
      tab: "Edit",
      bar: "back",
      tight: true,
      kicker: card ? "Credit card" : "Account",
      title: a.name,
      body: [
        row("Name", "", () => ctx.guideTo({ id: "aname", acc: a.id })),
        row("Transactions", String(mine.length), () => (mine.length ? ctx.guideTo({ id: "found", go: { ids: mine.map((t) => t.id), label: a.name } }) : toast("No transactions yet."))),
        row("Archive", "", () => ctx.guideTo({ id: "aclose", acc: a.id })),
        kept ? h("p", { class: "gd-sub" }, NO_DELETE, h("br"), "Archive hides it. You can restore it any time.")
          : row("Delete", "", () => requestDelete(ctx, a, card)),
        primary("Done", () => ctx.guideBack()),
      ],
    };
  },

  aname(ctx, s, p) {
    const a = s.accounts.find((x) => x.id === p.acc);
    if (!a || s.ro) return null;
    const card = isCardId(s.budget, a.id);
    const input = nameInput(a.name, "");
    const save = () => {
      const name = input.value.trim();
      if (!name) { toast("Type a name."); return; }
      if (taken(ctx.budget(), card, name, a.id)) { toast(`"${name}" already exists.`); return; }
      if (name !== a.name) ctx.updateBudget((b) => renameAccount(b, a.id, card, name));
      ctx.guideBack();
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
    return { tab: "Name", bar: "cancel", kicker: a.name, title: "Name", body: [input, primary("Save", save)] };
  },

  aold(ctx, s) {
    const old = archivedAccounts(s.budget);
    return {
      tab: "Archived",
      bar: "back",
      title: old.length ? "Archived" : "Nothing archived",
      body: old.flatMap((a) => {
        const card = isCardId(s.budget, a.id);
        return [
          row(a.name, s.ro ? "" : "Restore", () => { if (!s.ro) requestArchive(ctx, a, card); }),
          hasHistory(s.budget, a.id) || s.ro ? null : link([`Delete ${a.name}`, () => requestDelete(ctx, a, card)]),
        ].filter(Boolean);
      }),
    };
  },
};
