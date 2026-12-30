// Accounts: balance resolution, remainder, overdrawn and transfer sheets.
import { h, btn, openSheet, setText, field, textInput, toast, moneyButton, amountInput, btnRow, searchableSel, append } from "../../ui.js";
import { fmt, todayKey, monthKey, monthLabel, round2 } from "../../util.js";
import { accountBalances, budgetSnapshot, globalFree, spentByMonthCat } from "../../calc.js";
import { addTransaction, archiveAccount, closeAccountBalance } from "../../mutate.js";
import { sureOfDates } from "../../ui/askdate.js";
import { overpaidText } from "../transactions/fields.js";
import { byActivity } from "../../accountorder.js";
import { sortKey } from "../budget/shared.js";

export const STILL_HAVE = "Still have the money? Transfer it. Your categories stay the same.";
export const MONEY_GONE = "Or the money is gone. Pick what it comes out of";
export const sourceLine = (src) => `${src.month ? `${monthLabel(src.month)} · ` : ""}${fmt(src.max)} available`;

/** Everything an account's money can come out of: Ready to Assign, then each category with money, in budget order. */
export function accountSources(budget) {
  const today = monthKey();
  const spent = spentByMonthCat(budget);
  const sources = [];
  const free = round2(globalFree(budget, today));
  if (free > 0.005) sources.push({ key: "rta", label: "Ready to Assign", month: null, max: free });
  const months = [today, ...Object.keys(budget.monthlyBudgets || {}).filter((mk) => mk > today).sort()];
  const groups = [...(budget.categoryGroups || [])].sort(sortKey).map((g) => g.id);
  const cats = (budget.categories || []).filter((c) => !c.archived && !c.creditCardId)
    .sort((a, b) => groups.indexOf(a.groupId) - groups.indexOf(b.groupId) || sortKey(a, b));
  for (const mk of months) {
    const held = budgetSnapshot(budget, mk).available;
    for (const cat of cats) {
      // A later month offers only what was assigned there; what rolls into it is already in this month's line.
      const own = mk === today ? Infinity : Number(budget.monthlyBudgets[mk][cat.id] || 0) - (spent[mk]?.[cat.id] || 0);
      const max = round2(Math.min(held[cat.id] || 0, own));
      if (max > 0.005) sources.push({ key: `${mk}:${cat.id}`, label: cat.name, month: mk === today ? null : mk, max });
    }
  }
  return sources;
}

export function openBalanceResolution(ctx, account, balance) {
  const absBalance = Math.abs(balance);
  const budget = ctx.budget();
  const sources = accountSources(budget);
  const picks = {};
  const others = (budget.accounts || []).filter((a) => a.id !== account.id && !a.archived);
  const sheet = openSheet({
    title: `Archive ${account.name}`,
    body: (host) => {
      const paint = () => {
        const selected = Object.values(picks).reduce((s, n) => s + (Number(n) || 0), 0);
        const still = Math.max(0, absBalance - selected);
        const covered = still < 0.005;
        const pool = sources.reduce((s, src) => s + src.max, 0);
        const transfer = () => {
          sheet.close();
          openTransfer(ctx, account.id, (bal) => {
            if (Math.abs(bal) < 0.005) ctx.updateBudget((b) => archiveAccount(b, account.id, false));
            else if (bal > 0.005) openBalanceResolution(ctx, account, bal);
            else openOverdrawn(ctx, account, bal);
          }, { amount: absBalance });
        };
        const fill = () => {
          let left = absBalance;
          for (const key of Object.keys(picks)) delete picks[key];
          for (const src of sources) {
            if (left <= 0.005) break;
            picks[src.key] = round2(Math.min(src.max, left));
            left = round2(left - picks[src.key]);
          }
          paint();
        };
        host.replaceChildren(
          h("p", { class: "lede", text: `${account.name} still has ${fmt(absBalance)}.` }),
          ...(others.length ? [h("p", { class: "hint", text: STILL_HAVE }), btn("Transfer it", { block: true, onClick: transfer })] : []),
          h("div", { class: "cat-sheet-k", text: others.length ? MONEY_GONE : MONEY_GONE.replace("Or the", "The") }),
          sources.length ? btn("Fill in for me", { kind: "ghost", block: true, onClick: fill }) : h("p", { class: "empty", text: "No category has money." }),
        );
        if (sources.length && pool + 0.005 < absBalance) host.append(h("p", { class: "hint", text: "Your budget doesn't have that much. Transfer the rest." }));
        for (const src of sources) {
          const on = Object.prototype.hasOwnProperty.call(picks, src.key);
          host.append(h("label", { class: "line" },
            h("input", { type: "checkbox", checked: on, onchange: () => {
              if (on) delete picks[src.key];
              else {
                const used = Object.entries(picks).reduce((s, [k, n]) => s + (k === src.key ? 0 : Number(n) || 0), 0);
                picks[src.key] = round2(Math.min(src.max, Math.max(0, absBalance - used)));
              }
              paint();
            }}),
            h("span", { class: "grow" }, src.label, h("small", { class: "acc-src", text: sourceLine(src) })),
          ));
          if (on) {
            host.append(moneyButton(picks[src.key] || 0, (n) => {
              picks[src.key] = round2(Math.min(Math.max(0, n), src.max));
              paint();
            }, { label: src.label }));
          }
        }
        host.append(h("div", { class: "line" },
          h("span", { text: "Still on the account" }),
          h("strong", { class: covered ? "money pos" : "money neg", text: covered ? "Nothing" : fmt(still) }),
        ));
        const row = h("div", { class: "row gap wrap" });
        row.append(btn("Cancel", { kind: "quiet", onClick: () => sheet.close() }));
        row.append(btn(covered ? "Archive" : "Commit", { disabled: selected < 0.005, onClick: () => {
          if (selected < 0.005) return;
          const list = Object.entries(picks).filter(([, n]) => n > 0.004).map(([key, amount]) => ({ key, amount }));
          const res = closeAccountBalance(ctx.budget(), { accountId: account.id, selections: list, absBalance });
          ctx.updateBudget(() => res.budget);
          sheet.close();
          if (res.covered) {

            return;
          }
          openRemainder(ctx, account, res.remaining);
        }}));
        host.append(row);
      };
      paint();
    },
  });
}

