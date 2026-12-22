// Budget screen: Move money, Cover overspending and expired date goals.
import { h, setText, btn, openSheet, field, toast, moneyButton, amountInput, btnRow } from "../../ui.js";
import { fmt, monthLabel, monthKey, nextMonth, round2 } from "../../util.js";
import { budgetSnapshot, overspentMonths, available, accountBalances } from "../../calc.js";
import { goalFor } from "../../goalhistory.js";
import { moveMoney, fundGoals, expiredDateGoals, validateNewDateGoal, applyExpiredGoalResolutions } from "../../mutate.js";
import { opMove, opCover } from "../../op.js";
import { openAllocate } from "./allocate.js";

export function openMove(ctx, fromId, toId) {
  const budget = ctx.budget();
  const month = ctx.month;
  const snap = budgetSnapshot(budget, month);
  let from = fromId || "rta";
  let to = toId || "";
  let amount = 0;
  // What the destination is short by: the amount starts at the most the source can give toward it.
  let need = 0;
  if (toId) {
    const av = snap.available[toId] || 0;
    if (av < -0.005) need = round2(Math.abs(av));
  }
  const availOf = (id) => (id === "rta" ? Math.max(0, snap.free) : Math.max(0, snap.available[id] || 0));
  if (need) amount = round2(Math.min(need, availOf(from)));
  const sheet = openSheet({
    title: "Move money",
    body: (host) => {
      const paint = () => {
        const fromAvail = from === "rta" ? Math.max(0, snap.free) : Math.max(0, snap.available[from] || 0);
        const fromSel = h("select", { class: "input", "data-no-keyboard": true });
        const toSel = h("select", { class: "input", "data-no-keyboard": true });
        const note = (n) => ({ "data-note": fmt(n), "data-note-class": n < -0.005 ? "neg" : "" });
        fromSel.append(h("option", { value: "rta", text: `Ready to Assign (${fmt(Math.max(0, snap.free))})`, "data-label": "Ready to Assign", ...note(snap.free) }));
        toSel.append(h("option", { value: "", text: "Select destination..." }), h("option", { value: "rta", text: "Ready to Assign", ...note(snap.free) }));
        for (const g of budget.categoryGroups || []) {
          const og1 = h("optgroup", { label: g.name });
          const og2 = h("optgroup", { label: g.name });
          let n1 = 0;
          let n2 = 0;
          for (const c of budget.categories.filter((c) => c.groupId === g.id && !c.archived)) {
            const av = snap.available[c.id] || 0;
            og1.append(h("option", { value: c.id, plain: `${c.name} (${fmt(av)})`, "data-label": c.name, ...note(av), disabled: av <= 0 }));
            n1++;
            if (c.id !== from) { og2.append(h("option", { value: c.id, plain: c.name, ...note(av) })); n2++; }
          }
          if (n1) fromSel.append(og1);
          if (n2) toSel.append(og2);
        }
        fromSel.value = from;
        toSel.value = to;
        fromSel.addEventListener("change", () => {
          from = fromSel.value;
          if (to === from) to = "";
          if (need) amount = round2(Math.min(need, availOf(from)));
          paint();
        });
        toSel.addEventListener("change", () => { to = toSel.value; paint(); });
        const err = h("p", { class: "error", text: "" });
        const covers = h("p", { class: "hint" });
        const cardShort = h("p", { class: "warn-line" });
        const fromCat = from !== "rta" ? budget.categories.find((c) => c.id === from) : null;
        const card = fromCat?.creditCardId ? (budget.creditCards || []).find((c) => c.id === fromCat.creditCardId) : null;
        const owed = card ? Math.max(0, Number(accountBalances(budget)[card.id]) || 0) : 0;
        let moveBtn = null;
        // The button follows the typed amount live, so the first tap after typing moves the money.
        const refresh = () => {
          const ok = !!to && from !== to && amount > 0.005 && amount <= fromAvail + 0.001;
          if (moveBtn) moveBtn.disabled = !ok;
          err.textContent = amount > fromAvail + 0.001 ? `Only ${fmt(fromAvail)} can move from ${catName(budget, from)}.` : "";
          setText(covers, need && to === toId && amount > 0.005 ? `Covers ${fmt(Math.min(amount, need))} of ${fmt(need)}.` : "");
          const short = card ? round2(owed - ((snap.available[from] || 0) - amount)) : 0;
          setText(cardShort, card && amount > 0.005 && short > 0.005 ? `${card.name} will be ${fmt(short)} short for its payment.` : "");
        };
        const row = btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Move money", kind: "primary purple", onClick: () => {
            if (!to || from === to || !(amount > 0.005) || amount > fromAvail + 0.001) return;
            const src = from === "rta" ? null : from;
            const dst = to === "rta" ? null : to;
            const moved = amount;
            ctx.updateBudget((b) => moveMoney(b, month, src, dst, moved), { op: opMove(ctx.budget(), src, dst, moved) });
            sheet.close();
            undoToast(ctx, `Moved ${fmt(moved)} to ${catName(budget, to)}`);
          }},
        );
        moveBtn = row.querySelectorAll("button")[1] || null;
        host.replaceChildren(
          field("From", fromSel),
          field("To", toSel),
          field(`Amount (up to ${fmt(fromAvail)})`, amountInput({ value: amount, onCommit: (n) => { amount = round2(n); refresh(); }, onChange: (n) => { amount = round2(n); refresh(); } })),
          covers,
          cardShort,
          err,
          row,
        );
        refresh();
      };
      paint();
    },
  });
}

