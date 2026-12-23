// Guided tab screens: a white card and gold choices.
import { btn, field, h, openSheet, textInput, toast } from "../ui.js";
import { addPayee } from "../mutate.js";
import { fmt, fmtSigned, monthKey, monthLabel, round2, todayKey } from "../util.js";
import { byActivity } from "../accountorder.js";
import { budgetSnapshot } from "../calc.js";
import { goalNeedOf } from "../fundone.js";
import { displayName } from "../payees.js";
import { friendlyDate } from "../friendly.js";
import { canWait } from "../notify.js";
import { learnPlace, loadPlaces, newSpot, savePlaces } from "../places.js";
import { PURCHASE, startPurchase } from "./purchase.js";
import { askSpotName } from "../spots.js";
import { openCover, openHistory } from "../views/budget.js";
import { openCategorySheet } from "../views/budget/catsheet.js";
import { categoryForm, openNote, openAddCategory } from "../views/budget/category.js";
import { openMove } from "../views/budget/movesheet.js";
import { openAuto, openFundGoal } from "../views/budget/fund.js";
import { reviewDeck, reviewItems } from "./review.js";
import { myUserId } from "../spender.js";
import { FUTURE } from "./future.js";
import { CARDS } from "./cards.js";
import { SETTING_CARDS } from "./settings.js";
import { payeesNear, payeeCategories, recentPayees, categoriesByUse, frequentCategories, lastWeek } from "./data.js";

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
const buy = (ctx, opts) => startPurchase(ctx, opts);

/** What the review would deal out: how many are urgent, and how many there are in all. */
function todo(ctx, s) {
  const items = reviewItems(s.budget, undefined, myUserId(ctx.account));
  return { now: items.filter((i) => !i.alert || !canWait(i.alert)).length, all: items.length };
}

/** Saves where the phone is as `name`'s spot; `add` is the budget with a new payee to store first. */
async function saveSpot(ctx, here, budget, name, add) {
  const pos = await here.locate(true);
  if (!pos) { toast("Couldn't get your location. Check that it's allowed for this app."); return false; }
  const was = loadPlaces(budget.id);
  const next = learnPlace(was, name, pos);
  if (next === was && !payeesNear(budget, was, pos).includes(name)) { toast("Your location is too rough right now. Try again outside."); return false; }
  savePlaces(budget.id, next);
  const added = newSpot(budget, was, next, name);
  here.refresh(pos);
  if (add && add !== budget) ctx.updateBudget(() => add, { op: { action: "payee-added", label: `Added the payee ${name}` } });
  return { added };
}

/** After whatever sheet asked for the spot has closed. */
const nameIt = (ctx, saved) => saved?.added && askSpotName(ctx.budget(), saved.added);

