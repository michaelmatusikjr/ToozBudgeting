// Guided tab screens.
import { btn, field, h, openSheet, textInput, toast } from "../ui.js";
import { addPayee } from "../mutate.js";
import { fmt, fmtSigned, monthKey, monthLabel, round2, signedValue, todayKey } from "../util.js";
import { byActivity } from "../accountorder.js";
import { budgetSnapshot, cardAside, cardsWithExtra, spentByMonthCat, reconcileAge } from "../calc.js";
import { monthsFor, viewMonths } from "./moveplan.js";
import { goalNeedOf } from "../fundone.js";
import { displayName } from "../payees.js";
import { friendlyDate } from "../friendly.js";
import { learnPlace, loadPlaces, newSpot, savePlaces } from "../places.js";
import { PURCHASE, startPurchase } from "./purchase.js";
import { MONEY_IN } from "./moneyin.js";
import { askSpotName } from "../spots.js";
import { openCategorySheet } from "../views/budget/catsheet.js";
import { categoryForm, openNote } from "../views/budget/category.js";
import { CATEGORIES, startCategory } from "./categories.js";
import { COVER, startCover } from "./cover.js";
import { MOVE_EXTRA } from "./moveextra.js";
import { MOVECARD, startMoneyMove, stepper } from "./movecard.js";
import { SPLITS } from "./split.js";
import { PAYEES, currentPayee } from "./payee.js";
import { PAYEE_LIST } from "./payeelist.js";
import { UPKEEP } from "./upkeep.js";
import { CLOSING } from "./closeacct.js";
import { ACCOUNTS, archivedAccounts } from "./account.js";
import { recKey, recMark } from "../views/accounts/extra.js";
import { RECONCILE } from "./reconcile.js";
import { atBank, pendingBox, ringKey, stateMark } from "./parts.js";
import { reviewDeck, reviewOver } from "./review.js";
import { reviewItems } from "./reviewitems.js";
import { dropGoal, newGoalDate } from "./goaldate.js";
import { goalFor } from "../goalhistory.js";
import { expiredDateGoals } from "../mutate.js";
import { myUserId } from "../spender.js";
import { CARDS } from "./cards.js";
import { TXLIST } from "./txlist.js";
import { TXFIX } from "./txfix.js";
import { HISTORY } from "./history.js";
import { SETTING_CARDS } from "./settings.js";
import { PEOPLE } from "./people.js";
import { TRENDS } from "./trends.js";
import { bufferLead } from "./buffer.js";
import { BUDGETS } from "./budgets.js";
import { CSV } from "./csvimport.js";
import { BANKS } from "./banks.js";
import { COMING, comingTile } from "./coming.js";
import { YEAR } from "./year.js";
import { howMany, isNow, owes, payeesNear, payeeCategories, recentPayees, categoriesByUse, frequentCategories, lastWeek } from "./data.js";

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
  return { budget, month, snap, cats, groups, avail, accounts, ro: !!ctx.readOnly(), add: !ctx.txReadOnly(null) };
}

// From a store, a category goes straight to the amount.
const buyHere = (ctx, s, name, c) => (!s.add ? catPick(s, c) : { ...catPick(s, c), to: null, run: () => startPurchase(ctx, { payee: name, categoryId: c.id }) });
const catPick = (s, c) => ({ label: c.name, small: left(s.avail(c.id)), warn: short(s.avail(c.id)), to: { id: "cat", cat: c.id } });

// ---------- Another month ----------

const monthName = (m, now) => (m.slice(0, 4) === now.slice(0, 4) ? monthLabel(m).split(" ")[0] : monthLabel(m));

/** The same facts as `s`, with what was or will be available in `month`. */
function inMonth(s, month = s.month) {
  if (month === s.month) return s;
  const { available } = budgetSnapshot(s.budget, month, s.month);
  return { ...s, at: month, avail: (id) => round2(available[id] || 0) };
}

/** A list of categories with their amounts in the month picked above it. */
function monthList(ctx, s, p, cats, view) {
  const at = p.month || s.month;
  const then = inMonth(s, at);
  return {
    ...view,
    body: [stepper(viewMonths(s.budget, s.month), at, (m) => { p.month = m; ctx.render(); }, (m) => monthName(m, s.month))],
    picks: cats.map((c) => {
      const pick = catPick(then, c);
      return at === s.month ? pick : { ...pick, to: { ...pick.to, month: at } };
    }),
  };
}
const buy = (ctx, opts) => startPurchase(ctx, opts);

