// Transactions: the filter panel and CSV import.
import { h, setText, btn, openSheet, field, toast, iconBtn, searchableSel, amountInput, btnRow, append, clear } from "../../ui.js";
import { fmt, toTitleCase, RTA } from "../../util.js";
import { displayName, payeeDefaultCategory, payeeSuggestedCategory } from "../../payees.js";
import { addTransaction } from "../../mutate.js";
import { parseCSV, guessColumnMapping, prepareImportRows } from "../../csv.js";
import { UNCONFIRMED_FILTER } from "./filters.js";
import { accountSelectOptions, catOptionsForAccount } from "./fields.js";

export function txFilterPanel(ctx, budget, f, clearAllFilters) {
  const setF = (patch) => { ctx.ui.txFilter = { ...ctx.ui.txFilter, ...patch }; ctx.render(); };
  const acct = h("select", { class: "input", onchange: (e) => setF({ accountId: e.target.value }) }, h("option", { value: "", text: "All accounts" }));
  const accts = (budget.accounts || []).filter((a) => !a.archived);
  const cards = (budget.creditCards || []).filter((a) => !a.archived);
  if (accts.length) {
    const og = h("optgroup", { label: "Accounts" });
    for (const a of accts) og.append(h("option", { value: a.id, text: a.name }));
    acct.append(og);
  }
  if (cards.length) {
    const og = h("optgroup", { label: "Credit cards" });
    for (const a of cards) og.append(h("option", { value: a.id, text: a.name }));
    acct.append(og);
  }
  acct.value = f.accountId || "";
  const cat = h("select", { class: "input", onchange: (e) => setF({ categoryId: e.target.value, categoryIds: null, categoryLabel: "" }) },
    h("option", { value: "", text: "All categories" }),
    h("option", { value: UNCONFIRMED_FILTER, text: "⚠️ Missing or unconfirmed" }),
  );
  for (const g of budget.categoryGroups || []) {
    const og = h("optgroup", { label: g.name });
    for (const c of (budget.categories || []).filter((c) => c.groupId === g.id)) og.append(h("option", { value: c.id, text: c.name }));
    cat.append(og);
  }
  cat.value = f.categoryId || "";
  const typ = h("select", { class: "input", onchange: (e) => setF({ type: e.target.value }) },
    h("option", { value: "", text: "All types" }),
    h("option", { value: "expense", text: "Expense" }),
    h("option", { value: "income", text: "Income" }),
    h("option", { value: "payment", text: "Payment" }),
    h("option", { value: "adjustment", text: "Adjustment" }),
  );
  typ.value = f.type || "";
  const clr = h("select", { class: "input", "aria-label": "Cleared", onchange: (e) => setF({ cleared: e.target.value }) },
    h("option", { value: "", text: "Cleared: all" }),
    h("option", { value: "cleared", text: "Cleared only" }),
    h("option", { value: "uncleared", text: "Uncleared only" }),
  );
  clr.value = f.cleared || "";
  // iPhone fills in a date as soon as its picker opens and fires change for every tap in it. Re-rendering then would
  // close the picker, so the value is kept quietly and the list updates once the picker is closed.
  const dateInput = (key) => {
    const el = h("input", { class: "input", type: "date", value: f[key] || "" });
    const keep = () => { ctx.ui.txFilter = { ...ctx.ui.txFilter, [key]: el.value }; };
    el.addEventListener("input", keep);
    el.addEventListener("change", () => { keep(); if (document.activeElement !== el) ctx.render(); });
    el.addEventListener("blur", () => { keep(); if ((f[key] || "") !== el.value) ctx.render(); });
    return el;
  };
  const from = dateInput("dateFrom");
  const to = dateInput("dateTo");
  const kids = [];
  if (f.payee) kids.push(h("div", { class: "tx-filter-tag" }, h("span", { text: "Payee:" }), h("span", { text: f.payee }), h("button", { type: "button", text: "×", onclick: () => setF({ payee: "" }) })));
  if (f.categoryIds) kids.push(h("div", { class: "tx-filter-tag" }, h("span", { text: "Group:" }), h("span", { text: f.categoryLabel || "Group" }), h("button", { type: "button", text: "×", onclick: () => setF({ categoryIds: null, categoryLabel: "" }) })));
  kids.push(acct, cat);
  kids.push(h("div", { class: "tx-filter-row cols" }, typ, clr));
  kids.push(h("div", { class: "tx-filter-row cols" },
    h("div", {}, h("label", { class: "hint", text: "From date" }), h("div", { class: "tx-date-wrap" }, from, f.dateFrom ? h("button", { type: "button", class: "tx-date-x", text: "×", onclick: () => setF({ dateFrom: "" }) }) : null)),
    h("div", {}, h("label", { class: "hint", text: "To date" }), h("div", { class: "tx-date-wrap" }, to, f.dateTo ? h("button", { type: "button", class: "tx-date-x", text: "×", onclick: () => setF({ dateTo: "" }) }) : null)),
  ));
  const setAmount = (n) => {
    const v = n ? String(Math.abs(n)) : "";
    const cur = ctx.ui.txFilter || f;
    if (v === (cur.amountVal || "")) return;
    const next = { amountVal: v };
    if (v && !cur.amountGT && !cur.amountEQ && !cur.amountLT) next.amountEQ = true;
    setF(next);
  };
  const amt = amountInput({ value: Number(f.amountVal) || 0, placeholder: "Amount", onCommit: setAmount });
  kids.push(h("div", { class: "tx-filter-row amt" },
    h("div", { class: "tx-amt-ops" },
      iconBtn({ text: ">", active: !!f.amountGT, label: "Greater than", onClick: () => setF({ amountGT: !f.amountGT, amountLT: f.amountGT ? f.amountLT : false }) }),
      iconBtn({ text: "=", active: !!f.amountEQ, label: "Equal to", onClick: () => setF({ amountEQ: !f.amountEQ }) }),
      iconBtn({ text: "<", active: !!f.amountLT, label: "Less than", onClick: () => setF({ amountLT: !f.amountLT, amountGT: f.amountLT ? f.amountGT : false }) }),
    ),
    amt,
    btn("Clear all filters", { kind: "ghost small", onClick: clearAllFilters }),
  ));
  return h("div", { class: "tx-filter-panel" }, ...kids);
}

