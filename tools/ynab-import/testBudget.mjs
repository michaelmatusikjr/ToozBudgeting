// Made-up budgets for trying Auto-Assign end to end on a phone (Mickey, Dec 12): no real data, fresh ids each run.

const addMonths = (mk, n) => { const [y, m] = mk.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };

/**
 * mk: this month ("YYYY-MM"), today: "YYYY-MM-DD". Returns two budgets:
 * 1. "Auto-Assign test": $4,000 in Ready to Assign, three monthly goals, one by-date goal and one savings goal unfunded,
 *    so the preview, the savings sheet, the "goals funded / next months" sheet and the recap all show.
 * 2. "Auto-Assign test (expired goal)": a by-date goal whose month has passed, so the block shows.
 */
export function buildAutoAssignTests({ prefix, mk, today, now = new Date().toISOString() }) {
  const id = (s) => prefix + s;
  const first = `${mk}-01`;
  const day2 = today >= `${mk}-02` ? `${mk}-02` : first;
  const shell = (key, name) => ({
    id: id(key), name, createdAt: now, archived: false, ownerId: null, accounts: [], creditCards: [], categoryGroups: [],
    categories: [], transactions: [], payees: [], monthlyBudgets: {}, incomeFromLedger: true, inflowAdjust: {},
  });
  const opening = (key, acct, amount) => ({ id: id(key), date: first, payee: "Starting Balance", originalPayee: "Starting Balance", note: "",
    type: "income", subtype: "starting_balance", accountId: acct, categoryId: null, amount, reconciled: true, cleared: true });

  const a = shell("budget-a", "Auto-Assign test");
  const chk = id("a-checking");
  a.accounts = [{ id: chk, name: "Test Checking", type: "checking", balance: 0, archived: false, closed: false }];
  a.categoryGroups = [
    { id: id("a-g-bills"), name: "Bills", sort: 0 },
    { id: id("a-g-life"), name: "Everyday", sort: 1 },
    { id: id("a-g-goals"), name: "Saving Up", sort: 2 },
  ];
  const cat = (key, groupKey, name, extra = {}) => ({ id: id(key), groupId: id(groupKey), name, rollover: "rollover", archived: false, ...extra });
  a.categories = [
    cat("a-phone", "a-g-bills", "Phone", { rollover: "return", goal: { type: "monthly", target: 80 } }),
    cat("a-groceries", "a-g-life", "Groceries", { goal: { type: "monthly", target: 500 } }),
    cat("a-gas", "a-g-life", "Gas", { goal: { type: "monthly", target: 150 } }),
    cat("a-dining", "a-g-life", "Dining Out"),
    cat("a-vacation", "a-g-goals", "Summer Trip", { goal: { type: "date", target: 1200, targetDate: addMonths(mk, 6) } }),
    cat("a-emergency", "a-g-goals", "Emergency Fund", { goal: { type: "savings", target: 3000 } }),
  ];
  a.payees = [{ id: id("a-p-taco"), name: "Taco Spot" }];
  a.transactions = [
    opening("a-open", chk, 4000),
    { id: id("a-tx-taco"), date: day2, payee: "Taco Spot", originalPayee: "Taco Spot", note: "", type: "expense", accountId: chk,
      categoryId: id("a-dining"), amount: 42.18, categoryConfirmed: true, cleared: true, reconciled: false },
  ];
  a.monthlyBudgets = { [mk]: { [id("a-dining")]: 100 } };

  const b = shell("budget-b", "Auto-Assign test (expired goal)");
  const chk2 = id("b-checking");
  b.accounts = [{ id: chk2, name: "Test Checking", type: "checking", balance: 0, archived: false, closed: false }];
  b.categoryGroups = [{ id: id("b-g-life"), name: "Everyday", sort: 0 }, { id: id("b-g-goals"), name: "Saving Up", sort: 1 }];
  b.categories = [
    { id: id("b-groceries"), groupId: id("b-g-life"), name: "Groceries", rollover: "rollover", archived: false, goal: { type: "monthly", target: 500 } },
    { id: id("b-gift"), groupId: id("b-g-goals"), name: "Holiday Gifts", rollover: "rollover", archived: false, goal: { type: "date", target: 600, targetDate: addMonths(mk, -1) } },
  ];
  b.transactions = [opening("b-open", chk2, 1500)];
  return [a, b];
}