/** A toast with Undo for the change just made; Undo only reverses it while it is still the last change. */
export function undoToast(ctx, message) {
  const mark = ctx.undoMark();
  setTimeout(() => {
    toast(message, { label: "Undo", ms: 8000, action: () => { if (mark && ctx.undoMark() === mark) ctx.undo(); else toast("Something changed since, so this can't be undone from here"); } });
  }, 0);
}

/** Run a delete and offer Undo, unless nothing was changed (a refused change says why itself). */
export function withUndo(ctx, message, run) {
  const before = ctx.state;
  run();
  if (ctx.state !== before) undoToast(ctx, message);
}

export function catName(budget, id) {
  if (!id || id === "rta") return "Ready to Assign";
  return budget.categories?.find((c) => c.id === id)?.name || "Unknown";
}

/** Cover overspending: the same tick-and-slide sheet as Fund goals. onlyCatId starts with just that category ticked. */
export function openCover(ctx, month, note, onlyCatId) {
  const budget = ctx.budget();
  const snap = budgetSnapshot(budget, month);
  const overs = (budget.categories || []).filter((c) => !c.archived && !c.creditCardId && (snap.available[c.id] || 0) < -0.005);
  if (!overs.length) { toast("Nothing overspent this month"); return; }
  const overIds = new Set(overs.map((c) => c.id));
  const sources = [{ id: null, name: "Ready to Assign", amount: round2(Math.max(0, snap.free)) }];
  for (const g of budget.categoryGroups || []) {
    for (const c of budget.categories || []) {
      if (c.groupId !== g.id || c.archived || c.creditCardId || overIds.has(c.id)) continue;
      const av = round2(snap.available[c.id] || 0);
      if (av > 0.005) sources.push({ id: c.id, name: c.name, amount: av });
    }
  }
  const before = new Set(overspentMonths(budget, monthKey()).map((o) => o.month));
  openAllocate({
    title: `Cover overspending · ${monthLabel(month)}`,
    lead: note || "",
    targets: overs.map((c) => ({ id: c.id, name: c.name, need: round2(Math.abs(snap.available[c.id] || 0)) })),
    pickTargets: onlyCatId && overIds.has(onlyCatId) ? [onlyCatId] : null,
    sources,
    targetHead: "Overspent",
    targetInfo: "Tick the categories to cover. Each gets what it is short, filling from the top, as far as the money you pick goes.",
    sourceInfo: "Ready to Assign and any category with money in it this month. Money is taken from the top of the list down. Slide to choose how much stays in a category.",
    empty: "Nothing has money to cover this yet. Add income or move money in later.",
    applyLabel: "Cover",
    onApply: (moves, total) => {
      ctx.updateBudget((b) => fundGoals(b, month, moves, "cover"), { op: opCover(total) });
      const b = ctx.budget();
      const next = overspentMonths(b, monthKey()).find((o) => o.month > month);
      if (next) {
        const created = !before.has(next.month);
        ctx.setMonth(next.month);
        openCover(ctx, next.month, created ? `Covering ${monthLabel(month)} left ${monthLabel(next.month)} overspent too. You can cover it here.` : null);
        return;
      }
      undoToast(ctx, `Covered ${fmt(total)}`);
    },
  });
}

export function maybeOpenExpiredGoals(ctx, ro) {
  if (ro || !expiredDateGoals(ctx.budget()).length) {
    ctx.ui.expiredGoalsOpen = false;
    return;
  }
  if (ctx.ui.expiredGoalsOpen || document.querySelector(".scrim")) return;
  ctx.ui.expiredGoalsOpen = true;
  queueMicrotask(() => openExpiredGoals(ctx));
}

