// Transactions: the add/edit transaction sheet.
import { withUndo } from "../budget/move.js";
import { h, art, btn, openSheet, field, textInput, toast, confirmDialog, confirmModal, searchableSel, amountInput, append, clear, setText, isTouchUi } from "../../ui.js";
import { askLine } from "../asks.js";
import { txKey } from "../../asks.js";
import { fmt, todayKey, makePayFrom, RTA, toTitleCase, isIncomingTransfer, plain } from "../../util.js";
import { displayName, payeeSuggestedCategory, payeeUseCount } from "../../payees.js";
import { accountGone, addTransaction, deleteTransactions, isLocked, updateTransaction, replaceTransaction, confirmCategories, setTxCategory, unreconcileTransaction } from "../../mutate.js";
import { opApprove, opAddTx, opEditTx, opDeleteTx, opTransfer } from "../../op.js";
import { dragSplit, shareSplit } from "../../splitshare.js";
import { splitBar } from "./splitbar.js";
import { learnPlace, loadPlaces, nearbyPayee, savePlaces, whereAmI } from "../../places.js";
import { saveTx } from "./savetx.js";
import { deleteBlocked } from "./bulk.js";
import { mergeLink } from "./mergelink.js";
import { bufferControl } from "../bufferlarge.js";
import { historyButton } from "../txHistory.js";
import { orderCategoryOptions, seemsCardPayment } from "./catorder.js";
import { accountForPayee, accountSelectOptions, availableIn, catOptionsForAccount, defaultAccountId, formCanSave, hasUsableAccount, isPaymentCategory, missingText, openMissingSide, overpaidText, payeeNames, signToggle, splitCatOptions, transferSelectOptions, withAvailable } from "./fields.js";