export function openImport(ctx) {
  if (ctx.readOnly()) { toast("View only — importing is turned off"); return; }
  const budget = ctx.budget();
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

      const mappingNow = () => ({
        dateCol: st.dateCol, payeeCol: st.payeeCol, amountCol: st.amountCol,
        debitCol: st.debitCol, creditCol: st.creditCol,
        amountMode: st.amountMode, signConvention: st.signConvention,
      });

      const colSelect = (label, key) => {
        const sel = h("select", { class: "input" }, h("option", { value: "", text: "Select..." }));
        for (const hd of st.headers) sel.append(h("option", { value: hd, text: hd }));
        sel.value = st[key] || "";
        sel.addEventListener("change", () => { st[key] = sel.value; });
        return field(label, sel);
      };

      const goToMap = () => {
        if (st.rows.length < 2 || !st.accountId) return;
        const remembered = budget.csvMappings?.[st.accountId];
        const needed = remembered
          ? [remembered.dateCol, remembered.payeeCol, ...(remembered.amountMode === "split" ? [remembered.debitCol, remembered.creditCol] : [remembered.amountCol])]
          : [];
        const templateValid = remembered && needed.every((col) => col && st.headers.includes(col));
        const mapping = templateValid ? remembered : guessColumnMapping(st.headers);
        Object.assign(st, {
          dateCol: mapping.dateCol || "",
          payeeCol: mapping.payeeCol || "",
          amountMode: mapping.amountMode || "single",
          amountCol: mapping.amountCol || "",
          signConvention: mapping.signConvention || "neg-expense",
          debitCol: mapping.debitCol || "",
          creditCol: mapping.creditCol || "",
          mappingSource: templateValid ? "template" : ((mapping.dateCol || mapping.payeeCol) ? "guess" : "none"),
          step: "map",
        });
        paint();
      };

      const goToReview = () => {
        const map = mappingNow();
        const ready = st.dateCol && st.payeeCol && (st.amountMode === "single" ? st.amountCol : (st.debitCol && st.creditCol));
        if (!ready) return;
        const parsed = prepareImportRows(st.rows, st.headers, map, budget.transactions, st.accountId);
        for (const p of parsed) {
          if (p.skip || p.duplicate) continue;
          const named = toTitleCase(p.payee);
          const displayed = displayName(budget, named);
          const expense = p.amount > 0;
          p.categoryId = expense ? (payeeDefaultCategory(budget, displayed) || payeeSuggestedCategory(budget, displayed) || "") : RTA;
        }
        st.parsedTxs = parsed;
        if (parsed.rejected) toast(`${parsed.rejected} row${parsed.rejected === 1 ? " was" : "s were"} left out: the date or amount couldn't be read`);
        st.step = "review";
        paint();
      };

      const finishImport = () => {
        const map = mappingNow();
        let b = { ...budget, csvMappings: { ...(budget.csvMappings || {}), [st.accountId]: map } };
        let added = 0; let skipped = 0; let dup = 0;
        const seen = new Set((b.transactions || []).map((t) => `${t.accountId}|${t.date}|${Math.abs(t.amount)}|${(t.originalPayee || t.payee || "").toLowerCase()}`));
        for (const parsed of st.parsedTxs) {
          const named = toTitleCase((parsed.payee || "").trim());
          if (parsed.skip || !named) { skipped++; continue; }
          const key = `${st.accountId}|${parsed.date}|${Math.abs(parsed.amount)}|${named.toLowerCase()}`;
          if (parsed.duplicate || seen.has(key)) { skipped++; continue; }
          seen.add(key);
          const chosen = parsed.categoryId || "";
          const isRta = chosen === RTA;
          const expense = !isRta && parsed.amount > 0;
          const defCat = payeeDefaultCategory(b, named) || "";
          const sugCat = payeeSuggestedCategory(b, named) || "";
          const confirmed = !chosen || isRta || chosen === defCat || (chosen !== sugCat);
          const res = addTransaction(b, {
            date: parsed.date, payee: named, amount: Math.abs(parsed.amount),
            accountId: st.accountId,
            categoryId: isRta ? RTA : chosen,
            // A charge sent to Ready to Assign stays a charge (money out of Ready to Assign).
            type: isRta ? (parsed.amount > 0 ? "expense" : "income") : (expense ? "expense" : "income"),
            isRefund: !isRta && parsed.amount < 0,
            categoryConfirmed: !!confirmed,
            cleared: true,
          });
          if (res.error) continue;
          b = res.budget;
          added++;
          if ((b.pendingDuplicates || []).length > dup) dup = (b.pendingDuplicates || []).length;
        }
        const importOp = { action: "transaction-added", label: `Added ${added} transaction${added === 1 ? "" : "s"}` };
        ctx.updateBudget(() => b, { op: importOp });
        sheet.close();
        toast(`Imported ${added}${skipped ? `, skipped ${skipped}` : ""}${dup ? `, ${dup} possible duplicates` : ""}`);
      };

      const paintSelect = () => {
        setTitle("📥 Import Transactions");
        const file = h("input", { class: "input", type: "file", accept: ".csv,text/csv" });
        file.addEventListener("change", async () => {
          const f = file.files?.[0]; if (!f) return;
          const rows = parseCSV(await f.text());
          st.rows = rows;
          st.headers = rows[0] || [];
          st.fileName = f.name;
          paint();
        });
        const kids = [
          h("p", { class: "tx-import-lede", text: "Import a CSV export from your bank. You'll map the columns and review categories before anything is added." }),
          field("CSV file", file),
        ];
        if (st.fileName) kids.push(h("div", { class: "tx-import-fileok", text: `✓ ${st.fileName} — ${Math.max(0, st.rows.length - 1)} rows found` }));
        kids.push(searchableSel({
          label: "Import into",
          value: st.accountId,
          placeholder: "Select an account or card...",
          options: [{ value: "", label: "Select an account or card..." }, ...accountSelectOptions(budget).filter((o) => o.value)],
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
        if (st.mappingSource === "guess") kids.push(h("div", { class: "tx-import-info", text: "✓ Pre-filled based on your file's column names. Double-check these look right." }));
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
          const signs = h("div", { class: "tx-import-signs" });
          for (const [val, label] of [["neg-expense", "Negative numbers are expenses"], ["pos-expense", "Positive numbers are expenses"]]) {
            const input = h("input", { type: "radio", name: "signconv", checked: st.signConvention === val || null });
            input.addEventListener("change", () => { st.signConvention = val; paint(); });
            signs.append(h("label", { class: "tx-import-sign" }, input, h("span", { text: label })));
          }
          kids.push(field("Sign convention", signs));
        } else {
          kids.push(colSelect("Debit Column (expenses)", "debitCol"));
          kids.push(colSelect("Credit Column (income)", "creditCol"));
        }
        const ready = st.dateCol && st.payeeCol && (st.amountMode === "single" ? st.amountCol : (st.debitCol && st.creditCol));
        kids.push(h("div", { class: "tx-form-actions" }, btnRow(
          { label: "Back", kind: "ghost", onClick: () => { st.step = "select"; paint(); } },
          { label: "Next: review", kind: "primary", disabled: !ready, onClick: goToReview },
        )));
        append(host, ...kids);
      };

      const paintReview = () => {
        setTitle("Review Import");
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
          const catOpts = catOptionsForAccount(budget, st.accountId, [{ value: RTA, label: "→ Ready to Assign (record as income)" }]);
          st.parsedTxs.forEach((p, i) => {
            const named = displayName(budget, toTitleCase(p.payee || ""));
            const defCat = named ? payeeDefaultCategory(budget, named) : "";
            const sugCat = named ? payeeSuggestedCategory(budget, named) : "";
            const isRTA = p.categoryId === RTA;
            const isPositive = p.amount > 0;
            const amtClass = isRTA || !isPositive ? "in" : "out";
            const meta = [];
            try {
              meta.push(new Date(p.date + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }));
            } catch { meta.push(p.date); }
            if (isRTA) meta.push("· → Ready to Assign");
            else if (!isPositive) meta.push("· → Refund / Return");
            else meta.push("expense");
            if ((defCat || sugCat) && !isRTA && isPositive) meta.push(`${defCat ? "Default" : "Suggested"} pre-filled`);
            const skip = h("input", { type: "checkbox", checked: !!p.skip });
            skip.addEventListener("change", () => { p.skip = skip.checked; paint(); });
            const row = h("div", { class: `tx-import-row${p.duplicate ? " dup" : ""}${p.skip ? " skipped" : ""}` },
              h("div", { class: "tx-import-row-top" },
                h("span", { class: "tx-import-payee", text: p.payee || "No payee" }),
                h("span", { class: `tx-import-amt ${amtClass}`, text: fmt(p.amount) }),
              ),
              h("div", { class: "tx-import-meta", text: meta.join(" · ") }),
              p.duplicate ? h("div", { class: "tx-import-dup", text: "Possible duplicate of an existing transaction" }) : null,
              h("label", { class: "tx-import-skip" }, skip, h("span", { text: p.duplicate ? "Skip (duplicate)" : (p.payee ? "Skip this row" : "Skipped — no payee") })),
            );
            if (!p.skip) {
              row.append(searchableSel({
                value: p.categoryId || "",
                placeholder: "Search categories...",
                options: catOpts,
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
