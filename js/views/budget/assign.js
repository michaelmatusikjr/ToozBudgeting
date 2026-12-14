// Budget screen: Auto-Assign, its preview, savings, cascade and month recap sheets.
import { h, btn, openSheet, toast, moneyButton, btnRow, secHead } from "../../ui.js";
import { fmt, monthKey, monthLabel, nextMonth, round2 } from "../../util.js";
import { goalFor, withGoalFrom } from "../../goalhistory.js";
import { getGoalMetrics, available, globalFree, inflowsOf } from "../../calc.js";
import { computeMonthAssignments, applyAssignments, expiredDateGoals } from "../../mutate.js";
import { opAutoAssign } from "../../op.js";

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
    if (!all.length) { toast(skipped.length ? `Nothing to assign. ${skipped.length} goal${skipped.length === 1 ? "'s" : "s'"} target month has passed.` : "Nothing to assign. Goals are funded, or Ready to Assign is empty."); return; }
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
    title: `Auto-Assign · ${monthLabel(month)}`,
    body: (host) => {
      const paint = () => {
        const total = Object.values(amounts).reduce((s, v) => s + (Number(v) || 0), 0);
        const remaining = globalFree(ctx.budget(), month) - total;
        const kids = [secHead("Suggested amounts", { info: "Tap any amount to change it before you assign." })];
        if (result.skipped?.length) {
          kids.push(h("p", { class: "hint", text: `Skipped ${result.skipped.map((c) => c.name).join(", ")}: the goal's target month has passed. Open the category to give it a new month.` }));
        }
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
        if (remaining < -0.001) kids.push(h("p", { class: "error", text: "That's more than Ready to Assign has. Lower one or more amounts." }));
        const ok = remaining >= -0.001 && total > 0.005;
        kids.push(h("div", { class: "row gap" },
          btn("Cancel", { kind: "ghost", onClick: () => sheet.close() }),
          btn("Assign", { kind: "primary good", block: true, disabled: !ok, onClick: () => {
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
  const amounts = {};
  const sheet = openSheet({
    title: "Fund savings goals too?",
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
          h("span", { text: "Left in Ready to Assign afterward" }),
          h("span", { class: after < -0.001 ? "money neg" : "money pos", text: fmt(after) }),
        ));
        if (after < -0.001) kids.push(h("p", { class: "error", text: "That's more than Ready to Assign has. Lower one or more amounts." }));
        const ok = after >= -0.001 && allocated > 0.005;
        kids.push(h("div", { class: "row gap" },
          btn("Skip", { kind: "ghost", onClick: () => { sheet.close(); afterSavings(ctx, month, all, left); } }),
          btn("Assign and continue", { kind: "primary good", block: true, disabled: !ok, onClick: () => {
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
  if (!blocks.length) { toast("Assigned"); return; }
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