export function openTx(ctx, existing, opts = {}) {
  const budget = ctx.budget();
  if (existing?.subtype === "starting_balance") {
    const sheet = openSheet({
      title: "🏦 Starting balance",
      body: (host) => {
        append(host,
          h("div", { class: "tx-lock-banner", text: "🔒 This is a Starting Balance transaction. It's permanently locked and cannot be edited or deleted." }),
          btn("Close", { kind: "ghost", onClick: () => sheet.close() }),
        );
      },
    });
    return;
  }
  const editing = !!(existing?.id && !existing.draft);
  const locked = editing && isLocked(budget, existing);
  const gone = editing && accountGone(budget, existing);
  // A new purchase leads with amount, payee and category; the rest waits under "More".
  const quick = !editing && !existing?.draft && !opts.approval;
  let more = false;
  let filled = "", shownCat = ""; // the category the payee filled in, and the one on screen
  let usualAccount = existing ? "" : defaultAccountId(budget), shownAccount = ""; // "" once one is picked by hand
  // A new purchase can start with a payee or category already chosen.
  const start = existing ? {} : { payee: opts.payee || "", amount: opts.amount, categoryId: opts.categoryId || (opts.payee ? payeeSuggestedCategory(budget, opts.payee) : "") };
  const form = {
    date: existing?.date || start.date || todayKey(),
    payee: existing ? displayName(budget, existing.originalPayee || existing.payee) : start.payee,
    note: existing?.note || start.note || "",
    amount: existing ? Math.abs(Number(existing.amount) || 0) : start.amount,
    // "+" means money in: refunds and income.
    isRefund: existing ? existing.type === "income" || (existing.type === "expense" && Number(existing.amount) < 0) : start.isRefund,
    accountId: existing?.accountId || (existing ? "" : accountForPayee(budget, start, start.payee, usualAccount)),
    categoryId: (() => {
      if (existing?.type === "income") return RTA;
      if (existing?.type === "payment") {
        if (existing.paymentFromAccountId) return makePayFrom(existing.paymentFromAccountId);
        if (existing.categoryId) return existing.categoryId;
      }
      return existing?.categoryId || start.categoryId || "";
    })(),
    transferAccountId: existing?.transferAccountId || "",
    isTransfer: !!existing?.transferAccountId || existing?.type === "transfer",
    incoming: isIncomingTransfer(budget, existing),
    splits: existing?.splits ? existing.splits.map((s) => ({ ...s, amount: Math.abs(s.amount) })) : null,
    type: existing?.type || "expense",
    categoryConfirmed: existing?.categoryConfirmed,
    preSplitCategoryId: "",
    preSplitAmount: 0,
  };
  const startCat = form.categoryId;
  // Only a new purchase typed on a phone asks where it is.
  const spot = quick && !existing && isTouchUi() ? whereAmI() : null;
  let nearby = "", late = false, keepSpot = false; // stored only when turned on
  const sheet = openSheet({
    title: existing?.draft ? "Enter the other side" : (editing ? "Edit Transaction" : "New Transaction"),
    closeLabel: "Discard",
    onClose: opts.onClose,
    body: (host) => {
      if (!editing && !existing?.draft && !hasUsableAccount(budget)) {
        append(host,
          h("p", { class: "tx-empty-acct", text: "Every transaction needs to be tied to an account or credit card, so the app can keep a running balance. Add one in Settings first." }),
          btn("Go to settings", { block: true, onClick: () => { sheet.close(); ctx.go("settings"); } }),
        );
        return;
      }

      const applyPayeeCategory = (name) => {
        const displayed = displayName(budget, name.trim());
        const autoCat = payeeSuggestedCategory(budget, displayed);
        // A fill goes with its name: typing on past a match takes it back.
        if (filled && form.categoryId === filled) form.categoryId = "";
        filled = "";
        if (quick && usualAccount && !form.splits && !form.isTransfer) form.accountId = accountForPayee(budget, form, name, usualAccount);
        if (!form.splits && !form.categoryId && autoCat) {
          form.categoryId = filled = autoCat;
          if (autoCat === RTA && !editing) form.isRefund = true;
          // Typing it yourself: a suggestion you can see when you save counts as confirmed.
          form.categoryConfirmed = !editing;
        }
      };

      const save = () => saveTx(ctx, { budget, existing, form, spot: keepSpot ? spot : null, onSaved: () => sheet.close() });

      const cancelSplit = () => {
        form.categoryId = form.preSplitCategoryId || (form.splits?.[0]?.categoryId || "");
        form.amount = form.preSplitAmount || form.amount || 0;
        form.splits = null;
        form.preSplitCategoryId = "";
        form.preSplitAmount = 0;
        paint();
      };

      const paintBalance = () => {
        const el = host.querySelector(".tx-split-bal");
        if (!el || !form.splits) return;
        const splitSum = form.splits.reduce((s, sp) => s + (Number(sp.amount) || 0), 0);
        const remaining = Math.round((Math.abs(form.amount) - splitSum) * 100) / 100;
        const balanced = Math.abs(remaining) < 0.005;
        el.classList.toggle("ok", balanced);
        setText(el.querySelector(".tx-split-remain"), balanced ? "✓ Balanced" : `${fmt(remaining)} remaining`);
        el.querySelector(".tx-split-total").textContent = `Total: ${form.isRefund ? "+" : "−"}${fmt(Math.abs(form.amount))}`;
      };

      const refreshActions = () => {
        const saveBtn = host.querySelector(".btn-row .btn.primary");
        if (saveBtn) saveBtn.disabled = !formCanSave(form, budget) || !!ctx.txReadOnly(existing);
        const miss = host.querySelector(".tx-missing");
        if (miss) miss.textContent = missingText(form, budget) || overpaidText(form, budget, existing);
        const splitBtn = host.querySelector(".tx-split-toggle");
        if (splitBtn) splitBtn.disabled = !form.amount;
        paintBalance();
      };

      const payeeField = () => {
        const wrap = h("div", { class: "tx-payee-wrap" });
        const input = textInput({ value: form.payee, placeholder: "Who was it?" });
        if (locked) input.disabled = true;
        input.setAttribute("autocapitalize", "words");
        input.setAttribute("autocorrect", "off");
        input.setAttribute("spellcheck", "false");
        const drop = h("div", { class: "tx-payee-drop" });
        const closeDrop = () => { drop.replaceChildren(); drop.classList.remove("open"); };
        const openDrop = () => {
          const q = plain(input.value.trim());
          drop.replaceChildren();
          if (!q) { drop.classList.remove("open"); return; }
          const matches = payeeNames(budget).filter((n) => plain(n).includes(q)).slice(0, 8);
          if (!matches.length) { drop.classList.remove("open"); return; }
          for (const name of matches) {
            drop.append(h("button", { type: "button", class: "tx-payee-opt", text: name, onmousedown: (e) => {
              e.preventDefault();
              input.value = name;
              form.payee = name;
              applyPayeeCategory(name);
              closeDrop();
              paint();
            }}));
          }
          drop.classList.add("open");
          fitDrop();
        };
        // Keep the whole list above the keyboard, so its last name can be scrolled into view.
        const fitDrop = () => {
          if (!drop.classList.contains("open")) return;
          const vv = window.visualViewport;
          const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
          const room = bottom - input.getBoundingClientRect().bottom - 10;
          drop.style.maxHeight = `${Math.max(96, Math.min(240, room))}px`;
        };

        input.addEventListener("input", () => {
          form.payee = input.value;
          applyPayeeCategory(input.value);
          openDrop();
          refreshActions();
        });
        input.addEventListener("focus", () => { window.visualViewport?.addEventListener("resize", fitDrop); openDrop(); });
        input.addEventListener("blur", () => setTimeout(() => {
          window.visualViewport?.removeEventListener("resize", fitDrop);
          closeDrop();
          applyPayeeCategory(form.payee || "");
          if (form.categoryId !== shownCat || form.accountId !== shownAccount) paint();
        }, 150));
        wrap.append(input, drop);
        if (nearby && form.payee === nearby) {
          wrap.append(h("p", { class: "tx-near" }, "Filled in because you're nearby. ",
            h("button", { type: "button", text: "Clear", onclick: () => { form.payee = nearby = ""; applyPayeeCategory(""); paint(); } })));
        }
        if (spot) {
          const sw = h("input", { type: "checkbox", class: "tx-xfer-input", checked: keepSpot });
          sw.addEventListener("change", () => { keepSpot = sw.checked; paint(); });
          wrap.append(h("label", { class: `tx-xfer tx-spot${keepSpot ? " on" : ""}` },
            h("span", { class: "tx-xfer-text", text: "Save this location" }),
            sw,
            h("span", { class: "tx-xfer-track", "aria-hidden": "true" }, h("span", { class: "tx-xfer-knob" })),
          ));
        }
        const ml = mergeLink(ctx, () => form.payee, () => { form.payee = displayName(ctx.budget(), String(form.payee || "").trim()); paint(); });
        if (ml && !ctx.readOnly()) wrap.append(ml);
        return field("Payee", wrap);
      };

      const splitEditor = () => {
        const box = h("div", { class: "tx-split-ed" });
        box.append(h("label", { class: "field-label", text: "Split categories" }));
        const painters = [];
        // In place: a repaint would take the field from under the keypad or the bar from under the finger.
        const sync = (typing) => { for (const p of painters) p(typing); refreshActions(); };
        const retotal = (v) => { form.amount = Math.abs(v); shareSplit(form.amount, form.splits); sync(); };
        box.append(field("Total transaction amount", h("div", { class: "tx-amt-row" },
          signToggle(form.isRefund, (refund) => { form.isRefund = refund; paint(); }),
          h("div", { class: "tx-amt-box" },
            amountInput({
              value: Math.abs(form.amount) || 0,
              placeholder: "0.00",
              onChange: retotal,
              onCommit: retotal,
            }),
          ),
        )));
        form.splits.forEach((sp, i) => {
          const typed = (v) => { sp.amount = Math.abs(v); sp.typed = true; shareSplit(form.amount, form.splits); sync(sp); };
          const field = amountInput({ value: sp.amount || 0, placeholder: "0.00", onChange: typed, onCommit: typed });
          const bar = splitBar({ total: Math.abs(form.amount), value: sp.amount || 0, label: (budget.categories || []).find((c) => c.id === sp.categoryId)?.name || `line ${i + 1}`,
            onDrag: (v) => { dragSplit(form.amount, form.splits, sp, v); sync(); } });
          painters.push((typing) => { if (typing !== sp) field.setAmount(sp.amount); bar.set(sp.amount, Math.abs(form.amount)); });
          const row = h("div", { class: "tx-split-ed-row" },
            h("div", { class: "tx-split-ed-cat" }, searchableSel({
              noKeyboard: true,
              value: sp.categoryId,
              placeholder: "Search...",
              options: () => ordered(splitCatOptions(budget)),
              onChange: (v) => { sp.categoryId = v; refreshActions(); },
            })),
            h("div", { class: "tx-split-ed-amt" }, field),
            h("button", {
              type: "button", class: "tx-split-x", text: "×", "aria-label": "Remove split",
              onclick: () => {
                if (form.splits.length <= 1) return;
                const next = form.splits.filter((_, j) => j !== i);
                if (next.length === 1) cancelSplit();
                else { form.splits = next; shareSplit(form.amount, next); paint(); }
              },
            }),
          );
          box.append(row, bar);
        });
        box.append(h("div", { class: "tx-split-ed-actions" },
          h("button", { type: "button", class: "tx-split-add", text: "+ Add category", onclick: () => { form.splits.push({ categoryId: "", amount: 0 }); paint(); } }),
          h("button", { type: "button", class: "tx-split-cancel", text: "✕ Cancel split", onclick: cancelSplit }),
        ));
        const splitSum = form.splits.reduce((s, sp) => s + (Number(sp.amount) || 0), 0);
        const remaining = Math.round((Math.abs(form.amount) - splitSum) * 100) / 100;
        const balanced = Math.abs(remaining) < 0.005;
        box.append(h("div", { class: `tx-split-bal${balanced ? " ok" : ""}` },
          h("span", { class: "tx-split-remain", text: balanced ? "✓ Balanced" : `${fmt(remaining)} remaining` }),
          h("span", { class: "tx-split-total", text: `Total: ${form.isRefund ? "+" : "−"}${fmt(Math.abs(form.amount))}` }),
        ));
        return box;
      };

      let focusCategory = !!(opts.approval && existing && existing.accountId && !existing.categoryId && !existing.splits);

      const approvalBox = () => {
        const suggested = existing?.categoryId && existing.categoryConfirmed === false && !existing.splits;
        const cat = (budget.categories || []).find((c) => c.id === existing?.categoryId);
        const box = h("div", { class: "tx-approval" });
        if (suggested) {
          box.append(h("div", { class: "tx-approval-title", text: `🤔 Suggested: ${cat?.name || "Category"}` }));
          box.append(h("div", { class: "tx-approval-actions" },
            btn("✓ Approve", { kind: "good", onClick: () => {
              ctx.updateBudget((b) => confirmCategories(b, [existing.id]), { op: opApprove(budget, existing) });
              sheet.close();
            } }),
            btn("Choose another", { kind: "ghost", onClick: () => { focusCategory = true; paint(); } }),
          ));
        } else {
          box.append(h("div", { class: "tx-approval-title", text: "❓ This transaction needs a category" }));
        }
        const ask = askLine(ctx, txKey(existing.id), { cls: "tx-approval-notnow", then: () => sheet.close() });
        if (ask) box.append(ask);
        box.append(h("button", { type: "button", class: "tx-approval-notnow", text: "Not now", onclick: () => sheet.close() }));
        return box;
      };

      const available = () => availableIn(budget, (form.date || todayKey()).slice(0, 7));
      const ordered = (options) => {
        const free = available();
        return orderCategoryOptions(budget, withAvailable(options, free), {
          payee: form.payee, available: free,
          cardPayment: seemsCardPayment({ type: form.type, categoryId: form.categoryId, payee: form.payee, bankName: existing?.bankName }),
        });
      };
      const paint = () => {
        const isPayment = isPaymentCategory(budget, form.categoryId);
        const isTransfer = !!form.isTransfer;
        const isSpecial = isPayment || isTransfer;
        shownCat = form.categoryId;
        shownAccount = form.accountId;
        const kids = [];
        const tuck = quick ? [] : kids;
        if (opts.approval) kids.push(approvalBox());
        if (locked) kids.push(h("div", { class: "tx-lock-banner", text: gone ? "🔒 This transaction's account was deleted. Category and note can still be edited." : "🔒 This transaction is locked (reconciled). Category and note can still be edited." }));
        if (existing?.draft) {
          kids.push(h("p", { class: "lede", text: "This is the missing side of a card payment. Check the account and category, then add it." }));
        }
        if (!form.splits) {
          if (isSpecial) {
            kids.push(h("div", { class: "tx-amt-big" }, amountInput({
              label: "Amount",
              value: form.amount,
              placeholder: "0.00",
              disabled: locked,
              onChange: (v) => { form.amount = Math.max(0, v); refreshActions(); },
              onCommit: (v) => { form.amount = Math.max(0, v); refreshActions(); },
            })));
          } else {
            kids.push(field("Amount", h("div", { class: "tx-amt-row tx-amt-big" },
              signToggle(form.isRefund, (refund) => { if (!locked) { form.isRefund = refund; paint(); } }, { disabled: locked }),
              h("div", { class: "tx-amt-box" },
                amountInput({
                  value: form.amount ? Math.abs(form.amount) : 0,
                  placeholder: "0.00",
                  disabled: locked,
                  onChange: (v) => { form.amount = Math.abs(v); refreshActions(); },
                  onCommit: (v) => { form.amount = Math.abs(v); if (late) { late = false; paint(); } else refreshActions(); },
                }),
              ),
            )));
          }
        }
        const date = h("input", { class: "input", type: "date", value: form.date, disabled: locked || null });
        date.addEventListener("change", () => { form.date = date.value; paint(); });
        tuck.push(field("Date", date));
        tuck.push(searchableSel({
          label: "Account",
          value: form.accountId,
          placeholder: "Search accounts...",
          disabled: locked,
          options: accountSelectOptions(budget, form.accountId),
          onChange: (v) => {
            form.accountId = v;
            usualAccount = "";
            if (!catOptionsForAccount(budget, v).some((o) => o.value === form.categoryId)) form.categoryId = "";
            if (form.transferAccountId === v) form.transferAccountId = "";
            paint();
          },
        }));
        if (!isPayment) {
          // Transfers have no payee or category: the toggle swaps those for the account the money went to.
          const sw = h("input", { type: "checkbox", class: "tx-xfer-input", checked: isTransfer, disabled: locked || null });
          sw.addEventListener("change", () => {
            form.isTransfer = sw.checked;
            if (form.isTransfer) {
              form.type = "transfer";
              form.categoryId = "";
              form.splits = null;
            } else {
              form.transferAccountId = "";
              if (form.type === "transfer") form.type = "expense";
            }
            paint();
          });
          tuck.push(h("label", { class: `tx-xfer${isTransfer ? " on" : ""}` },
            h("span", { class: "tx-xfer-text", text: "Transfer between accounts" }),
            sw,
            h("span", { class: "tx-xfer-track", "aria-hidden": "true" }, h("span", { class: "tx-xfer-knob" })),
          ));
        }
        if (isTransfer && !isPayment) {
          tuck.push(searchableSel({
            label: form.incoming ? "Transfer from" : "Transfer to",
            value: form.transferAccountId || "",
            placeholder: "Search accounts...",
            disabled: locked,
            options: transferSelectOptions(budget, form.accountId),
            onChange: (v) => { form.transferAccountId = v; paint(); },
          }));
        }
        if (!isPayment && !isTransfer) kids.push(payeeField());
        if (!form.splits && !isTransfer) {
          const openCat = focusCategory;
          focusCategory = false;
          kids.push(searchableSel({
            noKeyboard: true,
            label: "Category",
            value: form.categoryId,
            placeholder: "Search categories...",
            disabled: locked && isPayment,
            autoOpen: openCat,
            options: () => ordered(catOptionsForAccount(budget, form.accountId, [{ value: RTA, label: "Ready to Assign" }])),
            onChange: (v) => {
              // New money sent to Ready to Assign is usually income; the − button records money taken out.
              if (v === RTA && form.categoryId !== RTA && !editing) form.isRefund = true;
              form.categoryId = v; form.categoryConfirmed = true; filled = ""; focusCategory = false; paint();
            },
          }));
        }
        if (!form.splits && form.accountId && !isSpecial && !locked) {
          kids.push(h("button", {
            type: "button",
            class: "tx-split-toggle",
            disabled: !form.amount,
            text: "🔀 Split into multiple categories",
            onclick: () => {
              if (!form.amount) return;
              form.preSplitCategoryId = form.categoryId;
              form.preSplitAmount = form.amount;
              form.splits = [{ categoryId: form.categoryId || "", amount: Math.abs(form.amount) }, { categoryId: "", amount: 0 }];
              form.categoryId = "";
              paint();
            },
          }));
        }
        if (form.splits) kids.push(splitEditor());
        const buffer = editing && bufferControl(ctx, existing.id);
        if (buffer) kids.push(buffer);
        if (editing && existing.type === "payment" && existing.paymentLinkStatus && existing.paymentLinkStatus !== "linked" && !ctx.txReadOnly(existing)) {
          kids.push(h("button", { type: "button", class: "tx-split-toggle", text: "⛓️ Enter the other side of this payment", onclick: () => { sheet.close(); openMissingSide(ctx, existing); } }));
        }
        const note = h("input", { class: "input", type: "text", placeholder: "Add a note...", value: form.note || "" });
        note.addEventListener("input", () => { form.note = note.value; });
        tuck.push(field("Note (optional)", note));
        if (quick) {
          const open = more || !form.accountId || isTransfer;
          const acct = [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === form.accountId);
          const day = new Date(`${form.date || todayKey()}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
          kids.push(h("button", { type: "button", class: "tx-more", "aria-expanded": String(open), onclick: () => { more = !open; paint(); } },
            h("span", { text: `${acct?.name || "Pick an account"} · ${day}` }), h("span", { class: "tx-more-t" }, "More", art(open ? "chevU" : "chevD"))));
          if (open) kids.push(...tuck);
        }
        if (locked) {
          if (!ctx.txReadOnly(existing)) {
            const actions = [h("div", { class: "btn-row tx-edit-actions" }, btn("Save & close", { kind: "primary", onClick: () => {
              // Only what was changed here: saving the rest again took a Ready to Assign line's category away.
              const noted = form.note !== (existing.note || "");
              const moved = form.categoryId && form.categoryId !== startCat;
              if (noted || moved) ctx.updateBudget((b) => {
                const next = noted ? updateTransaction(b, existing.id, { note: form.note }) : b;
                return moved ? setTxCategory(next, existing.id, form.categoryId) : next;
              }, { op: opEditTx(existing) });
              sheet.close();
            } }))];
            if (!gone) actions.push(btn("Unreconcile", { kind: "ghost", block: true, onClick: () => {
              confirmDialog({
                title: "Unreconcile this transaction?",
                message: "It will no longer be treated as reconciled, and you can edit or delete it.",
                confirm: "Unreconcile",
                onConfirm: () => {
                  ctx.updateBudget((b) => {
                    const res = unreconcileTransaction(b, existing.id);
                    if (res.error) { toast(res.error); return b; }
                    sheet.close();

                    return res.budget;
                  });
                },
              });
            } }));
            kids.push(h("div", { class: "tx-form-actions" }, ...actions));
          }
        } else if (!ctx.txReadOnly(existing)) {
          const actions = [];
          if (editing) {
            actions.push(h("div", { class: "btn-row tx-edit-actions" },
              btn("Delete", { kind: "danger", onClick: () => {
                if (deleteBlocked(ctx, existing)) return;
                withUndo(ctx, "Deleted", () => ctx.updateBudget((b) => deleteTransactions(b, [existing.id]), { op: opDeleteTx(existing) }));
                sheet.close();
              } }),
              btn("Save & close", { kind: "primary", disabled: !formCanSave(form, budget), onClick: save }),
            ));
          } else {
            actions.push(h("div", { class: "btn-row tx-edit-actions" },
              btn("Save transaction", { kind: "primary", disabled: !formCanSave(form, budget), onClick: save }),
            ));
          }
          kids.push(h("p", { class: "tx-missing", "aria-live": "polite", text: missingText(form, budget) || overpaidText(form, budget, existing) }));
          kids.push(h("div", { class: "tx-form-actions" }, ...actions));
        }
        const hist = editing ? historyButton(ctx, existing, { block: true }) : null;
        if (hist) kids.push(h("div", { class: "tx-form-actions" }, hist));
        clear(host);
        append(host, ...kids);
      };
      paint();
      spot?.then((pos) => {
        if (!pos || !host.isConnected) return;
        // Never over something typed, or while someone is in the field.
        if (document.activeElement?.closest(".tx-payee-wrap")) return;
        const name = form.payee || form.isTransfer ? "" : nearbyPayee(budget, loadPlaces(ctx.budget()), pos);
        if (name) { form.payee = nearby = name; applyPayeeCategory(name); }
        // Repainting under the open keypad would leave it typing into a removed field.
        if (document.querySelector(".dock-pad")) late = true; else paint();
      });
    },
  });
  sheet.content.parentElement?.classList.add("tx-sheet");
  // On a phone, focusing the amount opens the keypad.
  if (!existing && isTouchUi()) setTimeout(() => sheet.content.querySelector("input.amount-input")?.focus(), 0);
}
