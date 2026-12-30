// Budget screen: Move money, Cover overspending and expired date goals.
import { h, setText, btn, confirmDialog, openSheet, field, toast, amountInput } from "../../ui.js";
import { fmt, monthLabel, monthKey, nextMonth, round2 } from "../../util.js";
import { available, budgetSnapshot, cardAside, ccMismatches, overspentMonths } from "../../calc.js";
import { comingBills } from "../../bills.js";
import { goalFor } from "../../goalhistory.js";
import { archiveCategory, archiveFrees, fundGoals, expiredDateGoals, validateNewDateGoal, applyExpiredGoalResolutions, transferMoney } from "../../mutate.js";
import { ARCHIVE_RE } from "../../mutate/accounts.js";
import { opCover } from "../../op.js";
import { overspent } from "../../guided/coverplan.js";
import { inOrder, saveOrder, savedOrder } from "../../coverlink.js";
import { openCoverSheet } from "./coversheet.js";

export { openMove } from "./movesheet.js";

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

/** What a category is over by in all its months, and since when; nothing for one that isn't over. */
export const overBy = (budget, catId) => overspent(budget, monthKey()).find((o) => o.id === catId);

/** Archive or restore, saying what came back. An overspent category is covered first: `cover` opens the way to do that. */
export function toggleArchive(ctx, cat, cover = (over) => confirmDialog({
  title: `${cat.name} is ${fmt(over.need)} over`,
  message: "Cover it first, then you can archive it.",
  confirm: "Cover it",
  onConfirm: () => openCover(ctx, over.since, null, cat.id),
})) {
  if (!cat.archived && cat.creditCardId) {
    const left = available(ctx.budget(), cat.id, monthKey());
    if (left < -0.005) { toast(`${cat.name} is ${fmt(-left)} short. Move money into it first.`); return false; }
  }
  const over = cat.archived ? null : overBy(ctx.budget(), cat.id);
  if (over) { cover(over); return false; }
  const freed = cat.archived ? 0 : archiveFrees(ctx.budget(), cat.id);
  const said = cat.archived ? `Restored ${cat.name.replace(ARCHIVE_RE, "")}` : `Archived ${cat.name}${freed ? `. ${fmt(freed)} came back.` : ""}`;
  withUndo(ctx, said, () => ctx.updateBudget((b) => archiveCategory(b, cat.id)));
  return true;
}

export function catName(budget, id) {
  if (!id || id === "rta") return "Ready to Assign";
  return budget.categories?.find((c) => c.id === id)?.name || "Unknown";
}

/** Cover overspending. onlyCatId starts with just that category ticked. */
export function openCover(ctx, month, note, onlyCatId) {
  const read = () => {
    const snap = budgetSnapshot(ctx.budget(), month);
    const overs = (ctx.budget().categories || []).filter((c) => !c.archived && !c.creditCardId && (snap.available[c.id] || 0) < -0.005);
    return { targets: inOrder(overs, savedOrder(ctx.budget())).map((c) => ({ id: c.id, name: c.name, need: round2(Math.abs(snap.available[c.id])) })), sources: coverSources(ctx.budget(), snap) };
  };
  const { targets } = read();
  if (!targets.length) { toast("Nothing overspent this month"); return; }
  openCoverSheet({
    title: `Cover overspending · ${monthLabel(month)}`,
    lead: note || "",
    read,
    pickTargets: targets.some((t) => t.id === onlyCatId) ? [onlyCatId] : null,
    targetHead: "Overspent",
    targetInfo: "Tick the categories to cover, then slide what the ones below give. These fill from the top. Slide one here to change what it gets, and the ones below follow. Drag ⠿ to change the order.",
    onOrder: (ids) => saveOrder(ctx.budget(), ids),
    onApply: (moves, total) => coverWith(ctx, month, moves, total),
  });
}

/** Cover a card payment that is short of what the card owes. */
export function openCardCover(ctx, cardId, month = monthKey()) {
  const read = () => {
    const m = ccMismatches(ctx.budget(), month).find((x) => x.card.id === cardId);
    return { targets: m ? [{ id: m.pay.id, name: m.pay.name, need: m.need }] : [], sources: coverSources(ctx.budget(), budgetSnapshot(ctx.budget(), month)) };
  };
  if (!read().targets.length) { toast("That card's payment has enough now"); return; }
  openCoverSheet({
    title: `Cover card payment · ${monthLabel(month)}`,
    read,
    targetHead: "Card payment",
    targetInfo: "The amount is what the payment is short. It gets what the categories below give, up to that.",
    onApply: (moves, total) => coverWith(ctx, month, moves, total),
  });
}

/** "Moved $75.00 from Visa to Groceries". */
export function extraMoved(budget, from, moves) {
  return `Moved ${fmt(moves.reduce((n, m) => n + m.amount, 0))} from ${catName(budget, from)} to ${moves.length === 1 ? catName(budget, moves[0].to) : `${moves.length} categories`}`;
}

