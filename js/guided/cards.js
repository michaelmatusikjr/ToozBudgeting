// Guide detail cards.
import { h, btn } from "../ui.js";
import { fmt, todayKey } from "../util.js";
import { cardAside, lastReconciledDate } from "../calc.js";
import { detailRows, signedAmount } from "../txInfo.js";
import { displayName } from "../payees.js";
import { friendlyDate } from "../friendly.js";
import { openTx } from "../views/transactions.js";
import { editDraft, startTransfer } from "./purchase.js";
import { startMoveExtra } from "./moveextra.js";
import { editTransfer } from "./split.js";
import { currentPayee } from "./payee.js";
import { sumSigned } from "../search/find.js";
import { blankTxFilters } from "../views/transactions/filters.js";
import { owes, payeeCategories } from "./data.js";
import { link, payeeLink } from "./parts.js";
import { extraLine } from "../views/accounts/extra.js";
import { payingAccount } from "../views/transactions/import.js";
import { bufferControl } from "../views/bufferlarge.js";
import { historyButton } from "../views/txHistory.js";

const LAST = 5; // newest transactions on an account, payee or category card
const FOUND = 30; // newest matches on a search-result card

const left = (n) => (n < -0.005 ? `${fmt(-n)} over` : `${fmt(n)} left`);
export const who = (b, t) => displayName(b, t.originalPayee || t.payee) || (t.subtype === "starting_balance" ? "Starting balance" : t.type === "payment" ? "Card payment" : t.type === "transfer" ? "Transfer" : "No payee");
const newest = (list) => [...list].reverse().sort((a, b) => String(b.date).localeCompare(String(a.date)));

export const big = (text, warn) => h("p", { class: `gd-big${warn ? " warn" : ""}`, text });
export const fact = ([k, v]) => h("div", { class: "gd-fact" }, h("span", { text: k }), h("b", { text: v }));
const edit = (label, run) => h("div", { class: "gd-edit" }, btn(label, { block: true, kind: "primary", onClick: run }));
export const row = (ctx, to, title, sub, amount) => h("button", { type: "button", class: "gd-row", onclick: () => ctx.guideTo(to) },
  h("span", {}, h("b", { text: title }), sub ? h("small", { text: sub }) : null),
  h("span", { class: "gd-amt", text: amount }));

/** A heading and tappable transaction rows, newest first, saying how many are left out; `filter` lists them all. */
function txRows(ctx, budget, list, max, { title = who, filter } = {}) {
  const rows = newest(list);
  if (!rows.length) return [h("p", { class: "gd-say", text: "No transactions yet." })];
  return [
    h("p", { class: "gd-sub", text: rows.length > max ? `Newest ${max} of ${rows.length} transactions` : "Transactions" }),
    ...rows.slice(0, max).map((t) => row(ctx, { id: "tx", tx: t.id }, title(budget, t), friendlyDate(t.date), signedAmount(budget, t))),
    filter && rows.length > max ? link([`See all ${rows.length}`, () => ctx.guideTo({ id: "txlist", f: { ...blankTxFilters(), ...filter }, locked: true })]) : null,
  ];
}