function openRemainder(ctx, account, remaining) {
  const others = (ctx.budget().accounts || []).some((a) => a.id !== account.id && !a.archived);
  openSheet({
    title: "Balance not fully covered",
    body: (host) => {
      host.append(h("p", { class: "lede" },
        h("strong", { text: fmt(remaining) }),
        " still remains on ",
        h("strong", { text: account.name }),
        ". Transfer this balance to another account to finish archiving it.",
      ));
      host.append(h("p", { class: "hint", text: "What you already pulled has been moved. Cancel leaves the rest on the account." }));
      if (others) host.append(btn("Transfer the rest", { block: true, onClick: () => {
        host.closest(".scrim")?.querySelector(".icon-btn")?.click();
        openTransfer(ctx, account.id, (bal) => {
          if (Math.abs(bal) < 0.005) {
            ctx.updateBudget((b) => archiveAccount(b, account.id, false));

          } else if (bal > 0.005) openBalanceResolution(ctx, account, bal);
          else toast(`${account.name} is still overdrawn by ${fmt(Math.abs(bal))}.`);
        }, { amount: remaining });
      }}));
      host.append(btn("Cancel archive", { kind: "quiet", block: true, onClick: () => host.closest(".scrim")?.querySelector(".icon-btn")?.click() }));
    },
  });
}

export function openOverdrawn(ctx, account, balance) {
  const need = Math.abs(balance);
  const others = (ctx.budget().accounts || []).filter((a) => a.id !== account.id && !a.archived);
  openSheet({
    title: `${account.name} is overdrawn`,
    body: (host) => {
      host.append(h("p", { class: "lede", text: `${account.name} is overdrawn by ${fmt(need)}. Add money until the balance is zero, then archive it.` }));
      host.append(h("p", { class: "hint", text: "Categories can’t cover an overdraft. Transfer money in from another account, or record the deposit in Activity." }));
      if (others.length) {
        let fromId = others[0].id;
        const sel = h("select", { class: "input" });
        for (const a of others) sel.append(h("option", { value: a.id, plain: a.name }));
        sel.addEventListener("change", () => { fromId = sel.value; });
        host.append(field("From", sel));
        host.append(btn("Transfer in", { block: true, onClick: () => {
          host.closest(".scrim")?.querySelector(".icon-btn")?.click();
          openTransfer(ctx, fromId, (bal) => {
            if (Math.abs(bal) < 0.005) {
              ctx.updateBudget((b) => archiveAccount(b, account.id, false));

            } else if (bal > 0.005) openBalanceResolution(ctx, account, bal);
            else openOverdrawn(ctx, account, bal);
          }, { amount: need, toId: account.id, watchId: account.id });
        }}));
      }
      host.append(btn("Cancel", { kind: "quiet", block: true, onClick: () => host.closest(".scrim")?.querySelector(".icon-btn")?.click() }));
    },
  });
}