/** Saves where the phone is as `name`'s spot; `add` is the budget with a new payee to store first. */
async function saveSpot(ctx, here, budget, name, add) {
  const pos = await here.locate(true);
  if (!pos) { toast("Couldn't get your location. Check that it's allowed for this app."); return false; }
  const was = loadPlaces(ctx.budget());
  const next = learnPlace(was, name, pos);
  if (next === was && !payeesNear(budget, was, pos).includes(name)) { toast("Your location is too rough right now. Try again outside."); return false; }
  savePlaces(ctx, budget.id, next);
  const added = newSpot(budget, was, next, name);
  if (!added) toast(`${name} already has this location`);
  here.refresh(pos);
  if (add && add !== budget) ctx.updateBudget((b) => ({ ...add, places: b.places }), { op: { action: "payee-added", label: `Added the payee ${name}` } });
  return { added };
}

/** After whatever sheet asked for the spot has closed. */
const nameIt = (ctx, saved) => saved?.added && askSpotName(ctx, ctx.budget().id, saved.added);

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

const storeCard = (ctx, s, name, step) => ({
  tab: name,
  kicker: s.near.includes(name) ? "You're here" : "Store",
  title: name,
  say: payeeCategories(s.budget, name).length ? null : "Nothing bought here yet, so no category to show.",
  picks: [
    ...payeeCategories(s.budget, name).map((id) => buyHere(ctx, s, name, s.cats.find((c) => c.id === id))),
    s.add && { label: "Add a purchase here", wide: true, run: () => startPurchase(ctx, { payee: name }) },
  ],
  links: [{ label: "Edit payee", to: { id: "pedit", ref: step } }, { label: "Something else", to: { id: "home" } }],
});

// Start's tiles are found by icon and color, so each keeps its own in every look.
const ICONS = {
  buy: ["#d9621c", '<path d="M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0"/>'],
  in: ["#1f8a55", '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>'],
  budget: ["#3b62d6", '<circle cx="12" cy="12" r="8"/><path d="M12 4v8h8"/>'],
  review: ["#c23b2e", '<path d="M6 17v-6a6 6 0 0 1 12 0v6l1.5 1h-15zM10 21h4"/>'],
  plan: ["#7a45cc", '<path d="M4 7h16M4 12h16M4 17h16"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="17" r="2"/>'],
  accounts: ["#0e7c86", '<path d="M3 10l9-6 9 6M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18"/>'],
  recent: ["#6b6b73", '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l4 2"/>'],
  coming: ["#9c6e0b", '<rect x="4" y="6" width="16" height="14" rx="2"/><path d="M4 11h16M9 3v5M15 3v5"/>'],
};
const tile = (group, icon, pick) => pick && { ...pick, group, tile: icon, icon: ICONS[icon] };

const menu = (ctx, s, here) => {
  const items = reviewItems(s.budget, undefined, myUserId(ctx.account), s.ro && ctx.mayEdit);
  const waiting = ctx.guideWaiting();
  const extra = cardsWithExtra(s.budget);
  return {
    tab: "Start",
    ...bufferLead(ctx, s),
    picks: [
      waiting && { label: "Pick up where you left off", small: waiting.text, wide: true, run: waiting.run },
      tile("hero", "buy", s.add && { label: "I bought something", run: () => buy(ctx) }),
      tile("hero", "in", s.add && { label: "Money came in", to: { id: "moneyin" } }),
      tile("Look", "review", items.length && { label: "Needs you", small: howMany(items), warn: items.some(isNow), to: { id: "review" } }),
      tile("Look", "budget", { label: "Check the budget", small: "What's left", to: { id: "spend" } }),
      tile("Look", "accounts", { label: "My accounts", small: extra && `${extra} ${extra === 1 ? "card has" : "cards have"} extra`, to: { id: "accounts" } }),
      tile("Look", "recent", { label: "Recent activity", to: { id: "recent" } }),
      tile("Plan", "plan", { label: "Plan", small: `${fmt(s.snap.free)} to assign`, warn: short(s.snap.free), to: { id: "plan" } }),
      tile("Plan", "coming", comingTile(s.budget)),
    ],
    always: [
      { label: "Full app", run: () => ctx.go("budget") },
      { label: here.near.length ? "Stores here" : "Stores here: none saved", pin: true, lit: !!here.near.length, to: { id: "stores" } },
      { label: "Settings", to: { id: "settings" } },
    ],
  };
};

