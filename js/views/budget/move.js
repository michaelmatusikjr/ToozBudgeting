// Budget screen: Move money, Cover overspending and expired date goals.
import { h, setText, btn, openSheet, field, toast, moneyButton, amountInput, btnRow } from "../../ui.js";
import { fmt, monthLabel, monthKey, nextMonth, round2 } from "../../util.js";
import { budgetSnapshot, overspentMonths, available, accountBalances } from "../../calc.js";
import { moveMoney, coverOverspending, expiredDateGoals, validateNewDateGoal, applyExpiredGoalResolutions } from "../../mutate.js";
import { opMove, opCover } from "../../op.js";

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
        const fromSel = h("select", { class: "input" });
        const toSel = h("select", { class: "input" });
        fromSel.append(h("option", { value: "rta", text: `Ready to Assign (${fmt(Math.max(0, snap.free))})` }));
        toSel.append(h("option", { value: "", text: "Select destination..." }), h("option", { value: "rta", text: "Ready to Assign" }));
        for (const g of budget.categoryGroups || []) {
          const og1 = h("optgroup", { label: g.name });
          const og2 = h("optgroup", { label: g.name });
          let n1 = 0;
          let n2 = 0;
          for (const c of budget.categories.filter((c) => c.groupId === g.id && !c.archived)) {
            const av = snap.available[c.id] || 0;
            og1.append(h("option", { value: c.id, text: `${c.name} (${fmt(av)})`, disabled: av <= 0 }));
            n1++;
            if (c.id !== from) { og2.append(h("option", { value: c.id, text: c.name })); n2++; }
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

/** A toast with Undo for a money move; Undo only reverses it while it is still the last change. */
export function undoToast(ctx, message) {
  setTimeout(() => {
    const label = ctx.undoLabel?.();
    toast(message, { label: "Undo", action: () => { if (ctx.undoLabel?.() === label) ctx.undo(); else toast("Something else changed since, so use the Undo button at the top"); } });
  }, 0);
}

export function catName(budget, id) {
  if (!id || id === "rta") return "Ready to Assign";
  return budget.categories?.find((c) => c.id === id)?.name || "Unknown";
}

export function openCover(ctx, month, note) {
  const budget = ctx.budget();
  const snap = budgetSnapshot(budget, month);
  const overs = (budget.categories || []).filter((c) => !c.archived && !c.creditCardId && (snap.available[c.id] || 0) < -0.005);
  if (!overs.length) { toast("Nothing overspent this month"); return; }
  const total = overs.reduce((s, c) => s + Math.abs(snap.available[c.id] || 0), 0);
  const rta = Math.max(0, snap.free);
  const availOf = (id) => (id === "rta" ? rta : (snap.available[id] || 0));
  const sources = [];
  const before = new Set(overspentMonths(budget, monthKey()).map((o) => o.month));
  const sheet = openSheet({
    title: `Cover overspending — ${monthLabel(month)}`,
    body: (host) => {
      const paint = () => {
        const covered = sources.reduce((s, src) => s + src.amount, 0);
        const gap = Math.max(0, round2(total - covered));
        const used = new Set(sources.map((s) => s.id));
        const options = [];
        if (rta > 0.005 && !used.has("rta")) options.push({ id: "rta", name: "Ready to Assign", available: rta, group: "" });
        for (const g of budget.categoryGroups || []) {
          for (const c of budget.categories || []) {
            if (c.groupId !== g.id || c.archived || c.creditCardId || used.has(c.id)) continue;
            const av = snap.available[c.id] || 0;
            if (av > 0.005) options.push({ id: c.id, name: c.name, available: av, group: g.name });
          }
        }
        const pool = options.reduce((s, o) => s + o.available, 0) + sources.reduce((s, src) => s + availOf(src.id), 0);
        const noMoney = pool < 0.005 && sources.length === 0;
        const kids = [];
        if (note) kids.push(h("p", { class: "lede", text: note }));
        kids.push(h("p", { class: "kicker", text: "Overspent categories" }));
        for (const c of overs) {
          kids.push(h("div", { class: "line" }, h("span", { text: c.name }), h("span", { class: "money neg", text: fmt(snap.available[c.id]) })));
        }
        kids.push(h("div", { class: "line" }, h("strong", { text: "Total to cover" }), h("span", { class: "money neg", text: fmt(-total) })));
        if (noMoney) {
          kids.push(h("p", { class: "hint", text: "There are no available funds in any category or Ready to Assign to cover this overspending. Add income or reduce spending in another category first." }));
        } else {
          if (sources.length) {
            kids.push(h("p", { class: "kicker", text: "Pulling from" }));
            for (const src of sources) {
              kids.push(h("div", { class: "line" },
                h("span", { text: catName(budget, src.id) }),
                h("span", { class: "muted", text: `Available ${fmt(availOf(src.id))}` }),
                h("button", { class: "text-link", type: "button", text: "Remove", onclick: () => {
                  const i = sources.findIndex((s) => s.id === src.id);
                  if (i >= 0) sources.splice(i, 1);
                  paint();
                } }),
              ));
              kids.push(moneyButton(src.amount, (n) => {
                const avail = availOf(src.id);
                const coveredNow = sources.reduce((s, x) => s + x.amount, 0);
                const room = Math.max(0, total - coveredNow) + src.amount;
                src.amount = round2(Math.min(Math.max(0, n), Math.min(avail, room)));
                paint();
              }, { label: catName(budget, src.id) }));
            }
            kids.push(h("div", { class: "line" },
              h("strong", { text: "Remaining gap" }),
              h("span", { class: gap < 0.005 ? "money pos" : "money neg", text: gap < 0.005 ? "Covered" : fmt(-gap) }),
            ));
          }
          if (options.length && gap > 0.005) {
            const sel = h("select", { class: "input" });
            sel.append(h("option", { value: "", text: "Select a category to add..." }));
            let last = null;
            let group = null;
            for (const o of options) {
              if (o.group !== last) {
                if (group) sel.append(group);
                last = o.group;
                group = o.group ? h("optgroup", { label: o.group }) : null;
              }
              const opt = h("option", { value: o.id, text: `${o.name} (${fmt(o.available)} available)` });
              if (group) group.append(opt);
              else sel.append(opt);
            }
            if (group) sel.append(group);
            sel.addEventListener("change", () => {
              const id = sel.value;
              if (!id || sources.some((s) => s.id === id)) return;
              const avail = availOf(id);
              if (avail <= 0.005) return;
              const coveredNow = sources.reduce((s, x) => s + x.amount, 0);
              const rem = Math.max(0, total - coveredNow);
              sources.push({ id, amount: round2(Math.min(avail, rem)) });
              paint();
            });
            kids.push(field("Pull from", sel));
          }
          if (!options.length && gap > 0.005) {
            kids.push(h("p", { class: "hint", text: "No more sources available. You can partially cover and return later." }));
          }
        }
        const canApply = !noMoney && sources.some((s) => s.amount > 0.005);
        kids.push(btn("Apply", { block: true, disabled: !canApply, onClick: () => {
          if (!canApply) return;
          const use = sources.filter((s) => s.amount > 0.005).map((s) => ({ id: s.id, amount: s.amount }));
          const coverAmt = use.reduce((s, x) => s + Number(x.amount || 0), 0);
          ctx.updateBudget((b) => coverOverspending(b, month, use), { op: opCover(coverAmt) });
          sheet.close();
          const b = ctx.budget();
          const today = monthKey();
          const next = overspentMonths(b, today).find((o) => o.month > month);
          if (next) {
            const created = !before.has(next.month);
            ctx.setMonth(next.month);
            openCover(ctx, next.month, created ? `Covering overspending in ${monthLabel(month)} created overspending in ${monthLabel(next.month)}. Please cover it below.` : null);
            return;
          }
          const stillHere = (b.categories || []).some((c) => !c.archived && !c.creditCardId && available(b, c.id, month) < -0.005);

        }}));
        host.replaceChildren(...kids);
      };
      paint();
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
          h("div", { class: "eg-meta", text: `Goal: ${fmt(cat.goal.target)} by ${cat.goal.targetDate}` }),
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
