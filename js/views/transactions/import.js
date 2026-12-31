// Transactions: CSV import.
import { h, setText, btn, openSheet, field, toast, searchableSel, btnRow, append, clear } from "../../ui.js";
import { ccPayCat, dateDiffDays, fmt, fmtSigned, isCard, isIncomingTransfer, isPayFrom, makePayFrom, signedValue, toTitleCase, RTA, todayKey } from "../../util.js";
import { friendlyDate } from "../../friendly.js";
import { byActivity } from "../../accountorder.js";
import { looksLikeCardPayment } from "../../bankmap.js";
import { displayName, payeeSuggestedCategory } from "../../payees.js";
import { addTransaction } from "../../mutate.js";
import { guessColumnMapping, prepareImportRows, directionColumn } from "../../csv.js";
import { columnLabel, guessByContent, readBankFile } from "../../csvtable.js";
import { sureOfDates } from "../../ui/askdate.js";
import { accountSelectOptions, availableIn, catOptionsForAccount, withAvailable } from "./fields.js";

// ---------- shared with the Guide's import cards ----------
/** The columns to use: the account's remembered ones if the file still has them, else a guess by their names, then by what is in them. */
export function mappingFor(budget, accountId, rows) {
  const headers = rows[0];
  const remembered = budget.csvMappings?.[accountId];
  const needed = remembered
    ? [remembered.dateCol, remembered.payeeCol, ...(remembered.amountMode === "split" ? [remembered.debitCol, remembered.creditCol] : [remembered.amountCol])]
    : [];
  const templateValid = remembered && needed.every((col) => col && headers.includes(col));
  let mapping = templateValid ? remembered : guessColumnMapping(headers);
  if (!mappingReady(mapping)) {
    const seen = guessByContent(rows);
    const byName = mapping.amountMode === "split" ? mapping.debitCol && mapping.creditCol : mapping.amountCol;
    mapping = { ...seen, ...(byName ? mapping : {}), dateCol: mapping.dateCol || seen.dateCol, payeeCol: mapping.payeeCol || seen.payeeCol };
  }
  return {
    dateCol: mapping.dateCol || "",
    payeeCol: mapping.payeeCol || "",
    amountMode: mapping.amountMode || "single",
    amountCol: mapping.amountCol || "",
    signConvention: mapping.signConvention || "neg-expense",
    debitCol: mapping.debitCol || "",
    creditCol: mapping.creditCol || "",
    mappingSource: templateValid ? "template" : ((mapping.dateCol || mapping.payeeCol) ? "guess" : "none"),
  };
}
export const mappingReady = (m) => !!(m.dateCol && m.payeeCol && (m.amountMode === "single" ? m.amountCol : (m.debitCol && m.creditCol)));
const columnsOf = (st) => ({
  dateCol: st.dateCol, payeeCol: st.payeeCol, amountCol: st.amountCol,
  debitCol: st.debitCol, creditCol: st.creditCol,
  amountMode: st.amountMode, signConvention: st.signConvention,
});

/** The bank account that pays this card: for a payment on its file (`p`) one already waiting there, else the last one that paid it, or the busiest. */
export function payingAccount(budget, cardId, p) {
  const open = (budget.accounts || []).filter((a) => !a.archived);
  const pay = ccPayCat(budget, cardId)?.id;
  const waiting = p && (budget.transactions || []).find((t) => t.type === "payment" && t.categoryId && t.categoryId === pay && t.paymentLinkStatus !== "linked"
    && Math.abs(t.amount + p.amount) < 0.005 && dateDiffDays(t.date, p.date) <= 5);
  const source = (t) => (t.accountId !== cardId ? "" : t.type === "payment" ? t.paymentFromAccountId : isIncomingTransfer(budget, t) ? t.transferAccountId : "");
  const last = (budget.transactions || []).filter((t) => open.some((a) => a.id === source(t))).sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  return waiting?.accountId || (last && source(last)) || byActivity(budget, open)[0]?.id || "";
}

