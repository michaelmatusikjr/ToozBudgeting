// Budget screen: Auto-Assign, its preview, savings, cascade and month recap sheets.
import { h, btn, openSheet, toast, moneyButton, btnRow, secHead } from "../../ui.js";
import { fmt, monthLabel, nextMonth, round2 } from "../../util.js";
import { getGoalMetrics, available, globalFree, inflowsOf } from "../../calc.js";
import { computeMonthAssignments, applyAssignments, expiredDateGoals } from "../../mutate.js";
import { opAutoAssign } from "../../op.js";
import { openExpiredGoals } from "./move.js";

export function openAuto(ctx) {
  const expired = expiredDateGoals(ctx.budget());
  if (expired.length) {
    const sheet = openSheet({
      title: "⚠️ Expired goals",
      body: (host) => {
        host.append(h("p", { class: "eg-lede", text: "Auto-Assign can't run until all expired target-by-date goals are resolved. Please update or remove them first." }));
        host.append(btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Resolve goals →", onClick: () => { sheet.close(); ctx.ui.expiredGoalsOpen = true; openExpiredGoals(ctx); } },
        ));
      },
    });
    return;
  }
  runAuto(ctx, ctx.month, null);
}

function stillUnderfunded(budget, mk) {
  return (budget.categories || []).some((cat) => {
    if (!cat.goal?.type || cat.archived) return false;
    const avail = available(budget, cat.id, mk);
    const budgeted = (budget.monthlyBudgets?.[mk] || {})[cat.id] || 0;
    const m = getGoalMetrics(cat, avail, budgeted, mk);
    if (!m || m.complete) return false;
    return (m.type === "monthly" && m.underfunded) || (m.type === "date" && !m.onTrack);
  });
}

function runAuto(ctx, month, carried) {
  const budget = ctx.budget();
  const result = computeMonthAssignments(budget, month, budget.monthlyBudgets || {}, inflowsOf(budget));
  const all = carried ? carried.map((b) => ({ ...b, assignments: [...(b.assignments || [])] })) : [];
  if (!result.assignments.length) {
    if (!all.length) { toast("Nothing to assign. Goals are funded, or Ready to Assign is empty."); return; }
    proceedAfter(ctx, month, all);
    return;
  }
  openAssignPreview(ctx, month, result, all);
}

function openAssignPreview(ctx, month, result, all) {
  const budget = ctx.budget();
  const amounts = {};
  result.assignments.forEach((a) => { amounts[a.categoryId] = a.amount; });
  const sheet = openSheet({
    title: `✨ Auto-Assign — ${monthLabel(month)}`,
    body: (host) => {
      const paint = () => {
        const total = Object.values(amounts).reduce((s, v) => s + (Number(v) || 0), 0);
        const remaining = globalFree(ctx.budget(), month) - total;
        const kids = [secHead("Suggested amounts", { info: "Tap any amount to change it before you confirm." })];
        for (const a of result.assignments) {
          const cat = budget.categories.find((c) => c.id === a.categoryId);
          kids.push(h("div", { class: "line" }, h("span", { text: cat?.name || "Category" }), moneyButton(amounts[a.categoryId] || 0, (n) => {
            amounts[a.categoryId] = round2(Math.max(0, n));
            paint();
          })));
        }
        kids.push(h("div", { class: "line" },
          h("span", { text: "Left in Ready to Assign afterward" }),
          h("span", { class: remaining < -0.001 ? "money neg" : "money pos", text: fmt(remaining) }),
        ));
        if (remaining < -0.001) kids.push(h("p", { class: "error", text: "Total exceeds your Ready to Assign — reduce one or more amounts." }));
        const ok = remaining >= -0.001 && total > 0.005;
        kids.push(h("div", { class: "row gap" },
          btn("Cancel", { kind: "ghost", onClick: () => sheet.close() }),
          btn("Confirm & Assign", { kind: "primary good", block: true, disabled: !ok, onClick: () => {
            if (!ok) return;
            const autoAmt = Object.values(amounts).reduce((s, v) => s + (Number(v) || 0), 0);
            ctx.updateBudget((b) => applyAssignments(b, month, amounts), { op: opAutoAssign(autoAmt) });
            sheet.close();
            const applied = result.assignments.map((a) => ({ categoryId: a.categoryId, amount: amounts[a.categoryId] || 0 })).filter((a) => a.amount > 0.005);
            const next = [...all];
            if (applied.length) next.push({ month, assignments: applied });
            proceedAfter(ctx, month, next);
          }}),
        ));
        host.replaceChildren(...kids);
      };
      paint();
    },
  });
}

