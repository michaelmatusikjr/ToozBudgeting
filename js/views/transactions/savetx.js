// Saves a transaction, for the sheet and the Guide.
import { withUndo } from "../budget/move.js";
import { toast, confirmModal } from "../../ui.js";
import { sureOfDates } from "../../ui/askdate.js";
import { todayKey, RTA, toTitleCase } from "../../util.js";
import { displayName, payeeUseCount } from "../../payees.js";
import { addTransaction, replaceTransaction, renamePayee, renameBankPayee } from "../../mutate.js";
import { opAddTx, opEditTx, opTransfer } from "../../op.js";
import { askSpotName } from "../../spots.js";
import { learnPlace, loadPlaces, newSpot, savePlaces } from "../../places.js";
import { formCanSave } from "./fields.js";

export async function saveTx(ctx, { budget, existing, form, spot, onSaved }) {
  const editing = !!(existing?.id && !existing.draft);
  if (!formCanSave(form, budget)) return;
  if (form.splits?.length) {
    const sum = form.splits.reduce((s, sp) => s + Math.abs(Number(sp.amount) || 0), 0);
    if (Math.abs(sum - Math.abs(form.amount)) > 0.02) { toast("Splits have to add up to the amount"); return; }
    if (form.splits.some((sp) => !sp.categoryId)) { toast("Each split needs a category"); return; }
  }
  if (form.date && !(editing && form.date === existing.date) && !await sureOfDates([form.date])) return;
  const rtaType = form.isRefund ? "income" : "expense";
  if (!form.isTransfer) form.transferAccountId = "";
  const payload = { ...form, payee: form.payee, type: form.transferAccountId ? "transfer" : (form.categoryId === RTA ? rtaType : (form.type === "income" ? "expense" : form.type)) };
  const cur = ctx.budget();
  const oldPayee = editing ? displayName(cur, existing.originalPayee || existing.payee) : "";
  const newPayee = toTitleCase(String(form.payee || "").trim());
  const others = editing && !payload.transferAccountId && newPayee && oldPayee && newPayee !== oldPayee ? payeeUseCount(cur, oldPayee, existing.id) : 0;
  // A bank import's payee is its merge name: renaming it renames the merge so future imports follow.
  const bankRename = !!(editing && existing.bankName && !payload.transferAccountId && newPayee && oldPayee && newPayee !== oldPayee);
  const renameAll = bankRename || (others > 0 && await confirmModal({
    title: `Change ${oldPayee} everywhere?`,
    body: `${others} other transaction${others === 1 ? " has" : "s have"} the payee ${oldPayee}. Change ${others === 1 ? "it" : "them"} to ${newPayee} too?`,
    yes: `Change all ${others + 1}`, no: "Just this one",
  }));
  const saveOp = renameAll ? { action: "transaction-edited", label: `Renamed payee ${oldPayee} to ${newPayee} on ${others + 1} transaction${others ? "s" : ""}` }
    : payload.transferAccountId ? opTransfer(budget, payload, editing) : (editing ? opEditTx(payload) : opAddTx(payload));
  if (spot && !payload.transferAccountId && newPayee && form.date === todayKey() && !ctx.readOnly()) {
    spot.then((pos) => {
      if (!pos) { toast("Couldn't get your location, so it wasn't saved."); return; }
      const was = loadPlaces(cur.id);
      const next = learnPlace(was, newPayee, pos);
      savePlaces(cur.id, next);
      const added = newSpot(cur, was, next, newPayee);
      // Once the entry screen is out of the way.
      if (added) setTimeout(() => askSpotName(cur, added), 350);
      else if (pos.accuracy <= 150 && was[newPayee]) setTimeout(() => toast(`This spot is already saved for ${newPayee}.`), 350);
      else toast("Your location is too rough right now, so it wasn't saved.");
    });
  }
  withUndo(ctx, "Saved", () => ctx.updateBudget((b) => {
    const res = editing ? replaceTransaction(b, existing.id, payload) : addTransaction(b, payload);
    if (res.error) { toast(res.error); return null; }
    if (bankRename) res.budget = renameBankPayee(res.budget, existing.id, existing, newPayee);
    else if (renameAll) res.budget = renamePayee(res.budget, oldPayee, newPayee);
    if (!editing) {
      const had = new Set((b.transactions || []).map((t) => t.id));
      ctx.ui.flashTxId = (res.budget.transactions || []).find((t) => !had.has(t.id))?.id || null;
    }
    onSaved?.();

    return res.budget;
  }, { op: saveOp }));
}