const TRANSFER_WORDS = /\b(transfer|trnsfr|xfer|tfr|trf|wire|zelle)\b/i;
/** A file's words for money between the person's own accounts: a payment, a transfer, or another account's name. */
function movesMoney(budget, accountId, payee) {
  if (looksLikeCardPayment({ name: payee }) || TRANSFER_WORDS.test(payee)) return true;
  const said = ` ${payee.toLowerCase()} `;
  return [...(budget.accounts || []), ...(budget.creditCards || [])].some((a) => a.id !== accountId && a.name.length > 3 && said.includes(` ${a.name.toLowerCase()} `));
}

/** "Payment to Visa": a saved half named by its other account. */
function otherSide(budget, t) {
  const from = t.type === "payment" ? t.paymentFromAccountId : isIncomingTransfer(budget, t) && t.transferAccountId;
  const other = from || t.transferAccountId || budget.categories?.find((c) => c.id === t.categoryId)?.creditCardId;
  const name = [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === other)?.name;
  return name && `${t.type === "payment" || isCard(budget, other) || isCard(budget, t.accountId) ? "Payment" : "Transfer"} ${from ? "from" : "to"} ${name}`;
}

/**
 * The rows to review, each with a suggested category. `rejected` counts unreadable ones.
 * On a card, money in is a payment or a return, never income. `maybe` is a saved entry the row might repeat;
 * a payment or transfer that matches one already here starts skipped, a purchase that only looks alike doesn't.
 */
export function reviewRows(budget, st) {
  const card = isCard(budget, st.accountId);
  const parsed = prepareImportRows(st.rows, st.headers, columnsOf(st), budget.transactions, st.accountId, budget.creditCards);
  const used = new Set(parsed.map((p) => p.match).filter(Boolean));
  const mine = (budget.transactions || []).filter((t) => t.accountId === st.accountId && t.subtype !== "starting_balance");
  const near = (p, days, ok) => mine.find((t) => !used.has(t.id) && signedValue(budget, t) < 0 === p.amount > 0
    && Math.abs(Math.abs(t.amount) - Math.abs(p.amount)) < 0.005 && dateDiffDays(t.date, p.date) <= days && ok(t));
  for (const p of parsed) {
    if (!p.payee) continue;
    const usual = payeeSuggestedCategory(budget, displayName(budget, toTitleCase(p.payee)));
    const paid = card && p.amount < 0 && looksLikeCardPayment({ name: p.payee });
    const from = paid && payingAccount(budget, st.accountId, p);
    p.categoryId = from ? makePayFrom(from) : card || p.amount > 0 ? usual : RTA;
    if (card && p.amount < 0 && p.categoryId === RTA) p.categoryId = "";
    if (p.duplicate) continue;
    // One this account's own file or bank has already confirmed is a different payment unless the days nearly agree.
    const moved = (t) => (t.type === "payment" || t.type === "transfer") && (dateDiffDays(t.date, p.date) <= 2 || !(t.bankId || t.fromFile) || !t.cleared);
    const entered = (paid || movesMoney(budget, st.accountId, p.payee)) && near(p, 5, moved);
    if (entered) p.duplicate = p.skip = true;
    const like = entered || near(p, 2, () => true);
    if (!like) continue;
    used.add(like.id);
    p.maybe = `${entered && otherSide(budget, like) || displayName(budget, like.originalPayee || like.payee) || "No payee"}, ${friendlyDate(like.date)}`;
  }
  return parsed;
}

/** The dates about to be imported, for the "Is 2006 right?" question. */
export const datesOf = (st) => st.parsedTxs.filter((p) => !p.skip).map((p) => p.date);

/** What the check screen says about a row that may already be here. */
export const repeatText = (p) => (p.duplicate ? `Already here${p.maybe ? `: ${p.maybe}` : ""}` : p.maybe ? `Might repeat ${p.maybe}` : "");
/** Money in with a plus, spending with a minus. */
export const rowAmount = (p) => fmtSigned(-p.amount);