function proceedAfter(ctx, month, all) {
  const budget = ctx.budget();
  const left = globalFree(budget, month);
  if (stillUnderfunded(budget, month) || !(left > 0.005)) { openRecap(ctx, all); return; }
  const goals = (budget.categories || []).filter((c) => {
    if (c.goal?.type !== "savings" || c.archived) return false;
    const cur = available(budget, c.id, month);
    return (c.goal.target || 0) - cur > 0.001;
  }).map((c) => {
    const current = available(budget, c.id, month);
    const target = c.goal.target || 0;
    return { id: c.id, name: c.name, current, target, need: Math.max(0, target - current) };
  });
  if (goals.length) openSavings(ctx, month, all, goals, left);
  else if ((budget.categories || []).some((c) => c.goal?.type && !c.archived)) openCascade(ctx, month, all, left);
  else openRecap(ctx, all);
}

function openSavings(ctx, month, all, goals, left) {
  const amounts = {};
  const sheet = openSheet({
    title: "💰 Fund Savings Goals?",
    body: (host) => {
      const paint = () => {
        const allocated = Object.values(amounts).reduce((s, v) => s + (Number(v) || 0), 0);
        const after = left - allocated;
        const kids = [h("p", { class: "lede", text: `You have ${fmt(left)} left over after funding this month's other goals. Enter how much to put toward any savings goals below — these aren't filled automatically.` })];
        for (const g of goals) {
          kids.push(h("div", { class: "pair" },
            h("div", { class: "line" },
              h("strong", { text: g.name }),
              h("span", { class: "muted", text: `${fmt(g.current)} of ${fmt(g.target)} · needs ${fmt(g.need)}` }),
            ),
            moneyButton(amounts[g.id] || 0, (n) => {
              amounts[g.id] = round2(Math.max(0, Math.min(n, g.need)));
              paint();
            }),
          ));
        }
        kids.push(h("div", { class: "line" },
          h("span", { text: "Remaining after allocations" }),
          h("span", { class: after < -0.001 ? "money neg" : "money pos", text: fmt(after) }),
        ));
        if (after < -0.001) kids.push(h("p", { class: "error", text: "You've allocated more than what's available — reduce one or more amounts." }));
        const ok = after >= -0.001 && allocated > 0.005;
        kids.push(h("div", { class: "row gap" },
          btn("Skip", { kind: "ghost", onClick: () => { sheet.close(); afterSavings(ctx, month, all, left); } }),
          btn("Assign & continue", { kind: "primary good", block: true, disabled: !ok, onClick: () => {
            if (!ok) return;
            const autoAmt = Object.values(amounts).reduce((s, v) => s + (Number(v) || 0), 0);
            ctx.updateBudget((b) => applyAssignments(b, month, amounts), { op: opAutoAssign(autoAmt) });
            sheet.close();
            const applied = Object.entries(amounts).filter(([, n]) => n > 0.005).map(([categoryId, amount]) => ({ categoryId, amount }));
            const next = all.map((b) => ({ ...b, assignments: [...(b.assignments || [])] }));
            const bucket = next.find((a) => a.month === month);
            if (applied.length && bucket) bucket.assignments.push(...applied);
            else if (applied.length) next.push({ month, assignments: applied });
            afterSavings(ctx, month, next, globalFree(ctx.budget(), month));
          }}),
        ));
        host.replaceChildren(...kids);
      };
      paint();
    },
  });
}

function afterSavings(ctx, month, all, left) {
  const budget = ctx.budget();
  if (left > 0.005 && (budget.categories || []).some((c) => c.goal?.type && !c.archived)) openCascade(ctx, month, all, left);
  else openRecap(ctx, all);
}

function openCascade(ctx, month, all, left) {
  const nxt = nextMonth(month);
  const sheet = openSheet({
    title: "🎉 This Month's Goals Funded!",
    body: (host) => {
      host.append(h("p", { class: "lede" }, "All goals for ", h("strong", { text: monthLabel(month) }), " are fully funded. You still have ", h("strong", { text: fmt(left) }), " left to assign."));
      host.append(btn("🚀 Fund all future months", { kind: "primary good", block: true, onClick: () => {
        ctx.updateBudget((b) => {
          let cur = b;
          let mk = nxt;
          const extra = [];
          for (let i = 0; i < 24; i++) {
            const res = computeMonthAssignments(cur, mk, cur.monthlyBudgets || {}, inflowsOf(cur));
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
      host.append(btn(`Continue → ${monthLabel(nxt)} only`, { kind: "ghost", block: true, onClick: () => {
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
  if (!blocks.length) { toast("Assigned"); return; }
  const grand = blocks.reduce((s, b) => s + b.items.reduce((t, i) => t + i.amount, 0), 0);
  const sheet = openSheet({
    title: "✨ Auto-Assign recap",
    body: (host) => {
      host.append(h("p", { class: "lede", text: "Here's everything that was assigned:" }));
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