// The stores saved where the phone is, behind Start's pin.
function storesHere(ctx, s, here) {
  const near = here.near;
  const looking = !near.length && here.stale && Object.keys(loadPlaces(s.budget)).length > 0;
  return {
    tab: "Stores",
    bare: true,
    stores: near.map((name) => ({ label: name, to: { id: "store", name } })),
    empty: near.length ? null : looking ? "Finding your location…" : "No stores saved at this location",
    bottom: [{ label: "Add a store to this location", to: { id: "remember" } }],
    opened: () => looking && here.locate(true).then(() => ctx.render()),
  };
}

export const SCREENS = {
  ...CARDS,
  ...HISTORY,
  ...SETTING_CARDS,
  ...PEOPLE,
  ...TRENDS,
  ...BUDGETS,
  ...CSV,
  ...BANKS,
  ...COMING,
  ...YEAR,
  ...PURCHASE,
  ...MONEY_IN,
  ...COVER,
  ...MOVE_EXTRA,
  ...MOVECARD,
  ...SPLITS,
  ...PAYEES,
  ...PAYEE_LIST,
  ...UPKEEP,
  ...CLOSING,
  ...TXLIST,
  ...TXFIX,
  ...ACCOUNTS,
  ...RECONCILE,
  ...CATEGORIES,
  home: (ctx, s, p, here) => menu(ctx, s, here),
  stores: (ctx, s, p, here) => storesHere(ctx, s, here),
  store: (ctx, s, p, here) => storeCard(ctx, { ...s, near: here.near }, currentPayee(s.budget, p), p),

  remember(ctx, s, p, here) {
    return {
      tab: "Save spot",
      title: "Which store is this?",
      say: "Everyone on this budget gets this spot. Next time you're here, the store shows on Start.",
      picks: [
        !s.ro && { label: "A new store", small: "Type its name", wide: true, run: () => newStore(ctx, here) },
        ...recentPayees(s.budget).map((name) => ({ label: name, run: async () => nameIt(ctx, await saveSpot(ctx, here, s.budget, name)) })),
      ],
    };
  },

  spend: (ctx, s, p) => monthList(ctx, s, p, frequentCategories(s.budget, todayKey()), {
    tab: "Budget",
    title: "Check the budget",
    links: [{ label: "Show all categories", button: true, to: { id: "all", ...(p.month && { month: p.month }) } }],
  }),

  // Card payment money is asked about too, just never ahead of spending.
  all: (ctx, s, p) => monthList(ctx, s, p, [...categoriesByUse(s.budget, todayKey()), ...s.cats.filter((c) => c.creditCardId)], {
    tab: "All",
    title: "All categories",
    say: "Most used first.",
    links: [!s.ro && { label: "New category", run: () => startCategory(ctx) }, { label: "Categories and goals", to: { id: "cats" } }],
  }),

  cat(ctx, s, p) {
    const c = s.cats.find((x) => x.id === p.cat);
    if (!c) return null;
    const month = p.month || s.month;
    const past = month < s.month;
    const now = month === s.month;
    const av = inMonth(s, month).avail(c.id);
    const need = past ? 0 : goalNeedOf(c, budgetSnapshot(s.budget, month, s.month), month);
    const edit = !s.ro;
    // Money only moves in the months Move money offers.
    const move = edit && !past && (now || monthsFor(s.budget, c.id, false).includes(month));
    const expired = !past && expiredDateGoals(s.budget, s.month).some((x) => x.id === c.id);
    return {
      tab: c.name,
      kicker: now ? c.name : `${c.name} · ${monthName(month, s.month)}`,
      title: left(av),
      warn: short(av),
      note: `${fmt(spentByMonthCat(s.budget)[month]?.[c.id] || 0)} spent ${now ? "this month" : `in ${monthName(month, s.month)}`}`,
      say: expired ? `Its goal date, ${monthLabel(goalFor(c, s.month).targetDate)}, has passed.` : need > 0.005 ? `Its goal still needs ${fmt(need)} in ${monthLabel(month)}.` : null,
      picks: [
        edit && expired && { label: "Set a new date", warn: true, run: () => newGoalDate(ctx, c) },
        edit && expired && { label: "Remove goal", run: () => dropGoal(ctx, c) },
        edit && now && short(av) && !c.creditCardId && { label: "Cover it", warn: true, run: () => startCover(ctx) },
        edit && now && !c.creditCardId && { label: "I bought something", run: () => buy(ctx, { categoryId: c.id }) },
        move && { label: "Put money here", run: () => startMoneyMove(ctx, { main: c.id, dir: "from", month }) },
        move && av > 0.005 && { label: "Take money out", run: () => startMoneyMove(ctx, { main: c.id, dir: "to", month }) },
        { label: "History", small: "Month by month", to: { id: "cathist", cat: c.id } },
        edit && { label: "Edit category", small: "Name, goal, note", to: { id: "cedit", cat: c.id } },
        { label: "Look closer", small: "All activity", run: () => openCategorySheet(ctx, c, { categoryForm, openNote }) },
      ],
    };
  },

  review: (ctx, s, p) => (reviewOver(ctx, p) ? null : { tab: "Review", deck: () => reviewDeck(ctx, p, () => ctx.guideStart()) }),

  plan: (ctx, s) => ({
    tab: "Plan",
    kicker: "Ready to Assign",
    title: fmt(s.snap.free),
    warn: short(s.snap.free),
    picks: [
      !s.ro && { label: "Move or assign money", run: () => startMoneyMove(ctx) },
      { label: "Categories and goals", small: "Add, edit, reorder", to: { id: "cats" } },
      { label: "Past months", to: { id: "past" } },
    ],
  }),

  accounts: (ctx, s) => ({
    tab: "Accounts",
    title: "Which account?",
    picks: byActivity(s.budget, s.accounts).map((a) => {
      const n = Number(s.snap.balances[a.id] || 0);
      const card = (s.budget.creditCards || []).some((c) => c.id === a.id);
      return { label: a.name, mark: recMark(reconcileAge(s.budget, a.id)), small: card ? owes(n) : fmt(n), extra: card && cardAside(s.budget, a.id)?.extra, warn: !card && short(n), to: { id: "account", acc: a.id } };
    }),
    under: s.accounts.length ? recKey() : null,
    links: [
      !s.ro && { label: "Add an account or card", run: () => ctx.guideTo({ id: "anew", d: { kind: "checking", name: "", balance: null } }) },
      archivedAccounts(s.budget).length && { label: `Archived (${archivedAccounts(s.budget).length})`, to: { id: "aold" } },
    ],
  }),

  recent(ctx, s, p) {
    const rows = lastWeek(s.budget, todayKey());
    const who = (t) => displayName(s.budget, t.originalPayee || t.payee) || (t.type === "payment" ? "Card payment" : t.type === "transfer" ? "Transfer" : "No payee");
    const rowFor = (t) => h("button", { type: "button", class: "gd-row", "data-txid": t.id, onclick: () => ctx.guideTo({ id: "tx", tx: t.id }) },
      h("b", {}, who(t), stateMark(s.budget, t)),
      h("span", { class: "gd-amt", text: fmtSigned(signedValue(s.budget, t)) }));
    const settled = rows.filter((t) => !atBank(s.budget, t));
    return {
      tab: "Recent",
      title: rows.length ? "The last 7 days" : "Nothing in 7 days",
      // Flat siblings, so each sticky date covers the one before it.
      body: [
        ringKey(s.budget, settled),
        pendingBox(rows.filter((t) => atBank(s.budget, t)), !!p.open, () => { p.open = !p.open; ctx.render(); }, rowFor),
        ...settled.flatMap((t, i) => [
          t.date === settled[i - 1]?.date ? null : h("h2", { class: "gd-day", text: friendlyDate(t.date) }),
          rowFor(t),
        ]),
      ].filter(Boolean),
      links: [
        { label: "All transactions", button: true, to: { id: "txlist" } },
        { label: "Past months", to: { id: "past" } },
        ctx.account?.token && { label: "Who changed what", to: { id: "activity" } },
      ],
    };
  },
};

export function screenFor(ctx, step, here) {
  return SCREENS[step.id]?.(ctx, info(ctx), step, here) || null;
}
