// Budget screen: Auto-Assign, its preview, savings, cascade and month recap sheets.
import { h, btn, openSheet, toast } from "../../ui.js";
import { fmt, monthKey, monthLabel, nextMonth, round2 } from "../../util.js";
import { goalFor, withGoalFrom } from "../../goalhistory.js";
import { getGoalMetrics, available, globalFree, inflowsOf } from "../../calc.js";
import { computeMonthAssignments, applyAssignments, expiredDateGoals } from "../../mutate.js";
import { opAutoAssign } from "../../op.js";
import { openAllocate } from "./allocate.js";

/** Auto-Assign. Date goals whose month has passed are skipped (named in the preview), not a reason to stop. */
export function openAuto(ctx) {
  runAuto(ctx, ctx.month, null);
}

/** The budget as Auto-Assign sees it: expired date goals left out, so it fills everything else. */
function withoutExpired(budget) {
  const ids = new Set(expiredDateGoals(budget).map((c) => c.id));
  if (!ids.size) return { budget, skipped: [] };
  return {
    budget: { ...budget, categories: budget.categories.map((c) => (ids.has(c.id) ? withGoalFrom(c, monthKey(), null) : c)) },
    skipped: budget.categories.filter((c) => ids.has(c.id)),
  };
}

function stillUnderfunded(budget, mk) {
  return (budget.categories || []).some((cat) => {
    if (!goalFor(cat, mk)?.type || cat.archived) return false;
    const avail = available(budget, cat.id, mk);
    const budgeted = (budget.monthlyBudgets?.[mk] || {})[cat.id] || 0;
    const m = getGoalMetrics(cat, avail, budgeted, mk);
    if (!m || m.complete) return false;
    return (m.type === "monthly" && m.underfunded) || (m.type === "date" && !m.onTrack);
  });
}

function runAuto(ctx, month, carried) {
  const { budget: seen, skipped } = withoutExpired(ctx.budget());
  const result = computeMonthAssignments(seen, month, seen.monthlyBudgets || {}, inflowsOf(seen));
  result.skipped = skipped;
  const all = carried ? carried.map((b) => ({ ...b, assignments: [...(b.assignments || [])] })) : [];
  if (!result.assignments.length) {
    const left = globalFree(seen, month);
    if (!all.length && left > 0.005 && !stillUnderfunded(seen, month)) { proceedAfter(ctx, month, all); return; }
    if (!all.length) { toast(skipped.length ? `Nothing to assign. ${skipped.length} goal${skipped.length === 1 ? "'s" : "s'"} target month has passed.` : "Nothing to assign. Goals are funded, or Ready to Assign is empty."); return; }
    proceedAfter(ctx, month, all);
    return;
  }
  openAssignPreview(ctx, month, result, all);
}

/** Same sheet as Fund goals (tick, slide, drag), but Ready to Assign is the only source. */
function openAutoAllocate(ctx, { title, targets, applyLabel, cancelLabel, targetHead, targetInfo, lead, onDone, onSkip }) {
  const rta = round2(Math.max(0, globalFree(ctx.budget(), ctx.month)));
  openAllocate({
    title, targets, lead, applyLabel, cancelLabel, targetHead, targetInfo,
    sources: [{ id: null, name: "Ready to Assign", amount: rta }],
    sourceInfo: "Auto-Assign only uses Ready to Assign. Slide to keep some of it unassigned.",
    empty: "Ready to Assign is empty.",
    onCancel: onSkip,
    onApply: (moves) => {
      const amounts = {};
      for (const m of moves) amounts[m.to] = round2((amounts[m.to] || 0) + m.amount);
      const total = Object.values(amounts).reduce((n, v) => n + v, 0);
      ctx.updateBudget((b) => applyAssignments(b, ctx.month, amounts), { op: opAutoAssign(total) });
      onDone(Object.entries(amounts).map(([categoryId, amount]) => ({ categoryId, amount })));
    },
  });
}

function openAssignPreview(ctx, month, result, all) {
  const budget = ctx.budget();
  const targets = result.assignments.map((a) => ({ id: a.categoryId, name: budget.categories.find((c) => c.id === a.categoryId)?.name || "Category", need: a.amount }));
  const lead = result.skipped?.length ? `Skipped ${result.skipped.map((c) => c.name).join(", ")}: the goal's target month has passed. Open the category to give it a new month.` : undefined;
  openAutoAllocate(ctx, {
    title: `Auto-Assign · ${monthLabel(month)}`, targets, lead, applyLabel: "Assign", targetHead: "Goals to fund",
    targetInfo: "Each ticked goal gets what it needs this month, filling from the top. Slide a goal down to give it less.",
    onDone: (applied) => proceedAfter(ctx, month, applied.length ? [...all, { month, assignments: applied }] : all),
  });
}