export function openExpiredGoals(ctx) {
  const cats = expiredDateGoals(ctx.budget());
  if (!cats.length) { ctx.ui.expiredGoalsOpen = false; return; }
  const resolutions = Object.fromEntries(cats.map((c) => [c.id, null]));
  let subId = null;
  let newDate = "";
  let newAmount = 0;
  let subError = "";

  const sheet = openSheet({
    title: "🏁 Goals past their date",
    blocking: true,
    body: (host) => paint(host),
    onClose: () => { ctx.ui.expiredGoalsOpen = false; },
  });

  function setTitle(text, host) {
    const root = host?.closest?.(".sheet") || document.querySelector(".scrim:last-of-type .sheet");
    const el = root?.querySelector(".sheet-title");
    if (el) setText(el, text);
  }

  function paint(host = sheet.content) {
    host.replaceChildren();
    if (subId) {
      const cat = cats.find((c) => c.id === subId);
      setTitle(`Set New Goal — ${cat.name}`, host);
      host.append(h("p", { class: "eg-lede", text: "Enter a new target amount and date. Both are required." }));
      const amount = amountInput({
        label: "New target amount ($)",
        value: newAmount || undefined,
        placeholder: "e.g. 2000",
        onCommit: (v) => {
          newAmount = v;
          subError = "";
          paint();
        },
      });
      const date = h("input", {
        class: "input",
        type: "month",
        min: nextMonth(monthKey()),
        value: newDate,
        oninput: (e) => {
          newDate = e.target.value;
          subError = "";
          const confirmBtn = host.querySelector("[data-eg-confirm]");
          if (confirmBtn) confirmBtn.disabled = !newDate || !newAmount;
        },
      });
      host.append(amount, field("New target date", date));
      if (subError) host.append(h("div", { class: "eg-err", text: subError }));
      const confirm = btn("Confirm", {
        kind: "good",
        disabled: !newDate || !newAmount,
        onClick: () => {
          const err = validateNewDateGoal({ date: newDate, amount: newAmount, todayMonth: monthKey() });
          if (err) { subError = err; paint(); return; }
          resolutions[subId] = { date: newDate, amount: newAmount };
          subId = null;
          newDate = "";
          newAmount = 0;
          subError = "";
          paint();
        },
      });
      confirm.dataset.egConfirm = "1";
      host.append(h("div", { class: "btn-row" },
        btn("← Back", { kind: "ghost", onClick: () => { subId = null; newDate = ""; newAmount = 0; subError = ""; paint(); } }),
        confirm,
      ));
      return;
    }

    setTitle("🏁 Goals Past Their Date", host);
    host.append(h("p", { class: "eg-lede", text: "The following categories had target-by-date goals that have passed. Please set a new goal or remove the goal for each one before continuing." }));
    for (const cat of cats) {
      const res = resolutions[cat.id];
      const card = h("div", { class: "eg-card" + (res ? " resolved" : "") });
      card.append(h("div", { class: "eg-card-h" },
        h("div", {},
          h("div", { class: "eg-name", text: cat.name }),
          h("div", { class: "eg-meta", text: `Goal: ${fmt(goalFor(cat, monthKey()).target)} by ${goalFor(cat, monthKey()).targetDate}` }),
        ),
        res ? h("div", { class: "eg-check", text: "✅" }) : null,
      ));
      if (res) {
        card.append(h("div", { class: "eg-plan", text: res === "remove"
          ? "Goal will be removed. Rollover set to Roll Over."
          : `New goal: ${fmt(res.amount)} by ${res.date}` }));
      }
      const setBtn = btn(res && res !== "remove" ? "✏️ Change Goal" : "Set New Goal", {
        onClick: () => { subId = cat.id; newDate = ""; newAmount = 0; subError = ""; paint(); },
      });
      const removeBtn = btn(res === "remove" ? "✓ Removing" : "Remove Goal", {
        kind: "ghost danger",
        onClick: () => { resolutions[cat.id] = "remove"; paint(); },
      });
      setBtn.classList.add("small");
      removeBtn.classList.add("small");
      card.append(h("div", { class: "eg-actions" }, setBtn, removeBtn));
      host.append(card);
    }
    const remaining = cats.filter((c) => !resolutions[c.id]).length;
    const allResolved = remaining === 0;
    host.append(btn(
      allResolved ? "✅ Done — Apply Changes" : `Resolve all ${remaining} remaining to continue`,
      {
        kind: "good",
        block: true,
        disabled: !allResolved,
        onClick: () => {
          if (!allResolved) return;
          ctx.updateBudget((b) => applyExpiredGoalResolutions(b, resolutions));
          ctx.ui.expiredGoalsOpen = false;
          sheet.close();
        },
      },
    ));
  }
}
