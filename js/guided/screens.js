// Guided tab screens: each returns the white card to read and the gold cards to choose from.
import { h, toast } from "../ui.js";
import { fmt, fmtSigned, monthKey, monthLabel, round2 } from "../util.js";
import { budgetSnapshot } from "../calc.js";
import { goalNeedOf } from "../fundone.js";
import { displayName } from "../payees.js";
import { friendlyDate } from "../friendly.js";
import { needsApproval, collectReminders, canWait } from "../notify.js";
import { learnPlace, loadPlaces, savePlaces } from "../places.js";
import { openTx, openFixTransactions } from "../views/transactions.js";
import { openCover, openHistory } from "../views/budget.js";
import { openCategorySheet } from "../views/budget/catsheet.js";
import { categoryForm, openNote, openAddCategory } from "../views/budget/category.js";
import { openMove } from "../views/budget/movesheet.js";
import { openAuto, openFundGoal } from "../views/budget/fund.js";
import { openAccountPage } from "../views/accounts/page.js";
import { runAlertAction } from "../app/panels.js";
import { payeesNear, payeeCategories, recentPayees } from "./data.js";

const short = (n) => n < -0.005;
const left = (n) => (short(n) ? `${fmt(-n)} over` : `${fmt(n)} left`);

function info(ctx) {
  const budget = ctx.budget();
  const month = monthKey();
  const snap = budgetSnapshot(budget, month, month);
  const cats = (budget.categories || []).filter((c) => !c.archived);
  const groups = (budget.categoryGroups || []).filter((g) => cats.some((c) => c.groupId === g.id));
  const avail = (id) => round2(snap.available[id] || 0);
  const accounts = [...(budget.accounts || []), ...(budget.creditCards || [])].filter((a) => !a.archived);
  return { budget, month, snap, cats, groups, avail, accounts, ro: !!ctx.readOnly() };
}

const catPick = (s, c) => ({ label: c.name, small: left(s.avail(c.id)), warn: short(s.avail(c.id)), to: { id: "cat", cat: c.id } });
const buy = (ctx, opts) => openTx(ctx, null, opts);

/** Things to do something about, most pressing first. */
function todo(ctx, s) {
  const over = s.cats.filter((c) => !c.creditCardId && short(s.avail(c.id)));
  const waiting = (s.budget.transactions || []).filter(needsApproval).length;
  const other = collectReminders(s.budget, s.month).filter((n) => n.kind !== "overspend" && n.kind !== "unconfirmed");
  const now = other.filter((n) => !canWait(n));
  return { over, waiting, now, later: other.filter(canWait), count: over.length + (waiting ? 1 : 0) + now.length };
}

const storeCard = (ctx, s, name, others) => ({
  tab: name,
  kicker: "You're here",
  title: name,
  say: payeeCategories(s.budget, name).length ? null : "Nothing bought here yet, so no category to show.",
  picks: [
    ...payeeCategories(s.budget, name).map((id) => catPick(s, s.cats.find((c) => c.id === id))),
    !s.ro && { label: "Add a purchase here", wide: true, run: () => buy(ctx, { payee: name }) },
  ],
  links: [
    others.length && { label: "A different store", to: { id: "stores" } },
    { label: "Something else", to: { id: "menu" } },
  ],
});

const menu = (ctx, s, here) => {
  const t = todo(ctx, s);
  return {
    tab: "Start",
    title: "What do you need?",
    picks: [
      !s.ro && { label: "I bought something", run: () => buy(ctx) },
      { label: "Can I spend?", small: "What's left", to: { id: "groups" } },
      t.count && { label: "Needs you", small: `${t.count} thing${t.count === 1 ? "" : "s"}`, warn: true, to: { id: "todo" } },
      { label: "Plan my money", small: `${fmt(s.snap.free)} to assign`, warn: short(s.snap.free), to: { id: "plan" } },
      { label: "My accounts", to: { id: "accounts" } },
      { label: "What happened?", small: "Recent spending", to: { id: "recent" } },
    ],
    links: [
      here.near.length === 1 && { label: `Back to ${here.near[0]}`, to: { id: "home" } },
      { label: "I'm at a store: remember this spot", to: { id: "remember" } },
    ],
  };
};