/** Adds the reviewed rows and remembers the columns for this account. Returns what happened. */
export function importRows(ctx, budget, st) {
  const map = columnsOf(st);
  let b = { ...budget, csvMappings: { ...(budget.csvMappings || {}), [st.accountId]: map } };
  let added = 0; let skipped = 0;
  const had = new Set((b.transactions || []).map((t) => t.id));
  for (const parsed of st.parsedTxs) {
    const named = toTitleCase((parsed.payee || "").trim());
    if (parsed.skip || !named) { skipped++; continue; }
    const here = !parsed.categoryId || parsed.categoryId === RTA || isPayFrom(parsed.categoryId) || b.categories.some((c) => c.id === parsed.categoryId);
    const chosen = here ? parsed.categoryId || "" : ""; // deleted on another phone since
    const isRta = chosen === RTA;
    const sugCat = payeeSuggestedCategory(b, named) || "";
    const confirmed = !chosen || isRta || chosen !== sugCat;
    const res = addTransaction(b, {
      date: parsed.date, payee: named, amount: Math.abs(parsed.amount),
      accountId: st.accountId,
      categoryId: isRta ? RTA : chosen,
      // A charge sent to Ready to Assign stays a charge (money out of Ready to Assign).
      type: isRta && parsed.amount < 0 ? "income" : "expense",
      isRefund: !isRta && parsed.amount < 0,
      categoryConfirmed: !!confirmed,
      cleared: true,
      fromFile: true,
    });
    if (res.error) continue;
    b = res.budget;
    added++;
  }
  // The file says nothing about the account a card payment came from, so that half still has to clear there.
  const fresh = (t) => !had.has(t.id);
  b = { ...b, transactions: b.transactions.map((t) => (fresh(t) && t.accountId !== st.accountId ? { ...t, cleared: false } : t)) };
  // The file's own rows are never repeats of each other.
  const isNew = new Set(b.transactions.filter(fresh).map((t) => t.id));
  b.pendingDuplicates = (b.pendingDuplicates || []).filter((p) => !(isNew.has(p.newTxId) && isNew.has(p.existingTxId)));
  const dup = b.pendingDuplicates.filter((p) => isNew.has(p.newTxId)).length;
  const importOp = { action: "transaction-added", label: `Added ${added} transaction${added === 1 ? "" : "s"}` };
  ctx.updateBudget(() => b, { op: importOp });
  return `Imported ${added}${skipped ? `, skipped ${skipped}` : ""}${dup ? `, ${dup} possible duplicate${dup === 1 ? "" : "s"}` : ""}`;
}