function proceedAfter(ctx, month, all) {
  const budget = ctx.budget();
  const left = globalFree(budget, month);
  if (stillUnderfunded(budget, month) || !(left > 0.005)) { openRecap(ctx, all); return; }
  const goals = (budget.categories || []).filter((c) => {
    if (goalFor(c, month)?.type !== "savings" || c.archived) return false;
    const cur = available(budget, c.id, month);
    return (goalFor(c, month).target || 0) - cur > 0.001;
  }).map((c) => {
    const current = available(budget, c.id, month);
    const target = goalFor(c, month).target || 0;
    return { id: c.id, name: c.name, current, target, need: Math.max(0, target - current) };
  });
  if (goals.length) openSavings(ctx, month, all, goals, left);
  else if ((budget.categories || []).some((c) => goalFor(c, month)?.type && !c.archived)) openCascade(ctx, month, all, left);
  else openRecap(ctx, all);
}

function openSavings(ctx, month, all, goals, left) {
  openAutoAllocate(ctx, {
    title: "Fund savings goals too?",
    targets: goals.map((g) => ({ id: g.id, name: g.name, need: g.need })),
    lead: `You have ${fmt(left)} left over after funding this month's other goals. Savings goals aren't filled automatically.`,
    applyLabel: "Assign and continue", cancelLabel: "Skip", targetHead: "Savings goals",
    targetInfo: "Tick the savings goals to fund. Each gets what it still needs, filling from the top. Slide a goal down to give it less.",
    onSkip: () => afterSavings(ctx, month, all, left),
    onDone: (applied) => {
      const next = all.map((b) => ({ ...b, assignments: [...(b.assignments || [])] }));
      const bucket = next.find((a) => a.month === month);
      if (applied.length && bucket) bucket.assignments.push(...applied);
      else if (applied.length) next.push({ month, assignments: applied });
      afterSavings(ctx, month, next, globalFree(ctx.budget(), month));
    },
  });
}

function afterSavings(ctx, month, all, left) {
  const budget = ctx.budget();
  if (left > 0.005 && (budget.categories || []).some((c) => goalFor(c, month)?.type && !c.archived)) openCascade(ctx, month, all, left);
  else openRecap(ctx, all);
}

function openCascade(ctx, month, all, left) {
  const nxt = nextMonth(month);
  const sheet = openSheet({
    title: "This month's goals are funded",
    body: (host) => {
      host.append(h("p", { class: "lede" }, "All goals for ", h("strong", { text: monthLabel(month) }), " are fully funded. You still have ", h("strong", { text: fmt(left) }), " left to assign."));
      host.append(btn("Fund all future months", { kind: "primary good", block: true, onClick: () => {
        ctx.updateBudget((b) => {
          let cur = b;
          let mk = nxt;
          const extra = [];
          for (let i = 0; i < 24; i++) {
            const seen = withoutExpired(cur).budget;
            const res = computeMonthAssignments(seen, mk, seen.monthlyBudgets || {}, inflowsOf(seen));
            if (!res.assignments.length) break;
            extra.push({ month: mk, assignments: res.assignments.map((a) => ({ categoryId: a.categoryId, amount: a.amount })) });
            const am = {};
            res.assignments.forEach((a) => { am[a.categoryId] = a.amount; });
            cur = applyAssignments(cur, mk, am);
            mk = nextMonth(mk);
          }
          sheet._extra = extra;
          return cur;
        });
        sheet.close();
        openRecap(ctx, [...all, ...(sheet._extra || [])]);
      }}));
      host.append(btn(`Fund ${monthLabel(nxt)} only`, { kind: "ghost", block: true, onClick: () => {
        sheet.close();
        runAuto(ctx, nxt, all);
      }}));
      host.append(btn("Stop here", { kind: "ghost", block: true, onClick: () => { sheet.close(); openRecap(ctx, all); } }));
    },
  });
}

function openRecap(ctx, all) {
  const budget = ctx.budget();
  const blocks = (all || []).map((block) => ({
    month: block.month,
    items: (block.assignments || []).filter((a) => a.amount > 0.005).map((a) => ({
      name: budget.categories.find((c) => c.id === a.categoryId)?.name || "Category",
      amount: a.amount,
    })),
  })).filter((b) => b.items.length);
  if (!blocks.length) { toast("Nothing was assigned"); return; }
  const grand = blocks.reduce((s, b) => s + b.items.reduce((t, i) => t + i.amount, 0), 0);
  const sheet = openSheet({
    title: "Auto-Assign: what was assigned",
    body: (host) => {
            for (const block of blocks) {
        host.append(h("p", { class: "kicker", text: monthLabel(block.month) }));
        for (const item of block.items) {
          host.append(h("div", { class: "line" }, h("span", { text: item.name }), h("span", { class: "money pos", text: `+${fmt(item.amount)}` })));
        }
        const sub = block.items.reduce((s, i) => s + i.amount, 0);
        host.append(h("div", { class: "line" }, h("span", { class: "muted", text: "Subtotal" }), h("span", { text: fmt(sub) })));
      }
      host.append(h("div", { class: "line" }, h("strong", { text: "Total assigned" }), h("strong", { text: fmt(grand) })));
      host.append(btn("Done", { block: true, onClick: () => sheet.close() }));
    },
  });
}
