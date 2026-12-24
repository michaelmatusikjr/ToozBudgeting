// Accounts: balance resolution, remainder, overdrawn and transfer sheets.
import { h, btn, openSheet, field, textInput, toast, moneyButton, amountInput, btnRow, searchableSel, append } from "../../ui.js";
import { fmt, todayKey, monthKey, monthLabel, round2 } from "../../util.js";
import { accountBalances, globalFree, spentByMonthCat } from "../../calc.js";
import { addTransaction, closeAccountBalance, finishAccountClose } from "../../mutate.js";
import { byActivity } from "../../accountorder.js";

export function accountSources(budget) {
  const today = monthKey();
  const spent = spentByMonthCat(budget);
  const sources = [];
  const free = globalFree(budget, today);
  if (free > 0.005) sources.push({ key: "rta", label: "Ready to Assign", month: null, max: free });
  const months = [...new Set([today, ...Object.keys(budget.monthlyBudgets || {}).filter((mk) => mk >= today)])].sort().reverse();
  for (const mk of months) {
    for (const cat of budget.categories || []) {
      if (cat.archived || cat.creditCardId) continue;
      const budgeted = Number((budget.monthlyBudgets?.[mk] || {})[cat.id] || 0);
      const activity = spent[mk]?.[cat.id] || 0;
      const unspent = budgeted - activity;
      if (unspent > 0.005) sources.push({ key: `${mk}:${cat.id}`, label: cat.name, month: mk, max: unspent });
    }
  }
  return sources;
}

export function openBalanceResolution(ctx, account, action, balance) {
  const absBalance = Math.abs(balance);
  const budget = ctx.budget();
  const sources = accountSources(budget);
  const picks = {};
  const others = (budget.accounts || []).filter((a) => a.id !== account.id && !a.archived);
  const verb = action === "delete" ? "Delete" : "Archive";
  const sheet = openSheet({
    title: `Free up funds to ${verb.toLowerCase()}`,
    body: (host) => {
      const paint = () => {
        const selected = Object.values(picks).reduce((s, n) => s + (Number(n) || 0), 0);
        const still = Math.max(0, absBalance - selected);
        const covered = still < 0.005;
        const pool = sources.reduce((s, src) => s + src.max, 0);
        const kids = [
          h("p", { class: "lede", text: `${account.name} · balance ${fmt(absBalance)}` }),
          h("p", { class: "hint", text: "Tap a source to move it back to Ready to Assign." }),
        ];
        if (pool + 0.005 < absBalance) kids.push(h("p", { class: "hint", text: "Insufficient funds — transfer the remainder." }));
        host.replaceChildren(...kids);
        if (sources.length) {
          host.append(btn("Auto-fill", { kind: "ghost", onClick: () => {
            let left = absBalance;
            for (const key of Object.keys(picks)) delete picks[key];
            if (sources.length) {
          host.append(h("div", { class: "line" }, h("span", { text: "Category / source" }), h("span", { text: "Move" })));
        }
        for (const src of sources) {
              if (left <= 0.005) break;
              const take = Math.min(src.max, left);
              picks[src.key] = round2(take);
              left = round2(left - take);
            }
            paint();
          }}));
        } else host.append(h("p", { class: "empty", text: "No unspent budgeted funds available." }));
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
            h("span", { class: "grow", text: src.label }),
            h("span", { class: "muted", text: `${src.month ? monthLabel(src.month) : "Current"} · ${fmt(src.max)} unspent` }),
          ));
          if (on) {
            host.append(moneyButton(picks[src.key] || 0, (n) => {
              picks[src.key] = round2(Math.min(Math.max(0, n), src.max));
              paint();
            }, { label: src.label }));
          }
        }
        host.append(h("div", { class: "line" },
          h("span", { text: "Still needed" }),
          h("strong", { class: covered ? "money pos" : "money neg", text: covered ? "Fully covered" : fmt(still) }),
        ));
        const row = h("div", { class: "row gap wrap" });
        if (others.length) row.append(btn("Transfer", { kind: "ghost", onClick: () => {
          sheet.close();
          openTransfer(ctx, account.id, (bal) => {
            if (Math.abs(bal) < 0.005) {
              ctx.updateBudget((b) => finishAccountClose(b, account.id, action, false));

            } else if (bal > 0.005) openBalanceResolution(ctx, account, action, bal);
            else openOverdrawn(ctx, account, action, bal);
          }, { amount: absBalance });
        }}));
        row.append(btn("Cancel", { kind: "quiet", onClick: () => sheet.close() }));
        row.append(btn(covered ? verb : "Commit", { disabled: selected < 0.005, onClick: () => {
          if (selected < 0.005) return;
          const list = Object.entries(picks).filter(([, n]) => n > 0.004).map(([key, amount]) => ({ key, amount }));
          const res = closeAccountBalance(ctx.budget(), { accountId: account.id, action, selections: list, absBalance });
          ctx.updateBudget(() => res.budget);
          sheet.close();
          if (res.covered) {

            return;
          }
          openRemainder(ctx, account, action, res.remaining);
        }}));
        host.append(row);
      };
      paint();
    },
  });
}

