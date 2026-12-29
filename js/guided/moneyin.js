// Guide money in: income or a return, then the purchase questions.
import { openPicker } from "../ui/picker.js";
import { fmt, todayKey, isCard, RTA } from "../util.js";
import { displayName } from "../payees.js";
import { openTx } from "../views/transactions.js";
import { availableIn, catOptionsForAccount, accountForPayee, defaultAccountId, withAvailable } from "../views/transactions/fields.js";
import { newDraft } from "./purchase.js";
import { frequentCategories, incomeAccountId, payeeCategories } from "./data.js";

function start(ctx, kind) {
  const budget = ctx.budget();
  const account = kind === "income" ? incomeAccountId(budget) : defaultAccountId(budget);
  if (ctx.txReadOnly(null) || !account) { openTx(ctx, null, { isRefund: true, categoryId: kind === "income" ? RTA : "" }); return; }
  const d = newDraft(budget);
  d.kind = kind;
  d.usualAccount = account;
  Object.assign(d.form, { isRefund: true, accountId: account, categoryId: kind === "income" ? RTA : "", categoryConfirmed: kind === "income" });
  ctx.guideTo({ id: "buyamt", d });
}

/** A return's store brings the account it was last bought on. */
export function setReturnStore(budget, d, name) {
  d.form.payee = name;
  d.form.categoryId = "";
  if (!d.handAccount) d.form.accountId = accountForPayee(budget, d.form, name, d.usualAccount);
}

export const MONEY_IN = {
  moneyin: (ctx) => ({
    tab: "Money in",
    kicker: "Money came in",
    title: "Income or a return?",
    picks: [
      { label: "Income", small: "Goes to Ready to Assign", wide: true, run: () => start(ctx, "income") },
      { label: "A return", small: "Back to what you spent it from", wide: true, run: () => start(ctx, "return") },
    ],
  }),

  retcat(ctx, s, p) {
    const d = p.d;
    const f = d.form;
    const budget = s.budget;
    const done = (id) => { f.categoryId = id; f.categoryConfirmed = true; ctx.guideTo({ id: "buycheck", d }); };
    const usual = payeeCategories(budget, displayName(budget, f.payee.trim()));
    const ids = usual.length ? usual : frequentCategories(budget, todayKey()).slice(0, 4).map((c) => c.id);
    const other = () => {
      const free = availableIn(budget, todayKey().slice(0, 7));
      openPicker({ title: "Category", options: withAvailable(catOptionsForAccount(budget, f.accountId), free), value: "", noKeyboard: true, onPick: done });
    };
    return {
      tab: "Category",
      kicker: `${fmt(f.amount)} back${isCard(budget, f.accountId) ? " to your card" : ""}`,
      title: "What was it spent from?",
      picks: [
        ...ids.map((id) => ({ label: s.cats.find((c) => c.id === id)?.name, small: `${fmt(s.avail(id))} left`, run: () => done(id) })),
        { label: "Another category", run: other },
      ],
    };
  },
};