function newStore(ctx, here) {
  const input = textInput({ placeholder: "Store name" });
  let busy = false;
  const save = async () => {
    if (busy) return;
    const typed = input.value;
    const made = addPayee(ctx.budget(), typed);
    if (made.error) { toast(made.error); return; }
    busy = true;
    // Added again once the location is in, so a sync that lands in between isn't overwritten.
    const pos = await here.locate(true);
    const now = addPayee(ctx.budget(), typed);
    const saved = pos && await saveSpot(ctx, here, ctx.budget(), now.name, now.budget);
    if (saved) { sheet.close(); nameIt(ctx, saved); }
    else if (!pos) toast("Couldn't get your location. Check that it's allowed for this app.");
    busy = false;
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
  const sheet = openSheet({
    title: "New store",
    closeLabel: "Discard",
    body: (host) => host.append(field("Store name", input), btn("Save this spot", { block: true, onClick: save })),
  });
  input.focus();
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
      { label: "Can I spend?", small: "What's left", to: { id: "spend" } },
      t.all && { label: "Needs you", small: t.now ? `${t.now} thing${t.now === 1 ? "" : "s"}` : "When you have time", warn: t.now > 0, to: { id: "review" } },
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
  ...FUTURE,
  ...CARDS,
  ...SETTING_CARDS,
  ...PURCHASE,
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
      picks: [
        !s.ro && { label: "A new store", small: "Type its name", wide: true, run: () => newStore(ctx, here) },
        ...recentPayees(s.budget).map((name) => ({ label: name, run: async () => nameIt(ctx, await saveSpot(ctx, here, s.budget, name)) })),
      ],
    };
  },

  spend: (ctx, s) => ({
    tab: "Spend",
    title: "Can I spend?",
    picks: frequentCategories(s.budget, todayKey()).map((c) => catPick(s, c)),
    links: [{ label: "Show all categories", button: true, to: { id: "all" } }],
  }),

  all: (ctx, s) => ({
    tab: "All",
    title: "All categories",
    say: "Most used first.",
    // Card payment money is asked about too, just never ahead of spending.
    picks: [...categoriesByUse(s.budget, todayKey()), ...s.cats.filter((c) => c.creditCardId)].map((c) => catPick(s, c)),
    links: [!s.ro && { label: "Add a category", run: () => openAddCategory(ctx) }],
  }),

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
        edit && !c.creditCardId && { label: "Fund a later month", to: { id: "catmonths", cat: c.id } },
        edit && av > 0.005 && { label: "Take money out", run: () => openMove(ctx, c.id) },
        { label: "Look closer", small: "Activity and history", run: () => openCategorySheet(ctx, c, { categoryForm, openNote }) },
      ],
    };
  },

  review: (ctx, s, p) => ({ tab: "Review", deck: () => reviewDeck(ctx, p, () => ctx.guideStart()) }),

  plan: (ctx, s) => ({
    tab: "Plan",
    kicker: "Ready to Assign",
    title: fmt(s.snap.free),
    warn: short(s.snap.free),
    picks: [
      !s.ro && { label: "Fund my goals", run: () => openAuto(ctx) },
      !s.ro && { label: "Move money", run: () => openMove(ctx) },
      !s.ro && { label: "Fund a later month", to: { id: "months" } },
      { label: "Assign by hand", small: "The full budget", run: () => ctx.guideGo("budget") },
      { label: "Past months", run: () => openHistory(ctx) },
      { label: "How am I doing?", small: "Days of buffer, age of money", run: () => openHistory(ctx, "insights") },
    ],
  }),

  accounts: (ctx, s) => ({
    tab: "Accounts",
    title: "Which account?",
    picks: byActivity(s.budget, s.accounts).map((a) => {
      const n = Number(s.snap.balances[a.id] || 0);
      const card = (s.budget.creditCards || []).some((c) => c.id === a.id);
      return { label: a.name, small: fmt(n), warn: !card && short(n), to: { id: "account", acc: a.id } };
    }),
    links: [{ label: "All accounts", run: () => ctx.guideGo("accounts") }],
  }),

  recent(ctx, s) {
    const rows = lastWeek(s.budget, todayKey());
    const who = (t) => displayName(s.budget, t.originalPayee || t.payee) || (t.type === "payment" ? "Card payment" : t.type === "transfer" ? "Transfer" : "No payee");
    const signed = (t) => (t.type === "income" ? Math.abs(t.amount) : t.type === "transfer" || t.type === "adjustment" ? Number(t.amount) : t.type === "payment" ? -Math.abs(t.amount) : -t.amount);
    return {
      tab: "Recent",
      title: rows.length ? "The last 7 days" : "Nothing in 7 days",
      // Flat siblings, so each sticky date covers the one before it.
      body: rows.flatMap((t, i) => [
        t.date === rows[i - 1]?.date ? null : h("h2", { class: "gd-day", text: friendlyDate(t.date) }),
        h("button", { type: "button", class: "gd-row", onclick: () => ctx.guideTo({ id: "tx", tx: t.id }) },
          h("b", { text: who(t) }),
          h("span", { class: "gd-amt", text: fmtSigned(signed(t)) })),
      ]).filter(Boolean),
      links: [{ label: "All transactions", run: () => ctx.guideGo("transactions") }],
    };
  },
};

export function screenFor(ctx, step, here) {
  return SCREENS[step.id]?.(ctx, info(ctx), step, here) || null;
}