/** Move what a card holds beyond what it owes, and no more. The card is the top list, where it goes the bottom one. */
export function openMoveExtra(ctx, cardId) {
  const month = monthKey();
  const read = () => {
    const budget = ctx.budget(), aside = cardAside(budget, cardId), snap = budgetSnapshot(budget, month);
    if (!aside?.extra) return { targets: [], sources: [] };
    const { pay, extra } = aside;
    const cats = (budget.categoryGroups || []).flatMap((g) => (budget.categories || []).filter((c) => c.groupId === g.id && !c.archived && c.id !== pay.id));
    return { targets: [{ id: pay.id, name: pay.name, need: extra }],
      sources: [{ id: null, name: "Ready to Assign", amount: extra, right: fmt(snap.free) }, ...cats.map((c) => ({ id: c.id, name: c.name, amount: extra, right: fmt(snap.available[c.id] || 0) }))] };
  };
  if (!read().targets.length) { toast("This card has nothing extra now"); return; }
  openCoverSheet({
    title: "Move extra money",
    read,
    targetHead: "Extra on this card",
    targetInfo: "The amount is what the card has beyond what you owe, so the card stays covered. To move more, use Move or assign money.",
    sourceInfo: "Tick where it goes, then slide what each one gets. Amounts are what each has now.",
    words: { up: "Gives", down: "Gets", done: "Move", rest: (n) => `${fmt(n)} extra left`, all: "Moves all of the extra", gone: "This card has nothing extra now", head: "Goes to", none: "" },
    onApply: (moves) => {
      const out = moves.map((m) => ({ from: m.to, to: m.from, amount: m.amount }));
      const label = extraMoved(ctx.budget(), out[0].from, out);
      ctx.updateBudget((b) => transferMoney(b, month, out.map((m) => ({ ...m, fromMonth: month, toMonth: month }))), { op: { action: "move", label } });
      undoToast(ctx, label);
    },
  });
}

/** Cover coming bills that are short in the same month as `bill`; it starts as the only one ticked. */
export function openBillCover(ctx, bill, noteOf) {
  const read = () => {
    const bills = comingBills(ctx.budget()).short.filter((b) => b.month === bill.month).sort((a, b) => (b.key === bill.key) - (a.key === bill.key));
    const own = new Set(bills.map((b) => b.categoryId));
    return { targets: bills.map((b) => ({ id: b.key, to: b.categoryId, name: b.payee, note: noteOf(b), need: b.short })),
      sources: coverSources(ctx.budget(), budgetSnapshot(ctx.budget(), bill.month)).filter((s) => !own.has(s.id)) };
  };
  openCoverSheet({
    title: `Cover a bill · ${monthLabel(bill.month)}`,
    read,
    pickTargets: [bill.key],
    targetHead: "Bills that are short",
    targetInfo: "Tick the bills to cover, then slide what the categories below give. Bills fill from the top. The money goes to each bill's category.",
    onApply: (moves, total) => {
      const names = [...new Set(moves.map((m) => m.key))].map((k) => comingBills(ctx.budget()).short.find((b) => b.key === k)?.payee);
      const label = `Covered ${names.length === 1 ? names[0] : `${names.length} bills`} with ${fmt(total)}`;
      ctx.updateBudget((b) => fundGoals(b, bill.month, moves), { op: { action: "move", label } });
      undoToast(ctx, label);
    },
  });
}

/** Where the money to cover something can come from in a month. */
function coverSources(budget, snap) {
  const sources = [{ id: null, name: "Ready to Assign", amount: round2(Math.max(0, snap.free)) }];
  for (const g of budget.categoryGroups || []) {
    for (const c of budget.categories || []) {
      if (c.groupId !== g.id || c.archived || c.creditCardId) continue;
      const av = round2(snap.available[c.id] || 0);
      if (av > 0.005) sources.push({ id: c.id, name: c.name, amount: av });
    }
  }
  return sources;
}

/** Saves a cover, then goes on to a later month that is overspent. */
function coverWith(ctx, month, moves, total) {
  const before = new Set(overspentMonths(ctx.budget(), monthKey()).map((o) => o.month));
  ctx.updateBudget((b) => fundGoals(b, month, moves, "cover"), { op: opCover(total) });
  const next = overspentMonths(ctx.budget(), monthKey()).find((o) => o.month > month);
  if (next) {
    const created = !before.has(next.month);
    ctx.setMonth(next.month);
    openCover(ctx, next.month, created ? `Covering ${monthLabel(month)} left ${monthLabel(next.month)} overspent too. You can cover it here.` : null);
    return;
  }
  undoToast(ctx, `Covered ${fmt(total)}`);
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
          h("div", { class: "eg-meta", text: `Goal: ${fmt(goalFor(cat, monthKey()).target)} by ${monthLabel(goalFor(cat, monthKey()).targetDate)}` }),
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