// ---------- the sheet ----------
export function openImport(ctx) {
  if (ctx.readOnly()) { toast("View only — importing is turned off"); return; }
  // Read at each step: the bank or another phone can change the budget while this sheet is open.
  const live = () => ctx.budget();
  const st = {
    step: "select",
    rows: [],
    headers: [],
    fileName: "",
    accountId: "",
    dateCol: "",
    payeeCol: "",
    amountMode: "single",
    amountCol: "",
    signConvention: "neg-expense",
    debitCol: "",
    creditCol: "",
    mappingSource: "none",
    parsedTxs: [],
  };

  let sheet;
  sheet = openSheet({
    title: "📥 Import transactions",
    closeLabel: "Discard",
    body: (host) => {
      const setTitle = (t) => {
        const el = host.closest(".sheet")?.querySelector(".sheet-title");
        if (el) setText(el, t);
      };

      const colSelect = (label, key) => {
        const sel = h("select", { class: "input" }, h("option", { value: "", text: "Select..." }));
        for (const hd of st.headers) if (hd) sel.append(h("option", { value: hd, plain: columnLabel(st.rows, hd) }));
        sel.value = st[key] || "";
        sel.addEventListener("change", () => { st[key] = sel.value; });
        return field(label, sel);
      };

      const goToMap = () => {
        if (st.rows.length < 2 || !st.accountId) return;
        Object.assign(st, mappingFor(live(), st.accountId, st.rows), { step: "map" });
        paint();
      };

      const goToReview = () => {
        if (!mappingReady(st)) return;
        const parsed = reviewRows(live(), st);
        st.parsedTxs = parsed;
        if (parsed.rejected) toast(`${parsed.rejected} row${parsed.rejected === 1 ? " was" : "s were"} left out: the date or amount couldn't be read`);
        st.step = "review";
        paint();
      };

      const finishImport = async () => {
        if (!await sureOfDates(datesOf(st))) return;
        const done = importRows(ctx, live(), st);
        sheet.close();
        toast(done);
      };

      const paintSelect = () => {
        setTitle("📥 Import transactions");
        const file = h("input", { class: "visually-hidden", type: "file", accept: ".csv,text/csv", tabindex: "-1", "aria-hidden": "true" });
        file.addEventListener("change", async () => {
          const f = file.files?.[0]; if (!f) return;
          const { rows, named } = readBankFile(await f.text());
          Object.assign(st, { rows, named, headers: rows[0] || [] });
          st.fileName = f.name;
          paint();
        });
        const kids = [
          h("p", { class: "tx-import-lede", text: "Import a CSV file from your bank. You'll match the columns and check categories before anything is added." }),
          h("p", { class: "hint tx-import-banks", text: "Most banks and card companies offer one on their website, often under Statements or Download transactions. Any file with a date, a description and an amount (or separate debit and credit columns) works." }),
          file,
          btn(st.fileName ? "Choose a different file" : "Choose a CSV file", { kind: st.fileName ? "ghost" : "primary", block: true, onClick: () => file.click() }),
        ];
        if (st.fileName) kids.push(h("div", { class: "tx-import-fileok", text: `✓ ${st.fileName} — ${Math.max(0, st.rows.length - 1)} rows found` }));
        kids.push(searchableSel({
          label: "Import into",
          value: st.accountId,
          placeholder: "Select an account or card...",
          options: [{ value: "", label: "Select an account or card..." }, ...accountSelectOptions(live()).filter((o) => o.value)],
          onChange: (v) => { st.accountId = v; paint(); },
        }));
        kids.push(btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Next: map columns", kind: "primary", disabled: st.rows.length < 2 || !st.accountId, onClick: goToMap },
        ));
        append(host, ...kids);
      };

      const paintMap = () => {
        setTitle("Map Columns");
        const kids = [];
        if (st.mappingSource === "template") kids.push(h("div", { class: "tx-import-info", text: "✓ Pre-filled using the mapping you used last time for this account. Adjust if needed." }));
        if (st.mappingSource === "guess") kids.push(h("div", { class: "tx-import-info", text: st.named ? "✓ Pre-filled based on your file's column names. Double-check these look right." : "✓ This file has no column names, so these are filled in by what's in each column. Double-check these look right." }));
        if (st.rows[1]) {
          const preview = st.rows[1].slice(0, 4).join(" · ") + (st.rows[1].length > 4 ? "…" : "");
          kids.push(h("p", { class: "tx-import-preview", text: `Preview of row 1: ${preview}` }));
        }
        kids.push(colSelect("Date Column", "dateCol"));
        kids.push(colSelect("Payee / Description Column", "payeeCol"));
        const modeBox = h("div", { class: "tx-import-modes" },
          btn("One amount column", { kind: st.amountMode === "single" ? "primary small" : "ghost small", onClick: () => { st.amountMode = "single"; paint(); } }),
          btn("Separate debit/credit", { kind: st.amountMode === "split" ? "primary small" : "ghost small", onClick: () => { st.amountMode = "split"; paint(); } }),
        );
        kids.push(field("Amount format", modeBox));
        if (st.amountMode === "single") {
          kids.push(colSelect("Amount Column", "amountCol"));
          const words = directionColumn(st.rows, st.headers, st);
          const signs = h("div", { class: "tx-import-signs" });
          for (const [val, label] of [["neg-expense", "Negative numbers are expenses"], ["pos-expense", "Positive numbers are expenses"]]) {
            const input = h("input", { type: "radio", name: "signconv", checked: st.signConvention === val || null });
            input.addEventListener("change", () => { st.signConvention = val; paint(); });
            signs.append(h("label", { class: "tx-import-sign" }, input, h("span", { text: label })));
          }
          kids.push(words ? h("div", { class: "tx-import-info", text: `Money in or out is read from the ${columnLabel(st.rows, words)} column.` }) : field("Sign convention", signs));
        } else {
          kids.push(colSelect("Debit Column (expenses)", "debitCol"));
          kids.push(colSelect("Credit Column (income)", "creditCol"));
        }
        const ready = mappingReady(st);
        kids.push(h("div", { class: "tx-form-actions" }, btnRow(
          { label: "Back", kind: "ghost", onClick: () => { st.step = "select"; paint(); } },
          { label: "Next: review", kind: "primary", disabled: !ready, onClick: goToReview },
        )));
        append(host, ...kids);
      };

      const paintReview = () => {
        setTitle("Review Import");
        const budget = live();
        const toImport = st.parsedTxs.filter((p) => !p.skip);
        const dupCount = st.parsedTxs.filter((p) => p.duplicate).length;
        const kids = [];
        kids.push(h("p", { class: "tx-import-summary" },
          h("strong", { text: String(toImport.length) }),
          h("span", { text: ` transaction${toImport.length !== 1 ? "s" : ""} ready to import` }),
          dupCount ? h("span", {}, h("span", { text: ", " }), h("strong", { text: String(dupCount) }), h("span", { text: ` flagged as duplicate${dupCount !== 1 ? "s" : ""}` })) : null,
          h("span", { text: "." }),
        ));
        const list = h("div", { class: "tx-import-list" });
        if (!st.parsedTxs.length) {
          list.append(h("div", { class: "tx-import-empty", text: "Nothing to import." }));
        } else {
          const catBase = catOptionsForAccount(budget, st.accountId, [{ value: RTA, label: "Ready to Assign (record as income)" }]);
          const byMonth = {};
          const catOptsFor = (date) => {
            const m = (date || todayKey()).slice(0, 7);
            return (byMonth[m] ||= withAvailable(catBase, availableIn(budget, m)));
          };
          st.parsedTxs.forEach((p, i) => {
            const named = displayName(budget, toTitleCase(p.payee || ""));
            const sugCat = named ? payeeSuggestedCategory(budget, named) : "";
            const isRTA = p.categoryId === RTA;
            const isPositive = p.amount > 0;
            const amtClass = isRTA || !isPositive ? "in" : "out";
            const meta = [];
            try {
              meta.push(new Date(p.date + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }));
            } catch { meta.push(p.date); }
            if (isRTA) meta.push("to Ready to Assign");
            else if (isPayFrom(p.categoryId)) meta.push("card payment");
            else if (!isPositive) meta.push("refund or return");
            else meta.push("expense");
            if (sugCat && !isRTA && isPositive) meta.push("Suggested pre-filled");
            const skip = h("input", { type: "checkbox", checked: !!p.skip });
            skip.addEventListener("change", () => { p.skip = skip.checked; paint(); });
            const row = h("div", { class: `tx-import-row${p.duplicate ? " dup" : ""}${p.skip ? " skipped" : ""}` },
              h("div", { class: "tx-import-row-top" },
                h("span", { class: "tx-import-payee", text: p.payee || "No payee" }),
                h("span", { class: `tx-import-amt ${amtClass}`, text: rowAmount(p) }),
              ),
              h("div", { class: "tx-import-meta", text: meta.join(" · ") }),
              repeatText(p) ? h("div", { class: "tx-import-dup", text: repeatText(p) }) : null,
              h("label", { class: "tx-import-skip" }, skip, h("span", { text: p.duplicate ? "Skip (duplicate)" : (p.payee ? "Skip this row" : "Skipped — no payee") })),
            );
            if (!p.skip) {
              row.append(searchableSel({
                noKeyboard: true,
                value: p.categoryId || "",
                placeholder: "Search categories...",
                options: catOptsFor(p.date),
                onChange: (v) => { p.categoryId = v; paint(); },
              }));
            }
            list.append(row);
          });
        }
        kids.push(list);
        const actions = h("div", { class: "tx-form-actions" });
        if (toImport.length === 0) {
          actions.append(btn(st.parsedTxs.some((p) => p.duplicate) && !st.parsedTxs.some((p) => !p.duplicate && !p.skip) ? "Dismiss" : "Dismiss", { kind: "primary", onClick: () => sheet.close() }));
          if (st.parsedTxs.length) actions.prepend(btn("Back", { kind: "ghost", onClick: () => { st.step = "map"; paint(); } }));
        } else {
          actions.append(btnRow(
            { label: "Back", kind: "ghost", onClick: () => { st.step = "map"; paint(); } },
            { label: `Import ${toImport.length} Transaction${toImport.length !== 1 ? "s" : ""}`, kind: "primary", onClick: finishImport },
          ));
        }
        kids.push(actions);
        append(host, ...kids);
      };

      const paint = () => {
        clear(host);
        if (st.step === "select") paintSelect();
        else if (st.step === "map") paintMap();
        else paintReview();
      };
      paint();
    },
  });
}
