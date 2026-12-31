/**
 * Action labels attached to a budget edit when it is pushed (WU-47).
 * The op sits on the sync record, never in the record body or in backups.
 */
import { fmt } from "./util.js";

export function catName(budget, id) {
  if (!id || id === "__rta__") return "Ready to Assign";
  return (budget.categories || []).find((c) => c.id === id)?.name || "a category";
}

export function accName(budget, id) {
  const a = (budget.accounts || []).find((x) => x.id === id)
    || (budget.creditCards || []).find((x) => x.id === id);
  return a?.name || "an account";
}

export function opCategorize(budget, tx, categoryId) {
  const payee = (tx.payee || tx.originalPayee || "").trim();
  const amt = fmt(Math.abs(Number(tx.amount) || 0));
  const cat = catName(budget, categoryId);
  return { action: "categorize", label: payee ? `Categorized ${payee} → ${cat} · ${amt}` : `Categorized → ${cat} · ${amt}` };
}

export function opApprove(budget, tx) {
  const payee = (tx?.payee || tx?.originalPayee || "").trim();
  const cat = catName(budget, tx?.categoryId);
  return { action: "approve", label: payee ? `Categorized ${payee} → ${cat}` : `Categorized → ${cat}` };
}

export function opAssign(budget, catId, amount) {
  return { action: "assign", label: `Assigned ${fmt(amount)} to ${catName(budget, catId)}` };
}

export function opMove(budget, fromId, toId, amount) {
  return { action: "move", label: `Moved ${fmt(amount)} from ${catName(budget, fromId)} to ${catName(budget, toId)}` };
}

export function opCover(amount) {
  return { action: "cover", label: `Covered overspending (${fmt(amount)})` };
}

export function opAutoAssign(amount) {
  return { action: "auto-assign", label: `Auto-assigned ${fmt(amount)}` };
}

export function opFreeUp(budget, catId, amount) {
  return { action: "free-up", label: `Assigned ${fmt(amount)} to ${catName(budget, catId)} with money from future months` };
}

export function opReconcile(budget, accId) {
  return { action: "reconcile", label: `Reconciled ${accName(budget, accId)}` };
}

export function opTransfer(budget, form, editing) {
  const amt = fmt(Math.abs(Number(form.amount) || 0));
  const ends = [form.accountId, form.transferAccountId];
  const [from, to] = (form.incoming ? ends.reverse() : ends).map((id) => accName(budget, id));
  return { action: "transfer", label: editing ? `Edited a transfer of ${amt} from ${from} to ${to}` : `Added a transfer of ${amt} from ${from} to ${to}` };
}

export function opGoal(budget, cat) {
  return { action: "goal", label: `Changed the goal for ${catName(budget, cat?.id || cat)}` };
}

// Says where the dragged thing landed; the records alone only show that many positions changed.
export function opReorder(prev, next, kind, id) {
  const group = kind === "group";
  const list = (b) => (group ? b.categoryGroups : b.categories) || [];
  const item = list(next).find((x) => x.id === id);
  const was = list(prev).find((x) => x.id === id);
  const peers = list(next).filter((x) => !x.archived && (group || x.groupId === item?.groupId))
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  const i = peers.findIndex((x) => x.id === id);
  const where = peers[i + 1] ? ` above ${peers[i + 1].name}` : peers[i - 1] ? ` below ${peers[i - 1].name}` : "";
  const to = !group && item?.groupId !== was?.groupId
    ? ` to ${(next.categoryGroups || []).find((g) => g.id === item?.groupId)?.name || "another group"}${where && ","}` : "";
  return { action: "reorder", label: `Moved ${group ? "the group " : ""}${item?.name || (group ? "" : "a category")}${to}${where}` };
}

export function opAddTx(tx) {
  const payee = (tx.payee || tx.originalPayee || "").trim();
  const amt = fmt(Math.abs(Number(tx.amount) || 0));
  return { action: "transaction-added", label: payee ? `Added a transaction for ${payee} · ${amt}` : `Added a transaction · ${amt}` };
}

export function opEditTx(tx) {
  const payee = (tx.payee || tx.originalPayee || "").trim();
  return { action: "transaction-edited", label: payee ? `Edited a transaction for ${payee}` : "Edited a transaction" };
}

export function opDeleteTx(tx, count = 1) {
  if (count > 1) return { action: "transaction-deleted", label: `Deleted ${count} transactions` };
  const payee = (tx?.payee || tx?.originalPayee || "").trim();
  const amt = fmt(Math.abs(Number(tx?.amount) || 0));
  return { action: "transaction-deleted", label: payee ? `Deleted a transaction for ${payee} · ${amt}` : `Deleted a transaction · ${amt}` };
}

export function opBankImport(name) {
  return { action: "bank-import", label: `🏦 Bank sync (applied on ${name})` };
}

export function opEditBill(payee, hide) {
  return { action: "edit", label: hide ? `${payee} is not a bill` : `${payee} is a bill again` };
}