export function openTransfer(ctx, fromId, onDone, preset) {
  const budget = ctx.budget();
  const opts = preset && typeof preset === "object" ? preset : {};
  const watchId = opts.watchId || fromId;
  const accounts = [...(budget.accounts || []), ...(budget.creditCards || [])];
  const fromAcc = accounts.find((a) => a.id === fromId);
  let fromBal = Math.max(0, accountBalances(budget)[fromId] || 0);
  let to = opts.toId || (accounts.find((a) => !a.archived && a.id !== fromId)?.id || "");
  let amount = opts.amount != null ? round2(Math.abs(opts.amount)) : fromBal;
  const nameOf = (id) => accounts.find((a) => a.id === id)?.name || "";
  let date = todayKey();
  let note = "";
  const sheet = openSheet({
    title: opts.pays ? `Pay ${nameOf(to)}` : "💸 Transfer money",
    closeLabel: "Discard",
    body: (host) => {
      const over = h("div", { class: "acc-form-err" });
      const saveBtn = btn(opts.pays ? "Pay" : "Transfer", { kind: opts.pays ? "primary" : "purple", onClick: () => submit() });
      const amountEl = amountInput({ label: "Amount", value: amount, placeholder: "$0.00", onChange: (v) => { amount = Math.abs(v); paintOver(); }, onCommit: (v) => { amount = Math.abs(v); paintOver(); } });
      const owedEl = h("div", { class: "acc-owed" });
      const paintOwed = () => {
        const owed = round2(Math.max(0, accountBalances(budget)[to] || 0));
        const use = () => { amount = owed; amountEl.querySelector("input").setAmount(owed); paintOver(); };
        owedEl.replaceChildren(h("strong", { text: owed ? `You owe ${fmt(owed)}` : "You owe nothing" }), ...(owed ? [btn(`Use ${fmt(owed)}`, { kind: "small", onClick: use })] : []));
      };
      // A payment is money that moves whatever this app thinks Checking holds, so only a transfer stops at the balance.
      const paintOver = () => {
        const overBalance = !opts.pays && amount > fromBal + 0.005;
        over.textContent = opts.pays ? overpaidText({ isTransfer: true, transferAccountId: to, accountId: fromId, amount }, budget)
          : overBalance ? `Amount exceeds the available balance of ${fmt(fromBal)}.` : "";
        saveBtn.disabled = !to || !amount || to === fromId || overBalance;
      };
      const submit = async () => {
        const cap = opts.pays ? Infinity : Math.max(0, accountBalances(ctx.budget())[fromId] || 0);
        if (!to || to === fromId) { toast("Pick a different account"); return; }
        if (!(amount > 0)) { toast("Enter an amount"); return; }
        if (amount > cap + 0.005) { toast(`Amount exceeds the available balance of ${fmt(cap)}.`); return; }
        if (!await sureOfDates([date])) return;
        const res = addTransaction(ctx.budget(), { type: "transfer", accountId: fromId, transferAccountId: to, amount, date, payee: "Transfer", note: note.trim() });
        if (res.error) { toast(res.error); return; }
        ctx.updateBudget(() => res.budget);
        sheet.close();
        const watched = accountBalances(ctx.budget())[watchId] || 0;

        onDone?.(watched);
      };
      const toSel = searchableSel({
        label: "To",
        value: to,
        placeholder: "Search accounts...",
        options: [{ value: "", label: "Select account..." }, ...byActivity(budget, opts.pays ? budget.creditCards || [] : accounts).filter((a) => !a.archived && a.id !== fromId).map((a) => ({ value: a.id, label: a.name }))],
        onChange: (v) => { to = v; if (opts.pays) { setText(host.closest(".sheet").querySelector(".sheet-title"), `Pay ${nameOf(to) || "a card"}`); paintOwed(); } paintOver(); },
      });
      const dateEl = h("input", { class: "input", type: "date", value: date });
      dateEl.addEventListener("change", () => { date = dateEl.value; });
      const noteEl = textInput({ placeholder: "e.g. Emergency fund deposit", value: note });
      noteEl.addEventListener("input", () => { note = noteEl.value; });
      paintOver();
      paintOwed();
      append(host,
        opts.pays ? null : h("p", { class: "acc-transfer-lede", text: "Moves money between your checking, savings, or cash accounts. No effect on your budget." }),
        opts.pays ? searchableSel({
          label: "From",
          value: fromId,
          options: byActivity(budget, budget.accounts || []).filter((a) => !a.archived).map((a) => ({ value: a.id, label: a.name, note: fmt(accountBalances(budget)[a.id] || 0) })),
          noteOnTrigger: true,
          onChange: (v) => { fromId = v; fromBal = Math.max(0, accountBalances(budget)[v] || 0); paintOver(); },
        }) : field("From", h("div", { class: "acc-from" },
          h("span", { class: "acc-from-name", text: fromAcc?.name || "—" }),
          h("span", { class: "acc-from-bal", text: `Balance: ${fmt(fromBal)}` }),
        )),
        toSel,
        opts.pays ? owedEl : null,
        amountEl,
        over,
        field("Date", dateEl),
        field("Note (optional)", noteEl),
        btnRow({ label: "Cancel", kind: "ghost", onClick: () => sheet.close() }, saveBtn),
      );
    },
  });
}
