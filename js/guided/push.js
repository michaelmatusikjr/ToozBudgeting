// With the Guide tab on, a tapped notification is handled there: which budget to open and which card goes first.
export function pushTarget(state, parts) {
  const [nav, a] = parts;
  const has = (id) => state.budgets?.some((b) => b.id === id);
  if (nav === "tx" && a) return { budgetId: state.budgets?.find((b) => b.transactions?.some((t) => t.id === a))?.id, focus: `tx:${a}` };
  if (nav === "banksync") {
    const id = a ? decodeURIComponent(a) : "";
    return { budgetId: has(id) ? id : undefined, fetch: true };
  }
  if (nav === "ask" && a && parts[2]) {
    const id = decodeURIComponent(a);
    return { budgetId: has(id) ? id : undefined, focus: decodeURIComponent(parts[2]), sync: true };
  }
  if (nav === "overrun" && a) return { focus: `overrun:${a}:` };
  if (nav === "accounts" && a) return { focus: `recon:${a}` };
  if (nav === "budget") return { focus: a ? `over:${a}:` : "" };
  if (nav === "transactions") return {};
  return null;
}