function openRemainder(ctx, account, action, remaining) {
  const verb = action === "delete" ? "delete" : "archive";
  const others = (ctx.budget().accounts || []).some((a) => a.id !== account.id && !a.archived);
  openSheet({
    title: "Balance not fully covered",
    body: (host) => {
      host.append(h("p", { class: "lede" },
        h("strong", { text: fmt(remaining) }),
        " still remains on ",
        h("strong", { text: account.name }),
        `. Transfer this balance to another account to proceed with ${verb}.`,
      ));
      host.append(h("p", { class: "hint", text: "What you already pulled has been moved. Cancel leaves the rest on the account." }));
      if (others) host.append(btn("Transfer the rest", { block: true, onClick: () => {
        host.closest(".scrim")?.querySelector(".icon-btn")?.click();
        openTransfer(ctx, account.id, (bal) => {
          if (Math.abs(bal) < 0.005) {
            ctx.updateBudget((b) => finishAccountClose(b, account.id, action, false));

          } else if (bal > 0.005) openBalanceResolution(ctx, account, action, bal);
          else toast(`${account.name} is still overdrawn by ${fmt(Math.abs(bal))}.`);
        }, { amount: remaining });
      }}));
      host.append(btn(`Cancel ${verb}`, { kind: "quiet", block: true, onClick: () => host.closest(".scrim")?.querySelector(".icon-btn")?.click() }));
    },
  });
}

export function openOverdrawn(ctx, account, action, balance) {
  const verb = action === "delete" ? "delete" : "archive";
  const need = Math.abs(balance);
  const others = (ctx.budget().accounts || []).filter((a) => a.id !== account.id && !a.archived);
  openSheet({
    title: `${account.name} is overdrawn`,
    body: (host) => {
      host.append(h("p", { class: "lede", text: `${account.name} is overdrawn by ${fmt(need)}. Add money until the balance is zero, then ${verb} it.` }));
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
              ctx.updateBudget((b) => finishAccountClose(b, account.id, action, false));

            } else if (bal > 0.005) openBalanceResolution(ctx, account, action, bal);
            else openOverdrawn(ctx, account, action, bal);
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
  const fromBal = Math.max(0, accountBalances(budget)[fromId] || 0);
  let to = opts.toId || (accounts.find((a) => !a.archived && a.id !== fromId)?.id || "");
  let amount = opts.amount != null ? round2(Math.abs(opts.amount)) : fromBal;
  let date = todayKey();
  let note = "";
  const sheet = openSheet({
    title: "💸 Transfer money",
    closeLabel: "Discard",
    body: (host) => {
      const over = h("div", { class: "acc-form-err" });
      const saveBtn = btn("Transfer", { kind: "purple", onClick: () => submit() });
      const paintOver = () => {
        const overBalance = amount > fromBal + 0.005;
        over.textContent = overBalance ? `Amount exceeds the available balance of ${fmt(fromBal)}.` : "";
        saveBtn.disabled = !to || !amount || to === fromId || overBalance;
      };
      const submit = () => {
        const cap = Math.max(0, accountBalances(ctx.budget())[fromId] || 0);
        if (!to || to === fromId) { toast("Pick a different account"); return; }
        if (!(amount > 0)) { toast("Enter an amount"); return; }
        if (amount > cap + 0.005) { toast(`Amount exceeds the available balance of ${fmt(cap)}.`); return; }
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
        options: [{ value: "", label: "Select account..." }, ...byActivity(budget, accounts).filter((a) => !a.archived && a.id !== fromId).map((a) => ({ value: a.id, label: a.name }))],
        onChange: (v) => { to = v; paintOver(); },
      });
      const dateEl = h("input", { class: "input", type: "date", value: date });
      dateEl.addEventListener("change", () => { date = dateEl.value; });
      const noteEl = textInput({ placeholder: "e.g. Emergency fund deposit", value: note });
      noteEl.addEventListener("input", () => { note = noteEl.value; });
      paintOver();
      append(host,
        h("p", { class: "acc-transfer-lede", text: "Moves money between your checking, savings, or cash accounts. No effect on your budget." }),
        field("From", h("div", { class: "acc-from" },
          h("span", { class: "acc-from-name", text: fromAcc?.name || "—" }),
          h("span", { class: "acc-from-bal", text: `Balance: ${fmt(fromBal)}` }),
        )),
        toSel,
        amountInput({ label: "Amount", value: amount, placeholder: "0.00", onChange: (v) => { amount = Math.abs(v); paintOver(); }, onCommit: (v) => { amount = Math.abs(v); paintOver(); } }),
        over,
        field("Date", dateEl),
        field("Note (optional)", noteEl),
        btnRow({ label: "Cancel", kind: "ghost", onClick: () => sheet.close() }, saveBtn),
      );
    },
  });
}
