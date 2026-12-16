// The Demo budget: one fixed, believable household on about $100,000 a year, built fresh and re-dated so it always ends today.
import { uid } from "../util.js";

const pad = (n) => String(n).padStart(2, "0");
const fmtLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const r2 = (n) => Math.round(n * 100) / 100;
function seeded(seed) { // mulberry32: the same numbers every time, so the demo is always the same story
  let a = seed;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const DEMO_MONTHS_BACK = 4;
const INCOME = 6400; // monthly take-home on a ~$100k salary

/** [group, [category name, monthly assigned, goal?, rollover?]]; card payment categories are added after. */
const PLAN = [
  ["Housing", [["Mortgage", 1900, { type: "monthly", target: 1900 }, "return"], ["Electric & Gas", 150, null, "rollover"], ["Water & Trash", 70, null, "return"], ["Internet", 70, null, "return"], ["Home Maintenance", 100, null, "rollover"]]],
  ["Bills", [["Phone", 120, null, "return"], ["Streaming", 42, null, "return"], ["Auto Insurance", 148, { type: "monthly", target: 148 }, "return"]]],
  ["Food", [["Groceries", 820, { type: "monthly", target: 800 }, "rollover"], ["Dining Out", 280, null, "rollover"], ["Coffee", 45, null, "rollover"]]],
  ["Transportation", [["Car Payment", 425, { type: "monthly", target: 425 }, "return"], ["Gas", 170, null, "rollover"], ["Car Maintenance", 60, null, "rollover"]]],
  ["Health", [["Medical", 110, null, "rollover"], ["Gym", 40, null, "return"]]],
  ["Personal", [["Clothing", 100, null, "rollover"], ["Hobbies", 80, null, "rollover"], ["Gifts", 60, null, "rollover"], ["Pet Care", 55, null, "rollover"]]],
  ["Savings Goals", [["Emergency Fund", 0, { type: "savings", target: 20000 }, "rollover"], ["Vacation", 250, null, "rollover"], ["New Laptop", 100, { type: "savings", target: 1600 }, "rollover"]]],
];

/** Recurring spending: [category, payee, account key, days of the month, min, max]. Several days mean several charges. */
const SPEND = [
  ["Mortgage", "Lakeview Mortgage", "chk", [1], 1900, 1900], ["Electric & Gas", "Metro Energy", "chk", [8], 118, 172], ["Water & Trash", "City Utilities", "chk", [10], 66, 66],
  ["Internet", "Fiberlink Internet", "chk", [12], 70, 70], ["Phone", "Verizon Wireless", "chk", [14], 118, 118], ["Auto Insurance", "State Farm", "chk", [5], 148, 148],
  ["Car Payment", "Toyota Financial", "chk", [6], 425, 425], ["Gym", "Planet Fitness", "chk", [3], 40, 40],
  ["Streaming", "Netflix", "amex", [9], 15.49, 15.49], ["Streaming", "Spotify", "amex", [11], 11.99, 11.99], ["Streaming", "Disney+", "amex", [17], 13.99, 13.99],
  ["Groceries", "Kroger", "visa", [2, 6, 9, 16, 20, 23, 26], 58, 104], ["Groceries", "Trader Joe's", "visa", [5, 19], 41, 77], ["Groceries", "Costco", "visa", [13], 120, 190], ["Groceries", "Target", "visa", [21], 30, 70],
  ["Dining Out", "Chipotle", "visa", [4, 21], 14, 24], ["Dining Out", "Olive Garden", "visa", [10], 48, 74], ["Dining Out", "Local Pizza Co", "visa", [15, 26], 22, 38], ["Dining Out", "Texas Roadhouse", "visa", [24], 58, 86], ["Dining Out", "Chick-fil-A", "visa", [8, 17], 11, 19], ["Dining Out", "Panera Bread", "visa", [11], 13, 21], ["Dining Out", "Sushi House", "visa", [28], 44, 66],
  ["Coffee", "Starbucks", "visa", [3, 5, 7, 12, 15, 18, 22, 27], 5, 9],
  ["Gas", "Shell", "visa", [4, 12, 20, 27], 36, 52],
  ["Pet Care", "PetSmart", "visa", [8, 22], 18, 42],
  ["Hobbies", "Michaels", "visa", [14], 20, 46], ["Hobbies", "Steam", "amex", [20], 10, 24], ["Hobbies", "Amazon", "amex", [7, 18], 15, 48],
  ["Clothing", "Kohl's", "visa", [16], 34, 80], ["Clothing", "Old Navy", "amex", [25], 28, 70],
  ["Medical", "CVS Pharmacy", "visa", [11], 12, 34], ["Medical", "Walgreens", "visa", [19], 9, 27],
];
/** One-off items in particular months back (0 = this month): [months back, day, category, payee, account, min, max]. */
const ONCE = [
  [4, 15, "Medical", "Dr. Patel Family Medicine", "chk", 40, 40], [3, 18, "Car Maintenance", "Jiffy Lube", "visa", 68, 68], [2, 9, "Home Maintenance", "Home Depot", "visa", 84, 84],
  [2, 14, "Gifts", "Amazon", "amex", 52, 52], [2, 27, "Medical", "Dr. Patel Family Medicine", "chk", 40, 40], [1, 6, "Home Maintenance", "Lowe's", "visa", 126, 126],
  [1, 12, "Car Maintenance", "Discount Tire", "visa", 55, 55], [1, 21, "Gifts", "Etsy", "amex", 48, 48], [0, 4, "Home Maintenance", "Ace Hardware", "visa", 37, 37],
  [0, 2, "Gifts", "Amazon", "amex", 35, 35], [4, 24, "Clothing", "Nordstrom Rack", "amex", 72, 72], [3, 6, "Gifts", "Target", "visa", 44, 44],
];

export function buildDemoBudget(today = new Date()) {
  const rnd = seeded(20260101);
  const ids = { chk: uid(), sav: uid(), visa: uid(), amex: uid() };
  const accounts = [{ id: ids.chk, name: "Everyday Checking", type: "checking", balance: 0 }, { id: ids.sav, name: "High-Yield Savings", type: "savings", balance: 0 }];
  const creditCards = [{ id: ids.visa, name: "Rewards Visa", balance: 0 }, { id: ids.amex, name: "Amex Blue", balance: 0 }];
  const groups = []; const cats = []; const byName = {};
  for (const [gName, list] of PLAN) {
    const g = { id: uid(), name: gName }; groups.push(g);
    for (const [name, assign, goal, rollover] of list) {
      const c = { id: uid(), groupId: g.id, name, rollover, assign, ...(goal ? { goal: { ...goal } } : {}) };
      cats.push(c); byName[name] = c;
    }
  }
  const vac = byName.Vacation;
  vac.goal = { type: "date", target: 3000, targetDate: fmtLocal(new Date(today.getFullYear(), today.getMonth() + 8, 1)).slice(0, 7) };
  const ccGroup = { id: uid(), name: "Credit Card Payments" }; groups.push(ccGroup);
  const payCat = {};
  for (const [key, card] of [["visa", creditCards[0]], ["amex", creditCards[1]]]) {
    const c = { id: uid(), groupId: ccGroup.id, name: `${card.name} Payment`, creditCardId: card.id, rollover: "rollover" };
    cats.push(c); payCat[key] = c;
  }
  // Emergency Fund gets what the other categories leave of each paycheck.
  const planned = cats.reduce((s, c) => s + (c.assign || 0), 0);
  byName["Emergency Fund"].assign = INCOME - planned;

  const first = new Date(today.getFullYear(), today.getMonth() - DEMO_MONTHS_BACK, 1);
  const todayKey = fmtLocal(today);
  const dateOf = (back, day) => { const d = new Date(today.getFullYear(), today.getMonth() - back, 1); d.setDate(Math.min(day, 28)); return fmtLocal(d); };
  const txs = [];
  const add = (t) => { if (t.date <= todayKey) txs.push({ id: uid(), originalPayee: t.payee ?? "", note: "", ...t, categoryConfirmed: t.type === "expense" ? true : undefined }); };
  const startDate = fmtLocal(first);
  for (const [key, amount] of [["chk", 2400], ["sav", 8000]]) {
    add({ type: "income", subtype: "starting_balance", accountId: ids[key], payee: "Starting Balance", amount, date: startDate, categoryId: null, reconciled: true });
  }
  const mkKeys = [];
  for (let back = DEMO_MONTHS_BACK; back >= 0; back--) {
    mkKeys.push(dateOf(back, 1).slice(0, 7));
    add({ type: "income", accountId: ids.chk, payee: "Northwind Payroll", amount: INCOME, date: dateOf(back, 1), categoryId: null, reconciled: back > 0 });
    for (const [cat, payee, acct, days, lo, hi] of SPEND) {
      for (const day of days) add({ type: "expense", accountId: ids[acct], payee, categoryId: byName[cat].id, amount: r2(lo + rnd() * (hi - lo)), date: dateOf(back, day), reconciled: back > 1, _fixed: lo === hi });
    }
    // A month's savings transfer, a real transfer pair between two budget accounts.
    const link = uid();
    add({ type: "transfer", accountId: ids.chk, transferAccountId: ids.sav, transferLinkId: link, payee: "Transfer to Savings", amount: -500, date: dateOf(back, 2), reconciled: back > 1 });
    add({ type: "transfer", accountId: ids.sav, transferAccountId: ids.chk, transferLinkId: link, payee: "Transfer to Savings", amount: 500, date: dateOf(back, 2), reconciled: back > 1 });
  }
  for (const [back, day, cat, payee, acct, lo, hi] of ONCE) {
    if (back <= DEMO_MONTHS_BACK) add({ type: "expense", accountId: ids[acct], payee, categoryId: byName[cat].id, amount: r2(lo + rnd() * (hi - lo)), date: dateOf(back, day), reconciled: back > 1 });
  }
  // Keep each category within what was assigned for its month, so the demo shows healthy envelopes.
  const assigned = Object.fromEntries(cats.map((c) => [c.id, c.assign || 0]));
  const spent = {};
  for (const t of txs) if (t.type === "expense") { const k = t.date.slice(0, 7) + t.categoryId; spent[k] = (spent[k] || 0) + t.amount; }
  for (const t of txs) {
    if (t.type !== "expense" || t._fixed) continue;
    const k = t.date.slice(0, 7) + t.categoryId; const cap = assigned[t.categoryId] * 0.96;
    if (spent[k] > cap) t.amount = r2(t.amount * cap / spent[k]);
  }
  // Each card is paid in full on the 3rd for everything charged before that month; this month's charges stay on the card.
  for (let back = DEMO_MONTHS_BACK - 1; back >= 0; back--) {
    const date = dateOf(back, 3);
    if (date > todayKey) continue;
    for (const key of ["visa", "amex"]) {
      const owed = r2(txs.filter((t) => t.accountId === ids[key] && t.date < dateOf(back, 1)).reduce((s, t) => s + (t.type === "expense" ? t.amount : 0), 0)
        - txs.filter((t) => t.accountId === ids[key] && t.type === "payment").reduce((s, t) => s + t.amount, 0));
      if (owed <= 0) continue;
      const chkId = uid(); const cardId = uid();
      add({ id: chkId, type: "payment", accountId: ids.chk, categoryId: payCat[key].id, amount: owed, date, paymentLinkStatus: "linked", paymentLinkId: cardId, payee: "", reconciled: back > 1 });
      add({ id: cardId, type: "payment", accountId: ids[key], amount: owed, date, paymentLinkStatus: "linked", paymentLinkId: chkId, paymentFromAccountId: ids.chk, payee: "", reconciled: back > 1 });
    }
  }
  for (const t of txs) delete t._fixed;
  txs.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const monthlyBudgets = {};
  mkKeys.forEach((mk, i) => {
    monthlyBudgets[mk] = {};
    for (const c of cats) if (c.assign) monthlyBudgets[mk][c.id] = c.assign;
    // The opening cash is assigned in the first month: savings to the Emergency Fund, the rest to head starts on two goals.
    if (i === 0) { monthlyBudgets[mk][byName["Emergency Fund"].id] += 8000; monthlyBudgets[mk][vac.id] += 1400; monthlyBudgets[mk][byName["New Laptop"].id] += 800; }
  });
  for (const c of cats) delete c.assign;

  const payees = [...new Set(txs.map((t) => t.payee).filter((p) => p && !/Starting|Transfer/.test(p)))].map((name) => {
    const t = txs.find((x) => x.payee === name && x.categoryId);
    return { id: uid(), name, canonicalName: name, defaultCategoryId: t?.categoryId || "", suggestedCategoryId: "" };
  });
  return {
    id: "demo-" + uid(), name: "Demo Budget", createdAt: new Date().toISOString(), archived: false, ownerId: null, demo: true,
    accounts, creditCards, categoryGroups: groups, categories: cats, monthlyBudgets, transactions: txs, payees,
    incomeFromLedger: true, inflowAdjust: {}, mergeExcludeWords: ["TST*"], pendingDuplicates: [], rejectedMerges: [],
    moneyMoveLog: [], categoryNotes: {}, csvMappings: {}, reminders: [],
  };
}
