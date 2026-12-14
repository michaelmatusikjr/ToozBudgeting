// Budget screen: the "ran over 3 months in a row" sheet, which offers a higher monthly target.
import { h, openSheet, amountInput, btn, btnRow, toast } from "../../ui.js";
import { fmt, monthKey, monthLabel, monthLabelShort, nextMonth } from "../../util.js";
import { setCategory } from "../../mutate.js";
import { opGoal } from "../../op.js";
import { overrunCategories, applyOverrun } from "../../overrun.js";
import { nextGoalChanges } from "./shared.js";

export function openOverrun(ctx, catId) {
  const o = overrunCategories(ctx.budget()).find((x) => x.cat.id === catId);
  if (!o) { toast("That category no longer needs a new target"); return; }
  const { cat, last } = o;
  let target = o.suggested;
  const ro = ctx.readOnly();
  const sheet = openSheet({
    title: o.current ? `Raise the ${cat.name} target?` : `Set a ${cat.name} target?`,
    body: (host) => {
      host.append(h("p", { class: "hint", text: `You spent more than you assigned in each of the last ${o.months.length} full months, ${fmt(o.avg)} a month on average.` }));
      host.append(h("div", { class: "overrun-table" },
        h("span", { class: "oh", text: "Month" }), h("span", { class: "oh", text: "Assigned" }), h("span", { class: "oh", text: "Spent" }),
        ...o.months.flatMap((r) => [
          h("span", { text: monthLabelShort(r.month) }),
          h("span", { text: fmt(r.assigned) }),
          h("span", { class: "over", text: fmt(r.spent) }),
        ]),
      ));
      if (o.current) host.append(h("p", { class: "hint", text: `Its target now is ${fmt(o.current)} a month.` }));
      host.append(amountInput({ value: target, label: "New monthly target", disabled: ro, onCommit: (v) => { target = v; }, onChange: (v) => { target = v; } }));
      // A goal has no start month, so a new target counts for the month in progress at once.
      host.append(h("p", { class: "hint", text: `The new target counts from ${monthLabel(monthKey())} on. It doesn't move any money by itself.` }));
      host.append(btnRow(
        { label: "Not now", kind: "ghost", disabled: ro, onClick: () => {
          ctx.updateBudget((b) => setCategory(b, applyOverrun(cat, last)));
          sheet.close();
          toast("Hidden until another month runs over");
        } },
        { label: o.current ? "Raise target" : "Set target", disabled: ro, onClick: () => {
          if (!(target > 0)) { toast("Enter a target above $0.00"); return; }
          const next = applyOverrun(cat, last, target);
          ctx.updateBudget((b) => setCategory(b, { ...next, goalChanges: nextGoalChanges(cat, cat.goal, next.goal) }), { op: opGoal(ctx.budget(), cat) });
          sheet.close();
          toast(`${cat.name} target is now ${fmt(next.goal.target)} a month`);
        } },
      ));
      host.append(btn(o.current ? `Keep ${fmt(o.current)} target` : "Keep it without a target", { kind: "ghost", block: true, disabled: ro, onClick: () => {
        ctx.updateBudget((b) => setCategory(b, applyOverrun(cat, last, "keep")));
        sheet.close();
        toast(`Kept. You'll hear about ${cat.name} again only if it runs over 3 more months in a row.`);
      } }));
      host.append(h("p", { class: "form-muted center", text: `Not now asks again if ${monthLabel(nextMonth(last))} runs over too. Keep stays quiet unless the next 3 months all run over.` }));
    },
  });
}