export const SCREENS = {
  home(ctx, s, p, here) {
    if (here.near.length === 1) return storeCard(ctx, s, here.near[0], []);
    if (here.near.length > 1) return { ...SCREENS.stores(ctx, s, p, here), tab: "Start" };
    return menu(ctx, s, here);
  },
  menu: (ctx, s, p, here) => ({ ...menu(ctx, s, here), tab: "Menu" }),
  stores: (ctx, s, p, here) => ({
    tab: "Stores",
    title: "Which store are you at?",
    picks: here.near.map((name) => ({ label: name, to: { id: "store", name } })),
    links: [{ label: "None of these", to: { id: "menu" } }],
  }),
  store: (ctx, s, p, here) => storeCard(ctx, s, p.name, here.near.filter((n) => n !== p.name)),

  remember(ctx, s, p, here) {
    return {
      tab: "Save spot",
      title: "Which store is this?",
      say: "The spot is saved on this phone only. Next time you open the app here, it shows what's left.",
      picks: recentPayees(s.budget).map((name) => ({ label: name, run: async () => {
        const pos = await here.locate(true);
        if (!pos) { toast("Couldn't get your location. Check that it's allowed for this app."); return; }
        const was = loadPlaces(s.budget.id);
        const next = learnPlace(was, name, pos);
        if (next === was && !payeesNear(s.budget, was, pos).includes(name)) { toast("Your location is too rough right now. Try again outside."); return; }
        savePlaces(s.budget.id, next);
        here.refresh(pos);
      } })),
    };
  },

  groups: (ctx, s) => ({
    tab: "Spend",
    title: "What's it for?",
    picks: s.groups.map((g) => {
      const mine = s.cats.filter((c) => c.groupId === g.id);
      const over = mine.filter((c) => !c.creditCardId && short(s.avail(c.id))).length;
      return { label: g.name, small: over ? `${over} over` : `${fmt(mine.reduce((n, c) => n + s.avail(c.id), 0))} left`, warn: over > 0, to: { id: "group", group: g.id } };
    }),
    links: [!s.ro && { label: "Add a category", run: () => openAddCategory(ctx) }],
  }),

  group(ctx, s, p) {
    const g = s.groups.find((x) => x.id === p.group);
    if (!g) return null;
    return { tab: g.name, title: g.name, picks: s.cats.filter((c) => c.groupId === g.id).map((c) => catPick(s, c)) };
  },

  cat(ctx, s, p) {
    const c = s.cats.find((x) => x.id === p.cat);
    if (!c) return null;
    const av = s.avail(c.id);
    const need = goalNeedOf(c, s.snap, s.month);
    const edit = !s.ro;
    return {
      tab: c.name,
      kicker: c.name,
      title: left(av),
      warn: short(av),
      say: need > 0.005 ? `Its goal still needs ${fmt(need)} in ${monthLabel(s.month)}.` : null,
      picks: [
        edit && short(av) && !c.creditCardId && { label: "Cover it", warn: true, run: () => openCover(ctx, s.month, undefined, c.id) },
        edit && !c.creditCardId && { label: "I bought something", run: () => buy(ctx, { categoryId: c.id }) },
        edit && need > 0.005 && { label: "Fund the goal", small: fmt(need), run: () => openFundGoal(ctx, c) },
        edit && { label: "Put money here", run: () => openMove(ctx, "rta", c.id) },
        edit && av > 0.005 && { label: "Take money out", run: () => openMove(ctx, c.id) },
        { label: "Look closer", small: "Activity and history", run: () => openCategorySheet(ctx, c, { categoryForm, openNote }) },
      ],
    };
  },

  todo(ctx, s) {
    const t = todo(ctx, s);
    const alert = (n) => ({ label: n.title, run: () => ctx.guideAway(() => runAlertAction(ctx, n)) });
    return {
      tab: "Needs you",
      title: t.count ? "Pick one to fix" : "All clear",
      say: t.count ? null : "Nothing needs you right now.",
      links: t.later.length ? [{ label: `When you have time (${t.later.length})`, to: { id: "later" } }] : [],
      picks: [
        ...t.over.map((c) => ({ label: c.name, small: left(s.avail(c.id)), warn: true, run: () => openCover(ctx, s.month, undefined, c.id) })),
        t.waiting && { label: "Check categories", small: `${t.waiting} transaction${t.waiting === 1 ? "" : "s"}`, run: () => openFixTransactions(ctx) },
        ...t.now.map(alert),
      ],
    };
  },

  later(ctx, s) {
    const t = todo(ctx, s);
    return { tab: "Later", title: "When you have time", picks: t.later.map((n) => ({ label: n.title, run: () => ctx.guideAway(() => runAlertAction(ctx, n)) })) };
  },

  plan: (ctx, s) => ({
    tab: "Plan",
    kicker: "Ready to Assign",
    title: fmt(s.snap.free),
    warn: short(s.snap.free),
    picks: [
      !s.ro && { label: "Fund my goals", run: () => openAuto(ctx) },
      !s.ro && { label: "Move money", run: () => openMove(ctx) },
      { label: "Assign by hand", small: "The full budget", run: () => ctx.guideGo("budget") },
      { label: "Past months", run: () => openHistory(ctx) },
      { label: "How am I doing?", small: "Days of buffer, age of money", run: () => openHistory(ctx, "insights") },
    ],
  }),

  accounts: (ctx, s) => ({
    tab: "Accounts",
    title: "Which account?",
    picks: s.accounts.map((a) => {
      const n = Number(s.snap.balances[a.id] || 0);
      const card = (s.budget.creditCards || []).some((c) => c.id === a.id);
      return { label: a.name, small: fmt(n), warn: !card && short(n), run: () => openAccountPage(ctx, a, card) };
    }),
    links: [{ label: "All accounts", run: () => ctx.guideGo("accounts") }],
  }),

  recent(ctx, s) {
    const rows = (s.budget.transactions || []).map((t, i) => [t, i]).filter(([t]) => t.subtype !== "starting_balance" && !t.transferAccountId && t.type !== "payment" && t.type !== "transfer")
      .sort(([a, i], [b, j]) => String(b.date).localeCompare(String(a.date)) || j - i).slice(0, 6).map(([t]) => t);
    return {
      tab: "Recent",
      title: rows.length ? "The last few" : "Nothing yet",
      body: rows.map((t) => h("button", { type: "button", class: "gd-row", onclick: () => openTx(ctx, t) },
        h("span", {}, h("b", { text: displayName(s.budget, t.originalPayee || t.payee) || "No payee" }), h("small", { text: friendlyDate(t.date) })),
        h("span", { class: "gd-amt", text: fmtSigned(t.type === "income" ? Math.abs(t.amount) : -t.amount) }))),
      links: [{ label: "All transactions", run: () => ctx.guideGo("transactions") }],
    };
  },
};

export function screenFor(ctx, step, here) {
  return SCREENS[step.id]?.(ctx, info(ctx), step, here) || null;
}

export const todoCount = (ctx) => todo(ctx, info(ctx)).count;