export const CARDS = {
  tx(ctx, s, p) {
    const t = (s.budget.transactions || []).find((x) => x.id === p.tx);
    if (!t) return null;
    const name = who(s.budget, t);
    const facts = detailRows(s.budget, t).filter(([k]) => k !== "Amount");
    const cat = !t.splits?.length && s.cats.find((c) => c.id === t.categoryId);
    if (cat) facts.splice(facts.findIndex(([k]) => k === "Category") + 1, 0, ["In that category", left(s.avail(cat.id))]);
    const hist = historyButton(ctx, t, { block: true });
    return {
      tab: name,
      kicker: "Transaction",
      title: payeeLink(name),
      body: [big(signedAmount(s.budget, t)), ...facts.map(fact), bufferControl(ctx, t.id),
        h("div", { class: "gd-actions" }, edit(ctx.txReadOnly(t) ? "View" : "Edit", () => {
          const between = !ctx.txReadOnly(t) && editTransfer(s.budget, t);
          const d = between || (!ctx.txReadOnly(t) && editDraft(s.budget, t));
          if (d) ctx.guideTo({ id: between ? "xfer" : "buycheck", d }); else openTx(ctx, t);
        }), hist ? h("div", { class: "gd-edit" }, hist) : null)],
    };
  },

  account(ctx, s, p) {
    const a = s.accounts.find((x) => x.id === p.acc);
    if (!a) return null;
    const card = (s.budget.creditCards || []).some((c) => c.id === a.id);
    const n = Number(s.snap.balances[a.id] || 0);
    const mine = (s.budget.transactions || []).filter((t) => t.accountId === a.id);
    const rec = lastReconciledDate(s.budget, a.id);
    const aside = card && cardAside(s.budget, a.id);
    const open = mine.filter((t) => !t.cleared && !t.reconciled && t.subtype !== "starting_balance").length;
    return {
      tab: a.name,
      kicker: card ? "Credit card" : "Account",
      title: a.name,
      body: [big(card ? owes(n) : fmt(n), card ? n > 0.005 : n < -0.005),
        fact(["Reconciled", rec ? friendlyDate(rec) : "Never"]),
        fact(["Not cleared yet", String(open)]),
        aside ? fact(["Set aside to pay it", fmt(aside.held)]) : null,
        aside?.extra ? extraLine(aside.extra, !s.ro && (() => startMoveExtra(ctx, a.id))) : null,
        h("div", { class: "gd-actions" },
          s.ro ? null : edit("Reconcile", () => ctx.guideTo({ id: "rec", acc: a.id, d: {} })),
          s.ro ? null : card ? edit("Pay", () => startTransfer(ctx, payingAccount(s.budget, a.id), { to: a.id })) : edit("Transfer", () => startTransfer(ctx, a.id))),
        s.ro ? null : edit("Edit", () => ctx.guideTo({ id: "aedit", acc: a.id })),
        ...txRows(ctx, s.budget, mine, LAST, { filter: { accountId: a.id } })],
    };
  },

  payee(ctx, s, p) {
    currentPayee(s.budget, p);
    const mine = (s.budget.transactions || []).filter((t) => t.subtype !== "starting_balance" && displayName(s.budget, t.originalPayee || t.payee) === p.name);
    if (!mine.length && !(s.budget.payees || []).some((r) => r.added && displayName(s.budget, r.name) === p.name)) return null;
    const month = mine.filter((t) => String(t.date).startsWith(todayKey().slice(0, 7)));
    const usual = payeeCategories(s.budget, p.name).map((id) => s.cats.find((c) => c.id === id)).filter(Boolean);
    return {
      tab: p.name,
      kicker: "Payee",
      title: p.name,
      body: [big(`${fmt(Math.abs(sumSigned(s.budget, month)))} this month`),
        fact(["Times", String(mine.length)]),
        mine.length ? fact(["Last", friendlyDate(newest(mine)[0].date)]) : null,
        ...usual.map((c) => row(ctx, { id: "cat", cat: c.id }, c.name, "Usual category", left(s.avail(c.id)))),
        edit("Edit", () => ctx.guideTo({ id: "pedit", ref: p })),
        ...txRows(ctx, s.budget, mine, LAST, { title: (b, t) => s.cats.find((c) => c.id === t.categoryId)?.name || who(b, t), filter: { payee: p.name } })],
    };
  },

  group(ctx, s, p) {
    const g = (s.budget.categoryGroups || []).find((x) => x.id === p.group);
    if (!g) return null;
    const cats = s.cats.filter((c) => c.groupId === g.id);
    const total = cats.reduce((n, c) => n + s.avail(c.id), 0);
    return {
      tab: g.name,
      kicker: "Category group",
      title: g.name,
      body: [big(left(total), total < -0.005),
        ...cats.map((c) => row(ctx, { id: "cat", cat: c.id }, c.name, null, left(s.avail(c.id)))),
        s.ro ? null : edit("Edit", () => ctx.guideTo({ id: "gedit", group: g.id }))],
      links: [{ label: "History", to: { id: "cathist", group: g.id } }],
    };
  },

  archived(ctx, s, p) {
    const c = (s.budget.categories || []).find((x) => x.id === p.cat && x.archived);
    if (!c) return null;
    const mine = (s.budget.transactions || []).filter((t) => t.categoryId === c.id || t.splits?.some((x) => x.categoryId === c.id));
    return {
      tab: c.name,
      kicker: "Archived category",
      title: c.name,
      body: [fact(["Group", (s.budget.categoryGroups || []).find((g) => g.id === c.groupId)?.name || "None"]),
        s.ro ? null : edit("Edit or restore", () => ctx.guideTo({ id: "cedit", cat: c.id })),
        ...txRows(ctx, s.budget, mine, LAST, { filter: { categoryId: c.id } })],
      links: [{ label: "History", to: { id: "cathist", cat: c.id } }],
    };
  },

  found(ctx, s, p) {
    const ids = new Set(p.go.ids);
    const hit = (s.budget.transactions || []).filter((t) => ids.has(t.id));
    if (!hit.length) return null;
    return {
      tab: "Results",
      kicker: "Search",
      title: p.go.label,
      body: [big(sumSigned(s.budget, hit) > 0 ? `+${fmt(sumSigned(s.budget, hit))}` : fmt(sumSigned(s.budget, hit))),
        ...txRows(ctx, s.budget, hit, FOUND)],
      links: [{ label: "Filter in Transactions", to: { id: "txlist", q: p.go.query || "", chips: p.go.chips || [], f: { ...blankTxFilters(), ...p.go.filters }, locked: true } }],
    };
  },
};

// Search results for settings, by their Settings section.
const SETTING_STEPS = { Appearance: "setlook", Household: "setpeople", Notifications: "setalerts", Payees: "setbudgets", "This budget": "setbudgets", "Remove or reset": "setbackup", "This device": "settings" };

/** The card a search result opens, or null when it belongs on a regular screen. */
export function cardFor(budget, go) {
  if (go.act === "screen" && go.nav === "insights") return { id: "trends" };
  if (go.act === "tx") return { id: "tx", tx: go.id };
  if (go.act === "account") return { id: "account", acc: go.id };
  if (go.act === "payeeTx") return { id: "payee", name: go.name };
  if (go.act === "group") return { id: "group", group: go.id };
  if (go.act === "txList" && go.ids) return { id: "found", go };
  if (go.act === "category") {
    const c = budget.categories.find((x) => x.id === go.id);
    return c ? { id: c.archived ? "archived" : "cat", cat: c.id } : null;
  }
  if (go.act === "screen" && ["accounts", "settings"].includes(go.nav)) return { id: go.nav };
  if (go.act === "setting" && SETTING_STEPS[go.section]) return { id: SETTING_STEPS[go.section] };
  return null;
}
