// Guide bank-file import.
import { h, toast } from "../ui.js";
import { openPicker } from "../ui/picker.js";
import { RTA, todayKey } from "../util.js";
import { directionColumn } from "../csv.js";
import { columnLabel, readBankFile } from "../csvtable.js";
import { sureOfDates } from "../ui/askdate.js";
import { friendlyDate } from "../friendly.js";
import { datesOf, mappingFor, mappingReady, repeatText, reviewRows, rowAmount, importRows } from "../views/transactions/import.js";
import { availableIn, catOptionsForAccount, withAvailable } from "../views/transactions/fields.js";
import { row, link, primary, say, sub } from "./parts.js";

const SIGNS = [{ value: "neg-expense", label: "Negative numbers" }, { value: "pos-expense", label: "Positive numbers" }];
const MODES = [{ value: "single", label: "One column" }, { value: "split", label: "Debit and credit" }];
const card = (tab, title, body, more) => ({ tab, title, tight: true, body: body.filter(Boolean), ...more });

function pickRow(ctx, d, label, key, options) {
  const now = options.find((o) => o.value === d[key]);
  return row(label, now?.label || "Choose", () => openPicker({ title: label, options, value: d[key] || "", noKeyboard: true, onPick: (v) => { if (v) { d[key] = v; ctx.render(); } } }));
}

export const CSV = {
  csvacct(ctx, s, p) {
    if (s.ro) return null;
    return card("Account", "Import into which account?", s.accounts.length
      ? s.accounts.map((a) => row(a.name, "", () => { p.d.accountId = a.id; ctx.guideTo({ id: "csvfile", d: p.d }); }))
      : [say("Add an account first.")]);
  },

  csvfile(ctx, s, p) {
    const { d } = p;
    const file = h("input", { class: "visually-hidden", type: "file", accept: ".csv,text/csv", tabindex: "-1", "aria-hidden": "true" });
    file.addEventListener("change", async () => {
      const f = file.files?.[0]; if (!f) return;
      const { rows, named } = readBankFile(await f.text());
      if (rows.length < 2) { toast("That file has no rows to import."); return; }
      Object.assign(d, { rows, named, headers: rows[0], fileName: f.name }, mappingFor(s.budget, d.accountId, rows), { parsed: null });
      ctx.guideTo({ id: "csvcols", d });
    });
    return card("File", "Choose the bank file", [
      say("A CSV file, usually under Statements or Download transactions on your bank's website."),
      file,
      primary("Choose a CSV file", () => file.click()),
      d.fileName ? row(d.fileName, `${d.rows.length - 1} rows`, () => ctx.guideTo({ id: "csvcols", d })) : null,
    ], { keep: true });
  },

  csvcols(ctx, s, p) {
    const { d } = p;
    const cols = d.headers.filter(Boolean).map((c) => ({ value: c, label: columnLabel(d.rows, c) }));
    const col = (label, key) => pickRow(ctx, d, label, key, cols);
    const words = directionColumn(d.rows, d.headers, d);
    return card("Columns", "Are these the right columns?", [
      d.mappingSource === "template" ? say("Filled in from last time for this account.") : d.named ? null : say("This file has no column names, so these are filled in by what's in each column."),
      col("Date", "dateCol"),
      col("Payee", "payeeCol"),
      pickRow(ctx, d, "Amounts are in", "amountMode", MODES),
      ...(d.amountMode === "split"
        ? [col("Debit (spending)", "debitCol"), col("Credit (income)", "creditCol")]
        : [col("Amount", "amountCol"), words ? say(`Money in or out is read from the ${columnLabel(d.rows, words)} column.`) : pickRow(ctx, d, "Spending shows as", "signConvention", SIGNS)]),
      primary("Next", () => {
        if (!mappingReady(d)) { toast("Choose every column first."); return; }
        d.parsed = reviewRows(s.budget, d);
        const bad = d.parsed.rejected;
        if (bad) toast(`${bad} row${bad === 1 ? " was" : "s were"} left out: the date or amount couldn't be read`);
        ctx.guideTo({ id: "csvcheck", d });
      }),
    ]);
  },

  csvcheck(ctx, s, p) {
    const { d } = p;
    if (!d.parsed) return null;
    const going = d.parsed.filter((t) => !t.skip).length;
    const dups = d.parsed.filter((t) => t.duplicate).length;
    const cats = catOptionsForAccount(s.budget, d.accountId, [{ value: RTA, label: "Ready to Assign (record as income)" }]);
    const catName = (id) => cats.find((c) => c.value === id)?.label || "No category";
    return card("Check", `${going} to import`, [
      say(`${dups ? `${dups === 1 ? "1 looks like one" : `${dups} look like ones`} you already have. ` : ""}Tap a row to change its category or skip it.`),
      ...d.parsed.map((t, i) => row(t.payee || "No payee", rowAmount(t), () => ctx.guideTo({ id: "csvrow", d, i }),
        `${friendlyDate(t.date)} · ${t.skip ? "Skipped" : catName(t.categoryId)}${repeatText(t) ? ` · ${repeatText(t)}` : ""}`)),
      going ? primary(`Import ${going}`, async () => {
        const st = { ...d, parsedTxs: d.parsed };
        if (!await sureOfDates(datesOf(st))) return;
        toast(importRows(ctx, ctx.budget(), st));
        ctx.guideStart();
      }) : null,
    ], { tight: false });
  },

  csvrow(ctx, s, p) {
    const t = p.d.parsed?.[p.i];
    if (!t) return null;
    const month = (t.date || todayKey()).slice(0, 7);
    const options = withAvailable(catOptionsForAccount(s.budget, p.d.accountId, [{ value: RTA, label: "Ready to Assign (record as income)" }]), availableIn(s.budget, month));
    const now = options.find((o) => o.value === t.categoryId);
    return card("Row", t.payee || "No payee", [
      sub(`${friendlyDate(t.date)} · ${rowAmount(t)}`),
      t.duplicate || t.maybe ? say(`${repeatText(t)}.${t.skip ? " It is skipped." : ""}`) : null,
      t.skip ? null : row("Category", now?.label || "None", () => openPicker({ title: "Category", options, value: t.categoryId || "", noKeyboard: true, onPick: (v) => { t.categoryId = v; ctx.render(); } })),
      primary("Done", () => ctx.guideBack()),
      link([t.skip ? "Import this row" : "Skip this row", () => { t.skip = !t.skip; ctx.render(); }]),
    ]);
  },
};
