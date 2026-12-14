// The first-visit checklist after setup: which of the three first steps are done.
export function firstSteps(budget) {
  const assign = Object.values(budget?.monthlyBudgets || {}).some((m) => Object.values(m || {}).some((v) => Number(v) > 0));
  const tx = (budget?.transactions || []).some((t) => t.subtype !== "starting_balance");
  const goal = (budget?.categories || []).some((c) => !c.archived && c.goal?.type);
  return { assign, tx, goal, done: assign && tx && goal };
}

/** Shown only on a budget made with setup, until all three are done or it's hidden. */
export const showFirstSteps = (budget) => budget?.firstSteps === true && !firstSteps(budget).done;
