// Saves a transaction, for the sheet and the Guide.
import { withUndo } from "../budget/move.js";
import { toast, confirmModal } from "../../ui.js";
import { sureOfDates } from "../../ui/askdate.js";
import { todayKey, RTA, toTitleCase } from "../../util.js";
import { displayName, payeeDirectory } from "../../payees.js";
import { addTransaction, replaceTransaction, payeeEdit, mergeEditedPayee } from "../../mutate.js";
import { opAddTx, opEditTx, opTransfer } from "../../op.js";
import { askSpotName } from "../../spots.js";
import { learnPlace, loadPlaces, newSpot, savePlaces } from "../../places.js";
import { spenderOwns } from "../../spender.js";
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
  let newPayee = toTitleCase(String(form.payee || "").trim());
  // A Spender can't change saved payees, so their edit stays on this one.
  const live = editing && !spenderOwns(ctx.account, cur.id) && (cur.transactions || []).find((t) => t.id === existing.id);
  const changed = live && !payload.transferAccountId && String(form.payee || "").trim() !== displayName(cur, live.originalPayee || live.payee);
  const { how, from: oldPayee, others } = changed ? payeeEdit(cur, live, newPayee) : { how: "one", others: 0 };
  if (how !== "one") payload.payee = newPayee = payeeDirectory(cur).find((n) => n !== oldPayee && n.toLowerCase() === newPayee.toLowerCase()) || newPayee;
  const merge = how === "merge" || (how === "ask" && await confirmModal({
    title: `Change ${oldPayee} everywhere?`,
    body: `${others} other transaction${others === 1 ? " has" : "s have"} the payee ${oldPayee}. Change ${others === 1 ? "it" : "them"} to ${newPayee} too?`,
    yes: `Change all ${others + 1}`, no: "Just this one",
  }));
  const saveOp = merge ? { action: "transaction-edited", label: `Renamed payee ${oldPayee} to ${newPayee} on ${others + 1} transaction${others ? "s" : ""}` }
    : payload.transferAccountId ? opTransfer(budget, payload, editing) : (editing ? opEditTx(payload) : opAddTx(payload));
  if (spot && !payload.transferAccountId && newPayee && form.date === todayKey() && !ctx.readOnly()) {
    spot.then((pos) => {
      if (!pos) { toast("Couldn't get your location, so it wasn't saved."); return; }
      const was = loadPlaces(ctx.state.budgets.find((b) => b.id === cur.id));
      const next = learnPlace(was, newPayee, pos);
      savePlaces(ctx, cur.id, next);
      const added = newSpot(cur, was, next, newPayee);
      // Once the entry screen is out of the way.
      if (added) setTimeout(() => askSpotName(ctx, cur.id, added), 350);
      else if (pos.accuracy <= 150 && was[newPayee]) setTimeout(() => toast(`This spot is already saved for ${newPayee}.`), 350);
      else toast("Your location is too rough right now, so it wasn't saved.");
    });
  }
  const said = !merge ? "Saved" : others ? `${others + 1} transactions now show ${newPayee}` : payeeDirectory(cur).includes(newPayee) ? `Merged into ${newPayee}` : "Saved";
  withUndo(ctx, said, () => ctx.updateBudget((b) => {
    const res = editing ? replaceTransaction(b, existing.id, payload) : addTransaction(b, payload);
    if (res.error) { toast(res.error); return null; }
    if (merge) res.budget = mergeEditedPayee(b, res.budget, existing.id, newPayee);
    if (!editing) {
      const had = new Set((b.transactions || []).map((t) => t.id));
      ctx.ui.flashTxId = (res.budget.transactions || []).find((t) => !had.has(t.id))?.id || null;
    }
    onSaved?.();

    return res.budget;
  }, { op: saveOp }));
}
